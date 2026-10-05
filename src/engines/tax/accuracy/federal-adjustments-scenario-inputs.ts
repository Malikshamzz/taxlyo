import { deepFreeze } from './integrity';
import type {
  FederalAdjustmentsAccuracyInput,
  FederalAdjustmentsFilingStatus,
  SelfEmployedRetirementInput,
} from './federal-adjustments-accuracy';
import type {
  TaxScenarioBoundaryAssertion,
  TaxScenarioClass,
  TaxScenarioLayer,
} from './types';

export interface FederalAdjustmentsScenarioDraft {
  readonly id: string;
  readonly title: string;
  readonly layer: TaxScenarioLayer;
  readonly scenarioClass: TaxScenarioClass;
  readonly tags: readonly string[];
  readonly boundary?: TaxScenarioBoundaryAssertion;
  readonly input: FederalAdjustmentsAccuracyInput;
}

function baseInput(
  filingStatus: FederalAdjustmentsFilingStatus = 'single',
  overrides: Partial<FederalAdjustmentsAccuracyInput> = {},
): FederalAdjustmentsAccuracyInput {
  return {
    taxYear: 2025,
    filingStatus,
    primaryHasValidEmploymentSsn: true,
    spouseHasValidEmploymentSsn: filingStatus === 'married_jointly' || filingStatus === 'married_separately',
    ...overrides,
  };
}

/**
 * Phase 4's retirement branch now fails closed without these plan and
 * cross-plan facts. The scenario fixtures make their intended facts explicit
 * rather than relying on the former implicit 25% rate / zero-other-plan
 * assumptions. These are still research fixtures, not approved worksheets.
 */
function verifiedSepRetirement(
  record: Omit<
    SelfEmployedRetirementInput,
    | 'planEligibilityVerified'
    | 'employerContributionRateBasisPoints'
    | 'otherDefinedContributionAnnualAdditionsCents'
  >,
): SelfEmployedRetirementInput {
  return {
    ...record,
    planEligibilityVerified: true,
    employerContributionRateBasisPoints: 2_500,
    otherDefinedContributionAnnualAdditionsCents: 0,
  };
}

function verifiedSolo401kRetirement(
  record: Omit<
    SelfEmployedRetirementInput,
    | 'planEligibilityVerified'
    | 'employerContributionRateBasisPoints'
    | 'otherNonCatchUpElectiveDeferralsCents'
    | 'otherCatchUpElectiveDeferralsCents'
    | 'otherDefinedContributionAnnualAdditionsCents'
    | 'planPermitsCatchUpContributions'
  >,
): SelfEmployedRetirementInput {
  return {
    ...record,
    planEligibilityVerified: true,
    employerContributionRateBasisPoints: 2_500,
    otherNonCatchUpElectiveDeferralsCents: 0,
    otherCatchUpElectiveDeferralsCents: 0,
    otherDefinedContributionAnnualAdditionsCents: 0,
    planPermitsCatchUpContributions: true,
  };
}

export const FEDERAL_ADJUSTMENTS_PHASE4_BASE_SCENARIOS: readonly FederalAdjustmentsScenarioDraft[] = [
  // Group A: IRA Contributions (FED-ADJ-001 through FED-ADJ-020)
  {
    id: 'FED-ADJ-001',
    title: 'Traditional IRA contribution, single taxpayer, fully eligible ($7,000 contribution, not covered by employer plan)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['ira-single-eligible', 'group-a'],
    boundary: { dimension: 'ira contribution', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-002',
    title: 'Traditional IRA contribution, MFJ ($14,000 joint contribution, neither covered by employer plan)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['ira-mfj-eligible', 'group-a'],
    boundary: { dimension: 'ira contribution', relation: 'normal' },
    input: baseInput('married_jointly', {
      w2Records: [
        { id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 8_000_000, box2FederalIncomeTaxWithheldCents: 800_000, box3SocialSecurityWagesCents: 8_000_000, box4SocialSecurityTaxWithheldCents: 496_000, box5MedicareWagesCents: 8_000_000, box6MedicareTaxWithheldCents: 116_000 },
        { id: 'w2-2', employerId: 'emp-2', recipient: 'spouse', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 },
      ],
      traditionalIra: [
        { id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 35 },
        { id: 'ira-2', recipient: 'spouse', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 34 },
      ],
    }),
  },
  {
    id: 'FED-ADJ-003',
    title: 'Traditional IRA contribution, MFS ($5,000 contribution, not covered by employer plan)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['ira-mfs', 'group-a'],
    boundary: { dimension: 'ira contribution', relation: 'normal' },
    input: baseInput('married_separately', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 500_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-004',
    title: 'Traditional IRA contribution with no earned income ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['ira-no-earned-income', 'group-a'],
    boundary: { dimension: 'earned income', relation: 'invalid' },
    input: baseInput('single', {
      interestIncomeCents: 5_000_000,
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-005',
    title: 'Traditional IRA contribution below annual limit ($3,000 contribution on $7k cap)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['ira-below-limit', 'group-a'],
    boundary: { dimension: 'ira contribution', relation: 'below' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 300_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-006',
    title: 'Traditional IRA contribution exactly at annual limit ($7,000 in 2025)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['ira-exact-limit', 'group-a'],
    boundary: { dimension: 'ira limit', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-007',
    title: 'Traditional IRA contribution above annual limit ($9,000 contributed -> capped at $7,000)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['ira-above-limit', 'group-a'],
    boundary: { dimension: 'ira limit', relation: 'above' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 900_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-008',
    title: 'Taxpayer covered by employer retirement plan (W-2 $60k -> fully deductible under $79k threshold)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['ira-covered-under-threshold', 'group-a'],
    boundary: { dimension: 'phaseout start', relation: 'below' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000, box13RetirementPlanChecked: true }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: true, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-009',
    title: 'Spouse covered by employer retirement plan ($180k joint income -> fully deductible under $236k threshold)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['ira-spouse-covered', 'group-a'],
    boundary: { dimension: 'spousal phaseout', relation: 'below' },
    input: baseInput('married_jointly', {
      w2Records: [
        { id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 10_000_000, box2FederalIncomeTaxWithheldCents: 1_000_000, box3SocialSecurityWagesCents: 10_000_000, box4SocialSecurityTaxWithheldCents: 620_000, box5MedicareWagesCents: 10_000_000, box6MedicareTaxWithheldCents: 145_000, box13RetirementPlanChecked: false },
        { id: 'w2-2', employerId: 'emp-2', recipient: 'spouse', box1FederalTaxableWagesCents: 8_000_000, box2FederalIncomeTaxWithheldCents: 800_000, box3SocialSecurityWagesCents: 8_000_000, box4SocialSecurityTaxWithheldCents: 496_000, box5MedicareWagesCents: 8_000_000, box6MedicareTaxWithheldCents: 116_000, box13RetirementPlanChecked: true },
      ],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, spouseIsCoveredByEmployerPlan: true, ageAtYearEnd: 35 }],
    }),
  },
  {
    id: 'FED-ADJ-010',
    title: 'Neither spouse covered by employer retirement plan (unlimited income allows full deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['ira-neither-covered', 'group-a'],
    boundary: { dimension: 'no coverage', relation: 'normal' },
    input: baseInput('married_jointly', {
      w2Records: [
        { id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 15_000_000, box2FederalIncomeTaxWithheldCents: 2_000_000, box3SocialSecurityWagesCents: 15_000_000, box4SocialSecurityTaxWithheldCents: 930_000, box5MedicareWagesCents: 15_000_000, box6MedicareTaxWithheldCents: 217_500 },
        { id: 'w2-2', employerId: 'emp-2', recipient: 'spouse', box1FederalTaxableWagesCents: 15_000_000, box2FederalIncomeTaxWithheldCents: 2_000_000, box3SocialSecurityWagesCents: 15_000_000, box4SocialSecurityTaxWithheldCents: 930_000, box5MedicareWagesCents: 15_000_000, box6MedicareTaxWithheldCents: 217_500 },
      ],
      traditionalIra: [
        { id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 35 },
        { id: 'ira-2', recipient: 'spouse', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 34 },
      ],
    }),
  },
  {
    id: 'FED-ADJ-011',
    title: 'Deduction phase-out begins (Single, covered, $84,000 MAGI -> 50% phaseout = $3,500 allowed)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['ira-phaseout-middle', 'group-a'],
    boundary: { dimension: 'phaseout midpoint', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 8_400_000, box2FederalIncomeTaxWithheldCents: 900_000, box3SocialSecurityWagesCents: 8_400_000, box4SocialSecurityTaxWithheldCents: 520_800, box5MedicareWagesCents: 8_400_000, box6MedicareTaxWithheldCents: 121_800, box13RetirementPlanChecked: true }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: true, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-012',
    title: 'Exactly at IRA deduction phase-out start threshold ($79,000 MAGI -> full $7,000 allowed)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['ira-phaseout-exact-start', 'group-a'],
    boundary: { dimension: 'phaseout start', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 7_900_000, box2FederalIncomeTaxWithheldCents: 800_000, box3SocialSecurityWagesCents: 7_900_000, box4SocialSecurityTaxWithheldCents: 489_800, box5MedicareWagesCents: 7_900_000, box6MedicareTaxWithheldCents: 114_550, box13RetirementPlanChecked: true }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: true, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-013',
    title: '$1 above IRA deduction phase-out start threshold ($79,001 MAGI -> prorated deduction)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['ira-phaseout-above-start', 'group-a'],
    boundary: { dimension: 'phaseout start', relation: 'above' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 7_900_100, box2FederalIncomeTaxWithheldCents: 800_000, box3SocialSecurityWagesCents: 7_900_100, box4SocialSecurityTaxWithheldCents: 489_806, box5MedicareWagesCents: 7_900_100, box6MedicareTaxWithheldCents: 114_551, box13RetirementPlanChecked: true }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: true, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-014',
    title: 'Fully phased-out IRA deduction ($95,000 MAGI > $89,000 cap -> $0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['ira-phaseout-complete', 'group-a'],
    boundary: { dimension: 'phaseout end', relation: 'above' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 9_500_000, box2FederalIncomeTaxWithheldCents: 1_200_000, box3SocialSecurityWagesCents: 9_500_000, box4SocialSecurityTaxWithheldCents: 589_000, box5MedicareWagesCents: 9_500_000, box6MedicareTaxWithheldCents: 137_750, box13RetirementPlanChecked: true }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: true, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-015',
    title: 'Deductible traditional IRA + W-2 income ($65,000 W-2, $7,000 IRA -> $58,000 AGI)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['ira-w2-integration', 'group-a'],
    boundary: { dimension: 'w2 and ira', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_500_000, box2FederalIncomeTaxWithheldCents: 700_000, box3SocialSecurityWagesCents: 6_500_000, box4SocialSecurityTaxWithheldCents: 403_000, box5MedicareWagesCents: 6_500_000, box6MedicareTaxWithheldCents: 94_250 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 32 }],
    }),
  },
  {
    id: 'FED-ADJ-016',
    title: 'Deductible traditional IRA + Schedule C income ($50,000 profit, $7,000 IRA)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['ira-schedule-c-integration', 'group-a'],
    boundary: { dimension: 'schedule c and ira', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 6_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 5_000_000 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 40 }],
    }),
  },
  {
    id: 'FED-ADJ-017',
    title: 'Traditional IRA contribution with age 50+ catch-up ($8,000 cap in 2025)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['ira-age-50-catchup', 'group-a'],
    boundary: { dimension: 'catchup age', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 800_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 55 }],
    }),
  },
  {
    id: 'FED-ADJ-018',
    title: 'Spousal IRA contribution ($7,000 for non-working spouse using working spouse compensation)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['spousal-ira', 'group-a'],
    boundary: { dimension: 'spousal compensation', relation: 'normal' },
    input: baseInput('married_jointly', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 9_000_000, box2FederalIncomeTaxWithheldCents: 900_000, box3SocialSecurityWagesCents: 9_000_000, box4SocialSecurityTaxWithheldCents: 558_000, box5MedicareWagesCents: 9_000_000, box6MedicareTaxWithheldCents: 130_500 }],
      traditionalIra: [
        { id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 35 },
        { id: 'ira-2', recipient: 'spouse', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 34, isSpousalIra: true },
      ],
    }),
  },
  {
    id: 'FED-ADJ-019',
    title: 'Spousal IRA with one spouse having insufficient individual earned income ($2k) but sufficient joint compensation ($100k)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['spousal-ira-low-earner', 'group-a'],
    boundary: { dimension: 'low earner spousal', relation: 'normal' },
    input: baseInput('married_jointly', {
      w2Records: [
        { id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 10_000_000, box2FederalIncomeTaxWithheldCents: 1_000_000, box3SocialSecurityWagesCents: 10_000_000, box4SocialSecurityTaxWithheldCents: 620_000, box5MedicareWagesCents: 10_000_000, box6MedicareTaxWithheldCents: 145_000 },
        { id: 'w2-2', employerId: 'emp-2', recipient: 'spouse', box1FederalTaxableWagesCents: 200_000, box2FederalIncomeTaxWithheldCents: 10_000, box3SocialSecurityWagesCents: 200_000, box4SocialSecurityTaxWithheldCents: 12_400, box5MedicareWagesCents: 200_000, box6MedicareTaxWithheldCents: 2_900 },
      ],
      traditionalIra: [{ id: 'ira-2', recipient: 'spouse', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30, isSpousalIra: true }],
    }),
  },
  {
    id: 'FED-ADJ-020',
    title: 'Multiple IRA contributions exceeding aggregate annual limitation ($10,000 entered across 2 accounts -> capped at $7,000)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['ira-multiple-accounts-cap', 'group-a'],
    boundary: { dimension: 'aggregate limit', relation: 'above' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      traditionalIra: [
        { id: 'ira-1', recipient: 'primary', contributionAmountCents: 500_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 },
        { id: 'ira-2', recipient: 'primary', contributionAmountCents: 500_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 },
      ],
    }),
  },

  // Group B: HSA Contributions (FED-ADJ-021 through FED-ADJ-035)
  {
    id: 'FED-ADJ-021',
    title: 'Eligible taxpayer with HSA contribution ($4,300 individual HDHP)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['hsa-individual', 'group-b'],
    boundary: { dimension: 'hsa limit', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-022',
    title: 'Self-funded HSA contribution ($3,000 partial contribution)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['hsa-partial-self-funded', 'group-b'],
    boundary: { dimension: 'hsa self-funded', relation: 'below' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 300_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-023',
    title: 'Employer HSA contribution ($2,000 employer pre-tax -> $0 additional above-the-line deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['hsa-employer-only', 'group-b'],
    boundary: { dimension: 'hsa employer', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 0, employerContributionCents: 200_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-024',
    title: 'Employer + taxpayer HSA contributions ($1,000 employer + $3,300 self-funded = $3,300 deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['hsa-combined-employer-self', 'group-b'],
    boundary: { dimension: 'hsa combined', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 330_000, employerContributionCents: 100_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-025',
    title: 'Contribution exactly at annual HSA limit ($4,300 in 2025)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['hsa-exact-cap', 'group-b'],
    boundary: { dimension: 'hsa limit', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-026',
    title: 'Contribution above annual HSA limit ($5,000 self-funded -> capped at $4,300)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['hsa-above-cap', 'group-b'],
    boundary: { dimension: 'hsa limit', relation: 'above' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 500_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-027',
    title: 'Individual HDHP coverage ($4,300 max in 2025)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['hsa-individual-coverage', 'group-b'],
    boundary: { dimension: 'hsa individual', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_500_000, box2FederalIncomeTaxWithheldCents: 550_000, box3SocialSecurityWagesCents: 5_500_000, box4SocialSecurityTaxWithheldCents: 341_000, box5MedicareWagesCents: 5_500_000, box6MedicareTaxWithheldCents: 79_750 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 30, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-028',
    title: 'Family HDHP coverage ($8,550 max in 2025)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['hsa-family-coverage', 'group-b'],
    boundary: { dimension: 'hsa family', relation: 'exact' },
    input: baseInput('married_jointly', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 9_000_000, box2FederalIncomeTaxWithheldCents: 900_000, box3SocialSecurityWagesCents: 9_000_000, box4SocialSecurityTaxWithheldCents: 558_000, box5MedicareWagesCents: 9_000_000, box6MedicareTaxWithheldCents: 130_500 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'family', selfFundedContributionCents: 855_000, ageAtYearEnd: 40, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-029',
    title: 'Eligible taxpayer age 55+ ($4,300 + $1,000 catch-up = $5,300 max in 2025)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['hsa-age-55-catchup', 'group-b'],
    boundary: { dimension: 'hsa catchup', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 530_000, ageAtYearEnd: 56, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-030',
    title: 'Spouses both eligible for catch-up contributions ($8,550 family + $1,000 primary + $1,000 spouse = $10,550 total)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['hsa-dual-catchup', 'group-b'],
    boundary: { dimension: 'hsa dual catchup', relation: 'exact' },
    input: baseInput('married_jointly', {
      w2Records: [
        { id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 7_000_000, box2FederalIncomeTaxWithheldCents: 700_000, box3SocialSecurityWagesCents: 7_000_000, box4SocialSecurityTaxWithheldCents: 434_000, box5MedicareWagesCents: 7_000_000, box6MedicareTaxWithheldCents: 101_500 },
        { id: 'w2-2', employerId: 'emp-2', recipient: 'spouse', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 },
      ],
      hsaContributions: [
        { id: 'hsa-1', recipient: 'primary', coverageType: 'family', selfFundedContributionCents: 955_000, ageAtYearEnd: 57, eligibleMonthsCount: 12 },
        { id: 'hsa-2', recipient: 'spouse', coverageType: 'individual', selfFundedContributionCents: 100_000, ageAtYearEnd: 56, eligibleMonthsCount: 12 },
      ],
    }),
  },
  {
    id: 'FED-ADJ-031',
    title: 'Taxpayer becomes eligible partway through year (6 months eligible = $2,150 prorated cap)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['hsa-partial-year-eligible', 'group-b'],
    boundary: { dimension: 'months eligible', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 215_000, ageAtYearEnd: 30, eligibleMonthsCount: 6 }],
    }),
  },
  {
    id: 'FED-ADJ-032',
    title: 'Taxpayer loses HSA eligibility during year (4 months eligible = $1,433 prorated cap)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['hsa-lost-eligibility', 'group-b'],
    boundary: { dimension: 'months eligible', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 143_333, ageAtYearEnd: 30, eligibleMonthsCount: 4 }],
    }),
  },
  {
    id: 'FED-ADJ-033',
    title: 'HSA contribution with Medicare enrollment ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['hsa-medicare-disallowed', 'group-b'],
    boundary: { dimension: 'medicare enrollment', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_000_000, box2FederalIncomeTaxWithheldCents: 400_000, box3SocialSecurityWagesCents: 4_000_000, box4SocialSecurityTaxWithheldCents: 248_000, box5MedicareWagesCents: 4_000_000, box6MedicareTaxWithheldCents: 58_000 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 66, eligibleMonthsCount: 12, isEnrolledInMedicare: true }],
    }),
  },
  {
    id: 'FED-ADJ-034',
    title: 'HSA contribution with disqualifying non-HDHP coverage ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['hsa-disqualifying-coverage', 'group-b'],
    boundary: { dimension: 'disqualifying coverage', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 30, eligibleMonthsCount: 12, hasDisqualifyingNonHdhpCoverage: true }],
    }),
  },
  {
    id: 'FED-ADJ-035',
    title: 'HSA contribution combined with Schedule C income ($60,000 profit + $4,300 HSA)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['hsa-schedule-c-integration', 'group-b'],
    boundary: { dimension: 'schedule c and hsa', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 7_500_000, ordinaryExpensesCents: 1_500_000, netProfitCents: 6_000_000 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
    }),
  },

  // Group C: Student Loan Interest (FED-ADJ-036 through FED-ADJ-050)
  {
    id: 'FED-ADJ-036',
    title: 'Eligible taxpayer with qualifying student-loan interest ($1,800 paid, fully deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['student-loan-eligible', 'group-c'],
    boundary: { dimension: 'student loan interest', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 180_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-037',
    title: 'Student loan interest below annual maximum ($1,200 paid on $2,500 cap)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['student-loan-below-cap', 'group-c'],
    boundary: { dimension: 'student loan cap', relation: 'below' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 120_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-038',
    title: 'Student loan interest exactly at maximum ($2,500 paid in 2025)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['student-loan-exact-cap', 'group-c'],
    boundary: { dimension: 'student loan cap', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-039',
    title: 'Student loan interest above maximum ($4,000 paid -> capped at $2,500)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['student-loan-above-cap', 'group-c'],
    boundary: { dimension: 'student loan cap', relation: 'above' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 400_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-040',
    title: 'Income below phase-out range (Single, $60,000 MAGI < $85,000 start -> full deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['student-loan-below-phaseout', 'group-c'],
    boundary: { dimension: 'phaseout start', relation: 'below' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-041',
    title: 'Income inside phase-out range (Single, $92,500 MAGI -> 50% reduction = $1,250 allowed)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['student-loan-phaseout-mid', 'group-c'],
    boundary: { dimension: 'phaseout midpoint', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 9_250_000, box2FederalIncomeTaxWithheldCents: 1_100_000, box3SocialSecurityWagesCents: 9_250_000, box4SocialSecurityTaxWithheldCents: 573_500, box5MedicareWagesCents: 9_250_000, box6MedicareTaxWithheldCents: 134_125 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-042',
    title: 'Income exactly at phase-out start boundary (Single, $85,000 MAGI -> full $2,500 allowed)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['student-loan-phaseout-start', 'group-c'],
    boundary: { dimension: 'phaseout start', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 8_500_000, box2FederalIncomeTaxWithheldCents: 950_000, box3SocialSecurityWagesCents: 8_500_000, box4SocialSecurityTaxWithheldCents: 527_000, box5MedicareWagesCents: 8_500_000, box6MedicareTaxWithheldCents: 123_250 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-043',
    title: 'Income above phase-out range (Single, $105,000 MAGI > $100,000 end -> $0 allowed)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['student-loan-phaseout-end', 'group-c'],
    boundary: { dimension: 'phaseout end', relation: 'above' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 10_500_000, box2FederalIncomeTaxWithheldCents: 1_400_000, box3SocialSecurityWagesCents: 10_500_000, box4SocialSecurityTaxWithheldCents: 651_000, box5MedicareWagesCents: 10_500_000, box6MedicareTaxWithheldCents: 152_250 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-044',
    title: 'MFJ taxpayer with student loan interest ($140,000 joint income < $170,000 start -> full $2,500 allowed)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['student-loan-mfj', 'group-c'],
    boundary: { dimension: 'mfj phaseout', relation: 'below' },
    input: baseInput('married_jointly', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 14_000_000, box2FederalIncomeTaxWithheldCents: 1_500_000, box3SocialSecurityWagesCents: 14_000_000, box4SocialSecurityTaxWithheldCents: 868_000, box5MedicareWagesCents: 14_000_000, box6MedicareTaxWithheldCents: 203_000 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-045',
    title: 'MFS taxpayer where deduction is strictly unavailable under IRC §221(e)(1) ($0 allowed)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['student-loan-mfs-disallowed', 'group-c'],
    boundary: { dimension: 'mfs status', relation: 'invalid' },
    input: baseInput('married_separately', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-046',
    title: 'Student loan interest paid by taxpayer for qualifying borrower relationship (full $2,500 allowed)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['student-loan-qualifying-borrower', 'group-c'],
    boundary: { dimension: 'qualifying borrower', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_500_000, box2FederalIncomeTaxWithheldCents: 550_000, box3SocialSecurityWagesCents: 5_500_000, box4SocialSecurityTaxWithheldCents: 341_000, box5MedicareWagesCents: 5_500_000, box6MedicareTaxWithheldCents: 79_750 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-047',
    title: 'Student loan interest paid by third party non-dependent ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['student-loan-third-party-disallowed', 'group-c'],
    boundary: { dimension: 'third party payment', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_500_000, box2FederalIncomeTaxWithheldCents: 550_000, box3SocialSecurityWagesCents: 5_500_000, box4SocialSecurityTaxWithheldCents: 341_000, box5MedicareWagesCents: 5_500_000, box6MedicareTaxWithheldCents: 79_750 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true, paidByThirdPartyNonDependent: true },
    }),
  },
  {
    id: 'FED-ADJ-048',
    title: 'Non-qualified personal loan interest entered as student loan ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['student-loan-non-qualified', 'group-c'],
    boundary: { dimension: 'loan qualification', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_500_000, box2FederalIncomeTaxWithheldCents: 550_000, box3SocialSecurityWagesCents: 5_500_000, box4SocialSecurityTaxWithheldCents: 341_000, box5MedicareWagesCents: 5_500_000, box6MedicareTaxWithheldCents: 79_750 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: false },
    }),
  },
  {
    id: 'FED-ADJ-049',
    title: 'Student-loan interest + W-2 income ($60,000 W-2, $2,000 interest -> $58,000 AGI)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['student-loan-w2-integration', 'group-c'],
    boundary: { dimension: 'w2 and student loan', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 200_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-050',
    title: 'Student-loan interest + Schedule C income ($70,000 profit, $2,500 interest)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['student-loan-schedule-c', 'group-c'],
    boundary: { dimension: 'schedule c and student loan', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 8_500_000, ordinaryExpensesCents: 1_500_000, netProfitCents: 7_000_000 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },

  // Group D: Self-Employed Health Insurance (FED-ADJ-051 through FED-ADJ-060)
  {
    id: 'FED-ADJ-051',
    title: 'Self-employed taxpayer with qualifying health insurance premium ($6,000 premium on $50,000 profit)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['se-health-eligible', 'group-d'],
    boundary: { dimension: 'se health premium', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 6_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 5_000_000 }],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 600_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'FED-ADJ-052',
    title: 'Schedule C profit greater than insurance premium ($80,000 profit, $7,200 premium -> full $7,200 allowed)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['se-health-profit-exceeds-premium', 'group-d'],
    boundary: { dimension: 'se health cap', relation: 'below' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 9_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 8_000_000 }],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 720_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'FED-ADJ-053',
    title: 'Schedule C profit less than insurance premium ($5,000 profit minus $353 SE tax cap -> capped at remaining net profit)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['se-health-capped-by-profit', 'group-d'],
    boundary: { dimension: 'se profit cap', relation: 'exact' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 1_000_000, ordinaryExpensesCents: 500_000, netProfitCents: 500_000 }],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 800_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'FED-ADJ-054',
    title: 'Schedule C loss results in $0 self-employed health insurance deduction under IRC §162(l)(2)(A)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['se-health-loss-disallowed', 'group-d'],
    boundary: { dimension: 'business loss', relation: 'invalid' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 1_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: -1_000_000 }],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 600_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'FED-ADJ-055',
    title: 'Multiple Schedule C businesses ($50k profit Biz 1 + $30k profit Biz 2 with $8,000 health premium)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['se-health-multiple-businesses', 'group-d'],
    boundary: { dimension: 'multiple businesses', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [
        { businessId: 'biz-1', grossReceiptsCents: 6_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 5_000_000 },
        { businessId: 'biz-2', grossReceiptsCents: 4_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 3_000_000 },
      ],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 800_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'FED-ADJ-056',
    title: 'Health insurance deduction + W-2 income (W-2 $40k + Schedule C $60k + $6k premium)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['se-health-w2-integration', 'group-d'],
    boundary: { dimension: 'w2 and se health', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_000_000, box2FederalIncomeTaxWithheldCents: 400_000, box3SocialSecurityWagesCents: 4_000_000, box4SocialSecurityTaxWithheldCents: 248_000, box5MedicareWagesCents: 4_000_000, box6MedicareTaxWithheldCents: 58_000 }],
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 7_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 6_000_000 }],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 600_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'FED-ADJ-057',
    title: 'Health insurance deduction disallowed when spouse offers employer-sponsored coverage ($0 allowed)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['se-health-spouse-plan-disallowed', 'group-d'],
    boundary: { dimension: 'spousal employer plan', relation: 'invalid' },
    input: baseInput('married_jointly', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-2', recipient: 'spouse', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 8_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 6_000_000 }],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 600_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: true }],
    }),
  },
  {
    id: 'FED-ADJ-058',
    title: 'Taxpayer eligible for subsidized employer-sponsored coverage is disallowed SE health deduction ($0 allowed)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['se-health-own-plan-disallowed', 'group-d'],
    boundary: { dimension: 'own employer plan', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 5_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 4_000_000 }],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 480_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: true }],
    }),
  },
  {
    id: 'FED-ADJ-059',
    title: 'Partial-year insurance coverage (8 months covered on $9,600 annual = $6,400 allowed)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['se-health-partial-year', 'group-d'],
    boundary: { dimension: 'months covered', relation: 'exact' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 7_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 6_000_000 }],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 960_000, eligibleMonthsCount: 8, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'FED-ADJ-060',
    title: 'Multiple qualifying insurance policies (Medical $6,000 + Dental $1,200 = $7,200 total)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['se-health-multiple-policies', 'group-d'],
    boundary: { dimension: 'multiple policies', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 8_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 7_000_000 }],
      selfEmployedHealthInsurance: [
        { id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 600_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false },
        { id: 'se-hi-2', businessId: 'biz-1', annualPremiumPaidCents: 120_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false },
      ],
    }),
  },

  // Group E: Self-Employed Retirement Contributions (FED-ADJ-061 through FED-ADJ-070)
  {
    id: 'FED-ADJ-061',
    title: 'SEP contribution from Schedule C income ($100k profit -> 20% of net compensation base = $18,587 max)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['sep-ira-normal', 'group-e'],
    boundary: { dimension: 'sep contribution', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 12_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 10_000_000 }],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 1_500_000, ageAtYearEnd: 40 })],
    }),
  },
  {
    id: 'FED-ADJ-062',
    title: 'SEP contribution at calculated maximum ($100k profit -> exactly $18,587 claimed)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['sep-ira-exact-max', 'group-e'],
    boundary: { dimension: 'sep 20% cap', relation: 'exact' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 12_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 10_000_000 }],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 1_858_704, ageAtYearEnd: 40 })],
    }),
  },
  {
    id: 'FED-ADJ-063',
    title: 'SEP contribution above calculated maximum ($25,000 contributed -> capped at $18,587)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['sep-ira-above-max', 'group-e'],
    boundary: { dimension: 'sep 20% cap', relation: 'above' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 12_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 10_000_000 }],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 2_500_000, ageAtYearEnd: 40 })],
    }),
  },
  {
    id: 'FED-ADJ-064',
    title: 'Solo 401(k) contribution ($23,500 elective deferral in 2025 on $80k profit)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['solo-401k-elective', 'group-e'],
    boundary: { dimension: 'solo 401k elective', relation: 'exact' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 10_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 8_000_000 }],
      selfEmployedRetirement: [verifiedSolo401kRetirement({ id: 'ret-1', businessId: 'biz-1', solo401kElectiveDeferralCents: 2_350_000, ageAtYearEnd: 35 })],
    }),
  },
  {
    id: 'FED-ADJ-065',
    title: 'Solo 401(k) employee elective contribution with age 50+ catch-up ($23,500 + $7,500 = $31,000 max in 2025)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['solo-401k-catchup', 'group-e'],
    boundary: { dimension: 'solo 401k catchup', relation: 'exact' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 12_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 10_000_000 }],
      selfEmployedRetirement: [verifiedSolo401kRetirement({ id: 'ret-1', businessId: 'biz-1', solo401kElectiveDeferralCents: 3_100_000, ageAtYearEnd: 55 })],
    }),
  },
  {
    id: 'FED-ADJ-066',
    title: 'Solo 401(k) employer profit sharing contribution ($15,000 profit sharing)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['solo-401k-profit-sharing', 'group-e'],
    boundary: { dimension: 'profit sharing', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 12_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 10_000_000 }],
      selfEmployedRetirement: [verifiedSolo401kRetirement({ id: 'ret-1', businessId: 'biz-1', solo401kEmployerProfitSharingCents: 1_500_000, ageAtYearEnd: 40 })],
    }),
  },
  {
    id: 'FED-ADJ-067',
    title: 'Employee + employer contribution combined in Solo 401(k) ($23,500 elective + $10,000 employer = $33,500 total)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['solo-401k-combined', 'group-e'],
    boundary: { dimension: 'solo 401k combined', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 14_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 12_000_000 }],
      selfEmployedRetirement: [verifiedSolo401kRetirement({ id: 'ret-1', businessId: 'biz-1', solo401kElectiveDeferralCents: 2_350_000, solo401kEmployerProfitSharingCents: 1_000_000, ageAtYearEnd: 40 })],
    }),
  },
  {
    id: 'FED-ADJ-068',
    title: 'Multiple self-employed businesses SEP contribution requires plan-by-business allocation evidence (prototype deduction blocked)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['sep-multiple-businesses', 'group-e'],
    boundary: { dimension: 'multi-biz retirement allocation', relation: 'invalid' },
    input: baseInput('single', {
      scheduleCBusinesses: [
        { businessId: 'biz-1', grossReceiptsCents: 7_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 6_000_000 },
        { businessId: 'biz-2', grossReceiptsCents: 5_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 4_000_000 },
      ],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 1_000_000, ageAtYearEnd: 40 })],
    }),
  },
  {
    id: 'FED-ADJ-069',
    title: 'Retirement contribution with W-2 + Schedule C ($50k W-2 + $50k Schedule C)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['retirement-w2-schedule-c', 'group-e'],
    boundary: { dimension: 'w2 and se retirement', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 6_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 5_000_000 }],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 800_000, ageAtYearEnd: 35 })],
    }),
  },
  {
    id: 'FED-ADJ-070',
    title: 'Retirement contribution with Schedule C loss ($0 contribution allowed under IRC §404(a)(8))',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['retirement-loss-disallowed', 'group-e'],
    boundary: { dimension: 'business loss', relation: 'invalid' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 1_000_000, ordinaryExpensesCents: 3_000_000, netProfitCents: -2_000_000 }],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 1_000_000, ageAtYearEnd: 35 })],
    }),
  },

  // Group F: Educator Expense (FED-ADJ-071 through FED-ADJ-080)
  {
    id: 'FED-ADJ-071',
    title: 'Eligible educator below annual limit ($200 expenses on $300 cap)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['educator-below-cap', 'group-f'],
    boundary: { dimension: 'educator cap', relation: 'below' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_500_000, box2FederalIncomeTaxWithheldCents: 450_000, box3SocialSecurityWagesCents: 4_500_000, box4SocialSecurityTaxWithheldCents: 279_000, box5MedicareWagesCents: 4_500_000, box6MedicareTaxWithheldCents: 65_250 }],
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 20_000, meetsK12HoursRequirement: true }],
    }),
  },
  {
    id: 'FED-ADJ-072',
    title: 'Eligible educator exactly at limit ($300 in 2025)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['educator-exact-cap', 'group-f'],
    boundary: { dimension: 'educator cap', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_500_000, box2FederalIncomeTaxWithheldCents: 450_000, box3SocialSecurityWagesCents: 4_500_000, box4SocialSecurityTaxWithheldCents: 279_000, box5MedicareWagesCents: 4_500_000, box6MedicareTaxWithheldCents: 65_250 }],
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true }],
    }),
  },
  {
    id: 'FED-ADJ-073',
    title: 'Eligible educator above limit ($500 expenses -> capped at $300)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['educator-above-cap', 'group-f'],
    boundary: { dimension: 'educator cap', relation: 'above' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_500_000, box2FederalIncomeTaxWithheldCents: 450_000, box3SocialSecurityWagesCents: 4_500_000, box4SocialSecurityTaxWithheldCents: 279_000, box5MedicareWagesCents: 4_500_000, box6MedicareTaxWithheldCents: 65_250 }],
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 50_000, meetsK12HoursRequirement: true }],
    }),
  },
  {
    id: 'FED-ADJ-074',
    title: 'Two qualifying educators filing jointly ($300 + $300 = $600 joint maximum)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['educator-joint-max', 'group-f'],
    boundary: { dimension: 'joint educator cap', relation: 'exact' },
    input: baseInput('married_jointly', {
      w2Records: [
        { id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_500_000, box2FederalIncomeTaxWithheldCents: 450_000, box3SocialSecurityWagesCents: 4_500_000, box4SocialSecurityTaxWithheldCents: 279_000, box5MedicareWagesCents: 4_500_000, box6MedicareTaxWithheldCents: 65_250 },
        { id: 'w2-2', employerId: 'school-2', recipient: 'spouse', box1FederalTaxableWagesCents: 4_500_000, box2FederalIncomeTaxWithheldCents: 450_000, box3SocialSecurityWagesCents: 4_500_000, box4SocialSecurityTaxWithheldCents: 279_000, box5MedicareWagesCents: 4_500_000, box6MedicareTaxWithheldCents: 65_250 },
      ],
      educatorExpenses: [
        { id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true },
        { id: 'edu-2', recipient: 'spouse', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true },
      ],
    }),
  },
  {
    id: 'FED-ADJ-075',
    title: 'Educator who does not satisfy 900-hour eligibility requirement ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['educator-hours-disallowed', 'group-f'],
    boundary: { dimension: 'hours requirement', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 3_000_000, box2FederalIncomeTaxWithheldCents: 300_000, box3SocialSecurityWagesCents: 3_000_000, box4SocialSecurityTaxWithheldCents: 186_000, box5MedicareWagesCents: 3_000_000, box6MedicareTaxWithheldCents: 43_500 }],
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: false }],
    }),
  },
  {
    id: 'FED-ADJ-076',
    title: 'Qualified classroom expenses (books, supplies, software -> $280 deducted)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['educator-qualified-supplies', 'group-f'],
    boundary: { dimension: 'classroom expenses', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_500_000, box2FederalIncomeTaxWithheldCents: 450_000, box3SocialSecurityWagesCents: 4_500_000, box4SocialSecurityTaxWithheldCents: 279_000, box5MedicareWagesCents: 4_500_000, box6MedicareTaxWithheldCents: 65_250 }],
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 28_000, meetsK12HoursRequirement: true }],
    }),
  },
  {
    id: 'FED-ADJ-077',
    title: 'Non-qualified personal expenses entered as educator expense ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['educator-non-qualified', 'group-f'],
    boundary: { dimension: 'expense qualification', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_500_000, box2FederalIncomeTaxWithheldCents: 450_000, box3SocialSecurityWagesCents: 4_500_000, box4SocialSecurityTaxWithheldCents: 279_000, box5MedicareWagesCents: 4_500_000, box6MedicareTaxWithheldCents: 65_250 }],
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 0, nonQualifiedPersonalExpensesCents: 30_000, meetsK12HoursRequirement: true }],
    }),
  },
  {
    id: 'FED-ADJ-078',
    title: 'Educator expense + standard deduction ($45k W-2 - $300 educator = $44,700 AGI, then standard deduction applied)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['educator-standard-deduction', 'group-f'],
    boundary: { dimension: 'standard deduction interaction', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_500_000, box2FederalIncomeTaxWithheldCents: 450_000, box3SocialSecurityWagesCents: 4_500_000, box4SocialSecurityTaxWithheldCents: 279_000, box5MedicareWagesCents: 4_500_000, box6MedicareTaxWithheldCents: 65_250 }],
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true }],
    }),
  },
  {
    id: 'FED-ADJ-079',
    title: 'Educator expense + Schedule C activity ($40k W-2 teacher + $15k tutoring Schedule C)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['educator-schedule-c', 'group-f'],
    boundary: { dimension: 'w2 and schedule c educator', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_000_000, box2FederalIncomeTaxWithheldCents: 400_000, box3SocialSecurityWagesCents: 4_000_000, box4SocialSecurityTaxWithheldCents: 248_000, box5MedicareWagesCents: 4_000_000, box6MedicareTaxWithheldCents: 58_000 }],
      scheduleCBusinesses: [{ businessId: 'biz-tutoring', grossReceiptsCents: 2_000_000, ordinaryExpensesCents: 500_000, netProfitCents: 1_500_000 }],
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true }],
    }),
  },
  {
    id: 'FED-ADJ-080',
    title: 'Educator expense boundary test ($299 vs $300 vs $301)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['educator-boundary-exact', 'group-f'],
    boundary: { dimension: 'educator limit', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true }],
    }),
  },

  // Group G: Other Above-The-Line Adjustments (FED-ADJ-081 through FED-ADJ-090)
  {
    id: 'FED-ADJ-081',
    title: 'Alimony paid under pre-2019 divorce decree ($12,000 deductible under IRC §215)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['alimony-pre-2019', 'group-g'],
    boundary: { dimension: 'divorce decree date', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 8_000_000, box2FederalIncomeTaxWithheldCents: 800_000, box3SocialSecurityWagesCents: 8_000_000, box4SocialSecurityTaxWithheldCents: 496_000, box5MedicareWagesCents: 8_000_000, box6MedicareTaxWithheldCents: 116_000 }],
      otherAdjustments: {
        alimonyPaidCents: 1_200_000,
        alimonyAgreementDate: '2017-06-15',
        legacyAlimonyEligibilityVerified: true,
        post2018ModificationAppliesTcjaTreatment: false,
      },
    }),
  },
  {
    id: 'FED-ADJ-082',
    title: 'Alimony agreement governed by post-2018 TCJA rules ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['alimony-post-2018-disallowed', 'group-g'],
    boundary: { dimension: 'tcja alimony', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 8_000_000, box2FederalIncomeTaxWithheldCents: 800_000, box3SocialSecurityWagesCents: 8_000_000, box4SocialSecurityTaxWithheldCents: 496_000, box5MedicareWagesCents: 8_000_000, box6MedicareTaxWithheldCents: 116_000 }],
      otherAdjustments: { alimonyPaidCents: 1_200_000, alimonyAgreementDate: '2020-01-01' },
    }),
  },
  {
    id: 'FED-ADJ-083',
    title: 'Penalty on early withdrawal of savings ($450 early CD withdrawal penalty on Form 1099-INT box 2)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['early-withdrawal-penalty', 'group-g'],
    boundary: { dimension: 'penalty adjustment', relation: 'normal' },
    input: baseInput('single', {
      interestIncomeCents: 1_000_000,
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      otherAdjustments: { earlyWithdrawalPenaltyCents: 45_000 },
    }),
  },
  {
    id: 'FED-ADJ-084',
    title: 'Qualified military reservist travel expenses ($1,500 adjustment under IRC §62(a)(2)(E))',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['military-reservist-travel', 'group-g'],
    boundary: { dimension: 'military travel', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'us-military', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      otherAdjustments: { militaryReservistTravelCents: 150_000 },
    }),
  },
  {
    id: 'FED-ADJ-085',
    title: 'Self-employed retirement contribution adjustment ($10,000 SEP)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['adjustment-sep', 'group-g'],
    boundary: { dimension: 'sep deduction', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 8_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 7_000_000 }],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 1_000_000, ageAtYearEnd: 40 })],
    }),
  },
  {
    id: 'FED-ADJ-086',
    title: 'Self-employed health insurance adjustment ($5,000 premium)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['adjustment-health-ins', 'group-g'],
    boundary: { dimension: 'health ins deduction', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 7_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 6_000_000 }],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 500_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'FED-ADJ-087',
    title: 'HSA deduction adjustment ($4,300)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['adjustment-hsa', 'group-g'],
    boundary: { dimension: 'hsa deduction', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 30, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-088',
    title: 'Traditional IRA deduction adjustment ($7,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['adjustment-ira', 'group-g'],
    boundary: { dimension: 'ira deduction', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-089',
    title: 'Student-loan interest deduction adjustment ($2,500)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['adjustment-student-loan', 'group-g'],
    boundary: { dimension: 'student loan deduction', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-090',
    title: 'Multiple simultaneous adjustments (HSA $4.3k + IRA $7k + Student Loan $2.5k + Educator $300 + Early CD $200 = $14,300)',
    layer: 'integration',
    scenarioClass: 'normal',
    tags: ['multiple-simultaneous-adjustments', 'group-g'],
    boundary: { dimension: 'aggregate adjustments', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 7_000_000, box2FederalIncomeTaxWithheldCents: 700_000, box3SocialSecurityWagesCents: 7_000_000, box4SocialSecurityTaxWithheldCents: 434_000, box5MedicareWagesCents: 7_000_000, box6MedicareTaxWithheldCents: 101_500 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 30, eligibleMonthsCount: 12 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true }],
      otherAdjustments: { earlyWithdrawalPenaltyCents: 20_000 },
    }),
  },

  // Group H: AGI Interaction Scenarios (FED-ADJ-091 through FED-ADJ-100)
  {
    id: 'FED-ADJ-091',
    title: 'W-2 + IRA deduction ($70,000 W-2 - $7,000 IRA = $63,000 AGI)',
    layer: 'integration',
    scenarioClass: 'normal',
    tags: ['w2-ira-agi', 'group-h'],
    boundary: { dimension: 'agi calculation', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 7_000_000, box2FederalIncomeTaxWithheldCents: 700_000, box3SocialSecurityWagesCents: 7_000_000, box4SocialSecurityTaxWithheldCents: 434_000, box5MedicareWagesCents: 7_000_000, box6MedicareTaxWithheldCents: 101_500 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'FED-ADJ-092',
    title: 'W-2 + HSA deduction ($65,000 W-2 - $4,300 HSA = $60,700 AGI)',
    layer: 'integration',
    scenarioClass: 'normal',
    tags: ['w2-hsa-agi', 'group-h'],
    boundary: { dimension: 'agi calculation', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_500_000, box2FederalIncomeTaxWithheldCents: 650_000, box3SocialSecurityWagesCents: 6_500_000, box4SocialSecurityTaxWithheldCents: 403_000, box5MedicareWagesCents: 6_500_000, box6MedicareTaxWithheldCents: 94_250 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 30, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-093',
    title: 'W-2 + student-loan interest ($60,000 W-2 - $2,500 student loan = $57,500 AGI)',
    layer: 'integration',
    scenarioClass: 'normal',
    tags: ['w2-student-loan-agi', 'group-h'],
    boundary: { dimension: 'agi calculation', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'FED-ADJ-094',
    title: 'Schedule C + SEP + SE-tax deduction ($100k profit -> SE tax $14,130, half SE tax $7,065, SEP $15,000 -> AGI $77,935)',
    layer: 'integration',
    scenarioClass: 'normal',
    tags: ['schedule-c-sep-se-tax', 'group-h'],
    boundary: { dimension: 'se adjustments', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 12_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 10_000_000 }],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 1_500_000, ageAtYearEnd: 40 })],
    }),
  },
  {
    id: 'FED-ADJ-095',
    title: 'Schedule C + health insurance + SE-tax deduction ($80k profit, $6,000 health premium)',
    layer: 'integration',
    scenarioClass: 'normal',
    tags: ['schedule-c-health-se-tax', 'group-h'],
    boundary: { dimension: 'se adjustments', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 10_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 8_000_000 }],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 600_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'FED-ADJ-096',
    title: 'W-2 + Schedule C + IRA + HSA ($50k W-2 + $40k Schedule C - half SE tax - $7k IRA - $4.3k HSA)',
    layer: 'integration',
    scenarioClass: 'normal',
    tags: ['w2-schedule-c-ira-hsa', 'group-h'],
    boundary: { dimension: 'complex agi', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 5_000_000, ordinaryExpensesCents: 1_000_000, netProfitCents: 4_000_000 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 30, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-097',
    title: 'MFJ + two spouses adjustments ($14k joint IRA + $8.55k family HSA + $600 joint educator = $23,150 adjustments)',
    layer: 'integration',
    scenarioClass: 'normal',
    tags: ['mfj-dual-spouses-adjustments', 'group-h'],
    boundary: { dimension: 'joint adjustments', relation: 'normal' },
    input: baseInput('married_jointly', {
      w2Records: [
        { id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 },
        { id: 'w2-2', employerId: 'school-2', recipient: 'spouse', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 },
      ],
      traditionalIra: [
        { id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 35 },
        { id: 'ira-2', recipient: 'spouse', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 34 },
      ],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'family', selfFundedContributionCents: 855_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
      educatorExpenses: [
        { id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true },
        { id: 'edu-2', recipient: 'spouse', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true },
      ],
    }),
  },
  {
    id: 'FED-ADJ-098',
    title: 'Multiple adjustments crossing downstream credit phase-out ($205,000 W-2 with $10,000 adjustments -> preserves full CTC)',
    layer: 'integration',
    scenarioClass: 'boundary',
    tags: ['adjustments-preserve-ctc', 'group-h'],
    boundary: { dimension: 'credit phaseout threshold', relation: 'below' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 20_500_000, box2FederalIncomeTaxWithheldCents: 3_000_000, box3SocialSecurityWagesCents: 17_610_000, box4SocialSecurityTaxWithheldCents: 1_091_820, box5MedicareWagesCents: 20_500_000, box6MedicareTaxWithheldCents: 297_250 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 35 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
      creditFacts: { ctcEligibilityVerified: true, qualifyingChildrenForCtc: 1 },
    }),
  },
  {
    id: 'FED-ADJ-099',
    title: 'Multiple adjustments crossing an NIIT threshold ($208,000 income - $11,300 adjustments brings AGI < $200k -> eliminates NIIT)',
    layer: 'integration',
    scenarioClass: 'boundary',
    tags: ['adjustments-eliminate-niit', 'group-h'],
    boundary: { dimension: 'niit threshold', relation: 'below' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 17_000_000, box2FederalIncomeTaxWithheldCents: 2_500_000, box3SocialSecurityWagesCents: 17_000_000, box4SocialSecurityTaxWithheldCents: 1_054_000, box5MedicareWagesCents: 17_000_000, box6MedicareTaxWithheldCents: 246_500 }],
      longTermCapitalGainCents: 3_800_000,
      netInvestmentIncomeCents: 3_800_000,
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 35 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
    }),
  },
  {
    id: 'FED-ADJ-100',
    title: 'Multiple adjustments crossing an AMT / High Earner threshold ($250k Schedule C profit with full adjustments)',
    layer: 'integration',
    scenarioClass: 'normal',
    tags: ['adjustments-high-earner-amt', 'group-h'],
    boundary: { dimension: 'high earner flow', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 30_000_000, ordinaryExpensesCents: 5_000_000, netProfitCents: 25_000_000 }],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 4_500_000, ageAtYearEnd: 45 })],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 1_200_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
];

export const FEDERAL_ADJUSTMENTS_PHASE4_CROSS_ENGINE_SCENARIOS: readonly FederalAdjustmentsScenarioDraft[] = [
  {
    id: 'ADJ-X-001',
    title: 'Schedule C -> SE Tax -> SE Deduction -> SEP -> Health Ins -> AGI -> QBI Pipeline',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['cross-engine-schedule-c-qbi'],
    boundary: { dimension: 'pipeline', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 15_000_000, ordinaryExpensesCents: 3_000_000, netProfitCents: 12_000_000 }],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 2_000_000, ageAtYearEnd: 40 })],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 800_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'ADJ-X-002',
    title: 'W-2 -> HSA -> IRA -> Student Loan -> AGI -> CTC & EITC Phaseouts',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['cross-engine-w2-credits'],
    boundary: { dimension: 'credits propagation', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 30, eligibleMonthsCount: 12 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 30 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
      creditFacts: { ctcEligibilityVerified: true, qualifyingChildrenForCtc: 1 },
    }),
  },
  {
    id: 'ADJ-X-003',
    title: 'Solo 401(k) Elective + Employer Profit Sharing + Health Insurance on $150,000 Schedule C',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['cross-engine-solo-401k-full'],
    boundary: { dimension: 'solo 401k integration', relation: 'normal' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 18_000_000, ordinaryExpensesCents: 3_000_000, netProfitCents: 15_000_000 }],
      selfEmployedRetirement: [verifiedSolo401kRetirement({ id: 'ret-1', businessId: 'biz-1', solo401kElectiveDeferralCents: 2_350_000, solo401kEmployerProfitSharingCents: 2_500_000, ageAtYearEnd: 40 })],
      selfEmployedHealthInsurance: [{ id: 'se-hi-1', businessId: 'biz-1', annualPremiumPaidCents: 1_000_000, eligibleMonthsCount: 12, taxpayerOrSpouseEligibleForEmployerPlan: false }],
    }),
  },
  {
    id: 'ADJ-X-004',
    title: 'Dual-earner MFJ with W-2, Schedule C, 2 IRAs, Family HSA, 2 Educator deductions',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['cross-engine-mfj-comprehensive'],
    boundary: { dimension: 'comprehensive mfj', relation: 'normal' },
    input: baseInput('married_jointly', {
      w2Records: [{ id: 'w2-1', employerId: 'school-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      scheduleCBusinesses: [{ businessId: 'biz-spouse', grossReceiptsCents: 8_000_000, ordinaryExpensesCents: 2_000_000, netProfitCents: 6_000_000 }],
      traditionalIra: [
        { id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 35 },
        { id: 'ira-2', recipient: 'spouse', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 34 },
      ],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'family', selfFundedContributionCents: 855_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
      educatorExpenses: [
        { id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true },
        { id: 'edu-2', recipient: 'spouse', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: true },
      ],
    }),
  },
  {
    id: 'ADJ-X-005',
    title: 'Adjustments eliminating Additional Medicare Tax ($210,000 Medicare earnings - adjustments)',
    layer: 'engine',
    scenarioClass: 'boundary',
    tags: ['cross-engine-additional-medicare'],
    boundary: { dimension: 'medicare tax threshold', relation: 'normal' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 21_000_000, box2FederalIncomeTaxWithheldCents: 3_500_000, box3SocialSecurityWagesCents: 17_610_000, box4SocialSecurityTaxWithheldCents: 1_091_820, box5MedicareWagesCents: 21_000_000, box6MedicareTaxWithheldCents: 304_500 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 35, eligibleMonthsCount: 12 }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: false, ageAtYearEnd: 35 }],
    }),
  },
];

export const FEDERAL_ADJUSTMENTS_PHASE4_NEGATIVE_SCENARIOS: readonly FederalAdjustmentsScenarioDraft[] = [
  {
    id: 'ADJ-NEG-001',
    title: 'MFS student loan interest strictly disallowed ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative-test', 'mfs-student-loan'],
    boundary: { dimension: 'mfs status', relation: 'invalid' },
    input: baseInput('married_separately', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 4_000_000, box2FederalIncomeTaxWithheldCents: 400_000, box3SocialSecurityWagesCents: 4_000_000, box4SocialSecurityTaxWithheldCents: 248_000, box5MedicareWagesCents: 4_000_000, box6MedicareTaxWithheldCents: 58_000 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'ADJ-NEG-002',
    title: 'HSA with non-HDHP coverage strictly disallowed ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative-test', 'hsa-non-hdhp'],
    boundary: { dimension: 'coverage type', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 30, eligibleMonthsCount: 12, hasDisqualifyingNonHdhpCoverage: true }],
    }),
  },
  {
    id: 'ADJ-NEG-003',
    title: 'Post-2018 alimony paid strictly disallowed under TCJA ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative-test', 'alimony-tcja'],
    boundary: { dimension: 'decree date', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 6_000_000, box2FederalIncomeTaxWithheldCents: 600_000, box3SocialSecurityWagesCents: 6_000_000, box4SocialSecurityTaxWithheldCents: 372_000, box5MedicareWagesCents: 6_000_000, box6MedicareTaxWithheldCents: 87_000 }],
      otherAdjustments: { alimonyPaidCents: 1_000_000, alimonyAgreementDate: '2021-05-01' },
    }),
  },
  {
    id: 'ADJ-NEG-004',
    title: 'Educator expense for non-educator strictly disallowed ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative-test', 'non-educator'],
    boundary: { dimension: 'qualification', relation: 'invalid' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'bank-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      educatorExpenses: [{ id: 'edu-1', recipient: 'primary', qualifiedExpensesCents: 30_000, meetsK12HoursRequirement: false }],
    }),
  },
  {
    id: 'ADJ-NEG-005',
    title: 'Schedule C loss SE retirement contribution strictly disallowed ($0 allowed deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative-test', 'se-retirement-loss'],
    boundary: { dimension: 'business net profit', relation: 'invalid' },
    input: baseInput('single', {
      scheduleCBusinesses: [{ businessId: 'biz-1', grossReceiptsCents: 1_000_000, ordinaryExpensesCents: 2_500_000, netProfitCents: -1_500_000 }],
      selfEmployedRetirement: [verifiedSepRetirement({ id: 'ret-1', businessId: 'biz-1', sepIraContributionCents: 500_000, ageAtYearEnd: 35 })],
    }),
  },
];

export const FEDERAL_ADJUSTMENTS_PHASE4_BOUNDARY_SCENARIOS: readonly FederalAdjustmentsScenarioDraft[] = [
  {
    id: 'ADJ-BND-IRA-COVERED-START',
    title: 'IRA MAGI exactly at $79,000 covered single threshold (100% deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary-ira-start'],
    boundary: { dimension: 'ira phaseout start', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 7_900_000, box2FederalIncomeTaxWithheldCents: 800_000, box3SocialSecurityWagesCents: 7_900_000, box4SocialSecurityTaxWithheldCents: 489_800, box5MedicareWagesCents: 7_900_000, box6MedicareTaxWithheldCents: 114_550, box13RetirementPlanChecked: true }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: true, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'ADJ-BND-IRA-COVERED-END',
    title: 'IRA MAGI exactly at $89,000 covered single threshold (0% deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary-ira-end'],
    boundary: { dimension: 'ira phaseout end', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 8_900_000, box2FederalIncomeTaxWithheldCents: 1_000_000, box3SocialSecurityWagesCents: 8_900_000, box4SocialSecurityTaxWithheldCents: 551_800, box5MedicareWagesCents: 8_900_000, box6MedicareTaxWithheldCents: 129_050, box13RetirementPlanChecked: true }],
      traditionalIra: [{ id: 'ira-1', recipient: 'primary', contributionAmountCents: 700_000, isCoveredByEmployerPlan: true, ageAtYearEnd: 30 }],
    }),
  },
  {
    id: 'ADJ-BND-SLI-START',
    title: 'Student loan interest MAGI exactly at $85,000 single start (100% deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary-sli-start'],
    boundary: { dimension: 'sli phaseout start', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 8_500_000, box2FederalIncomeTaxWithheldCents: 900_000, box3SocialSecurityWagesCents: 8_500_000, box4SocialSecurityTaxWithheldCents: 527_000, box5MedicareWagesCents: 8_500_000, box6MedicareTaxWithheldCents: 123_250 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'ADJ-BND-SLI-END',
    title: 'Student loan interest MAGI exactly at $100,000 single end (0% deductible)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary-sli-end'],
    boundary: { dimension: 'sli phaseout end', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 10_000_000, box2FederalIncomeTaxWithheldCents: 1_200_000, box3SocialSecurityWagesCents: 10_000_000, box4SocialSecurityTaxWithheldCents: 620_000, box5MedicareWagesCents: 10_000_000, box6MedicareTaxWithheldCents: 145_000 }],
      studentLoanInterest: { id: 'sli-1', interestPaidCents: 250_000, isQualifyingBorrower: true, isQualifiedStudentLoan: true },
    }),
  },
  {
    id: 'ADJ-BND-HSA-EXACT-CAP',
    title: 'HSA contribution exactly at $4,300 single limit',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary-hsa-exact'],
    boundary: { dimension: 'hsa limit', relation: 'exact' },
    input: baseInput('single', {
      w2Records: [{ id: 'w2-1', employerId: 'emp-1', recipient: 'primary', box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000, box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000, box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500 }],
      hsaContributions: [{ id: 'hsa-1', recipient: 'primary', coverageType: 'individual', selfFundedContributionCents: 430_000, ageAtYearEnd: 30, eligibleMonthsCount: 12 }],
    }),
  },
];

export const FEDERAL_ADJUSTMENTS_PHASE4_SCENARIO_DRAFTS: readonly FederalAdjustmentsScenarioDraft[] = deepFreeze([
  ...FEDERAL_ADJUSTMENTS_PHASE4_BASE_SCENARIOS,
  ...FEDERAL_ADJUSTMENTS_PHASE4_CROSS_ENGINE_SCENARIOS,
  ...FEDERAL_ADJUSTMENTS_PHASE4_NEGATIVE_SCENARIOS,
  ...FEDERAL_ADJUSTMENTS_PHASE4_BOUNDARY_SCENARIOS,
]);

export const FEDERAL_ADJUSTMENTS_PHASE4_BASE_SCENARIO_COUNT = FEDERAL_ADJUSTMENTS_PHASE4_BASE_SCENARIOS.length;
export const FEDERAL_ADJUSTMENTS_PHASE4_CROSS_ENGINE_SCENARIO_COUNT = FEDERAL_ADJUSTMENTS_PHASE4_CROSS_ENGINE_SCENARIOS.length;
export const FEDERAL_ADJUSTMENTS_PHASE4_NEGATIVE_SCENARIO_COUNT = FEDERAL_ADJUSTMENTS_PHASE4_NEGATIVE_SCENARIOS.length;
export const FEDERAL_ADJUSTMENTS_PHASE4_BOUNDARY_SCENARIO_COUNT = FEDERAL_ADJUSTMENTS_PHASE4_BOUNDARY_SCENARIOS.length;
