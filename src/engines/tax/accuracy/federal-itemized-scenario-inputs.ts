import { deepFreeze } from './integrity';
import type { FederalItemizedAccuracyInput } from './federal-itemized-accuracy';
import type { FederalAdjustmentsFilingStatus } from './federal-adjustments-accuracy';
import type {
  TaxScenarioBoundaryMetadata,
  TaxScenarioClass,
  TaxScenarioLayer,
} from './types';

export interface FederalItemizedScenarioDraft {
  readonly id: string;
  readonly title: string;
  readonly layer: TaxScenarioLayer;
  readonly scenarioClass: TaxScenarioClass;
  readonly tags: readonly string[];
  readonly boundary?: TaxScenarioBoundaryMetadata;
  readonly input: FederalItemizedAccuracyInput;
}

function baseInput(
  filingStatus: FederalAdjustmentsFilingStatus = 'single',
  overrides: Partial<FederalItemizedAccuracyInput> = {},
): FederalItemizedAccuracyInput {
  // Fixtures state the eligibility fact explicitly through this builder rather
  // than relying on the engine's research fallback. Real persisted inputs must
  // supply the same fact from the taxpayer/household eligibility workflow.
  const medicalExpenses = overrides.medicalExpenses?.map((expense) => ({
    ...expense,
    recipientEligibilityVerified: expense.recipientEligibilityVerified ?? true,
    paymentAndReimbursementTimingVerified: expense.paymentAndReimbursementTimingVerified ?? true,
    amountAlreadyDeductedOrExcludedCents: expense.amountAlreadyDeductedOrExcludedCents ?? 0,
  }));
  const saltFacts = overrides.saltFacts && {
    usingSalesTaxElection: false,
    stateAndLocalSalesTaxCents: 0,
    itemizedEligibilityVerified: true,
    ...overrides.saltFacts,
  };
  const casualtyLosses = overrides.casualtyLosses?.map((loss) => ({
    ...loss,
    isQualifiedDisaster: loss.isQualifiedDisaster ?? false,
    lossComputationVerified: loss.lossComputationVerified ?? true,
    reimbursementRecoveryFactsVerified: loss.reimbursementRecoveryFactsVerified ?? true,
  }));
  const charitableContributions = overrides.charitableContributions?.map((contribution) => ({
    ...contribution,
    recipientEligibilityVerified: contribution.recipientEligibilityVerified ?? true,
    contributionTimingVerified: contribution.contributionTimingVerified ?? true,
    ...(contribution.contributionType === 'cash'
      ? {}
      : { nonCashValuationAndConditionVerified: contribution.nonCashValuationAndConditionVerified ?? true }),
  }));
  const investmentInterest = overrides.investmentInterest && {
    ...overrides.investmentInterest,
    form4952ComputationVerified: overrides.investmentInterest.form4952ComputationVerified ?? true,
  };
  return {
    taxYear: 2025,
    filingStatus,
    primaryHasValidEmploymentSsn: true,
    spouseHasValidEmploymentSsn: filingStatus === 'married_jointly' || filingStatus === 'married_separately',
    standardDeductionEligibilityVerified: true,
    canBeClaimedAsDependent: false,
    ...overrides,
    ...(medicalExpenses ? { medicalExpenses } : {}),
    ...(saltFacts ? { saltFacts } : {}),
    ...(casualtyLosses ? { casualtyLosses } : {}),
    ...(charitableContributions ? { charitableContributions } : {}),
    ...(investmentInterest ? { investmentInterest } : {}),
  };
}

function baseW2(recipient: 'primary' | 'spouse', wagesCents: number, withholdingCents: number) {
  return {
    id: `w2-${recipient}`,
    employerId: `emp-${recipient}`,
    recipient,
    box1FederalTaxableWagesCents: wagesCents,
    box2FederalIncomeTaxWithheldCents: withholdingCents,
    box3SocialSecurityWagesCents: wagesCents,
    box4SocialSecurityTaxWithheldCents: Math.round(wagesCents * 0.062),
    box5MedicareWagesCents: wagesCents,
    box6MedicareTaxWithheldCents: Math.round(wagesCents * 0.0145),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 80 BASE SCENARIOS (FED-ITEM-001 through FED-ITEM-080)
// ─────────────────────────────────────────────────────────────────────────────

export const FEDERAL_ITEMIZED_PHASE5_BASE_SCENARIOS: readonly FederalItemizedScenarioDraft[] = [
  // ─── Group A — Standard vs. itemized decision (FED-ITEM-001 to FED-ITEM-010) ───
  {
    id: 'FED-ITEM-001',
    title: 'Standard deduction clearly exceeds itemized deductions (Single: standard $15,750 vs $6,000 itemized)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-a', 'standard-exceeds-itemized'],
    boundary: { dimension: 'itemized total', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)], // AGI = $60,000
      saltFacts: { stateIncomeTaxCents: 300_000, localIncomeTaxCents: 0, realPropertyTaxCents: 300_000, personalPropertyTaxCents: 0 }, // $6,000
    }),
  },
  {
    id: 'FED-ITEM-002',
    title: 'Itemized deductions clearly exceed standard deduction (Single: $20,000 itemized vs standard $15,750)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-a', 'itemized-exceeds-standard'],
    boundary: { dimension: 'itemized total', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)], // AGI = $80,000
      saltFacts: { stateIncomeTaxCents: 800_000, localIncomeTaxCents: 0, realPropertyTaxCents: 200_000, personalPropertyTaxCents: 0 }, // $10,000 (below the 2025 ceiling)
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 40_000_000, annualInterestPaidCents: 1_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $10,000
      // Total itemized = $20,000 > $15,750
    }),
  },
  {
    id: 'FED-ITEM-003',
    title: 'Standard deduction exactly equals itemized deductions (Single: itemized = $15,750; standard = $15,750)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-a', 'itemized-equals-standard'],
    boundary: { dimension: 'itemized total', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 800_000, localIncomeTaxCents: 0, realPropertyTaxCents: 200_000, personalPropertyTaxCents: 0 }, // $10,000
      charitableContributions: [{ id: 'char-1', amountCents: 575_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }], // $5,750
      // Total = $15,750
    }),
  },
  {
    id: 'FED-ITEM-004',
    title: 'Itemized deductions are $1 below standard deduction (Single: itemized = $15,749.99 vs $15,750 standard)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-a', 'itemized-just-below-standard'],
    boundary: { dimension: 'itemized total', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 800_000, localIncomeTaxCents: 0, realPropertyTaxCents: 200_000, personalPropertyTaxCents: 0 }, // $10,000
      charitableContributions: [{ id: 'char-1', amountCents: 574_900, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }], // $5,749
    }),
  },
  {
    id: 'FED-ITEM-005',
    title: 'Itemized deductions are $1 above standard deduction (Single: itemized = $15,751 vs $15,750 standard)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-a', 'itemized-just-above-standard'],
    boundary: { dimension: 'itemized total', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 800_000, localIncomeTaxCents: 0, realPropertyTaxCents: 200_000, personalPropertyTaxCents: 0 }, // $10,000
      charitableContributions: [{ id: 'char-1', amountCents: 575_100, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }], // $5,751
    }),
  },
  {
    id: 'FED-ITEM-006',
    title: 'Single taxpayer with no itemized deductions (defaults to standard deduction $15,750)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-a', 'single-no-itemized'],
    boundary: { dimension: 'itemized total', relation: 'not_applicable' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 5_000_000, 500_000)],
    }),
  },
  {
    id: 'FED-ITEM-007',
    title: 'MFJ taxpayer with no itemized deductions (defaults to standard deduction $31,500)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-a', 'mfj-no-itemized'],
    boundary: { dimension: 'itemized total', relation: 'not_applicable' },
    input: baseInput('married_jointly', {
      w2Records: [baseW2('primary', 6_000_000, 600_000), baseW2('spouse', 4_000_000, 400_000)],
    }),
  },
  {
    id: 'FED-ITEM-008',
    title: 'HoH taxpayer with no itemized deductions (defaults to standard deduction $23,625)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-a', 'hoh-no-itemized'],
    boundary: { dimension: 'itemized total', relation: 'not_applicable' },
    input: baseInput('head_of_household', {
      w2Records: [baseW2('primary', 5_500_000, 550_000)],
    }),
  },
  {
    id: 'FED-ITEM-009',
    title: 'MFS taxpayer with no itemized deductions and a spouse who does not itemize (standard deduction $15,750)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-a', 'mfs-no-itemized'],
    boundary: { dimension: 'itemized total', relation: 'not_applicable' },
    input: baseInput('married_separately', {
      spouseItemizes: false,
      w2Records: [baseW2('primary', 4_500_000, 450_000)],
    }),
  },
  {
    id: 'FED-ITEM-010',
    title: 'Taxpayer eligible for additional standard deduction because of age/blindness (Single 65+ blind: $15,750 + $4,000 = $19,750)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-a', 'additional-standard-age-blind'],
    boundary: { dimension: 'standard deduction', relation: 'above' },
    input: baseInput('single', {
      primaryAge65OrOlder: true,
      primaryIsBlind: true,
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      saltFacts: { stateIncomeTaxCents: 500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 200_000, personalPropertyTaxCents: 0 }, // $7,000 itemized < $19,750
    }),
  },

  // ─── Group B — Medical and dental expenses (FED-ITEM-011 to FED-ITEM-025) ─────
  {
    id: 'FED-ITEM-011',
    title: 'Medical expenses below the applicable 7.5% AGI floor (AGI $100k, medical $7,000 < floor $7,500 -> $0 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-below-floor', 'mandatory-regression'],
    boundary: { dimension: 'medical expense', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)], // AGI = $100,000, floor = $7,500
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 700_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-012',
    title: 'Medical expenses exactly at the 7.5% AGI floor (AGI $100k, medical $7,500 == floor $7,500 -> $0 deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-b', 'medical-exact-floor', 'mandatory-regression'],
    boundary: { dimension: 'medical expense', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)], // floor = $7,500
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 750_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-013',
    title: 'Medical expenses $1 above the 7.5% AGI floor (AGI $100k, medical $7,501 -> $1 deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-b', 'medical-just-above-floor', 'mandatory-regression'],
    boundary: { dimension: 'medical expense', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 750_100, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-014',
    title: 'Large medical expenses substantially above floor (AGI $100k, medical $25,000 -> $17,500 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-substantially-above-floor'],
    boundary: { dimension: 'medical expense', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 2_500_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-015',
    title: 'Medical expenses with low AGI (AGI $20,000, floor $1,500, medical $6,000 -> $4,500 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-low-agi'],
    boundary: { dimension: 'agi', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 2_000_000, 100_000)],
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 600_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-016',
    title: 'Medical expenses with high AGI (AGI $400,000, floor $30,000, medical $35,000 -> $5,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-high-agi'],
    boundary: { dimension: 'agi', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 40_000_000, 10_000_000)],
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 3_500_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-017',
    title: 'Taxpayer pays qualifying medical expenses for self ($12,000 expenses on $80k AGI -> $6,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-self'],
    boundary: { dimension: 'medical expense', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 1_200_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-018',
    title: 'Taxpayer pays qualifying medical expenses for spouse (MFJ, AGI $120k, floor $9,000, spouse medical $15,000 -> $6,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-spouse'],
    boundary: { dimension: 'medical expense', relation: 'normal' },
    input: baseInput('married_jointly', {
      w2Records: [baseW2('primary', 8_000_000, 800_000), baseW2('spouse', 4_000_000, 400_000)],
      medicalExpenses: [{ id: 'med-spouse', qualifiedExpensesCents: 1_500_000, reimbursementsCents: 0, recipient: 'spouse', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-019',
    title: 'Taxpayer pays qualifying medical expenses for qualifying dependent (Single, AGI $60k, floor $4,500, dependent medical $10,000 -> $5,500 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-dependent'],
    boundary: { dimension: 'medical expense', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      medicalExpenses: [{ id: 'med-dep', qualifiedExpensesCents: 1_000_000, reimbursementsCents: 0, recipient: 'dependent', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-020',
    title: 'Non-qualified personal expense entered as medical (gym membership / elective cosmetic: $0 deductible)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['group-b', 'medical-non-qualifying'],
    boundary: { dimension: 'medical expense', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      medicalExpenses: [{ id: 'med-gym', qualifiedExpensesCents: 1_000_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: false }],
    }),
  },
  {
    id: 'FED-ITEM-021',
    title: 'Insurance premiums included in medical expenses (qualified out-of-pocket health insurance premiums $8,000 + dental $2,000 on $80k AGI -> $4,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-insurance-premiums'],
    boundary: { dimension: 'medical expense', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      medicalExpenses: [
        { id: 'med-prem', qualifiedExpensesCents: 800_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true },
        { id: 'med-dental', qualifiedExpensesCents: 200_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true },
      ],
    }),
  },
  {
    id: 'FED-ITEM-022',
    title: 'Reimbursed medical expense (Gross $10,000 fully reimbursed $10,000 by insurance -> Net $0 -> $0 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-fully-reimbursed'],
    boundary: { dimension: 'reimbursement', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      medicalExpenses: [{ id: 'med-reimb', qualifiedExpensesCents: 1_000_000, reimbursementsCents: 1_000_000, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-023',
    title: 'Partially reimbursed medical expense (Gross $15,000, reimbursed $5,000 -> Net $10,000 on $80k AGI (floor $6k) -> $4,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-partially-reimbursed'],
    boundary: { dimension: 'reimbursement', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      medicalExpenses: [{ id: 'med-part-reimb', qualifiedExpensesCents: 1_500_000, reimbursementsCents: 500_000, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-024',
    title: 'Medical expense paid in one year and unreimbursed in that year (Full $12,000 paid in 2025 on $80k AGI -> $6,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-year-timing'],
    boundary: { dimension: 'medical expense', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      medicalExpenses: [{ id: 'med-timing', qualifiedExpensesCents: 1_200_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'FED-ITEM-025',
    title: 'Medical expenses + other itemized deductions (Medical deductible $8,000 + SALT $10,000 + Mortgage $6,000 = $24,000 itemized > standard $15,750)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['group-b', 'medical-combined'],
    boundary: { dimension: 'itemized total', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)], // AGI $80k, floor $6k
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 1_400_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }], // $8k deductible
      saltFacts: { stateIncomeTaxCents: 800_000, localIncomeTaxCents: 0, realPropertyTaxCents: 200_000, personalPropertyTaxCents: 0 }, // $10k
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 30_000_000, annualInterestPaidCents: 600_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $6k
    }),
  },

  // ─── Group C — SALT (FED-ITEM-026 to FED-ITEM-040) ───────────────────────────
  {
    id: 'FED-ITEM-026',
    title: '2025 state income tax deduction below the $40,000 SALT ceiling ($6,000 fully deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-c', 'salt-below-cap', 'mandatory-regression'],
    boundary: { dimension: 'salt', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 600_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-027',
    title: '2025 state income tax exactly at the $40,000 SALT ceiling ($40,000 fully deductible before MAGI phaseout)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-c', 'salt-exact-2025-ceiling', 'mandatory-regression'],
    boundary: { dimension: 'salt', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      saltFacts: { stateIncomeTaxCents: 4_000_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 10_000_000 },
    }),
  },
  {
    id: 'FED-ITEM-028',
    title: '2025 state income tax above the $40,000 SALT ceiling ($45,000 is limited to $40,000 before MAGI phaseout)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-c', 'salt-above-cap', 'mandatory-regression'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 15_000_000, 1_500_000)],
      saltFacts: { stateIncomeTaxCents: 4_500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 15_000_000 },
    }),
  },
  {
    id: 'FED-ITEM-029',
    title: 'Local income tax included ($5,000 state + $2,000 city/local income tax = $7,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-c', 'salt-local-tax'],
    boundary: { dimension: 'salt', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 500_000, localIncomeTaxCents: 200_000, realPropertyTaxCents: 0, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-030',
    title: 'Real property taxes included ($4,000 state tax + $4,000 real property tax = $8,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-c', 'salt-property-tax'],
    boundary: { dimension: 'salt', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 400_000, localIncomeTaxCents: 0, realPropertyTaxCents: 400_000, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-031',
    title: 'Personal property taxes qualifying for deduction ($3,000 state + $3,000 real property + $1,000 vehicle ad valorem tax = $7,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-c', 'salt-personal-property'],
    boundary: { dimension: 'salt', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 300_000, localIncomeTaxCents: 0, realPropertyTaxCents: 300_000, personalPropertyTaxCents: 100_000 },
    }),
  },
  {
    id: 'FED-ITEM-032',
    title: 'Combination of state income tax + property tax ($5,000 state + $4,000 property = $9,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-c', 'salt-combination'],
    boundary: { dimension: 'salt', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 400_000, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-033',
    title: '2025 state and property taxes jointly exceed the $40,000 SALT ceiling ($35,000 + $10,000 is limited to $40,000)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-c', 'salt-combination-exceeding'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 20_000_000, 2_000_000)],
      saltFacts: { stateIncomeTaxCents: 3_500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 1_000_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 20_000_000 },
    }),
  },
  {
    id: 'FED-ITEM-034',
    title: '2025 MFS taxpayer at the $20,000 SALT ceiling ($25,000 candidate is limited to $20,000 before MAGI phaseout)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-c', 'salt-mfs-cap'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('married_separately', {
      spouseItemizes: false,
      w2Records: [baseW2('primary', 25_000_000, 3_000_000)],
      saltFacts: { stateIncomeTaxCents: 1_500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 1_000_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 25_000_000 },
    }),
  },
  {
    id: 'FED-ITEM-035',
    title: '2025 MFJ taxpayer at the $40,000 SALT ceiling ($50,000 candidate is limited to $40,000 before MAGI phaseout)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-c', 'salt-mfj-cap'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('married_jointly', {
      w2Records: [baseW2('primary', 30_000_000, 5_000_000), baseW2('spouse', 20_000_000, 3_000_000)],
      saltFacts: { stateIncomeTaxCents: 3_000_000, localIncomeTaxCents: 0, realPropertyTaxCents: 2_000_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 50_000_000 },
    }),
  },
  {
    id: 'FED-ITEM-036',
    title: 'Taxpayer with no deductible SALT ($0 SALT entered -> $0 deductible SALT)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-c', 'salt-zero'],
    boundary: { dimension: 'salt', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 5_000_000, 500_000)],
      saltFacts: { stateIncomeTaxCents: 0, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-037',
    title: 'Taxpayer with state income tax but no property tax ($7,500 state tax -> $7,500 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-c', 'salt-income-only'],
    boundary: { dimension: 'salt', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 750_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-038',
    title: 'Taxpayer with property tax but no state income tax (TX/FL resident: $8,500 property tax -> $8,500 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-c', 'salt-property-only'],
    boundary: { dimension: 'salt', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 0, localIncomeTaxCents: 0, realPropertyTaxCents: 850_000, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-039',
    title: '2025 taxpayer above the $500,000 SALT MAGI threshold ($55,000 candidate receives the $25,000 phaseout cap)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-c', 'salt-high-income'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 55_000_000, 17_000_000)],
      saltFacts: { stateIncomeTaxCents: 4_500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 1_000_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 55_000_000 },
    }),
  },
  {
    id: 'FED-ITEM-040',
    title: '2025 SALT candidate crosses the $40,000 annual ceiling by $1 ($40,001 is limited to $40,000)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-c', 'salt-one-dollar-above-2025-ceiling'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      saltFacts: { stateIncomeTaxCents: 4_000_100, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 10_000_000 },
    }),
  },

  // ─── Group D — Mortgage interest (FED-ITEM-041 to FED-ITEM-050) ─────────────
  {
    id: 'FED-ITEM-041',
    title: 'Qualifying mortgage debt below applicable limitation (Debt $500k < $750k cap; $20,000 interest fully deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-d', 'mortgage-below-cap', 'mandatory-regression'],
    boundary: { dimension: 'mortgage debt', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 50_000_000, annualInterestPaidCents: 2_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }],
    }),
  },
  {
    id: 'FED-ITEM-042',
    title: 'Mortgage debt exactly at applicable limitation (Debt $750k == $750k cap; $30,000 interest fully deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-d', 'mortgage-exact-cap', 'mandatory-regression'],
    boundary: { dimension: 'mortgage debt', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 12_000_000, 1_200_000)],
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 75_000_000, annualInterestPaidCents: 3_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }],
    }),
  },
  {
    id: 'FED-ITEM-043',
    title: 'Mortgage debt above applicable limitation (Debt $1,000,000 > $750k cap; $60,000 interest allocated at 75% -> $45,000 deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-d', 'mortgage-above-cap', 'mandatory-regression'],
    boundary: { dimension: 'mortgage debt', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 20_000_000, 3_000_000)],
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 100_000_000, annualInterestPaidCents: 6_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }],
    }),
  },
  {
    id: 'FED-ITEM-044',
    title: 'Mortgage interest on qualifying acquisition debt (Primary residence, debt $400k, interest $16,000 fully deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-d', 'mortgage-acquisition-qualifying'],
    boundary: { dimension: 'mortgage interest', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      mortgageInterest: [{ id: 'mort-main', debtOutstandingAverageCents: 40_000_000, annualInterestPaidCents: 1_600_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }],
    }),
  },
  {
    id: 'FED-ITEM-045',
    title: 'Mortgage interest on non-qualifying debt (Home-equity loan used for personal expenses/vacation: $0 deductible under TCJA)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['group-d', 'mortgage-non-qualifying-heloc'],
    boundary: { dimension: 'mortgage interest', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      mortgageInterest: [{ id: 'mort-heloc', debtOutstandingAverageCents: 10_000_000, annualInterestPaidCents: 800_000, debtClassification: 'home_equity_non_qualifying', isQualifiedHome: true }],
    }),
  },
  {
    id: 'FED-ITEM-046',
    title: 'Multiple qualifying mortgages (Primary $400k + Second home $200k = $600k combined < $750k cap -> all $25,000 interest deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-d', 'mortgage-multiple-qualifying'],
    boundary: { dimension: 'mortgage debt', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 12_000_000, 1_200_000)],
      mortgageInterest: [
        { id: 'mort-main', debtOutstandingAverageCents: 40_000_000, annualInterestPaidCents: 1_600_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true },
        { id: 'mort-second', debtOutstandingAverageCents: 20_000_000, annualInterestPaidCents: 900_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true },
      ],
    }),
  },
  {
    id: 'FED-ITEM-047',
    title: 'Mortgage refinancing without original-principal and qualified-proceeds worksheet facts is excluded',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-d', 'mortgage-refinancing-unresolved'],
    boundary: { dimension: 'mortgage debt', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 15_000_000, 2_000_000)],
      mortgageInterest: [{ id: 'mort-refi', debtOutstandingAverageCents: 80_000_000, annualInterestPaidCents: 3_200_000, debtClassification: 'refinance_requires_worksheet', isQualifiedHome: true }],
    }),
  },
  {
    id: 'FED-ITEM-048',
    title: 'Home acquisition debt + home-equity-related debt (Acquisition $500k deductible interest $20k + HELOC $100k non-qualifying interest $8k disallowed -> $20,000 total)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-d', 'mortgage-acquisition-plus-heloc'],
    boundary: { dimension: 'mortgage interest', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      mortgageInterest: [
        { id: 'mort-acq', debtOutstandingAverageCents: 50_000_000, annualInterestPaidCents: 2_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true },
        { id: 'mort-heloc', debtOutstandingAverageCents: 10_000_000, annualInterestPaidCents: 800_000, debtClassification: 'home_equity_non_qualifying', isQualifiedHome: true },
      ],
    }),
  },
  {
    id: 'FED-ITEM-049',
    title: 'Mortgage interest with itemized deductions below standard deduction ($8,000 mortgage interest + $3,000 SALT = $11,000 < standard $15,750)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-d', 'mortgage-below-standard'],
    boundary: { dimension: 'itemized total', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      saltFacts: { stateIncomeTaxCents: 300_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0 },
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 20_000_000, annualInterestPaidCents: 800_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }],
    }),
  },
  {
    id: 'FED-ITEM-050',
    title: 'Mortgage interest makes itemizing preferable ($18,000 mortgage interest + $8,000 SALT = $26,000 > standard $15,750 -> itemized selected)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-d', 'mortgage-preferable'],
    boundary: { dimension: 'itemized total', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      saltFacts: { stateIncomeTaxCents: 800_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0 },
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 45_000_000, annualInterestPaidCents: 1_800_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }],
    }),
  },

  // ─── Group E — Charitable contributions (FED-ITEM-051 to FED-ITEM-060) ───────
  {
    id: 'FED-ITEM-051',
    title: 'Cash charitable contribution below applicable limitation (AGI $100k, 60% cap is $60k; $10,000 cash contribution fully deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-e', 'charity-below-cap', 'mandatory-regression'],
    boundary: { dimension: 'charitable contribution', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      charitableContributions: [{ id: 'char-1', amountCents: 1_000_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }],
    }),
  },
  {
    id: 'FED-ITEM-052',
    title: 'Cash charitable contribution at the 60% AGI limitation (AGI $100k; $60,000 fully deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-e', 'charity-exact-cap', 'mandatory-regression'],
    boundary: { dimension: 'charitable contribution', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      charitableContributions: [{ id: 'char-1', amountCents: 6_000_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }],
    }),
  },
  {
    id: 'FED-ITEM-053',
    title: 'Cash charitable contribution above the 60% AGI limitation (AGI $100k; $70,000 contribution -> $60,000 deductible, $10,000 carryover)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-e', 'charity-above-cap', 'mandatory-regression'],
    boundary: { dimension: 'charitable contribution', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      charitableContributions: [{ id: 'char-1', amountCents: 7_000_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }],
    }),
  },
  {
    id: 'FED-ITEM-054',
    title: 'Qualified charitable organization (Contribution to 501(c)(3) public charity $5,000 fully deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-e', 'charity-501c3-qualifying'],
    boundary: { dimension: 'charitable contribution', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      charitableContributions: [{ id: 'char-pub', amountCents: 500_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }],
    }),
  },
  {
    id: 'FED-ITEM-055',
    title: 'Non-qualifying recipient (Political campaign contribution / GoFundMe individual gift: $0 deductible)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['group-e', 'charity-non-qualifying-recipient'],
    boundary: { dimension: 'charitable contribution', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      charitableContributions: [{ id: 'char-political', amountCents: 500_000, contributionType: 'cash', recipientType: 'non_qualifying', hasWrittenAcknowledgment: true }],
    }),
  },
  {
    id: 'FED-ITEM-056',
    title: 'Unclassified non-cash charitable contribution (Donation of clothing/household goods lacks a determinable Pub. 526 limitation category -> no provisional deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['group-e', 'charity-non-cash-unclassified'],
    boundary: { dimension: 'charitable contribution', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      charitableContributions: [{ id: 'char-goods', amountCents: 40_000, contributionType: 'non_cash_other', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true, hasRequiredSubstantiation: true }],
    }),
  },
  {
    id: 'FED-ITEM-057',
    title: 'Capital-gain property contribution (stock donation requires basis, fair-market-value, and election facts; no provisional deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-e', 'charity-non-cash-appraisal'],
    boundary: { dimension: 'charitable contribution', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      hasRequiredNoncashForm8283: true,
      charitableContributions: [{ id: 'char-stock', amountCents: 1_000_000, contributionType: 'capital_gain_property', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true, hasRequiredSubstantiation: true }],
    }),
  },
  {
    id: 'FED-ITEM-058',
    title: 'Charitable contribution with required documentation ($500 cash donation with written acknowledgment -> $500 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-e', 'charity-documented'],
    boundary: { dimension: 'charitable contribution', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      charitableContributions: [{ id: 'char-ack', amountCents: 50_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }],
    }),
  },
  {
    id: 'FED-ITEM-059',
    title: 'Charitable contribution without sufficient documentation ($1,000 cash donation without written acknowledgment -> $0 deductible under IRC §170(f)(8))',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['group-e', 'charity-undocumented'],
    boundary: { dimension: 'charitable contribution', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      charitableContributions: [{ id: 'char-no-ack', amountCents: 100_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: false }],
    }),
  },
  {
    id: 'FED-ITEM-060',
    title: 'Reported charitable carryover (prior $15,000 lacks character/year/expiration/order facts; current $5,000 cash is replayed but the historical carryover is not exposed as determinate)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-e', 'charity-carryover-used'],
    boundary: { dimension: 'charitable carryover', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      charitableContributions: [
        { id: 'char-cur', amountCents: 500_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true, reportedPriorYearCarryoverCents: 1_500_000 },
      ],
    }),
  },

  // ─── Group F — Casualty and disaster losses (FED-ITEM-061 to FED-ITEM-068) ───
  {
    id: 'FED-ITEM-061',
    title: 'Qualifying casualty loss (Federally declared disaster: Gross $30,000 on $80k AGI (floor $100 + 10% AGI $8k = $8,100) -> $21,900 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-f', 'casualty-qualifying-disaster'],
    boundary: { dimension: 'casualty loss', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      casualtyLosses: [{ id: 'cas-1', grossLossCents: 3_000_000, insuranceReimbursementCents: 0, isFederallyDeclaredDisasterArea: true, disasterDeclarationReference: 'FEMA-TEST-061' }],
    }),
  },
  {
    id: 'FED-ITEM-062',
    title: 'Non-qualifying casualty event (Personal house fire not in a federally declared disaster area -> $0 deductible under TCJA)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['group-f', 'casualty-non-disaster-disallowed'],
    boundary: { dimension: 'casualty loss', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      casualtyLosses: [{ id: 'cas-fire', grossLossCents: 5_000_000, insuranceReimbursementCents: 0, isFederallyDeclaredDisasterArea: false }],
    }),
  },
  {
    id: 'FED-ITEM-063',
    title: 'Federally declared disaster-related loss (Hurricane loss $50,000 on $100k AGI (floor $100 + $10,000 = $10,100) -> $39,900 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-f', 'casualty-hurricane-disaster'],
    boundary: { dimension: 'casualty loss', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      casualtyLosses: [{ id: 'cas-hurricane', grossLossCents: 5_000_000, insuranceReimbursementCents: 0, isFederallyDeclaredDisasterArea: true, disasterDeclarationReference: 'FEMA-TEST-063' }],
    }),
  },
  {
    id: 'FED-ITEM-064',
    title: 'Casualty loss below applicable thresholds (Disaster loss $5,000 on $80k AGI: net $4,900 < 10% AGI floor $8,000 -> $0 deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-f', 'casualty-below-thresholds'],
    boundary: { dimension: 'casualty loss', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      casualtyLosses: [{ id: 'cas-small', grossLossCents: 500_000, insuranceReimbursementCents: 0, isFederallyDeclaredDisasterArea: true, disasterDeclarationReference: 'FEMA-TEST-064' }],
    }),
  },
  {
    id: 'FED-ITEM-065',
    title: 'Casualty loss after insurance reimbursement (Gross $40,000 fully reimbursed $40,000 by FEMA/insurance -> Net $0 -> $0 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-f', 'casualty-fully-reimbursed'],
    boundary: { dimension: 'reimbursement', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      casualtyLosses: [{ id: 'cas-reimb', grossLossCents: 4_000_000, insuranceReimbursementCents: 4_000_000, isFederallyDeclaredDisasterArea: true, disasterDeclarationReference: 'FEMA-TEST-065' }],
    }),
  },
  {
    id: 'FED-ITEM-066',
    title: 'Partial insurance reimbursement (Gross $60,000, reimbursed $30,000 -> Net $30,000 on $100k AGI (floor $100 + $10k) -> $19,900 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-f', 'casualty-partial-reimbursement'],
    boundary: { dimension: 'reimbursement', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      casualtyLosses: [{ id: 'cas-part', grossLossCents: 6_000_000, insuranceReimbursementCents: 3_000_000, isFederallyDeclaredDisasterArea: true, disasterDeclarationReference: 'FEMA-TEST-066' }],
    }),
  },
  {
    id: 'FED-ITEM-067',
    title: 'Casualty loss with multiple affected assets in one disaster event (House $30k + Vehicle $10k = $40k gross, one $100 floor + $8k on $80k AGI -> $31,900 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-f', 'casualty-multiple-assets'],
    boundary: { dimension: 'casualty loss', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      // Each CasualtyLossInput represents a casualty event, not one asset.
      // IRC §165(h)(1) applies the $100 reduction once to this aggregate
      // disaster event, after the taxpayer determines the loss for each asset.
      casualtyLosses: [
        { id: 'cas-disaster-event', grossLossCents: 4_000_000, insuranceReimbursementCents: 0, isFederallyDeclaredDisasterArea: true, disasterDeclarationReference: 'FEMA-TEST-067' },
      ],
    }),
  },
  {
    id: 'FED-ITEM-068',
    title: 'Casualty loss combined with other itemized deductions (Casualty $20k + SALT $10k + Mortgage $12k = $42,000 itemized > standard $15,750)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['group-f', 'casualty-combined'],
    boundary: { dimension: 'itemized total', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)], // AGI $100k
      saltFacts: { stateIncomeTaxCents: 1_000_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0 }, // $10k
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 30_000_000, annualInterestPaidCents: 1_200_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $12k
      casualtyLosses: [{ id: 'cas-1', grossLossCents: 3_010_000, insuranceReimbursementCents: 0, isFederallyDeclaredDisasterArea: true, disasterDeclarationReference: 'FEMA-TEST-X06' }], // $30,100 - $100 - $10,000 = $20,000
    }),
  },

  // ─── Group G — Investment interest and other itemized categories (FED-ITEM-069 to FED-ITEM-076) ─
  {
    id: 'FED-ITEM-069',
    title: 'Qualifying investment interest below limitation (Interest paid $4,000 < Net Investment Income $10,000 -> full $4,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-g', 'inv-interest-below-limit'],
    boundary: { dimension: 'investment interest', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      interestIncomeCents: 1_000_000, // NII = $10,000
      investmentInterest: { interestPaidCents: 400_000, netInvestmentIncomeCents: 1_000_000 },
    }),
  },
  {
    id: 'FED-ITEM-070',
    title: 'Investment interest exactly at applicable limitation (Interest paid $5,000 == Net Investment Income $5,000 -> full $5,000 deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-g', 'inv-interest-exact-limit'],
    boundary: { dimension: 'investment interest', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      interestIncomeCents: 500_000,
      investmentInterest: { interestPaidCents: 500_000, netInvestmentIncomeCents: 500_000 },
    }),
  },
  {
    id: 'FED-ITEM-071',
    title: 'Investment interest above limitation (Interest paid $12,000 > Net Investment Income $5,000 -> $5,000 deductible, $7,000 carryforward)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['group-g', 'inv-interest-above-limit'],
    boundary: { dimension: 'investment interest', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      interestIncomeCents: 500_000,
      investmentInterest: { interestPaidCents: 1_200_000, netInvestmentIncomeCents: 500_000 },
    }),
  },
  {
    id: 'FED-ITEM-072',
    title: 'Investment interest carryforward created (Interest $15,000 on $6,000 NII -> $6,000 deducted, $9,000 carryforward created)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-g', 'inv-interest-carryforward-created'],
    boundary: { dimension: 'investment interest', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      interestIncomeCents: 600_000,
      investmentInterest: { interestPaidCents: 1_500_000, netInvestmentIncomeCents: 600_000 },
    }),
  },
  {
    id: 'FED-ITEM-073',
    title: 'Prior-year investment-interest carryforward used ($4,000 prior carryforward + $2,000 current on $10,000 NII -> full $6,000 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-g', 'inv-interest-carryforward-used'],
    boundary: { dimension: 'investment interest', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      interestIncomeCents: 1_000_000,
      investmentInterest: { interestPaidCents: 200_000, netInvestmentIncomeCents: 1_000_000 },
      priorYearInvestmentInterestCarryforwardCents: 400_000,
    }),
  },
  {
    id: 'FED-ITEM-074',
    title: 'Investment interest + capital gains (Short-term capital gain $8,000 included in NII -> allows full $8,000 investment interest deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-g', 'inv-interest-capital-gains'],
    boundary: { dimension: 'investment interest', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      shortTermCapitalGainCents: 800_000,
      investmentInterest: { interestPaidCents: 800_000, netInvestmentIncomeCents: 800_000 },
    }),
  },
  {
    id: 'FED-ITEM-075',
    title: 'Other supported itemized category: Sales tax election (Taxpayer in no-income-tax state elects actual sales tax $7,000 + property tax $3,000 = $10,000 SALT)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['group-g', 'salt-sales-tax-election'],
    boundary: { dimension: 'salt', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      saltFacts: { stateIncomeTaxCents: 0, localIncomeTaxCents: 0, realPropertyTaxCents: 300_000, personalPropertyTaxCents: 0, usingSalesTaxElection: true, stateAndLocalSalesTaxCents: 700_000 },
    }),
  },
  {
    id: 'FED-ITEM-076',
    title: 'Unsupported/ineligible deduction entered as itemized deduction (Unreimbursed employee expenses / tax prep fees: $0 deductible under TCJA §11045)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['group-g', 'unsupported-miscellaneous-itemized'],
    boundary: { dimension: 'itemized total', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      saltFacts: { stateIncomeTaxCents: 300_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0 }, // only $3,000 valid SALT
      otherItemizedDeductions: [{
        id: 'misc-unreimbursed-employee-expense',
        amountCents: 100_000,
        category: 'unreimbursed_employee_expense',
        documentationVerified: true,
      }],
    }),
  },

  // ─── Group H — Final integration (FED-ITEM-077 to FED-ITEM-080) ──────────────
  {
    id: 'FED-ITEM-077',
    title: 'Medical + SALT + mortgage + charity (Medical $5k + SALT $12k + Mortgage $12k + Charity $6k = $35,000 itemized vs standard $15,750 -> itemized selected)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['group-h', 'integration-four-categories'],
    boundary: { dimension: 'itemized total', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)], // AGI $100k, floor $7,500
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 1_250_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }], // $5,000 net
      saltFacts: { stateIncomeTaxCents: 800_000, localIncomeTaxCents: 0, realPropertyTaxCents: 400_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 10_000_000 }, // $12,000 under 2025 ceiling
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 30_000_000, annualInterestPaidCents: 1_200_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $12,000
      charitableContributions: [{ id: 'char-1', amountCents: 600_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }], // $6,000
    }),
  },
  {
    id: 'FED-ITEM-078',
    title: 'All major itemized categories exceed standard deduction (MFJ: Medical $7,625 + SALT $20k + Mortgage $20k + Charity $10k + Inv Interest $4k = $61,625 > standard $31,500)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['group-h', 'integration-all-categories'],
    boundary: { dimension: 'itemized total', relation: 'above' },
    input: baseInput('married_jointly', {
      w2Records: [baseW2('primary', 12_000_000, 1_200_000), baseW2('spouse', 8_000_000, 800_000)], // AGI $200k, floor $15k
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 2_300_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }], // $8,000
      saltFacts: { stateIncomeTaxCents: 1_200_000, localIncomeTaxCents: 0, realPropertyTaxCents: 800_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 20_500_000 }, // $20,000 under 2025 ceiling
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 50_000_000, annualInterestPaidCents: 2_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $20,000
      charitableContributions: [{ id: 'char-1', amountCents: 1_000_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }], // $10,000
      interestIncomeCents: 500_000,
      investmentInterest: { interestPaidCents: 400_000, netInvestmentIncomeCents: 500_000 }, // $4,000
    }),
  },
  {
    id: 'FED-ITEM-079',
    title: '2025 SALT ceiling changes standard-vs-itemized selection (Gross $35k -> $24k itemized after medical floor > standard $15,750)',
    layer: 'engine',
    scenarioClass: 'boundary',
    tags: ['group-h', 'integration-limitations-below-standard'],
    boundary: { dimension: 'itemized total', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 20_000_000, 3_000_000)], // AGI $200k, medical floor $15,000
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 1_800_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }], // $3,000 net after floor
      saltFacts: { stateIncomeTaxCents: 1_500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 500_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 20_000_000 }, // $20,000 under 2025 ceiling
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 10_000_000, annualInterestPaidCents: 100_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $1,000
      // Total allowed = $3,000 + $20,000 + $1,000 = $24,000 > $15,750 standard
    }),
  },
  {
    id: 'FED-ITEM-080',
    title: 'Complex taxpayer with itemized deductions, AGI-dependent medical floor, SALT limitation, mortgage limitation, charitable limitation, and downstream tax calculations',
    layer: 'engine',
    scenarioClass: 'interaction',
    tags: ['group-h', 'integration-full-pipeline'],
    boundary: { dimension: 'taxable income', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 15_000_000, 2_000_000)],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 35 }], // Above-the-line AGI reduction to $143k
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 2_072_500, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }], // $20,725 - 7.5% of $143k ($10,725) = $10,000
      saltFacts: { stateIncomeTaxCents: 1_200_000, localIncomeTaxCents: 0, realPropertyTaxCents: 600_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 14_300_000 }, // $18,000 under 2025 ceiling
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 100_000_000, annualInterestPaidCents: 6_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $60k * 750k/1M = $45,000
      charitableContributions: [{ id: 'char-1', amountCents: 1_500_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }], // $15,000
      // Total allowed itemized = $10k + $18k + $45k + $15k = $88,000 > standard $15,750
    }),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// CROSS-ENGINE INTERACTION SCENARIOS (ITEM-X-001 through ITEM-X-006)
// ─────────────────────────────────────────────────────────────────────────────

export const FEDERAL_ITEMIZED_PHASE5_CROSS_ENGINE_SCENARIOS: readonly FederalItemizedScenarioDraft[] = [
  {
    id: 'ITEM-X-001',
    title: 'W-2 + Medical expenses + SALT + Mortgage + Charity (W-2 wages $120k + Medical $4k + SALT $12k + Mortgage $15k + Charity $5k = $36,000 itemized)',
    layer: 'engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'item-x-001'],
    boundary: { dimension: 'itemized total', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 12_000_000, 1_500_000)], // AGI $120k, medical floor $9k
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 1_300_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }], // $4k net
      saltFacts: { stateIncomeTaxCents: 800_000, localIncomeTaxCents: 0, realPropertyTaxCents: 400_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 12_000_000 }, // $12,000 under 2025 ceiling
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 40_000_000, annualInterestPaidCents: 1_500_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $15k
      charitableContributions: [{ id: 'char-1', amountCents: 500_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }], // $5k
    }),
  },
  {
    id: 'ITEM-X-002',
    title: 'Schedule C + Self-employed health insurance + AGI + Medical expenses (Schedule C $100k -> SEHI above-the-line adjustment lowers AGI, directly reducing medical floor)',
    layer: 'engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'item-x-002'],
    boundary: { dimension: 'agi', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 15_000_000, ordinaryExpensesCents: 5_000_000, netProfitCents: 10_000_000 }],
      selfEmployedHealthInsurance: [{ id: 'sehi-1', businessId: 'biz-1', annualPremiumPaidCents: 1_200_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 1_000_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
      saltFacts: { stateIncomeTaxCents: 500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 300_000, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'ITEM-X-003',
    title: 'Schedule C + QBI + Itemized deductions + Taxable income (Schedule C $120k + $30,000 itemized deductions lowers taxable income base for QBI deduction ceiling)',
    layer: 'engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'item-x-003'],
    boundary: { dimension: 'qbi deduction', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 20_000_000, ordinaryExpensesCents: 8_000_000, netProfitCents: 12_000_000 }],
      saltFacts: { stateIncomeTaxCents: 1_000_000, localIncomeTaxCents: 0, realPropertyTaxCents: 500_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 11_152_227 }, // $15,000 under 2025 ceiling
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 40_000_000, annualInterestPaidCents: 1_500_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $15k
    }),
  },
  {
    id: 'ITEM-X-004',
    title: 'Capital gains + Investment interest + Itemized deductions (Short-term capital gains $20,000 provides NII base to absorb $15,000 investment interest deduction)',
    layer: 'engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'item-x-004'],
    boundary: { dimension: 'investment interest', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      shortTermCapitalGainCents: 2_000_000,
      investmentInterest: { interestPaidCents: 1_500_000, netInvestmentIncomeCents: 2_000_000 },
      saltFacts: { stateIncomeTaxCents: 500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 200_000, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'ITEM-X-005',
    title: 'High AGI + Medical expenses + SALT + Mortgage interest + Charity + NIIT (AGI $300k > NIIT threshold $200k; large itemized deductions reduce regular tax without reducing NIIT)',
    layer: 'engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'item-x-005'],
    boundary: { dimension: 'niit', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 25_000_000, 4_000_000)],
      interestIncomeCents: 5_000_000,
      netInvestmentIncomeCents: 5_000_000,
      saltFacts: { stateIncomeTaxCents: 2_000_000, localIncomeTaxCents: 0, realPropertyTaxCents: 800_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 30_000_000 }, // $28,000 under 2025 ceiling
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 60_000_000, annualInterestPaidCents: 2_400_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $24k
      charitableContributions: [{ id: 'char-1', amountCents: 2_000_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }], // $20k
    }),
  },
  {
    id: 'ITEM-X-006',
    title: 'MFJ + Both spouses 65+ + Itemized deductions + Multiple deduction limitations (MFJ 65+ gets $31,500 + $3,200 = $34,700 standard deduction; $48,000 itemized exceeds it)',
    layer: 'engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'item-x-006'],
    boundary: { dimension: 'standard deduction', relation: 'above' },
    input: baseInput('married_jointly', {
      primaryAge65OrOlder: true,
      spouseAge65OrOlder: true,
      w2Records: [baseW2('primary', 10_000_000, 1_000_000), baseW2('spouse', 8_000_000, 800_000)], // AGI $180k, floor $13.5k
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 2_350_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }], // $10k
      saltFacts: { stateIncomeTaxCents: 1_200_000, localIncomeTaxCents: 0, realPropertyTaxCents: 600_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 18_000_000 }, // $18,000 under 2025 ceiling
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 40_000_000, annualInterestPaidCents: 1_500_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $15k
      charitableContributions: [{ id: 'char-1', amountCents: 500_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }], // $5k
      // Total itemized = $10k + $18k + $15k + $5k = $48,000 > $34,700 standard
    }),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// BOUNDARY MATRIX SCENARIOS (ITEM-BND-...)
// ─────────────────────────────────────────────────────────────────────────────

export const FEDERAL_ITEMIZED_PHASE5_BOUNDARY_SCENARIOS: readonly FederalItemizedScenarioDraft[] = [
  {
    id: 'ITEM-BND-MED-0-AGI',
    title: 'Medical floor at $0 AGI (floor is $0, all $5,000 expenses deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary', 'medical-zero-agi'],
    boundary: { dimension: 'agi', relation: 'exact' },
    input: baseInput('single', {
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 500_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'ITEM-BND-MED-1-BELOW-FLOOR',
    title: 'Medical expenses $1 below floor (AGI $100k, floor $7,500, expenses $7,499 -> $0 deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary', 'medical-one-below-floor'],
    boundary: { dimension: 'medical expense', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 749_900, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
    }),
  },
  {
    id: 'ITEM-BND-SALT-1-BELOW-CAP',
    title: '2025 SALT candidate $1 below the annual ceiling ($39,999 is fully deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary', 'salt-one-below-cap'],
    boundary: { dimension: 'salt', relation: 'below' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 10_000_000, 1_000_000)],
      saltFacts: { stateIncomeTaxCents: 3_999_900, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 10_000_000 },
    }),
  },
  {
    id: 'ITEM-BND-MORT-EXACT-750K',
    title: 'Mortgage principal exactly at $750,000 post-TCJA limit ($750,000 debt -> 100% of $30,000 interest deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary', 'mortgage-exact-750k'],
    boundary: { dimension: 'mortgage debt', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 12_000_000, 1_200_000)],
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 75_000_000, annualInterestPaidCents: 3_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }],
    }),
  },
  {
    id: 'ITEM-BND-MORT-1-ABOVE-750K',
    title: 'Mortgage principal $1 above $750,000 limit ($750,001 debt -> prorated allocation)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary', 'mortgage-one-above-750k'],
    boundary: { dimension: 'mortgage debt', relation: 'above' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 12_000_000, 1_200_000)],
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 75_000_100, annualInterestPaidCents: 3_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }],
    }),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// NEGATIVE / INELIGIBILITY SCENARIOS (ITEM-NEG-...)
// ─────────────────────────────────────────────────────────────────────────────

export const FEDERAL_ITEMIZED_PHASE5_NEGATIVE_SCENARIOS: readonly FederalItemizedScenarioDraft[] = [
  {
    id: 'ITEM-NEG-NONQUAL-CHARITY-POLITICAL',
    title: 'Donation to political party/PAC entered as charitable contribution ($0 deductible)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative', 'charity-political'],
    boundary: { dimension: 'charitable contribution', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      charitableContributions: [{ id: 'char-pac', amountCents: 1_000_000, contributionType: 'cash', recipientType: 'non_qualifying', hasWrittenAcknowledgment: true }],
    }),
  },
  {
    id: 'ITEM-NEG-CASUALTY-NON-DISASTER',
    title: 'Non-disaster personal property theft/vandalism ($0 deductible under TCJA)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative', 'casualty-non-disaster'],
    boundary: { dimension: 'casualty loss', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      casualtyLosses: [{ id: 'cas-theft', grossLossCents: 2_000_000, insuranceReimbursementCents: 0, isFederallyDeclaredDisasterArea: false }],
    }),
  },
  {
    id: 'ITEM-NEG-HELOC-PERSONAL-USE',
    title: 'HELOC interest for car purchase / tuition ($0 deductible under TCJA §11043)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative', 'mortgage-heloc-personal'],
    boundary: { dimension: 'mortgage interest', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      mortgageInterest: [{ id: 'mort-heloc', debtOutstandingAverageCents: 15_000_000, annualInterestPaidCents: 1_200_000, debtClassification: 'home_equity_non_qualifying', isQualifiedHome: true }],
    }),
  },
  {
    id: 'ITEM-NEG-CHARITY-NO-ACK-OVER-250',
    title: 'Cash charitable donation of $500 without written acknowledgment ($0 deductible under IRC §170(f)(8))',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative', 'charity-unacknowledged'],
    boundary: { dimension: 'charitable contribution', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      charitableContributions: [{ id: 'char-no-ack', amountCents: 50_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: false }],
    }),
  },
  {
    id: 'ITEM-NEG-NONQUAL-MEDICAL-OVER-THE-COUNTER',
    title: 'Non-prescription vitamins and over-the-counter wellness items ($0 deductible under IRC §213(d))',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative', 'medical-otc-vitamins'],
    boundary: { dimension: 'medical expense', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      medicalExpenses: [{ id: 'med-otc', qualifiedExpensesCents: 50_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: false }],
    }),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// MULTI-YEAR SCENARIOS (2024, 2025, 2026)
// ─────────────────────────────────────────────────────────────────────────────

export const FEDERAL_ITEMIZED_PHASE5_MULTI_YEAR_SCENARIOS: readonly FederalItemizedScenarioDraft[] = [
  // ── 2024 Variants ──
  {
    id: 'FED-ITEM-001-2024',
    title: '2024: Standard deduction clearly exceeds itemized deductions (Single: standard $14,600 vs $6,000 itemized)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['multi-year', '2024', 'standard-exceeds-itemized'],
    boundary: { dimension: 'tax year', relation: 'exact' },
    input: baseInput('single', {
      taxYear: 2024,
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      saltFacts: { stateIncomeTaxCents: 300_000, localIncomeTaxCents: 0, realPropertyTaxCents: 300_000, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-028-2024',
    title: '2024: State income tax exceeding SALT limit ($15,000 state tax capped at $10,000 in 2024)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['multi-year', '2024', 'salt-cap'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('single', {
      taxYear: 2024,
      w2Records: [baseW2('primary', 15_000_000, 1_500_000)],
      saltFacts: { stateIncomeTaxCents: 1_500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-034-2024',
    title: '2024: MFS taxpayer subject to SALT limitation (MFS cap is $5,000 in 2024)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['multi-year', '2024', 'salt-mfs'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('married_separately', {
      taxYear: 2024,
      spouseItemizes: false,
      w2Records: [baseW2('primary', 8_000_000, 800_000)],
      saltFacts: { stateIncomeTaxCents: 500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 300_000, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-080-2024',
    title: '2024: Complex taxpayer with itemized deductions under 2024 parameters',
    layer: 'engine',
    scenarioClass: 'interaction',
    tags: ['multi-year', '2024', 'integration-full'],
    boundary: { dimension: 'tax year', relation: 'exact' },
    input: baseInput('single', {
      taxYear: 2024,
      w2Records: [baseW2('primary', 15_000_000, 2_000_000)],
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 2_125_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }],
      saltFacts: { stateIncomeTaxCents: 1_200_000, localIncomeTaxCents: 0, realPropertyTaxCents: 600_000, personalPropertyTaxCents: 0 },
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 100_000_000, annualInterestPaidCents: 6_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }],
      charitableContributions: [{ id: 'char-1', amountCents: 1_500_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }],
    }),
  },

  // ── 2025 Variants (already in base, but explicit multi-year anchors) ──
  {
    id: 'FED-ITEM-001-2025',
    title: '2025: Standard deduction clearly exceeds itemized deductions (Single: standard $15,750 vs $6,000 itemized)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['multi-year', '2025', 'standard-exceeds-itemized'],
    boundary: { dimension: 'tax year', relation: 'exact' },
    input: baseInput('single', {
      taxYear: 2025,
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      saltFacts: { stateIncomeTaxCents: 300_000, localIncomeTaxCents: 0, realPropertyTaxCents: 300_000, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-028-2025',
    title: '2025: State income tax below the $40,000 SALT ceiling ($15,000 fully deductible before any MAGI phaseout)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['multi-year', '2025', 'salt-cap'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('single', {
      taxYear: 2025,
      w2Records: [baseW2('primary', 15_000_000, 1_500_000)],
      saltFacts: { stateIncomeTaxCents: 1_500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 15_000_000 },
    }),
  },

  // ── 2026 Variants (OBBBA SALT cap = $40,400, MFS = $20,200, Standard single = $16,100) ──
  {
    id: 'FED-ITEM-001-2026',
    title: '2026: Standard deduction clearly exceeds itemized deductions (Single: standard $16,100 vs $6,000 itemized)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['multi-year', '2026', 'standard-exceeds-itemized'],
    boundary: { dimension: 'tax year', relation: 'exact' },
    input: baseInput('single', {
      taxYear: 2026,
      w2Records: [baseW2('primary', 6_000_000, 600_000)],
      saltFacts: { stateIncomeTaxCents: 300_000, localIncomeTaxCents: 0, realPropertyTaxCents: 300_000, personalPropertyTaxCents: 0 },
    }),
  },
  {
    id: 'FED-ITEM-028-2026',
    title: '2026: State income tax under OBBBA SALT limit ($15,000 state tax is FULLY DEDUCTIBLE under 2026 $40,400 cap)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['multi-year', '2026', 'salt-cap-obbba'],
    boundary: { dimension: 'salt', relation: 'below' },
    input: baseInput('single', {
      taxYear: 2026,
      w2Records: [baseW2('primary', 15_000_000, 1_500_000)],
      saltFacts: { stateIncomeTaxCents: 1_500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 0, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 15_000_000 },
    }),
  },
  {
    id: 'FED-ITEM-034-2026',
    title: '2026: MFS taxpayer subject to 2026 OBBBA SALT limitation ($25,000 candidate capped at $20,200 for MFS)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['multi-year', '2026', 'salt-mfs-obbba'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('married_separately', {
      taxYear: 2026,
      spouseItemizes: false,
      w2Records: [baseW2('primary', 25_000_000, 3_000_000)],
      saltFacts: { stateIncomeTaxCents: 1_500_000, localIncomeTaxCents: 0, realPropertyTaxCents: 1_000_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 25_000_000 }, // $25,000 candidate -> capped at $20,200
    }),
  },
  {
    id: 'FED-ITEM-035-2026',
    title: '2026: MFJ taxpayer subject to 2026 OBBBA SALT limitation ($50,000 candidate capped at $40,400 for MFJ)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['multi-year', '2026', 'salt-mfj-obbba'],
    boundary: { dimension: 'salt', relation: 'above' },
    input: baseInput('married_jointly', {
      taxYear: 2026,
      w2Records: [baseW2('primary', 30_000_000, 4_000_000), baseW2('spouse', 20_000_000, 2_500_000)],
      saltFacts: { stateIncomeTaxCents: 3_000_000, localIncomeTaxCents: 0, realPropertyTaxCents: 2_000_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 50_000_000 }, // $50,000 candidate -> capped at $40,400
    }),
  },
  {
    id: 'FED-ITEM-080-2026',
    title: '2026: Complex taxpayer with itemized deductions under 2026 parameters (OBBBA SALT cap $40,400 applied)',
    layer: 'engine',
    scenarioClass: 'interaction',
    tags: ['multi-year', '2026', 'integration-full'],
    boundary: { dimension: 'tax year', relation: 'exact' },
    input: baseInput('single', {
      taxYear: 2026,
      w2Records: [baseW2('primary', 20_000_000, 3_000_000)],
      medicalExpenses: [{ id: 'med-1', qualifiedExpensesCents: 2_500_000, reimbursementsCents: 0, recipient: 'primary', isQualifiedExpense: true }], // $25,000 - 7.5% of $200k ($15,000) = $10,000
      saltFacts: { stateIncomeTaxCents: 2_000_000, localIncomeTaxCents: 0, realPropertyTaxCents: 1_000_000, personalPropertyTaxCents: 0, modifiedAdjustedGrossIncomeCents: 20_000_000 }, // $30,000 < $40,400 -> full $30,000 allowed
      mortgageInterest: [{ id: 'mort-1', debtOutstandingAverageCents: 100_000_000, annualInterestPaidCents: 6_000_000, debtClassification: 'acquisition_post_tcja', isQualifiedHome: true }], // $45,000
      charitableContributions: [{ id: 'char-1', amountCents: 2_000_000, contributionType: 'cash', recipientType: 'qualified_50pct_org', hasWrittenAcknowledgment: true }], // $20,000
    }),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// COMBINED SCENARIO DRAFTS ARRAY & CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

export const FEDERAL_ITEMIZED_PHASE5_SCENARIO_DRAFTS: readonly FederalItemizedScenarioDraft[] = deepFreeze([
  ...FEDERAL_ITEMIZED_PHASE5_BASE_SCENARIOS,
  ...FEDERAL_ITEMIZED_PHASE5_CROSS_ENGINE_SCENARIOS,
  ...FEDERAL_ITEMIZED_PHASE5_BOUNDARY_SCENARIOS,
  ...FEDERAL_ITEMIZED_PHASE5_NEGATIVE_SCENARIOS,
  ...FEDERAL_ITEMIZED_PHASE5_MULTI_YEAR_SCENARIOS,
]);

export const FEDERAL_ITEMIZED_PHASE5_BASE_SCENARIO_COUNT = FEDERAL_ITEMIZED_PHASE5_BASE_SCENARIOS.length;
export const FEDERAL_ITEMIZED_PHASE5_CROSS_ENGINE_SCENARIO_COUNT = FEDERAL_ITEMIZED_PHASE5_CROSS_ENGINE_SCENARIOS.length;
export const FEDERAL_ITEMIZED_PHASE5_BOUNDARY_SCENARIO_COUNT = FEDERAL_ITEMIZED_PHASE5_BOUNDARY_SCENARIOS.length;
export const FEDERAL_ITEMIZED_PHASE5_NEGATIVE_SCENARIO_COUNT = FEDERAL_ITEMIZED_PHASE5_NEGATIVE_SCENARIOS.length;
export const FEDERAL_ITEMIZED_PHASE5_MULTI_YEAR_SCENARIO_COUNT = FEDERAL_ITEMIZED_PHASE5_MULTI_YEAR_SCENARIOS.length;
