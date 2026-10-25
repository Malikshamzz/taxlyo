import { deepFreeze } from './integrity';
import type {
  FederalW2AccuracyInput,
  FederalW2FilingStatus,
  FederalW2Record,
  W2CompensationKind,
  W2CompensationLine,
} from './federal-w2-accuracy';
import type {
  TaxScenarioBoundaryMetadata,
  TaxScenarioClass,
  TaxScenarioLayer,
} from './types';

/**
 * The factual inputs for the Phase 2 golden cases live separately from their
 * expected calculations.  This permits a reviewer to assess a W-2 box/ledger
 * fact without first reading an expected-tax constant.
 */
export interface FederalW2ScenarioDraft {
  readonly id: string;
  readonly title: string;
  readonly input: FederalW2AccuracyInput;
  readonly layer: TaxScenarioLayer;
  readonly scenarioClass: TaxScenarioClass;
  readonly boundary: TaxScenarioBoundaryMetadata;
  readonly tags: readonly string[];
}

const TAX_YEAR = 2025 as const;
const SOCIAL_SECURITY_WAGE_BASE_CENTS = 17_610_000;
const ADDITIONAL_MEDICARE_EMPLOYER_THRESHOLD_CENTS = 20_000_000;

function dollars(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Scenario dollar amount must be a non-negative safe integer; received ${value}.`);
  }
  return value * 100;
}

function percentOf(amountCents: number, numerator: number, denominator: number): number {
  return Math.round((amountCents * numerator) / denominator);
}

type W2Options = Omit<Partial<FederalW2Record>,
  | 'id'
  | 'box1FederalTaxableWagesCents'
  | 'box2FederalIncomeTaxWithheldCents'
  | 'box3SocialSecurityWagesCents'
  | 'box4SocialSecurityTaxWithheldCents'
  | 'box5MedicareWagesCents'
  | 'box6MedicareTaxWithheldCents'
  | 'box7SocialSecurityTipsCents'
> & {
  readonly box1FederalTaxableWagesCents?: number;
  readonly box2FederalIncomeTaxWithheldCents?: number;
  readonly box3SocialSecurityWagesCents?: number;
  readonly box4SocialSecurityTaxWithheldCents?: number;
  readonly box5MedicareWagesCents?: number;
  readonly box6MedicareTaxWithheldCents?: number;
  readonly box7SocialSecurityTipsCents?: number;
};

function w2(id: string, wageDollars: number, options: W2Options = {}): FederalW2Record {
  const box1FederalTaxableWagesCents = options.box1FederalTaxableWagesCents ?? dollars(wageDollars);
  const box5MedicareWagesCents = options.box5MedicareWagesCents ?? dollars(wageDollars);
  const box7SocialSecurityTipsCents = options.box7SocialSecurityTipsCents ?? 0;
  const box3SocialSecurityWagesCents = options.box3SocialSecurityWagesCents
    ?? Math.min(
      Math.max(0, box5MedicareWagesCents - box7SocialSecurityTipsCents),
      Math.max(0, SOCIAL_SECURITY_WAGE_BASE_CENTS - box7SocialSecurityTipsCents),
    );
  const socialSecurityWagesCents = box3SocialSecurityWagesCents + box7SocialSecurityTipsCents;
  const regularMedicareTaxCents = percentOf(box5MedicareWagesCents, 145, 10_000);
  const payrollAdditionalMedicareTaxCents = percentOf(
    Math.max(0, box5MedicareWagesCents - ADDITIONAL_MEDICARE_EMPLOYER_THRESHOLD_CENTS),
    9,
    1_000,
  );

  return {
    id,
    employerId: options.employerId ?? `${id}-employer`,
    employmentRelationshipId: options.employmentRelationshipId ?? `${id}-employment`,
    recipient: options.recipient ?? 'primary',
    reportingStatus: options.reportingStatus ?? 'original',
    ...(options.correctsW2Id ? { correctsW2Id: options.correctsW2Id } : {}),
    box1FederalTaxableWagesCents,
    box2FederalIncomeTaxWithheldCents: options.box2FederalIncomeTaxWithheldCents ?? 0,
    box3SocialSecurityWagesCents,
    box4SocialSecurityTaxWithheldCents: options.box4SocialSecurityTaxWithheldCents
      ?? percentOf(socialSecurityWagesCents, 62, 1_000),
    box5MedicareWagesCents,
    box6MedicareTaxWithheldCents: options.box6MedicareTaxWithheldCents
      ?? regularMedicareTaxCents + payrollAdditionalMedicareTaxCents,
    box7SocialSecurityTipsCents,
    box14RrtaCompensationCents: 0,
    box14AdditionalMedicareTaxWithheldCents: 0,
    ...(options.compensationLines ? { compensationLines: options.compensationLines } : {}),
    ...(options.supplementalWithholdingMethod ? { supplementalWithholdingMethod: options.supplementalWithholdingMethod } : {}),
  };
}

function compensation(
  kind: W2CompensationKind,
  amountDollars: number,
  options: Omit<Partial<W2CompensationLine>, 'kind' | 'amountCents'> = {},
): W2CompensationLine {
  return {
    kind,
    amountCents: dollars(amountDollars),
    ...options,
  };
}

function lineTreatment(kind: W2CompensationKind): {
  readonly federal: boolean;
  readonly socialSecurity: boolean;
  readonly medicare: boolean;
  readonly tip: boolean;
} {
  switch (kind) {
    case 'traditional_401k_deferral':
      return { federal: false, socialSecurity: true, medicare: true, tip: false };
    case 'eligible_hsa_cafeteria_contribution':
    case 'employer_retirement_contribution':
    case 'dependent_care_excluded_benefit':
    case 'employer_health_insurance':
      return { federal: false, socialSecurity: false, medicare: false, tip: false };
    case 'qualified_tip':
    case 'nonqualified_tip':
      return { federal: true, socialSecurity: true, medicare: true, tip: true };
    default:
      return { federal: true, socialSecurity: true, medicare: true, tip: false };
  }
}

function w2FromLedger(
  id: string,
  lines: readonly W2CompensationLine[],
  options: W2Options = {},
): FederalW2Record {
  let federalTaxableWagesCents = 0;
  let socialSecurityNonTipWagesCents = 0;
  let socialSecurityTipsCents = 0;
  let medicareWagesCents = 0;
  for (const line of lines) {
    const treatment = lineTreatment(line.kind);
    if (treatment.federal) federalTaxableWagesCents += line.amountCents;
    if (treatment.socialSecurity) {
      if (treatment.tip) socialSecurityTipsCents += line.amountCents;
      else socialSecurityNonTipWagesCents += line.amountCents;
    }
    if (treatment.medicare) medicareWagesCents += line.amountCents;
  }
  const socialSecurityTotalCents = Math.min(
    SOCIAL_SECURITY_WAGE_BASE_CENTS,
    socialSecurityNonTipWagesCents + socialSecurityTipsCents,
  );
  const box7SocialSecurityTipsCents = Math.min(socialSecurityTipsCents, socialSecurityTotalCents);
  const box3SocialSecurityWagesCents = socialSecurityTotalCents - box7SocialSecurityTipsCents;
  return w2(id, 0, {
    ...options,
    box1FederalTaxableWagesCents: federalTaxableWagesCents,
    box3SocialSecurityWagesCents,
    box5MedicareWagesCents: medicareWagesCents,
    box7SocialSecurityTipsCents,
    compensationLines: lines,
  });
}

function input(
  filingStatus: FederalW2FilingStatus,
  w2Records: readonly FederalW2Record[],
  overrides: Omit<Partial<FederalW2AccuracyInput>, 'taxYear' | 'filingStatus' | 'w2Records'> = {},
): FederalW2AccuracyInput {
  const hasPositiveQualifiedTipLine = w2Records.some((record) => (
    record.compensationLines?.some((line) => line.kind === 'qualified_tip' && line.amountCents > 0) ?? false
  ));
  return {
    taxYear: TAX_YEAR,
    filingStatus,
    w2Records,
    primaryHasValidEmploymentSsn: true,
    ...(filingStatus === 'married_jointly' ? { spouseHasValidEmploymentSsn: true } : {}),
    ...(filingStatus === 'married_separately' ? { mfsSpouseItemizes: false } : {}),
    // These fixtures independently model no Schedule 1-A MAGI addbacks unless
    // a case explicitly overrides the facts; omission remains unresolved in production inputs.
    schedule1AMagiAddbacks: {
      puertoRicoExcludedIncomeCents: 0,
      form2555Line45Cents: 0,
      form2555Line50Cents: 0,
      form4563Line15Cents: 0,
    },
    // These scenarios isolate W-2/Form 4137 employee-tip arithmetic. The
    // production route must obtain this fact from the persisted source review.
    ...(hasPositiveQualifiedTipLine ? { schedule1ABusinessTipFactsReviewedZero: true } : {}),
    ...overrides,
  };
}

interface DraftOptions {
  readonly layer?: TaxScenarioLayer;
  readonly scenarioClass?: TaxScenarioClass;
  readonly boundary?: TaxScenarioBoundaryMetadata;
  readonly tags: readonly string[];
}

function draft(
  id: string,
  title: string,
  scenarioInput: FederalW2AccuracyInput,
  options: DraftOptions,
): FederalW2ScenarioDraft {
  return deepFreeze({
    id,
    title,
    input: scenarioInput,
    layer: options.layer ?? 'engine',
    scenarioClass: options.scenarioClass ?? 'normal',
    boundary: options.boundary ?? { dimension: 'general', relation: 'normal' },
    tags: options.tags,
  });
}

const ordinaryTip = (amountDollars: number) => compensation('nonqualified_tip', amountDollars, { supportingStatementAvailable: true });
const qualifiedTip = (amountDollars: number) => compensation('qualified_tip', amountDollars, {
  tippedOccupationIsListed: true,
  supportingStatementAvailable: true,
});
const ordinaryOvertime = (amountDollars: number) => compensation('ordinary_overtime', amountDollars, { supportingStatementAvailable: true });
const qualifiedOvertime = (grossDollars: number, premiumDollars: number) => compensation('qualified_overtime_wages', grossDollars, {
  qualifiedOvertimePremiumCents: dollars(premiumDollars),
  supportingStatementAvailable: true,
});
const simplePositiveScheduleD = (shortTermDollars: number, longTermDollars: number) => ({
  scheduleDFiled: true as const,
  line16TaxMethod: 'regular' as const,
  form4952Filed: false as const,
  scheduleDLine15Cents: dollars(longTermDollars),
  scheduleDLine16Cents: dollars(shortTermDollars + longTermDollars),
  scheduleDLine18Cents: 0,
  scheduleDLine19Cents: 0,
});

const BASE_SCENARIO_DRAFTS: readonly FederalW2ScenarioDraft[] = [
  draft('FED-W2-001', 'Single taxpayer with one W-2 and ordinary wages', input('single', [w2('w2-001', 75_000, { box2FederalIncomeTaxWithheldCents: dollars(9_000) })]), { tags: ['basic-w2', 'single', 'ordinary-wages'] }),
  draft('FED-W2-002', 'Corrected payroll W-2 replaces, rather than duplicates, the original W-2', input('single', [
    w2('w2-002-original', 70_000, { employerId: 'employer-002', employmentRelationshipId: 'employment-002' }),
    w2('w2-002-corrected', 75_000, { employerId: 'employer-002', employmentRelationshipId: 'employment-002', reportingStatus: 'corrected_replacement', correctsW2Id: 'w2-002-original', box2FederalIncomeTaxWithheldCents: dollars(9_000) }),
  ]), { tags: ['basic-w2', 'corrected-w2', 'no-double-count'] }),
  draft('FED-W2-003', 'Single taxpayer with two unrelated employers', input('single', [w2('w2-003-a', 40_000), w2('w2-003-b', 50_000)]), { tags: ['basic-w2', 'multiple-employer'] }),
  draft('FED-W2-004', 'Married filing jointly with one W-2', input('married_jointly', [w2('w2-004', 100_000, { box2FederalIncomeTaxWithheldCents: dollars(10_000) })]), { tags: ['basic-w2', 'mfj', 'one-earner'] }),
  draft('FED-W2-005', 'Married filing jointly with a W-2 for each spouse', input('married_jointly', [w2('w2-005-primary', 100_000), w2('w2-005-spouse', 75_000, { recipient: 'spouse' })]), { tags: ['basic-w2', 'mfj', 'two-earner'] }),
  draft('FED-W2-006', 'Head-of-household taxpayer with one W-2', input('head_of_household', [w2('w2-006', 70_000)]), { tags: ['basic-w2', 'head-of-household'] }),
  draft('FED-W2-007', 'Married-filing-separately taxpayer with one W-2 and spouse itemization fact', input('married_separately', [w2('w2-007', 70_000)]), { tags: ['basic-w2', 'mfs', 'spouse-itemization-resolved'] }),
  draft('FED-W2-008', 'W-2 taxpayer with zero federal withholding', input('single', [w2('w2-008', 50_000)]), { tags: ['withholding', 'zero-withholding'] }),
  draft('FED-W2-009', 'W-2 taxpayer with federal withholding greater than final liability', input('single', [w2('w2-009', 50_000, { box2FederalIncomeTaxWithheldCents: dollars(10_000) })]), { tags: ['withholding', 'refund'] }),
  draft('FED-W2-010', 'W-2 taxpayer with federal withholding lower than final liability', input('single', [w2('w2-010', 50_000, { box2FederalIncomeTaxWithheldCents: dollars(1_000) })]), { tags: ['withholding', 'balance-due'] }),

  draft('FED-W2-011', 'Two employers individually below the Social Security wage base but jointly above it', input('single', [w2('w2-011-a', 100_000), w2('w2-011-b', 100_000)]), { scenarioClass: 'interaction', tags: ['multiple-employer', 'social-security-wage-base'] }),
  draft('FED-W2-012', 'Multiple employers with Social Security withholding above final liability', input('single', [w2('w2-012-a', 90_000), w2('w2-012-b', 90_000)]), { scenarioClass: 'interaction', tags: ['multiple-employer', 'excess-social-security-credit'] }),
  draft('FED-W2-013', 'Multiple employers with different Medicare wage amounts', input('single', [w2('w2-013-a', 90_000), w2('w2-013-b', 85_000)]), { scenarioClass: 'interaction', tags: ['multiple-employer', 'medicare-wages'] }),
  draft('FED-W2-014', 'Multiple employers cause Additional Medicare Tax exposure', input('single', [w2('w2-014-a', 150_000), w2('w2-014-b', 100_000)]), { scenarioClass: 'interaction', tags: ['multiple-employer', 'additional-medicare'] }),
  draft('FED-W2-015', 'MFJ with one high-income spouse and one low-income spouse', input('married_jointly', [w2('w2-015-primary', 240_000), w2('w2-015-spouse', 30_000, { recipient: 'spouse' })]), { scenarioClass: 'interaction', tags: ['mfj', 'additional-medicare', 'two-earner'] }),
  draft('FED-W2-016', 'MFJ spouses both below employer withholding threshold but above joint Additional Medicare threshold', input('married_jointly', [w2('w2-016-primary', 150_000), w2('w2-016-spouse', 120_000, { recipient: 'spouse' })]), { scenarioClass: 'interaction', tags: ['mfj', 'additional-medicare', 'withholding-reconciliation'] }),
  draft('FED-W2-017', 'MFS taxpayer calculates only the primary W-2 while the earning spouse files a separate return', input('married_separately', [w2('w2-017-primary', 120_000)]), { scenarioClass: 'interaction', tags: ['mfs', 'separate-return-isolation', 'spouse-earns-wages'] }),
  draft('FED-W2-018', 'W-2 wages plus one Schedule C business', input('single', [w2('w2-018', 100_000)], { scheduleCBusinesses: [{ id: 'c-018', recipient: 'primary', netProfitCents: dollars(20_000), qualifiedBusinessIncomeCents: dollars(17_000) }] }), { scenarioClass: 'interaction', tags: ['schedule-c', 'schedule-se', 'qbi'] }),
  draft('FED-W2-019', 'W-2 wages plus two Schedule C businesses', input('single', [w2('w2-019', 100_000)], { scheduleCBusinesses: [
    { id: 'c-019-a', recipient: 'primary', netProfitCents: dollars(15_000), qualifiedBusinessIncomeCents: dollars(13_000) },
    { id: 'c-019-b', recipient: 'primary', netProfitCents: dollars(10_000), qualifiedBusinessIncomeCents: dollars(9_000) },
  ] }), { scenarioClass: 'interaction', tags: ['schedule-c', 'multiple-business', 'qbi'] }),
  draft('FED-W2-020', 'W-2 wages plus rental income and long-term capital gains', input('single', [w2('w2-020', 100_000)], { otherOrdinaryIncomeCents: dollars(10_000), longTermCapitalGainCents: dollars(10_000), netInvestmentIncomeCents: dollars(10_000), preferentialIncomeWorksheetFacts: simplePositiveScheduleD(0, 10_000) }), { scenarioClass: 'interaction', tags: ['rental', 'capital-gains', 'investment-income'] }),

  draft('FED-W2-021', 'Wages one dollar below the Social Security wage base', input('single', [w2('w2-021', 176_099)]), { scenarioClass: 'just_below', boundary: { dimension: 'social-security-wage-base', relation: 'below', referenceValue: '$176,100' }, tags: ['social-security-wage-base', 'below'] }),
  draft('FED-W2-022', 'Wages exactly at the Social Security wage base', input('single', [w2('w2-022', 176_100)]), { scenarioClass: 'boundary', boundary: { dimension: 'social-security-wage-base', relation: 'exact', referenceValue: '$176,100' }, tags: ['social-security-wage-base', 'exact'] }),
  draft('FED-W2-023', 'Wages one dollar above the Social Security wage base', input('single', [w2('w2-023', 176_101)]), { scenarioClass: 'just_above', boundary: { dimension: 'social-security-wage-base', relation: 'above', referenceValue: '$176,100' }, tags: ['social-security-wage-base', 'above'] }),
  draft('FED-W2-024', 'Two employers whose combined wages cross the Social Security wage base', input('single', [w2('w2-024-a', 90_000), w2('w2-024-b', 90_000)]), { scenarioClass: 'interaction', tags: ['multiple-employer', 'social-security-wage-base', 'crossing'] }),
  draft('FED-W2-025', 'Medicare wages one dollar below the single Additional Medicare threshold', input('single', [w2('w2-025', 199_999)]), { scenarioClass: 'just_below', boundary: { dimension: 'additional-medicare-single', relation: 'below', referenceValue: '$200,000' }, tags: ['additional-medicare', 'below'] }),
  draft('FED-W2-026', 'Medicare wages exactly at the single Additional Medicare threshold', input('single', [w2('w2-026', 200_000)]), { scenarioClass: 'boundary', boundary: { dimension: 'additional-medicare-single', relation: 'exact', referenceValue: '$200,000' }, tags: ['additional-medicare', 'exact'] }),
  draft('FED-W2-027', 'Medicare wages one dollar above the single Additional Medicare threshold', input('single', [w2('w2-027', 200_001)]), { scenarioClass: 'just_above', boundary: { dimension: 'additional-medicare-single', relation: 'above', referenceValue: '$200,000' }, tags: ['additional-medicare', 'above'] }),
  draft('FED-W2-028', 'High-income single taxpayer with Additional Medicare Tax', input('single', [w2('w2-028', 300_000)]), { scenarioClass: 'maximum', tags: ['additional-medicare', 'single', 'high-income'] }),
  draft('FED-W2-029', 'High-income head-of-household taxpayer with Additional Medicare Tax', input('head_of_household', [w2('w2-029', 300_000)]), { scenarioClass: 'maximum', tags: ['additional-medicare', 'head-of-household', 'high-income'] }),
  draft('FED-W2-030', 'High-income MFJ taxpayer with combined spouse wages', input('married_jointly', [w2('w2-030-primary', 150_000), w2('w2-030-spouse', 150_000, { recipient: 'spouse' })]), { scenarioClass: 'interaction', tags: ['additional-medicare', 'mfj', 'two-earner'] }),

  draft('FED-W2-031', 'Annual bonus included in Form W-2 wages', input('single', [w2FromLedger('w2-031', [compensation('salary', 70_000), compensation('bonus', 10_000)], { box2FederalIncomeTaxWithheldCents: dollars(11_000) })]), { tags: ['bonus', 'wage-classification'] }),
  draft('FED-W2-032', 'Commission income included in Form W-2 wages', input('single', [w2FromLedger('w2-032', [compensation('salary', 70_000), compensation('commission', 10_000)], { box2FederalIncomeTaxWithheldCents: dollars(11_000) })]), { tags: ['commission', 'wage-classification'] }),
  draft('FED-W2-033', 'Bonus plus ordinary salary', input('single', [w2FromLedger('w2-033', [compensation('salary', 70_000), compensation('bonus', 20_000)])]), { tags: ['bonus', 'salary'] }),
  draft('FED-W2-034', 'Commission plus ordinary salary', input('single', [w2FromLedger('w2-034', [compensation('salary', 70_000), compensation('commission', 20_000)])]), { tags: ['commission', 'salary'] }),
  draft('FED-W2-035', 'Bonus crosses the 12 percent to 22 percent ordinary income tax bracket', input('single', [w2FromLedger('w2-035', [compensation('salary', 60_250), compensation('bonus', 4_000)])]), { scenarioClass: 'boundary', boundary: { dimension: 'single-22-percent-ordinary-income-bracket', relation: 'above', referenceValue: '$48,475 taxable income' }, tags: ['bonus', 'income-tax-bracket'] }),
  draft('FED-W2-036', 'Bonus crosses the Social Security wage base', input('single', [w2FromLedger('w2-036', [compensation('salary', 170_000), compensation('bonus', 20_000)])]), { scenarioClass: 'interaction', tags: ['bonus', 'social-security-wage-base'] }),
  draft('FED-W2-037', 'Bonus crosses the Additional Medicare Tax withholding threshold', input('single', [w2FromLedger('w2-037', [compensation('salary', 190_000), compensation('bonus', 20_000)])]), { scenarioClass: 'interaction', tags: ['bonus', 'additional-medicare'] }),
  draft('FED-W2-038', 'Bonus with W-2 salary and Schedule C income', input('single', [w2FromLedger('w2-038', [compensation('salary', 100_000), compensation('bonus', 10_000)])], { scheduleCBusinesses: [{ id: 'c-038', recipient: 'primary', netProfitCents: dollars(20_000), qualifiedBusinessIncomeCents: dollars(17_000) }] }), { scenarioClass: 'interaction', tags: ['bonus', 'schedule-c', 'qbi'] }),
  draft('FED-W2-039', 'Supplemental compensation with a distinct withholding method and final liability', input('single', [w2FromLedger('w2-039', [compensation('salary', 70_000), compensation('supplemental_compensation', 10_000)], { box2FederalIncomeTaxWithheldCents: dollars(2_200), supplementalWithholdingMethod: 'flat_rate' })]), { tags: ['supplemental-compensation', 'withholding-not-liability'] }),
  draft('FED-W2-040', 'Corrected W-2 after supplemental-compensation adjustment', input('single', [
    w2FromLedger('w2-040-original', [compensation('salary', 70_000), compensation('supplemental_compensation', 10_000)], { employerId: 'employer-040', employmentRelationshipId: 'employment-040' }),
    w2FromLedger('w2-040-corrected', [compensation('salary', 70_000), compensation('supplemental_compensation', 15_000)], { employerId: 'employer-040', employmentRelationshipId: 'employment-040', reportingStatus: 'corrected_replacement', correctsW2Id: 'w2-040-original', box2FederalIncomeTaxWithheldCents: dollars(3_300), supplementalWithholdingMethod: 'flat_rate' }),
  ]), { tags: ['corrected-w2', 'supplemental-compensation', 'no-double-count'] }),

  draft('FED-W2-041', 'Ordinary reported tips are included in W-2 compensation', input('single', [w2FromLedger('w2-041', [compensation('salary', 50_000), ordinaryTip(10_000)])]), { tags: ['tips', 'ordinary-tips', 'taxable-wages'] }),
  draft('FED-W2-042', 'Cash tips reported by the employee', input('single', [w2FromLedger('w2-042', [compensation('salary', 50_000), ordinaryTip(10_000)])]), { tags: ['tips', 'cash-tips', 'reported'] }),
  draft('FED-W2-043', 'Employer-reported tips', input('single', [w2FromLedger('w2-043', [compensation('salary', 50_000), ordinaryTip(10_000)])]), { tags: ['tips', 'employer-reported', 'w2-box-7'] }),
  draft('FED-W2-044', 'Wages plus tips below the Social Security wage base', input('single', [w2FromLedger('w2-044', [compensation('salary', 160_000), ordinaryTip(10_000)])]), { scenarioClass: 'just_below', boundary: { dimension: 'social-security-wage-base-with-tips', relation: 'below', referenceValue: '$176,100' }, tags: ['tips', 'social-security-wage-base'] }),
  draft('FED-W2-045', 'Wages plus tips exactly at the Social Security wage base', input('single', [w2FromLedger('w2-045', [compensation('salary', 170_000), ordinaryTip(10_000)])]), { scenarioClass: 'boundary', boundary: { dimension: 'social-security-wage-base-with-tips', relation: 'exact', referenceValue: '$176,100' }, tags: ['tips', 'social-security-wage-base'] }),
  draft('FED-W2-046', 'Wages plus tips cross the Additional Medicare threshold', input('single', [w2FromLedger('w2-046', [compensation('salary', 195_000), ordinaryTip(10_000)])]), { scenarioClass: 'interaction', tags: ['tips', 'additional-medicare'] }),
  draft('FED-W2-047', 'Qualified tips eligible for the Schedule 1-A deduction', input('single', [w2FromLedger('w2-047', [compensation('salary', 60_000), qualifiedTip(10_000)])]), { tags: ['tips', 'qualified-tips', 'schedule-1a'] }),
  draft('FED-W2-048', 'Tips ineligible for the qualified-tip deduction', input('single', [w2FromLedger('w2-048', [compensation('salary', 60_000), ordinaryTip(10_000)])]), { tags: ['tips', 'nonqualified-tips', 'schedule-1a'] }),
  draft('FED-W2-049', 'Mixed qualifying and non-qualifying tip income', input('single', [w2FromLedger('w2-049', [compensation('salary', 60_000), qualifiedTip(5_000), ordinaryTip(5_000)])]), { scenarioClass: 'interaction', tags: ['tips', 'mixed-qualification', 'schedule-1a'] }),
  draft('FED-W2-050', 'Tip income combined with Schedule C income', input('single', [w2FromLedger('w2-050', [compensation('salary', 60_000), ordinaryTip(10_000)])], { scheduleCBusinesses: [{ id: 'c-050', recipient: 'primary', netProfitCents: dollars(20_000), qualifiedBusinessIncomeCents: dollars(18_000) }] }), { scenarioClass: 'interaction', tags: ['tips', 'schedule-c', 'qbi'] }),

  draft('FED-W2-051', 'Ordinary overtime included in taxable wages', input('single', [w2FromLedger('w2-051', [compensation('salary', 60_000), ordinaryOvertime(10_000)])]), { tags: ['overtime', 'ordinary-overtime', 'taxable-wages'] }),
  draft('FED-W2-052', 'Qualified overtime with the documented premium eligible for deduction', input('single', [w2FromLedger('w2-052', [compensation('salary', 60_000), qualifiedOvertime(10_000, 3_000)])]), { tags: ['overtime', 'qualified-overtime', 'schedule-1a'] }),
  draft('FED-W2-053', 'Partially qualifying overtime', input('single', [w2FromLedger('w2-053', [compensation('salary', 60_000), ordinaryOvertime(8_000), qualifiedOvertime(10_000, 2_000)])]), { scenarioClass: 'interaction', tags: ['overtime', 'partial-qualification', 'schedule-1a'] }),
  draft('FED-W2-054', 'Qualified overtime above the individual deduction limitation', input('single', [w2FromLedger('w2-054', [compensation('salary', 160_000), qualifiedOvertime(30_000, 15_000)])]), { scenarioClass: 'maximum', boundary: { dimension: 'qualified-overtime-deduction', relation: 'maximum', referenceValue: '$12,500 single cap' }, tags: ['overtime', 'qualified-overtime', 'deduction-cap'] }),
  draft('FED-W2-055', 'Wages with qualified overtime and qualified tips', input('single', [w2FromLedger('w2-055', [compensation('salary', 80_000), qualifiedTip(5_000), qualifiedOvertime(10_000, 5_000)])]), { scenarioClass: 'interaction', tags: ['overtime', 'qualified-overtime', 'qualified-tips'] }),
  // $19,944 produces a whole-dollar Schedule 1-A MAGI after the explicitly
  // rounded Schedule SE half-tax deduction; this fixture does not exercise an
  // unmodeled form-line rounding election.
  draft('FED-W2-056', 'Wages with qualified overtime and Schedule C income', input('single', [w2FromLedger('w2-056', [compensation('salary', 80_000), qualifiedOvertime(10_000, 5_000)])], { scheduleCBusinesses: [{ id: 'c-056', recipient: 'primary', netProfitCents: dollars(19_944), qualifiedBusinessIncomeCents: dollars(17_949) }] }), { scenarioClass: 'interaction', tags: ['overtime', 'schedule-c', 'qbi'] }),
  draft('FED-W2-057', 'MFJ with both spouses receiving qualified overtime', input('married_jointly', [
    w2FromLedger('w2-057-primary', [compensation('salary', 75_000), qualifiedOvertime(10_000, 5_000)]),
    w2FromLedger('w2-057-spouse', [compensation('salary', 75_000), qualifiedOvertime(10_000, 5_000)], { recipient: 'spouse' }),
  ]), { scenarioClass: 'interaction', tags: ['overtime', 'mfj', 'two-earner'] }),
  draft('FED-W2-058', 'MFS taxpayer receives qualified overtime but is ineligible for the deduction', input('married_separately', [w2FromLedger('w2-058', [compensation('salary', 80_000), qualifiedOvertime(10_000, 5_000)])]), { scenarioClass: 'invalid_or_ineligible', tags: ['overtime', 'mfs', 'ineligible-deduction'] }),
  draft('FED-W2-059', 'Overtime taxpayer exactly at the Schedule 1-A MAGI phase-out boundary', input('single', [w2FromLedger('w2-059', [compensation('salary', 140_000), qualifiedOvertime(10_000, 5_000)])]), { scenarioClass: 'boundary', boundary: { dimension: 'qualified-overtime-magi-phaseout', relation: 'exact', referenceValue: '$150,000' }, tags: ['overtime', 'phaseout-boundary'] }),
  draft('FED-W2-060', 'Overtime taxpayer above the qualified-overtime deduction phase-out range', input('single', [w2FromLedger('w2-060', [compensation('salary', 275_000), qualifiedOvertime(25_000, 12_500)])]), { scenarioClass: 'maximum', boundary: { dimension: 'qualified-overtime-magi-phaseout', relation: 'above', referenceValue: '$275,000 fully phased out for a $12,500 deduction' }, tags: ['overtime', 'phaseout', 'fully-phased-out'] }),
];

const INCOME_BOUNDARY_DRAFTS = [
  { id: 'W2-BND-INC-000', title: 'Zero-dollar W-2 facts', wages: 0, relation: 'below' as const, label: '$0' },
  { id: 'W2-BND-INC-001', title: 'One-dollar W-2 facts', wages: 1, relation: 'above' as const, label: '$1' },
  { id: 'W2-BND-SS-BELOW', title: 'One dollar below the Social Security wage base', wages: 176_099, relation: 'below' as const, label: '$176,099' },
  { id: 'W2-BND-SS-EXACT', title: 'Exactly at the Social Security wage base', wages: 176_100, relation: 'exact' as const, label: '$176,100' },
  { id: 'W2-BND-SS-ABOVE', title: 'One dollar above the Social Security wage base', wages: 176_101, relation: 'above' as const, label: '$176,101' },
  { id: 'W2-BND-INC-LARGE', title: 'Large W-2 compensation', wages: 1_000_000, relation: 'maximum' as const, label: '$1,000,000' },
].map((entry) => draft(
  entry.id,
  entry.title,
  input('single', [w2(`${entry.id.toLowerCase()}-w2`, entry.wages)]),
  {
    scenarioClass: entry.relation === 'below' ? 'just_below' : entry.relation === 'above' ? 'just_above' : entry.relation === 'maximum' ? 'maximum' : 'boundary',
    boundary: { dimension: entry.id.includes('SS') ? 'social-security-wage-base' : 'income', relation: entry.relation, referenceValue: entry.label },
    tags: ['generated-boundary', 'income'],
  },
));

const ADDITIONAL_MEDICARE_BOUNDARY_DRAFTS: readonly FederalW2ScenarioDraft[] = [
  draft('W2-BND-AM-SINGLE-BELOW', 'Single Additional Medicare threshold minus one dollar', input('single', [w2('w2-bnd-am-single-below', 199_999)]), { scenarioClass: 'just_below', boundary: { dimension: 'additional-medicare-single', relation: 'below', referenceValue: '$200,000' }, tags: ['generated-boundary', 'additional-medicare', 'single'] }),
  draft('W2-BND-AM-SINGLE-EXACT', 'Single Additional Medicare threshold exactly', input('single', [w2('w2-bnd-am-single-exact', 200_000)]), { scenarioClass: 'boundary', boundary: { dimension: 'additional-medicare-single', relation: 'exact', referenceValue: '$200,000' }, tags: ['generated-boundary', 'additional-medicare', 'single'] }),
  draft('W2-BND-AM-SINGLE-ABOVE', 'Single Additional Medicare threshold plus one dollar', input('single', [w2('w2-bnd-am-single-above', 200_001)]), { scenarioClass: 'just_above', boundary: { dimension: 'additional-medicare-single', relation: 'above', referenceValue: '$200,000' }, tags: ['generated-boundary', 'additional-medicare', 'single'] }),
  draft('W2-BND-AM-MFJ-BELOW', 'MFJ Additional Medicare threshold minus one dollar', input('married_jointly', [w2('w2-bnd-am-mfj-primary', 125_000), w2('w2-bnd-am-mfj-spouse', 124_999, { recipient: 'spouse' })]), { scenarioClass: 'just_below', boundary: { dimension: 'additional-medicare-mfj', relation: 'below', referenceValue: '$250,000' }, tags: ['generated-boundary', 'additional-medicare', 'mfj'] }),
  draft('W2-BND-AM-MFJ-EXACT', 'MFJ Additional Medicare threshold exactly', input('married_jointly', [w2('w2-bnd-am-mfj-exact-primary', 125_000), w2('w2-bnd-am-mfj-exact-spouse', 125_000, { recipient: 'spouse' })]), { scenarioClass: 'boundary', boundary: { dimension: 'additional-medicare-mfj', relation: 'exact', referenceValue: '$250,000' }, tags: ['generated-boundary', 'additional-medicare', 'mfj'] }),
  draft('W2-BND-AM-MFJ-ABOVE', 'MFJ Additional Medicare threshold plus one dollar', input('married_jointly', [w2('w2-bnd-am-mfj-above-primary', 125_000), w2('w2-bnd-am-mfj-above-spouse', 125_001, { recipient: 'spouse' })]), { scenarioClass: 'just_above', boundary: { dimension: 'additional-medicare-mfj', relation: 'above', referenceValue: '$250,000' }, tags: ['generated-boundary', 'additional-medicare', 'mfj'] }),
  draft('W2-BND-AM-MFS-BELOW', 'MFS Additional Medicare threshold minus one dollar', input('married_separately', [w2('w2-bnd-am-mfs-below', 124_999)]), { scenarioClass: 'just_below', boundary: { dimension: 'additional-medicare-mfs', relation: 'below', referenceValue: '$125,000' }, tags: ['generated-boundary', 'additional-medicare', 'mfs'] }),
  draft('W2-BND-AM-MFS-EXACT', 'MFS Additional Medicare threshold exactly', input('married_separately', [w2('w2-bnd-am-mfs-exact', 125_000)]), { scenarioClass: 'boundary', boundary: { dimension: 'additional-medicare-mfs', relation: 'exact', referenceValue: '$125,000' }, tags: ['generated-boundary', 'additional-medicare', 'mfs'] }),
  draft('W2-BND-AM-MFS-ABOVE', 'MFS Additional Medicare threshold plus one dollar', input('married_separately', [w2('w2-bnd-am-mfs-above', 125_001)]), { scenarioClass: 'just_above', boundary: { dimension: 'additional-medicare-mfs', relation: 'above', referenceValue: '$125,000' }, tags: ['generated-boundary', 'additional-medicare', 'mfs'] }),
  draft('W2-BND-AM-HOH-BELOW', 'HoH Additional Medicare threshold minus one dollar', input('head_of_household', [w2('w2-bnd-am-hoh-below', 199_999)]), { scenarioClass: 'just_below', boundary: { dimension: 'additional-medicare-hoh', relation: 'below', referenceValue: '$200,000' }, tags: ['generated-boundary', 'additional-medicare', 'head-of-household'] }),
  draft('W2-BND-AM-HOH-EXACT', 'HoH Additional Medicare threshold exactly', input('head_of_household', [w2('w2-bnd-am-hoh-exact', 200_000)]), { scenarioClass: 'boundary', boundary: { dimension: 'additional-medicare-hoh', relation: 'exact', referenceValue: '$200,000' }, tags: ['generated-boundary', 'additional-medicare', 'head-of-household'] }),
  draft('W2-BND-AM-HOH-ABOVE', 'HoH Additional Medicare threshold plus one dollar', input('head_of_household', [w2('w2-bnd-am-hoh-above', 200_001)]), { scenarioClass: 'just_above', boundary: { dimension: 'additional-medicare-hoh', relation: 'above', referenceValue: '$200,000' }, tags: ['generated-boundary', 'additional-medicare', 'head-of-household'] }),
];

const TIP_AND_OVERTIME_BOUNDARY_DRAFTS: readonly FederalW2ScenarioDraft[] = [
  draft('W2-BND-TIP-ZERO', 'Zero qualified tips', input('single', [w2FromLedger('w2-bnd-tip-zero', [compensation('salary', 60_000)])]), { scenarioClass: 'boundary', boundary: { dimension: 'qualified-tip-deduction', relation: 'not_applicable', referenceValue: '$0' }, tags: ['generated-boundary', 'qualified-tips', 'zero'] }),
  draft('W2-BND-TIP-ONE', 'One dollar of qualified tips', input('single', [w2FromLedger('w2-bnd-tip-one', [compensation('salary', 60_000), qualifiedTip(1)])]), { scenarioClass: 'boundary', boundary: { dimension: 'qualified-tip-deduction', relation: 'above', referenceValue: '$1' }, tags: ['generated-boundary', 'qualified-tips', 'minimum'] }),
  draft('W2-BND-TIP-CAP', 'Qualified tips at the $25,000 deduction cap', input('single', [w2FromLedger('w2-bnd-tip-cap', [compensation('salary', 125_000), qualifiedTip(25_000)])]), { scenarioClass: 'maximum', boundary: { dimension: 'qualified-tip-deduction', relation: 'maximum', referenceValue: '$25,000' }, tags: ['generated-boundary', 'qualified-tips', 'deduction-cap'] }),
  draft('W2-BND-TIP-PHASEOUT-EXACT', 'Qualified tips at the $150,000 MAGI phase-out boundary', input('single', [w2FromLedger('w2-bnd-tip-phaseout-exact', [compensation('salary', 140_000), qualifiedTip(10_000)])]), { scenarioClass: 'boundary', boundary: { dimension: 'qualified-tip-magi-phaseout', relation: 'exact', referenceValue: '$150,000' }, tags: ['generated-boundary', 'qualified-tips', 'phaseout'] }),
  draft('W2-BND-TIP-PHASEOUT-ABOVE', 'Qualified tips above a complete $1,000 phase-out increment', input('single', [w2FromLedger('w2-bnd-tip-phaseout-above', [compensation('salary', 151_000), qualifiedTip(100)])]), { scenarioClass: 'just_above', boundary: { dimension: 'qualified-tip-magi-phaseout', relation: 'above', referenceValue: '$151,000 MAGI for $100 deduction' }, tags: ['generated-boundary', 'qualified-tips', 'phaseout'] }),
  draft('W2-BND-TIP-MIXED', 'Mixed qualified and ineligible tips at the minimum qualifying amount', input('single', [w2FromLedger('w2-bnd-tip-mixed', [compensation('salary', 60_000), qualifiedTip(1), ordinaryTip(1)])]), { scenarioClass: 'interaction', tags: ['generated-boundary', 'qualified-tips', 'mixed'] }),
  draft('W2-BND-OT-ZERO', 'Zero qualified overtime premium', input('single', [w2FromLedger('w2-bnd-ot-zero', [compensation('salary', 60_000)])]), { scenarioClass: 'boundary', boundary: { dimension: 'qualified-overtime-deduction', relation: 'not_applicable', referenceValue: '$0' }, tags: ['generated-boundary', 'qualified-overtime', 'zero'] }),
  draft('W2-BND-OT-ORDINARY', 'Ordinary overtime only', input('single', [w2FromLedger('w2-bnd-ot-ordinary', [compensation('salary', 60_000), ordinaryOvertime(1)])]), { scenarioClass: 'invalid_or_ineligible', tags: ['generated-boundary', 'ordinary-overtime', 'ineligible'] }),
  draft('W2-BND-OT-MINIMUM', 'One dollar of qualifying overtime premium', input('single', [w2FromLedger('w2-bnd-ot-minimum', [compensation('salary', 60_000), qualifiedOvertime(2, 1)])]), { scenarioClass: 'boundary', boundary: { dimension: 'qualified-overtime-deduction', relation: 'above', referenceValue: '$1' }, tags: ['generated-boundary', 'qualified-overtime', 'minimum'] }),
  draft('W2-BND-OT-CAP', 'Qualified overtime premium at the $12,500 individual deduction cap', input('single', [w2FromLedger('w2-bnd-ot-cap', [compensation('salary', 100_000), qualifiedOvertime(25_000, 12_500)])]), { scenarioClass: 'maximum', boundary: { dimension: 'qualified-overtime-deduction', relation: 'maximum', referenceValue: '$12,500' }, tags: ['generated-boundary', 'qualified-overtime', 'deduction-cap'] }),
  draft('W2-BND-OT-PARTIAL', 'Qualified overtime with only a partial premium eligible', input('single', [w2FromLedger('w2-bnd-ot-partial', [compensation('salary', 60_000), qualifiedOvertime(10_000, 1_000)])]), { scenarioClass: 'interaction', tags: ['generated-boundary', 'qualified-overtime', 'partial'] }),
  draft('W2-BND-OT-PHASEOUT-EXACT', 'Qualified overtime exactly at the $150,000 phase-out boundary', input('single', [w2FromLedger('w2-bnd-ot-phaseout-exact', [compensation('salary', 140_000), qualifiedOvertime(10_000, 5_000)])]), { scenarioClass: 'boundary', boundary: { dimension: 'qualified-overtime-magi-phaseout', relation: 'exact', referenceValue: '$150,000' }, tags: ['generated-boundary', 'qualified-overtime', 'phaseout'] }),
  draft('W2-BND-OT-PHASEOUT-ABOVE', 'Qualified overtime fully phased out above the individual range', input('single', [w2FromLedger('w2-bnd-ot-phaseout-above', [compensation('salary', 275_000), qualifiedOvertime(25_000, 12_500)])]), { scenarioClass: 'maximum', boundary: { dimension: 'qualified-overtime-magi-phaseout', relation: 'above', referenceValue: '$275,000' }, tags: ['generated-boundary', 'qualified-overtime', 'phaseout'] }),
];

const BENEFIT_BOUNDARY_DRAFTS: readonly FederalW2ScenarioDraft[] = [
  draft('W2-BND-BEN-FRINGE', 'Taxable fringe benefit is classified into all applicable W-2 wages', input('single', [w2FromLedger('w2-bnd-ben-fringe', [compensation('salary', 60_000), compensation('taxable_fringe_benefit', 1_000)])]), { scenarioClass: 'interaction', tags: ['generated-boundary', 'taxable-fringe-benefit'] }),
  draft('W2-BND-BEN-GTL', 'Taxable group-term life insurance is classified into all applicable W-2 wages', input('single', [w2FromLedger('w2-bnd-ben-gtl', [compensation('salary', 60_000), compensation('taxable_group_term_life', 1_000)])]), { scenarioClass: 'interaction', tags: ['generated-boundary', 'group-term-life'] }),
  draft('W2-BND-BEN-STOCK', 'Reported stock compensation is classified into all applicable W-2 wages', input('single', [w2FromLedger('w2-bnd-ben-stock', [compensation('salary', 60_000), compensation('w2_reported_stock_compensation', 10_000)])]), { scenarioClass: 'interaction', tags: ['generated-boundary', 'stock-compensation'] }),
  draft('W2-BND-BEN-SEVERANCE', 'Severance is classified into all applicable W-2 wages', input('single', [w2FromLedger('w2-bnd-ben-severance', [compensation('salary', 60_000), compensation('severance', 10_000)])]), { scenarioClass: 'interaction', tags: ['generated-boundary', 'severance'] }),
  draft('W2-BND-BEN-EXCLUSIONS', '401(k), HSA, employer retirement, dependent-care exclusion, health coverage, and dependent-care excess reconcile to distinct W-2 boxes', input('single', [w2FromLedger('w2-bnd-ben-exclusions', [
    compensation('salary', 100_000),
    compensation('traditional_401k_deferral', 10_000),
    compensation('eligible_hsa_cafeteria_contribution', 3_000),
    compensation('employer_retirement_contribution', 5_000),
    compensation('dependent_care_excluded_benefit', 5_000),
    compensation('employer_health_insurance', 10_000),
    compensation('dependent_care_taxable_excess', 2_000),
  ])]), { scenarioClass: 'interaction', tags: ['generated-boundary', 'benefits', '401k', 'hsa', 'dependent-care', 'health-insurance'] }),
];

const CROSS_ENGINE_SCENARIO_DRAFTS: readonly FederalW2ScenarioDraft[] = [
  draft('W2-X-001', 'W-2 plus Schedule C, Schedule SE, and Form 8995 QBI deduction', input('single', [w2('w2-x-001', 100_000)], { scheduleCBusinesses: [{ id: 'x-001-business', recipient: 'primary', netProfitCents: dollars(20_000), qualifiedBusinessIncomeCents: dollars(17_000) }] }), { layer: 'cross_engine', scenarioClass: 'interaction', tags: ['cross-engine', 'schedule-c', 'schedule-se', 'qbi'] }),
  draft('W2-X-002', 'W-2 plus capital gains and NIIT', input('single', [w2('w2-x-002', 220_000)], { longTermCapitalGainCents: dollars(50_000), netInvestmentIncomeCents: dollars(50_000), preferentialIncomeWorksheetFacts: simplePositiveScheduleD(0, 50_000) }), { layer: 'cross_engine', scenarioClass: 'interaction', tags: ['cross-engine', 'capital-gains', 'niit'] }),
  draft('W2-X-003', 'W-2 plus itemized deductions and the SALT limitation', input('single', [w2('w2-x-003', 550_000)], { itemizedDeductions: { stateAndLocalTaxPaidCents: dollars(50_000) } }), { layer: 'cross_engine', scenarioClass: 'interaction', tags: ['cross-engine', 'schedule-a', 'salt'] }),
  draft('W2-X-004', 'W-2 plus qualified tips, qualified overtime, and enhanced senior deduction', input('single', [w2FromLedger('w2-x-004', [compensation('salary', 100_000), qualifiedTip(10_000), qualifiedOvertime(10_000, 5_000)])], { primaryAge65OrOlder: true }), { layer: 'cross_engine', scenarioClass: 'interaction', tags: ['cross-engine', 'qualified-tips', 'qualified-overtime', 'senior-deduction'] }),
  draft('W2-X-005', 'W-2 ledger with HSA, retirement, dependent care, and health insurance treatments', input('single', [w2FromLedger('w2-x-005', [
    compensation('salary', 100_000),
    compensation('traditional_401k_deferral', 10_000),
    compensation('eligible_hsa_cafeteria_contribution', 3_000),
    compensation('employer_retirement_contribution', 5_000),
    compensation('dependent_care_excluded_benefit', 5_000),
    compensation('employer_health_insurance', 10_000),
    compensation('dependent_care_taxable_excess', 2_000),
  ])]), { layer: 'cross_engine', scenarioClass: 'interaction', tags: ['cross-engine', 'hsa', 'retirement', 'dependent-care', 'health-insurance'] }),
  draft('W2-X-006', 'Two W-2s with Social Security wage-base interaction and Additional Medicare Tax', input('single', [w2('w2-x-006-a', 150_000), w2('w2-x-006-b', 100_000)]), { layer: 'cross_engine', scenarioClass: 'interaction', tags: ['cross-engine', 'multiple-employer', 'social-security-wage-base', 'additional-medicare'] }),
  draft('W2-X-007', 'MFJ, two spouses, multiple W-2s, capital gains, and NIIT', input('married_jointly', [
    w2('w2-x-007-primary-a', 150_000),
    w2('w2-x-007-primary-b', 100_000),
    w2('w2-x-007-spouse', 100_000, { recipient: 'spouse' }),
  ], { longTermCapitalGainCents: dollars(50_000), netInvestmentIncomeCents: dollars(50_000), preferentialIncomeWorksheetFacts: simplePositiveScheduleD(0, 50_000) }), { layer: 'cross_engine', scenarioClass: 'interaction', tags: ['cross-engine', 'mfj', 'multiple-employer', 'capital-gains', 'niit'] }),
  draft('W2-X-008', 'W-2 plus Schedule C, EITC maximum band, and nonrefundable CTC', input('single', [w2('w2-x-008', 15_000)], {
    scheduleCBusinesses: [{ id: 'x-008-business', recipient: 'primary', netProfitCents: dollars(4_000), qualifiedBusinessIncomeCents: dollars(3_700) }],
    creditFacts: {
      ctcEligibilityVerified: true,
      qualifyingChildrenForCtc: 1,
      eitcEligibilityVerified: true,
      qualifyingChildrenForEitc: 1,
      earnedIncomeForEitcCents: dollars(12_730),
      investmentIncomeForEitcCents: 0,
    },
  }), { layer: 'cross_engine', scenarioClass: 'interaction', tags: ['cross-engine', 'schedule-c', 'eitc', 'ctc', 'qbi'] }),
];

/** 60 supplied base scenarios, generated boundary variants, and eight integration cases. */
export const FEDERAL_W2_PHASE2_SCENARIO_DRAFTS: readonly FederalW2ScenarioDraft[] = deepFreeze([
  ...BASE_SCENARIO_DRAFTS,
  ...INCOME_BOUNDARY_DRAFTS,
  ...ADDITIONAL_MEDICARE_BOUNDARY_DRAFTS,
  ...TIP_AND_OVERTIME_BOUNDARY_DRAFTS,
  ...BENEFIT_BOUNDARY_DRAFTS,
  ...CROSS_ENGINE_SCENARIO_DRAFTS,
]);

export const FEDERAL_W2_PHASE2_BASE_SCENARIO_COUNT = BASE_SCENARIO_DRAFTS.length;
export const FEDERAL_W2_PHASE2_BOUNDARY_SCENARIO_COUNT =
  INCOME_BOUNDARY_DRAFTS.length
  + ADDITIONAL_MEDICARE_BOUNDARY_DRAFTS.length
  + TIP_AND_OVERTIME_BOUNDARY_DRAFTS.length
  + BENEFIT_BOUNDARY_DRAFTS.length;
export const FEDERAL_W2_PHASE2_CROSS_ENGINE_SCENARIO_COUNT = CROSS_ENGINE_SCENARIO_DRAFTS.length;
