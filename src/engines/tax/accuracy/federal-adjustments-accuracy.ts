import { createDeterministicFingerprint, deepFreeze } from './integrity';
import { createTaxRuleSetFingerprint } from './rule-registry';
import { attachRetainedFederal2025SourceSnapshot } from './federal-source-snapshots-2025';
import {
  calculateFederalForm1040Line16TaxCents,
  createFederalForm1040Line16TaxRuleEvidence,
} from './federal-ordinary-income-engine';
import type {
  TaxAuthorityCitation,
  TaxCalculationSupportAssessment,
  TaxRuleDefinition,
  TaxRulePackageManifest,
  TaxScenario,
  TaxScenarioCalculation,
  TaxScenarioEngine,
  TaxTraceRuleEvaluation,
  TaxTraceValue,
} from './types';

export const FEDERAL_ADJUSTMENTS_ACCURACY_ENGINE_ID = 'federal-adjustments-accuracy-v1';
export const FEDERAL_ADJUSTMENTS_ACCURACY_ENGINE_VERSION = '1.0.11';
export const FEDERAL_ADJUSTMENTS_ACCURACY_TAX_YEAR = 2025 as const;
export const SUPPORTED_FEDERAL_ADJUSTMENTS_TAX_YEARS = [2024, 2025, 2026] as const;
export type SupportedFederalAdjustmentsTaxYear = (typeof SUPPORTED_FEDERAL_ADJUSTMENTS_TAX_YEARS)[number];

/**
 * This implementation is a deterministic research prototype, not a released
 * federal-return calculation package. Its adjustment eligibility, MAGI,
 * retirement-plan coordination, Form 8889, credit, QBI, and return branches
 * require independent worksheet reconciliation before taxpayer use.
 */
export const FEDERAL_ADJUSTMENTS_ACCURACY_RELEASE_STATUS = 'blocked' as const;

const FORM_1040_LINE16_TAX_RULE_EVIDENCE = createFederalForm1040Line16TaxRuleEvidence(
  FEDERAL_ADJUSTMENTS_ACCURACY_TAX_YEAR,
  'federal.2025.adjustments.form-1040-line16-tax',
  ['federal.2025.adjustments.downstream-qbi-and-tax-propagation'],
);
if (!FORM_1040_LINE16_TAX_RULE_EVIDENCE) {
  throw new Error('The retained 2025 Form 1040 line 16 rule and source authority are required for Phase 4 tracing.');
}

export type FederalAdjustmentsFilingStatus =
  | 'single'
  | 'married_jointly'
  | 'married_separately'
  | 'head_of_household';

function isFederalAdjustmentsFilingStatus(value: unknown): value is FederalAdjustmentsFilingStatus {
  return value === 'single'
    || value === 'married_jointly'
    || value === 'married_separately'
    || value === 'head_of_household';
}

export type AdjustmentRecipient = 'primary' | 'spouse';

export type HsaCoverageType = 'individual' | 'family';

export interface TraditionalIraInput {
  readonly id: string;
  readonly recipient: AdjustmentRecipient;
  readonly contributionAmountCents: number;
  readonly isCoveredByEmployerPlan: boolean;
  readonly spouseIsCoveredByEmployerPlan?: boolean;
  readonly ageAtYearEnd: number;
  readonly isSpousalIra?: boolean;
}

export interface HsaContributionInput {
  readonly id: string;
  readonly recipient: AdjustmentRecipient;
  readonly coverageType: HsaCoverageType;
  readonly selfFundedContributionCents: number;
  readonly employerContributionCents?: number;
  readonly ageAtYearEnd: number;
  readonly eligibleMonthsCount: number; // 1 to 12
  readonly isEnrolledInMedicare?: boolean;
  readonly hasDisqualifyingNonHdhpCoverage?: boolean;
}

export interface StudentLoanInterestInput {
  readonly id: string;
  readonly interestPaidCents: number;
  readonly isQualifyingBorrower: boolean;
  readonly isQualifiedStudentLoan: boolean;
  readonly paidByThirdPartyNonDependent?: boolean;
}

export interface SelfEmployedHealthInsuranceInput {
  readonly id: string;
  readonly businessId: string;
  readonly annualPremiumPaidCents: number;
  readonly eligibleMonthsCount: number; // 1 to 12
  readonly taxpayerOrSpouseEligibleForEmployerPlan: boolean;
}

export interface SelfEmployedRetirementInput {
  readonly id: string;
  readonly businessId: string;
  /**
   * Explicitly confirms that the plan's taxpayer-specific eligibility,
   * establishment/timing, and plan-document requirements have been reviewed.
   * A missing or false value must not be treated as a valid SEP or qualified
   * plan deduction.
   */
  readonly planEligibilityVerified?: boolean;
  /**
   * Employer contribution rate stated in the governing plan, in basis points
   * (for example, 2,500 means 25%). Required for SEP and employer
   * profit-sharing calculations; the self-employed reduced rate is derived
   * from this plan rate rather than assumed.
   */
  readonly employerContributionRateBasisPoints?: number;
  /**
   * All other non-catch-up elective deferrals subject to the taxpayer-level
   * IRC section 402(g) limit, excluding the plan represented by this record.
   * It is required whenever a Solo 401(k) elective deferral is claimed.
   */
  readonly otherNonCatchUpElectiveDeferralsCents?: number;
  /**
   * All other catch-up elective deferrals subject to the taxpayer-level limit,
   * excluding the plan represented by this record. Required whenever a Solo
   * 401(k) elective deferral is claimed.
   */
  readonly otherCatchUpElectiveDeferralsCents?: number;
  /**
   * Other annual additions that must be aggregated with this participant's
   * defined-contribution plan under IRC section 415(c), excluding amounts in
   * this record. Required for every claimed SEP or Solo 401(k) contribution.
   */
  readonly otherDefinedContributionAnnualAdditionsCents?: number;
  /**
   * A Solo 401(k) catch-up amount is included only when the governing plan
   * permits catch-up contributions. It is never inferred from age alone.
   */
  readonly planPermitsCatchUpContributions?: boolean;
  readonly sepIraContributionCents?: number;
  readonly solo401kElectiveDeferralCents?: number;
  readonly solo401kEmployerProfitSharingCents?: number;
  readonly ageAtYearEnd: number;
}

export interface EducatorExpenseInput {
  readonly id: string;
  readonly recipient: AdjustmentRecipient;
  readonly qualifiedExpensesCents: number;
  readonly nonQualifiedPersonalExpensesCents?: number;
  readonly meetsK12HoursRequirement: boolean; // >= 900 hours
}

export interface OtherAdjustmentInput {
  readonly earlyWithdrawalPenaltyCents?: number;
  readonly alimonyPaidCents?: number;
  /** Original divorce or separation instrument date, expressed as YYYY-MM-DD. */
  readonly alimonyAgreementDate?: string;
  /**
   * Confirms the payment meets the legacy pre-2019 alimony requirements
   * (instrument, cash payment, no joint return, no child-support treatment,
   * and no post-death payment obligation).  It must be explicit because a
   * pre-2019 date alone does not make a payment deductible.
   */
  readonly legacyAlimonyEligibilityVerified?: boolean;
  /**
   * True only when a post-2018 modification expressly makes TCJA alimony
   * treatment apply.  A missing answer is not assumed to preserve the legacy
   * deduction.
   */
  readonly post2018ModificationAppliesTcjaTreatment?: boolean;
  readonly militaryReservistTravelCents?: number;
  readonly armedForcesMovingExpensesCents?: number;
}

export interface FederalAdjustmentsScheduleCInput {
  readonly businessId: string;
  readonly grossReceiptsCents: number;
  readonly ordinaryExpensesCents: number;
  readonly netProfitCents: number;
}

export interface FederalAdjustmentsW2Input {
  readonly id: string;
  readonly employerId: string;
  readonly recipient: AdjustmentRecipient;
  readonly box1FederalTaxableWagesCents: number;
  readonly box2FederalIncomeTaxWithheldCents: number;
  readonly box3SocialSecurityWagesCents: number;
  readonly box4SocialSecurityTaxWithheldCents: number;
  readonly box5MedicareWagesCents: number;
  readonly box6MedicareTaxWithheldCents: number;
  readonly box13RetirementPlanChecked?: boolean;
}

/**
 * The completed Form 8959 Part V, line 24 amount. This is a return-payment
 * fact, not the Form 8959 liability on line 18. It includes the Form W-2 box
 * 6 reconciliation (and any applicable RRTA amount on line 23). A raw W-2
 * Medicare-tax amount alone cannot be safely promoted to a Form 1040 payment
 * when the complete Form 8959 reconciliation has not been verified.
 */
export interface FederalAdjustmentsForm8959WithholdingInput {
  readonly additionalMedicareTaxWithholdingCents: number;
  readonly reconciliationVerified: boolean;
}

export interface FederalAdjustmentsCreditFacts {
  readonly ctcEligibilityVerified?: boolean;
  readonly qualifyingChildrenForCtc?: 0 | 1 | 2 | 3 | 4;
  readonly eitcEligibilityVerified?: boolean;
  readonly qualifyingChildrenForEitc?: 0 | 1 | 2 | 3;
}

export interface FederalAdjustmentsAccuracyInput {
  readonly taxYear: number;
  readonly filingStatus: FederalAdjustmentsFilingStatus;
  readonly primaryHasValidEmploymentSsn: boolean;
  readonly spouseHasValidEmploymentSsn?: boolean;
  readonly primaryAge65OrOlder?: boolean;
  readonly spouseAge65OrOlder?: boolean;
  readonly primaryIsBlind?: boolean;
  readonly spouseIsBlind?: boolean;
  readonly w2Records?: readonly FederalAdjustmentsW2Input[];
  readonly scheduleCBusinesses?: readonly FederalAdjustmentsScheduleCInput[];
  readonly form8959Withholding?: FederalAdjustmentsForm8959WithholdingInput;
  readonly traditionalIra?: readonly TraditionalIraInput[];
  readonly hsaContributions?: readonly HsaContributionInput[];
  readonly studentLoanInterest?: StudentLoanInterestInput;
  readonly selfEmployedHealthInsurance?: readonly SelfEmployedHealthInsuranceInput[];
  readonly selfEmployedRetirement?: readonly SelfEmployedRetirementInput[];
  readonly educatorExpenses?: readonly EducatorExpenseInput[];
  readonly otherAdjustments?: OtherAdjustmentInput;
  readonly interestIncomeCents?: number;
  readonly dividendIncomeCents?: number;
  readonly qualifiedDividendCents?: number;
  readonly shortTermCapitalGainCents?: number;
  readonly longTermCapitalGainCents?: number;
  readonly rentalIncomeCents?: number;
  readonly netInvestmentIncomeCents?: number;
  readonly creditFacts?: FederalAdjustmentsCreditFacts;
  readonly estimatedTaxPaymentsCents?: number;
}

export interface AdjustmentBreakdownOutputs {
  readonly deductibleIraContributionCents: number;
  readonly deductibleHsaContributionCents: number;
  readonly deductibleStudentLoanInterestCents: number;
  readonly deductibleSelfEmployedHealthInsuranceCents: number;
  readonly deductibleSepIraCents: number;
  readonly deductibleSolo401kCents: number;
  readonly deductibleEducatorExpensesCents: number;
  readonly deductibleEarlyWithdrawalPenaltyCents: number;
  readonly deductibleAlimonyPaidCents: number;
  readonly deductibleMilitaryAdjustmentsCents: number;
  readonly deductibleHalfSelfEmploymentTaxCents: number;
  readonly totalAdjustmentsCents: number;
}

export interface FederalAdjustmentsAccuracyOutputs {
  readonly totalGrossIncomeCents: number;
  readonly totalScheduleCNetProfitCents: number;
  readonly totalW2WagesCents: number;
  readonly adjustments: AdjustmentBreakdownOutputs;
  readonly adjustedGrossIncomeCents: number;
  readonly standardOrItemizedDeductionCents: number;
  readonly qualifiedBusinessIncomeCents: number;
  readonly qbiDeductionCents: number;
  readonly taxableIncomeBeforeQbiCents: number;
  readonly taxableIncomeCents: number;
  readonly regularIncomeTaxBeforeCreditsCents: number | null;
  readonly selfEmploymentTaxCents: number;
  /** Simplified CTC replay retained outside final liability until Schedule 8812 is reconciled. */
  readonly excludedUnreconciledChildTaxCreditCents: number | null;
  /** Simplified EITC replay retained outside payments until the EIC worksheet is reconciled. */
  readonly excludedUnreconciledEarnedIncomeCreditCents: number;
  /** True means final tax, payments, balance due, and refund exclude research-credit values. */
  readonly finalLiabilityExcludesUnreconciledCredits: boolean;
  readonly childTaxCreditCents: number;
  readonly earnedIncomeCreditCents: number;
  readonly federalIncomeTaxAfterCreditsCents: number | null;
  readonly additionalMedicareTaxCents: number;
  /** Verified Form 8959 Part V, line 24 amount included in Form 1040 withholding. */
  readonly reconciledAdditionalMedicareTaxWithholdingCents: number;
  /** Detected or entered Form 8959 withholding retained outside total payments until reconciled. */
  readonly excludedUnreconciledAdditionalMedicareTaxWithholdingCents: number;
  /** True means `totalPaymentsCents` deliberately omits unreconciled Form 8959 withholding. */
  readonly finalPaymentsExcludeUnreconciledAdditionalMedicareTaxWithholding: boolean;
  readonly netInvestmentIncomeTaxCents: number;
  readonly returnTaxCents: number | null;
  readonly totalWithholdingCents: number;
  readonly totalEstimatedPaymentsCents: number;
  readonly totalPaymentsCents: number;
  readonly balanceDueCents: number | null;
  readonly refundCents: number | null;
}

export interface FederalAdjustmentsAccuracyCalculation {
  readonly status: 'supported' | 'needs_review' | 'unsupported';
  readonly outputs: FederalAdjustmentsAccuracyOutputs;
  readonly blockers: readonly string[];
  readonly warnings: readonly string[];
  readonly trace?: TaxScenarioCalculation['trace'];
}

const FEDERAL_JURISDICTION = { country: 'US' } as const;

const PHASE4_PRERELEASE_REASONS = [
  'Phase 4 has only two independently checked-in, source-backed locks for narrow 2025 worksheet slices; the full scenario matrix has not been independently reviewed.',
  'The IRA, HSA, student-loan-interest, self-employed health-insurance, retirement-plan, QBI, credit, and Form 1040 worksheet branches have not been reconciled as one complete federal return package.',
  'The Phase 4 module still consumes a simplified Schedule C shape; the persisted-profile envelope is review-only and does not provide calculation-complete upstream facts for the active dashboard path.',
  'Self-employed retirement results are limited to one verified plan attached to one Schedule C business; multi-business or multi-plan allocation requires a completed Publication 560 worksheet and plan-level evidence.',
  'The 2025–2026 statutory changes and taxpayer-specific eligibility facts require rule-package review before any taxpayer result can be supported.',
] as const;

/**
 * Selected 2025 IRS references now point to retained source snapshots. Other
 * authorities remain unverified until their exact source bytes, locator, and
 * effective period are recorded and independently reviewed.
 */
function researchAuthoritiesWithRetainedSnapshots(
  authorities: readonly Omit<TaxAuthorityCitation, 'contentSha256' | 'sourceEvidenceStatus' | 'immutableSnapshotRef'>[],
): readonly TaxAuthorityCitation[] {
  return deepFreeze(authorities.map((authority) =>
    attachRetainedFederal2025SourceSnapshot({
      ...authority,
      sourceEvidenceStatus: 'unverified',
    }),
  ));
}

const FEDERAL_ADJUSTMENTS_2025_SOURCE_AUTHORITIES: readonly TaxAuthorityCitation[] = researchAuthoritiesWithRetainedSnapshots([
  {
    id: 'usc.26.62.adjusted-gross-income',
    authorityType: 'us_code',
    title: '26 U.S.C. § 62 — Adjusted gross income defined',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section62&f=treesort&num=0&edition=prelim',
    locator: 'Section 62(a) trade/business, retirement, HSA, student loan, and educator adjustments',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-21',
  },
  {
    id: 'usc.26.219.ira-contributions',
    authorityType: 'us_code',
    title: '26 U.S.C. § 219 — Retirement savings',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section219&f=treesort&num=0&edition=prelim',
    locator: 'Section 219(b) dollar limitation, (c) spousal IRA, (g) active participant reduction',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-21',
  },
  {
    id: 'usc.26.223.hsa-contributions',
    authorityType: 'us_code',
    title: '26 U.S.C. § 223 — Health savings accounts',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section223&f=treesort&num=0&edition=prelim',
    locator: 'Section 223(b) contribution limitation, (c) HDHP definition and disqualifying coverage',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-21',
  },
  {
    id: 'usc.26.221.student-loan-interest',
    authorityType: 'us_code',
    title: '26 U.S.C. § 221 — Interest on education loans',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section221&f=treesort&num=0&edition=prelim',
    locator: 'Section 221(b) $2,500 maximum, MAGI phaseout, MFS disallowance',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-21',
  },
  {
    id: 'usc.26.162l.se-health-insurance',
    authorityType: 'us_code',
    title: '26 U.S.C. § 162(l) — Special rules for health insurance costs of self-employed individuals',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section162&f=treesort&num=0&edition=prelim',
    locator: 'Section 162(l)(1) 100% deduction, (l)(2) net earnings limitation, subsidized plan restriction',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-21',
  },
  {
    id: 'usc.26.404.se-retirement-plans',
    authorityType: 'us_code',
    title: '26 U.S.C. § 404 — Deduction for contributions of an employer to an employees’ trust or annuity plan',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section404&f=treesort&num=0&edition=prelim',
    locator: 'Section 404(a)(8), 404(h) SEP limits, 401(c)(2) net earnings calculation base',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-21',
  },
  {
    id: 'irs.publication.560.2025',
    authorityType: 'irs_publication',
    title: 'Publication 560 (2025) — Retirement Plans for Small Business',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p560--2025.pdf',
    locator: 'Chapters 2, 4, and 5: self-employed reduced-rate worksheet; business-specific earned income; elective-deferral, annual-addition, compensation, and catch-up limits.',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2026-02-18',
    retrievedAt: '2026-10-02',
  },
  {
    id: 'irs.form-8959-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Form 8959 — Additional Medicare Tax',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8959--2025.pdf',
    locator: 'Part IV line 18 Additional Medicare Tax; Part V lines 19–24 withholding reconciliation and Form 1040 line 25c payment treatment.',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-08-07',
    retrievedAt: '2026-10-02',
  },
  {
    id: 'irs.form-8889-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Form 8889 — Health Savings Accounts',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8889--2025.pdf',
    locator: 'Part I HSA contributions and deductions, including month-by-month eligibility and coverage limits; Part II HSA distributions and additional tax.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-10-05',
  },
  {
    id: 'irs.form-1040-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Form 1040 and Form 1040-SR, including Schedule 1 adjustments',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040gi--2025.pdf',
    locator: 'Schedule 1, Part II Adjustments to Income, lines 11 through 26, as incorporated in the Form 1040 instructions.',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-21',
  },
  {
    id: 'irs.rev-proc.2024-40.2025-adjustments',
    authorityType: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2024-40, 2025 inflation-adjusted items for retirement, HSA, and student loan interest',
    canonicalUrl: 'https://www.irs.gov/pub/irs-irbs/irb24-45.pdf',
    locator: 'Section 3.01 standard deductions, Section 3.15 retirement phaseouts, Section 3.20 HSA limits',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-11-04',
    retrievedAt: '2026-08-21',
  },
]);

export const FEDERAL_ADJUSTMENTS_2025_AUTHORITIES: readonly TaxAuthorityCitation[] = deepFreeze([
  ...FEDERAL_ADJUSTMENTS_2025_SOURCE_AUTHORITIES.filter((authority) => authority.id !== FORM_1040_LINE16_TAX_RULE_EVIDENCE.authority.id),
  {
    ...FORM_1040_LINE16_TAX_RULE_EVIDENCE.authority,
    locator: [
      FEDERAL_ADJUSTMENTS_2025_SOURCE_AUTHORITIES.find(({ id }) => id === FORM_1040_LINE16_TAX_RULE_EVIDENCE.authority.id)?.locator,
      FORM_1040_LINE16_TAX_RULE_EVIDENCE.authority.locator,
    ].filter((locator): locator is string => Boolean(locator)).join('; '),
  },
]);

function adjustmentRuleId(suffix: string): string {
  return `federal.2025.adjustments.${suffix}`;
}

function adjustmentRule(
  suffix: string,
  authorityIds: readonly string[],
  dependencies: readonly string[],
  formulaId: string,
): TaxRuleDefinition {
  return {
    id: adjustmentRuleId(suffix),
    taxYear: FEDERAL_ADJUSTMENTS_ACCURACY_TAX_YEAR,
    jurisdiction: FEDERAL_JURISDICTION,
    effectiveStart: '2025-01-01',
    expirationDate: '2025-12-31',
    version: '2025.1.10',
    status: 'under_review',
    authorityIds,
    dependencies,
    implementation: {
      module: '@/engines/tax/accuracy/federal-adjustments-accuracy',
      formulaId,
      precisionPolicy: 'prototype integer-cent arithmetic; filing-form rounding and certification remain incomplete',
    },
  };
}

export const FEDERAL_ADJUSTMENTS_2025_RULES: readonly TaxRuleDefinition[] = deepFreeze([
  adjustmentRule('ira-deduction-eligibility-and-phaseout', ['usc.26.219.ira-contributions', 'irs.form-1040-instructions.2025'], [], 'ira-deduction-phaseout-v1'),
  adjustmentRule('hsa-deduction-and-coverage-limits', ['usc.26.223.hsa-contributions', 'irs.form-8889-instructions.2025', 'irs.form-1040-instructions.2025'], [], 'hsa-deduction-coverage-v1'),
  adjustmentRule('student-loan-interest-magi-limitation', ['usc.26.221.student-loan-interest', 'irs.form-1040-instructions.2025'], [], 'student-loan-interest-magi-v1'),
  adjustmentRule('self-employed-health-insurance-limit', ['usc.26.162l.se-health-insurance', 'irs.form-1040-instructions.2025'], [], 'se-health-insurance-net-profit-v1'),
  adjustmentRule('self-employed-sep-and-solo401k-calc-base', ['usc.26.404.se-retirement-plans', 'irs.publication.560.2025', 'irs.form-1040-instructions.2025'], [], 'se-retirement-verified-plan-facts-v2'),
  adjustmentRule('educator-expenses-and-hours-test', ['usc.26.62.adjusted-gross-income', 'irs.form-1040-instructions.2025'], [], 'educator-expenses-hours-v1'),
  adjustmentRule('other-schedule-1-adjustments', ['usc.26.62.adjusted-gross-income', 'irs.form-1040-instructions.2025'], [], 'other-schedule-1-adjustments-v1'),
  adjustmentRule('agi-dependency-graph-calculation', ['usc.26.62.adjusted-gross-income', 'irs.form-1040-instructions.2025'], ['federal.2025.adjustments.ira-deduction-eligibility-and-phaseout', 'federal.2025.adjustments.hsa-deduction-and-coverage-limits'], 'agi-dependency-graph-v1'),
  adjustmentRule('downstream-qbi-and-tax-propagation', ['usc.26.62.adjusted-gross-income', 'irs.form-8959-instructions.2025'], ['federal.2025.adjustments.agi-dependency-graph-calculation'], 'downstream-tax-propagation-v3-reconcile-form-8959-withholding'),
  FORM_1040_LINE16_TAX_RULE_EVIDENCE.rule,
]);

export const FEDERAL_ADJUSTMENTS_2025_RULE_IDS = FEDERAL_ADJUSTMENTS_2025_RULES.map((entry) => entry.id);

export const FEDERAL_ADJUSTMENTS_2025_RULE_PACKAGE: TaxRulePackageManifest = deepFreeze({
  id: 'federal-adjustments-accuracy-2025',
  version: '2025.1.10-pre-release',
  status: 'draft',
  jurisdiction: FEDERAL_JURISDICTION,
  taxYear: 2025,
  effectiveStart: '2025-01-01',
  effectiveEnd: '2025-12-31',
  ruleIds: [...FEDERAL_ADJUSTMENTS_2025_RULE_IDS],
  appliesWhen: [
    'U.S. federal 2025 above-the-line adjustment, IRA, HSA, student loan, educator, or self-employed deduction facts are present.',
  ],
  produces: [
    'Schedule 1 Part II Adjustments (IRA, HSA, student loan, SE health, SEP, Solo 401(k), educator, early withdrawal, alimony).',
    'Reconciled Adjusted Gross Income (AGI).',
    'Downstream propagation into standard/itemized deductions, QBI (Form 8995), NIIT (Form 8960), CTC, and total liability.',
  ],
  dependencies: [
    'Filing status, earned income facts, W-2 compensation, Schedule C net earnings, coverage status, adjustment facts, and verified self-employed plan terms/cross-plan contribution facts.',
  ],
  affectedWorksheets: ['Schedule 1', 'Form 8889', 'Form 8995', 'Form 8960', 'Form 1040', 'IRA Deduction Worksheet', 'Student Loan Interest Worksheet', 'Publication 560 Table and Worksheets for the Self-Employed'],
  affectedForms: ['Form 1040', 'Schedule 1', 'Form 8889', 'Form 8995', 'Form 8960'],
  // These citations are research pointers until their source artifacts and
  // worksheet applications are independently reviewed. A list of URLs cannot
  // be treated as executable-rule authority.
  authorities: FEDERAL_ADJUSTMENTS_2025_AUTHORITIES.map((authority) => ({ ...authority, referenceOnly: true })),
  implementation: {
    module: '@/engines/tax/accuracy/federal-adjustments-accuracy',
    exportName: 'calculateFederalAdjustmentsAccuracy',
    calculationRevision: '2025.1.10-pre-release',
    precisionPolicy: 'integer cents for preliminary replay only; not an approved form-rounding policy',
  },
  testEvidence: {
    unitTests: ['tests/tax-phase4-adjustments-accuracy.test.ts'],
    officialExamples: [],
    officialExamplesUnavailableReason: 'No independently calculated official worksheet examples are checked in for the current implementation.',
    goldenScenarios: [],
    crossYearTests: ['2024, 2025, 2026 annual adjustment parameters and phaseout bands'],
    worksheetTests: ['IRA Deduction Worksheet', 'Form 8889 Line 13', 'Student Loan Interest Worksheet', 'Schedule 1 Lines 11-26'],
  },
  authorId: 'taxlyo-phase4-adjustments-implementation',
  approvals: [],
});

interface AdjustmentsAnnualParams {
  readonly taxYear: SupportedFederalAdjustmentsTaxYear;
  readonly iraLimitCents: number;
  readonly iraCatchUpCents: number; // Age 50+
  readonly iraPhaseoutCoveredSingleCents: { readonly start: number; readonly end: number };
  readonly iraPhaseoutCoveredMfjCents: { readonly start: number; readonly end: number };
  readonly iraPhaseoutCoveredMfsCents: { readonly start: number; readonly end: number };
  readonly iraPhaseoutSpouseCoveredMfjCents: { readonly start: number; readonly end: number };
  readonly hsaIndividualLimitCents: number;
  readonly hsaFamilyLimitCents: number;
  readonly hsaCatchUpCents: number; // Age 55+
  readonly studentLoanMaxDeductionCents: number;
  readonly studentLoanPhaseoutSingleCents: { readonly start: number; readonly end: number };
  readonly studentLoanPhaseoutMfjCents: { readonly start: number; readonly end: number };
  readonly solo401kElectiveLimitCents: number;
  readonly solo401kCatchUpCents: number; // Age 50+
  readonly solo401kCatchUpAge60To63Cents: number; // Taxpayer attains age 60–63 in tax year
  readonly definedContributionAnnualAdditionLimitCents: number; // IRC §415(c), excludes catch-up
  readonly definedContributionAnnualCompensationLimitCents: number;
  readonly educatorExpenseLimitPerEducatorCents: number;
  readonly socialSecurityWageBaseCents: number;
  readonly standardDeductionCents: Readonly<Record<FederalAdjustmentsFilingStatus, number>>;
  readonly additionalStandardDeductionCents: { readonly unmarried: number; readonly married: number };
  readonly additionalMedicareThresholdCents: Readonly<Record<FederalAdjustmentsFilingStatus, number>>;
  readonly childTaxCreditPerChildCents: number;
  readonly rateSchedules: Readonly<Record<FederalAdjustmentsFilingStatus, readonly { readonly ceilingCents: number | null; readonly rateNumerator: number; readonly rateDenominator: number }[]>>;
}

const ADJUSTMENTS_PARAMS_BY_YEAR: Readonly<Record<SupportedFederalAdjustmentsTaxYear, AdjustmentsAnnualParams>> = deepFreeze({
  2024: {
    taxYear: 2024,
    iraLimitCents: 700_000, // $7,000
    iraCatchUpCents: 100_000, // $1,000
    iraPhaseoutCoveredSingleCents: { start: 7_700_000, end: 8_700_000 },
    iraPhaseoutCoveredMfjCents: { start: 12_300_000, end: 14_300_000 },
    iraPhaseoutCoveredMfsCents: { start: 0, end: 1_000_000 },
    iraPhaseoutSpouseCoveredMfjCents: { start: 23_000_000, end: 24_000_000 },
    hsaIndividualLimitCents: 415_000, // $4,150
    hsaFamilyLimitCents: 830_000, // $8,300
    hsaCatchUpCents: 100_000, // $1,000
    studentLoanMaxDeductionCents: 250_000, // $2,500
    studentLoanPhaseoutSingleCents: { start: 8_000_000, end: 9_500_000 },
    studentLoanPhaseoutMfjCents: { start: 16_500_000, end: 19_500_000 },
    solo401kElectiveLimitCents: 2_300_000, // $23,000
    solo401kCatchUpCents: 750_000, // $7,500
    solo401kCatchUpAge60To63Cents: 750_000, // Higher SECURE 2.0 catch-up begins in 2025
    definedContributionAnnualAdditionLimitCents: 6_900_000, // $69,000; excludes catch-up
    definedContributionAnnualCompensationLimitCents: 34_500_000, // $345,000
    educatorExpenseLimitPerEducatorCents: 30_000, // $300
    socialSecurityWageBaseCents: 16_860_000, // $168,600
    standardDeductionCents: {
      single: 1_460_000,
      married_jointly: 2_920_000,
      married_separately: 1_460_000,
      head_of_household: 2_190_000,
    },
    additionalStandardDeductionCents: { unmarried: 195_000, married: 155_000 },
    additionalMedicareThresholdCents: {
      single: 20_000_000,
      married_jointly: 25_000_000,
      married_separately: 12_500_000,
      head_of_household: 20_000_000,
    },
    childTaxCreditPerChildCents: 200_000,
    rateSchedules: {
      single: [
        { ceilingCents: 1_160_000, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 4_715_000, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 10_052_500, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 19_195_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 24_372_500, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 60_935_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
      married_jointly: [
        { ceilingCents: 2_320_000, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 9_430_000, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 20_105_000, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 38_390_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 48_745_000, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 73_120_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
      married_separately: [
        { ceilingCents: 1_160_000, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 4_715_000, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 10_052_500, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 19_195_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 24_372_500, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 36_560_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
      head_of_household: [
        { ceilingCents: 1_655_000, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 6_310_000, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 10_050_000, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 19_195_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 24_370_000, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 60_935_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
    },
  },
  2025: {
    taxYear: 2025,
    iraLimitCents: 700_000, // $7,000
    iraCatchUpCents: 100_000, // $1,000
    iraPhaseoutCoveredSingleCents: { start: 7_900_000, end: 8_900_000 },
    iraPhaseoutCoveredMfjCents: { start: 12_600_000, end: 14_600_000 },
    iraPhaseoutCoveredMfsCents: { start: 0, end: 1_000_000 },
    iraPhaseoutSpouseCoveredMfjCents: { start: 23_600_000, end: 24_600_000 },
    hsaIndividualLimitCents: 430_000, // $4,300
    hsaFamilyLimitCents: 855_000, // $8,550
    hsaCatchUpCents: 100_000, // $1,000
    studentLoanMaxDeductionCents: 250_000, // $2,500
    studentLoanPhaseoutSingleCents: { start: 8_500_000, end: 10_000_000 },
    studentLoanPhaseoutMfjCents: { start: 17_000_000, end: 20_000_000 },
    solo401kElectiveLimitCents: 2_350_000, // $23,500
    solo401kCatchUpCents: 750_000, // $7,500
    solo401kCatchUpAge60To63Cents: 1_125_000, // $11,250 for ages 60–63
    definedContributionAnnualAdditionLimitCents: 7_000_000, // $70,000; excludes catch-up
    definedContributionAnnualCompensationLimitCents: 35_000_000, // $350,000
    educatorExpenseLimitPerEducatorCents: 30_000, // $300
    socialSecurityWageBaseCents: 17_610_000, // $176,100
    standardDeductionCents: {
      single: 1_575_000,
      married_jointly: 3_150_000,
      married_separately: 1_575_000,
      head_of_household: 2_362_500,
    },
    additionalStandardDeductionCents: { unmarried: 200_000, married: 160_000 },
    additionalMedicareThresholdCents: {
      single: 20_000_000,
      married_jointly: 25_000_000,
      married_separately: 12_500_000,
      head_of_household: 20_000_000,
    },
    childTaxCreditPerChildCents: 220_000, // $2,200; full Schedule 8812 remains unimplemented
    rateSchedules: {
      single: [
        { ceilingCents: 1_192_500, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 4_847_500, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 10_335_000, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 19_730_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 25_052_500, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 62_635_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
      married_jointly: [
        { ceilingCents: 2_385_000, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 9_695_000, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 20_670_000, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 39_460_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 50_105_000, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 75_160_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
      married_separately: [
        { ceilingCents: 1_192_500, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 4_847_500, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 10_335_000, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 19_730_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 25_052_500, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 37_580_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
      head_of_household: [
        { ceilingCents: 1_700_000, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 6_485_000, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 10_335_000, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 19_730_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 25_050_000, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 62_635_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
    },
  },
  2026: {
    taxYear: 2026,
    iraLimitCents: 750_000, // $7,500
    iraCatchUpCents: 100_000, // $1,000
    iraPhaseoutCoveredSingleCents: { start: 8_100_000, end: 9_100_000 },
    iraPhaseoutCoveredMfjCents: { start: 12_900_000, end: 14_900_000 },
    iraPhaseoutCoveredMfsCents: { start: 0, end: 1_000_000 },
    iraPhaseoutSpouseCoveredMfjCents: { start: 24_200_000, end: 25_200_000 },
    hsaIndividualLimitCents: 440_000, // $4,400 (Rev. Proc. 2025-19)
    hsaFamilyLimitCents: 875_000, // $8,750 (Rev. Proc. 2025-19)
    hsaCatchUpCents: 100_000, // $1,000
    studentLoanMaxDeductionCents: 250_000, // $2,500
    studentLoanPhaseoutSingleCents: { start: 9_000_000, end: 10_500_000 },
    studentLoanPhaseoutMfjCents: { start: 17_500_000, end: 20_500_000 },
    solo401kElectiveLimitCents: 2_450_000, // $24,500
    solo401kCatchUpCents: 800_000, // $8,000
    solo401kCatchUpAge60To63Cents: 1_125_000, // $11,250 for ages 60–63
    definedContributionAnnualAdditionLimitCents: 7_200_000, // $72,000; excludes catch-up
    definedContributionAnnualCompensationLimitCents: 36_000_000, // $360,000
    educatorExpenseLimitPerEducatorCents: 30_000, // $300
    socialSecurityWageBaseCents: 18_180_000, // $181,800
    standardDeductionCents: {
      single: 1_610_000,
      married_jointly: 3_220_000,
      married_separately: 1_610_000,
      head_of_household: 2_415_000,
    },
    additionalStandardDeductionCents: { unmarried: 205_000, married: 165_000 },
    additionalMedicareThresholdCents: {
      single: 20_000_000,
      married_jointly: 25_000_000,
      married_separately: 12_500_000,
      head_of_household: 20_000_000,
    },
    childTaxCreditPerChildCents: 220_000, // $2,200; full Schedule 8812 remains unimplemented
    rateSchedules: {
      single: [
        { ceilingCents: 1_220_000, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 4_960_000, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 10_580_000, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 20_200_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 25_650_000, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 64_130_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
      married_jointly: [
        { ceilingCents: 2_440_000, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 9_920_000, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 21_160_000, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 40_400_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 51_300_000, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 76_960_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
      married_separately: [
        { ceilingCents: 1_220_000, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 4_960_000, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 10_580_000, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 20_200_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 25_650_000, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 38_480_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
      head_of_household: [
        { ceilingCents: 1_740_000, rateNumerator: 10, rateDenominator: 100 },
        { ceilingCents: 6_640_000, rateNumerator: 12, rateDenominator: 100 },
        { ceilingCents: 10_580_000, rateNumerator: 22, rateDenominator: 100 },
        { ceilingCents: 20_200_000, rateNumerator: 24, rateDenominator: 100 },
        { ceilingCents: 25_650_000, rateNumerator: 32, rateDenominator: 100 },
        { ceilingCents: 64_130_000, rateNumerator: 35, rateDenominator: 100 },
        { ceilingCents: null, rateNumerator: 37, rateDenominator: 100 },
      ],
    },
  },
});

function calculatePercent(amountCents: number, numerator: number, denominator: number): number {
  if (amountCents === 0 || numerator === 0) return 0;
  return Math.round((amountCents * numerator) / denominator);
}

function isSafeSignedCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function isSafeNonNegativeCents(value: unknown): value is number {
  return isSafeSignedCents(value) && value >= 0;
}

/**
 * Values delivered through a JSON/API boundary can violate the TypeScript
 * number contract. A malformed return-level amount must not enter AGI, QBI,
 * NIIT, tax, payments, or the trace.
 */
function findInvalidReturnLevelMonetaryInput(
  input: FederalAdjustmentsAccuracyInput,
): string | null {
  const signedInputs: readonly [string, unknown][] = [
    ['shortTermCapitalGainCents', input.shortTermCapitalGainCents],
    ['longTermCapitalGainCents', input.longTermCapitalGainCents],
    ['rentalIncomeCents', input.rentalIncomeCents],
  ];
  const invalidSignedInput = signedInputs.find(
    ([, value]) => value !== undefined && !isSafeSignedCents(value),
  );
  if (invalidSignedInput) {
    return `Return-level monetary input ${invalidSignedInput[0]} must be a safe signed integer-cent value when supplied.`;
  }

  const nonNegativeInputs: readonly [string, unknown][] = [
    ['interestIncomeCents', input.interestIncomeCents],
    ['dividendIncomeCents', input.dividendIncomeCents],
    ['qualifiedDividendCents', input.qualifiedDividendCents],
    ['netInvestmentIncomeCents', input.netInvestmentIncomeCents],
    ['estimatedTaxPaymentsCents', input.estimatedTaxPaymentsCents],
  ];
  const invalidNonNegativeInput = nonNegativeInputs.find(
    ([, value]) => value !== undefined && !isSafeNonNegativeCents(value),
  );
  if (invalidNonNegativeInput) {
    return `Return-level monetary input ${invalidNonNegativeInput[0]} must be a safe non-negative integer-cent value when supplied.`;
  }

  return null;
}

function appendInvalidStandardDeductionBooleanFactBlockers(
  input: FederalAdjustmentsAccuracyInput,
  blockers: string[],
): void {
  const booleanFacts: readonly [string, unknown][] = [
    ['primaryAge65OrOlder', input.primaryAge65OrOlder],
    ['primaryIsBlind', input.primaryIsBlind],
    ['spouseAge65OrOlder', input.spouseAge65OrOlder],
    ['spouseIsBlind', input.spouseIsBlind],
  ];
  for (const [field, value] of booleanFacts) {
    if (value !== undefined && typeof value !== 'boolean') {
      blockers.push(`Standard-deduction fact ${field} must be a boolean; it was not used to increase the deduction.`);
    }
  }
}

function findUnsafeAdjustmentOutputAmount(outputs: FederalAdjustmentsAccuracyOutputs): string | null {
  const directAmount = Object.entries(outputs).find(
    ([key, value]) => key !== 'adjustments' && typeof value === 'number' && !isSafeNonNegativeCents(value),
  );
  if (directAmount) return directAmount[0];

  const adjustmentAmount = Object.entries(outputs.adjustments).find(
    ([, value]) => !isSafeNonNegativeCents(value),
  );
  return adjustmentAmount?.[0] ?? null;
}

function hasValidW2Amounts(w2: FederalAdjustmentsW2Input): boolean {
  return isSafeNonNegativeCents(w2.box1FederalTaxableWagesCents)
    && isSafeNonNegativeCents(w2.box2FederalIncomeTaxWithheldCents)
    && isSafeNonNegativeCents(w2.box3SocialSecurityWagesCents)
    && isSafeNonNegativeCents(w2.box4SocialSecurityTaxWithheldCents)
    && isSafeNonNegativeCents(w2.box5MedicareWagesCents)
    && isSafeNonNegativeCents(w2.box6MedicareTaxWithheldCents);
}

function isValidAgeAtYearEnd(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isSafeInteger(value)
    && value >= 0
    && value <= 120;
}

function isValidEligibleMonthsCount(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isSafeInteger(value)
    && value >= 1
    && value <= 12;
}

function isAdjustmentRecipient(value: unknown): value is AdjustmentRecipient {
  return value === 'primary' || value === 'spouse';
}

function isValidEmployerContributionRateBasisPoints(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isSafeInteger(value)
    && value > 0
    && value <= 2_500;
}

function hasRetirementContributionAmount(record: SelfEmployedRetirementInput): boolean {
  return record.sepIraContributionCents !== undefined
    || record.solo401kElectiveDeferralCents !== undefined
    || record.solo401kEmployerProfitSharingCents !== undefined;
}

function hasPositiveRetirementContribution(record: SelfEmployedRetirementInput): boolean {
  return (record.sepIraContributionCents ?? 0) > 0
    || (record.solo401kElectiveDeferralCents ?? 0) > 0
    || (record.solo401kEmployerProfitSharingCents ?? 0) > 0;
}

function hasValidRetirementContributionAmounts(record: SelfEmployedRetirementInput): boolean {
  return (record.sepIraContributionCents === undefined || isSafeNonNegativeCents(record.sepIraContributionCents))
    && (record.solo401kElectiveDeferralCents === undefined || isSafeNonNegativeCents(record.solo401kElectiveDeferralCents))
    && (record.solo401kEmployerProfitSharingCents === undefined || isSafeNonNegativeCents(record.solo401kEmployerProfitSharingCents));
}

/**
 * Publication 560 uses a reduced rate for a self-employed participant.  For
 * a stated plan rate r, the participant's cap is r / (1 + r) times net
 * earnings before the owner's contribution. The annual compensation ceiling
 * separately limits the portion of compensation that can be considered.
 */
function calculateSelfEmployedEmployerContributionCap(
  netEarningsBeforeOwnerContributionCents: number,
  employerContributionRateBasisPoints: number,
  params: AdjustmentsAnnualParams,
): number {
  const reducedRateCap = calculatePercent(
    netEarningsBeforeOwnerContributionCents,
    employerContributionRateBasisPoints,
    10_000 + employerContributionRateBasisPoints,
  );
  const annualCompensationCap = calculatePercent(
    params.definedContributionAnnualCompensationLimitCents,
    employerContributionRateBasisPoints,
    10_000,
  );
  return Math.min(reducedRateCap, annualCompensationCap);
}

/** Validates the explicit, timezone-independent YYYY-MM-DD fact contract. */
function isIsoCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Main Phase 4 Calculation Function for Federal Deductions & Above-The-Line Adjustments.
 */
export function calculateFederalAdjustmentsAccuracy(
  input: FederalAdjustmentsAccuracyInput,
): FederalAdjustmentsAccuracyCalculation {
  const blockers: string[] = [];
  const warnings: string[] = [];

  const taxYear = input.taxYear as SupportedFederalAdjustmentsTaxYear;
  const params = ADJUSTMENTS_PARAMS_BY_YEAR[taxYear];
  if (!params) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [`Tax year ${input.taxYear} is not supported by the adjustments accuracy engine.`],
      warnings: [],
    };
  }
  if (!isFederalAdjustmentsFilingStatus(input.filingStatus)) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Filing status must be single, married_jointly, married_separately, or head_of_household; no adjustments return arithmetic was performed.'],
      warnings: [],
    };
  }
  const invalidReturnLevelMonetaryInput = findInvalidReturnLevelMonetaryInput(input);
  if (invalidReturnLevelMonetaryInput) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [`${invalidReturnLevelMonetaryInput} No adjustments return arithmetic was performed.`],
      warnings: [],
    };
  }
  appendInvalidStandardDeductionBooleanFactBlockers(input, blockers);

  // 1. Gather Gross Incomes
  let totalW2WagesCents = 0;
  let totalW2WithholdingCents = 0;
  let totalW2SsWagesCents = 0;
  let totalW2MedicareWagesCents = 0;
  let totalW2MedicareTaxWithheldCents = 0;
  let primaryW2EarnedIncomeCents = 0;
  let spouseW2EarnedIncomeCents = 0;

  if (input.w2Records) {
    const seenW2Ids = new Set<string>();
    for (const w2 of input.w2Records) {
      if (typeof w2.id !== 'string' || w2.id.trim().length === 0) {
        blockers.push('W-2 record has no stable identifier; it was excluded rather than risk duplicate wage or withholding treatment.');
        continue;
      }
      if (seenW2Ids.has(w2.id)) {
        blockers.push(`W-2 record ${w2.id} is duplicated; the duplicate was excluded rather than double-counting wages or withholding.`);
        continue;
      }
      seenW2Ids.add(w2.id);
      if (w2.recipient !== 'primary' && w2.recipient !== 'spouse') {
        blockers.push(`W-2 record ${w2.id}: recipient must be primary or spouse; the record was excluded.`);
        continue;
      }
      if (!hasValidW2Amounts(w2)) {
        blockers.push(`W-2 record ${w2.id}: Boxes 1–6 must be safe non-negative integer-cent values; the record was excluded.`);
        continue;
      }

      const nextW2Wages = totalW2WagesCents + w2.box1FederalTaxableWagesCents;
      const nextW2Withholding = totalW2WithholdingCents + w2.box2FederalIncomeTaxWithheldCents;
      const nextW2SsWages = totalW2SsWagesCents + w2.box3SocialSecurityWagesCents;
      const nextW2MedicareWages = totalW2MedicareWagesCents + w2.box5MedicareWagesCents;
      const nextW2MedicareTaxWithheld = totalW2MedicareTaxWithheldCents + w2.box6MedicareTaxWithheldCents;
      if (
        !Number.isSafeInteger(nextW2Wages)
        || !Number.isSafeInteger(nextW2Withholding)
        || !Number.isSafeInteger(nextW2SsWages)
        || !Number.isSafeInteger(nextW2MedicareWages)
        || !Number.isSafeInteger(nextW2MedicareTaxWithheld)
      ) {
        blockers.push(`W-2 record ${w2.id}: aggregating the record would exceed the safe integer-cent range; the record was excluded.`);
        continue;
      }

      totalW2WagesCents = nextW2Wages;
      totalW2WithholdingCents = nextW2Withholding;
      totalW2SsWagesCents = nextW2SsWages;
      totalW2MedicareWagesCents = nextW2MedicareWages;
      totalW2MedicareTaxWithheldCents = nextW2MedicareTaxWithheld;
      if (w2.recipient === 'primary') {
        primaryW2EarnedIncomeCents += w2.box1FederalTaxableWagesCents;
      } else {
        spouseW2EarnedIncomeCents += w2.box1FederalTaxableWagesCents;
      }
    }
  }

  // Schedule C Net Profit / Loss
  let totalScheduleCNetProfitCents = 0;
  let totalScheduleCLossCents = 0;
  if (input.scheduleCBusinesses) {
    for (const b of input.scheduleCBusinesses) {
      // Phase 4 must consume the net profit/loss calculated by the Schedule C
      // engine. Recomputing it from this lossy summary drops vehicle, home
      // office, depreciation, returns, and other Schedule C adjustments.
      if (!isSafeSignedCents(b.netProfitCents)) {
        blockers.push(`Schedule C business ${b.businessId}: netProfitCents must be a safe integer-cent value.`);
        continue;
      }
      const net = b.netProfitCents;
      if (net > 0) {
        totalScheduleCNetProfitCents += net;
      } else {
        totalScheduleCLossCents += Math.abs(net);
      }
    }
  }
  if (
    !isSafeNonNegativeCents(totalScheduleCNetProfitCents)
    || !isSafeNonNegativeCents(totalScheduleCLossCents)
  ) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [
        ...PHASE4_PRERELEASE_REASONS,
        ...blockers,
        'Consolidated Schedule C profit or loss exceeded the safe integer-cent range; no adjustments return arithmetic was performed.',
      ],
      warnings,
    };
  }
  const netScheduleCIncomeCents = totalScheduleCNetProfitCents - totalScheduleCLossCents;

  const otherIncome = (input.interestIncomeCents ?? 0)
    + (input.dividendIncomeCents ?? 0)
    + (input.shortTermCapitalGainCents ?? 0)
    + (input.longTermCapitalGainCents ?? 0)
    + (input.rentalIncomeCents ?? 0);

  if (!isSafeSignedCents(otherIncome)) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [
        ...PHASE4_PRERELEASE_REASONS,
        ...blockers,
        'Aggregated interest, dividend, capital-gain, and rental income exceeded the safe integer-cent range; no adjustments return arithmetic was performed.',
      ],
      warnings,
    };
  }

  const totalGrossIncomeCents = totalW2WagesCents + netScheduleCIncomeCents + otherIncome;
  if (!isSafeSignedCents(totalGrossIncomeCents)) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [
        ...PHASE4_PRERELEASE_REASONS,
        ...blockers,
        'Aggregated total gross income exceeded the safe integer-cent range; no adjustments return arithmetic was performed.',
      ],
      warnings,
    };
  }

  // 2. Calculate Deductible Half SE Tax (Schedule 1 Line 15)
  let selfEmploymentNetEarningsCents = 0;
  let selfEmploymentTaxCents = 0;
  let deductibleHalfSelfEmploymentTaxCents = 0;

  if (netScheduleCIncomeCents > 0) {
    const rawNetEarnings = calculatePercent(netScheduleCIncomeCents, 9235, 10000);
    if (rawNetEarnings >= 40_000) {
      selfEmploymentNetEarningsCents = rawNetEarnings;
      const remainingOasdiWageBase = Math.max(0, params.socialSecurityWageBaseCents - totalW2SsWagesCents);
      const oasdiSubjectEarnings = Math.min(selfEmploymentNetEarningsCents, remainingOasdiWageBase);
      const oasdiTax = calculatePercent(oasdiSubjectEarnings, 124, 1000);
      const medicareTax = calculatePercent(selfEmploymentNetEarningsCents, 29, 1000);
      selfEmploymentTaxCents = oasdiTax + medicareTax;
      deductibleHalfSelfEmploymentTaxCents = calculatePercent(selfEmploymentTaxCents, 50, 100);
    }
  }

  // Combined Earned Income for IRA / retirement limits
  const primaryEarnedIncomeCents = primaryW2EarnedIncomeCents + Math.max(0, netScheduleCIncomeCents - deductibleHalfSelfEmploymentTaxCents);
  const spouseEarnedIncomeCents = spouseW2EarnedIncomeCents;
  const totalFamilyEarnedIncomeCents = primaryEarnedIncomeCents + spouseEarnedIncomeCents;

  // 3. Calculate Self-Employed Retirement (SEP IRA & Solo 401(k))
  let deductibleSepIraCents = 0;
  let deductibleSolo401kCents = 0;

  const retirementRecords = input.selfEmployedRetirement ?? [];
  const hasRetirementContributionFacts = retirementRecords.some(hasRetirementContributionAmount);
  if (hasRetirementContributionFacts) {
    const invalidAmountRecord = retirementRecords.find(
      (record) => !hasValidRetirementContributionAmounts(record),
    );

    if (invalidAmountRecord) {
      blockers.push(
        `Self-employed retirement record ${invalidAmountRecord.id}: contribution amounts must be safe non-negative integer-cent values; no retirement deduction was calculated.`,
      );
    } else if (retirementRecords.length !== 1) {
      blockers.push(
        'Multiple self-employed retirement plan records require plan-by-plan IRC section 402(g), 404, and 415 coordination. No retirement deduction was calculated.',
      );
    } else {
      const retirement = retirementRecords[0];
      const hasClaimedContribution = hasPositiveRetirementContribution(retirement);
      const hasSepContribution = (retirement.sepIraContributionCents ?? 0) > 0;
      const hasSoloElective = (retirement.solo401kElectiveDeferralCents ?? 0) > 0;
      const hasSoloEmployerContribution = (retirement.solo401kEmployerProfitSharingCents ?? 0) > 0;

      if (hasClaimedContribution) {
        if (retirement.planEligibilityVerified !== true) {
          blockers.push(
            `Self-employed retirement record ${retirement.id}: verified plan eligibility, timing, and plan-document facts are required; no retirement deduction was calculated.`,
          );
        } else if ((input.scheduleCBusinesses?.length ?? 0) !== 1) {
          blockers.push(
            'Self-employed retirement contribution requires a single plan business and an allocated Schedule SE deduction. Multiple or missing Schedule C businesses require a completed Publication 560 worksheet; no retirement deduction was calculated.',
          );
        } else {
          const planBusiness = input.scheduleCBusinesses![0];
          if (
            typeof retirement.businessId !== 'string'
            || retirement.businessId.trim().length === 0
            || retirement.businessId !== planBusiness.businessId
          ) {
            blockers.push(
              `Self-employed retirement record ${retirement.id}: businessId must match the single Schedule C business sponsoring the plan; no retirement deduction was calculated.`,
            );
          } else if (!isSafeSignedCents(planBusiness.netProfitCents) || planBusiness.netProfitCents <= 0) {
            blockers.push(
              `Self-employed retirement record ${retirement.id}: the sponsoring business needs verified positive net earnings; no retirement deduction was calculated.`,
            );
          } else if (hasSepContribution && (hasSoloElective || hasSoloEmployerContribution)) {
            blockers.push(
              `Self-employed retirement record ${retirement.id}: SEP and Solo 401(k) contributions require plan-level annual-addition coordination that this input cannot establish; no retirement deduction was calculated.`,
            );
          } else if (retirement.otherDefinedContributionAnnualAdditionsCents === undefined
            || !isSafeNonNegativeCents(retirement.otherDefinedContributionAnnualAdditionsCents)) {
            blockers.push(
              `Self-employed retirement record ${retirement.id}: explicit non-negative IRC section 415(c) annual additions from other aggregating plans are required; no retirement deduction was calculated.`,
            );
          } else {
            // With one Schedule C business, Schedule SE and its deductible half
            // are attributable to the same business. Multi-business allocation
            // is intentionally blocked above rather than silently aggregated.
            const seNetCompensationBase = Math.max(
              0,
              planBusiness.netProfitCents - deductibleHalfSelfEmploymentTaxCents,
            );
            const otherAnnualAdditions = retirement.otherDefinedContributionAnnualAdditionsCents;

            if (otherAnnualAdditions > params.definedContributionAnnualAdditionLimitCents) {
              blockers.push(
                `Self-employed retirement record ${retirement.id}: other annual additions already exceed the IRC section 415(c) limit; no retirement deduction was calculated.`,
              );
            } else if (hasSepContribution) {
              if (!isValidEmployerContributionRateBasisPoints(retirement.employerContributionRateBasisPoints)) {
                blockers.push(
                  `Self-employed retirement record ${retirement.id}: a verified employer plan contribution rate from 1 to 2,500 basis points is required for SEP calculation; no retirement deduction was calculated.`,
                );
              } else {
                const employerContributionCap = calculateSelfEmployedEmployerContributionCap(
                  seNetCompensationBase,
                  retirement.employerContributionRateBasisPoints,
                  params,
                );
                const annualAdditionCapacity = Math.max(
                  0,
                  params.definedContributionAnnualAdditionLimitCents - otherAnnualAdditions,
                );
                deductibleSepIraCents = Math.min(
                  retirement.sepIraContributionCents ?? 0,
                  employerContributionCap,
                  annualAdditionCapacity,
                );
              }
            } else if (hasSoloElective || hasSoloEmployerContribution) {
              let allowedElectiveCents = 0;
              const claimedElectiveCents = retirement.solo401kElectiveDeferralCents ?? 0;

              if (hasSoloElective) {
                if (!isValidAgeAtYearEnd(retirement.ageAtYearEnd)) {
                  blockers.push(
                    `Self-employed retirement record ${retirement.id}: ageAtYearEnd must be an integer from 0 through 120 for Solo 401(k) calculation; elective deferral was excluded.`,
                  );
                } else if (
                  retirement.otherNonCatchUpElectiveDeferralsCents === undefined
                  || retirement.otherCatchUpElectiveDeferralsCents === undefined
                  || !isSafeNonNegativeCents(retirement.otherNonCatchUpElectiveDeferralsCents)
                  || !isSafeNonNegativeCents(retirement.otherCatchUpElectiveDeferralsCents)
                ) {
                  blockers.push(
                    `Self-employed retirement record ${retirement.id}: explicit non-negative other non-catch-up and catch-up elective deferral facts are required; elective deferral was excluded.`,
                  );
                } else {
                  const remainingNonCatchUpLimit = Math.max(
                    0,
                    params.solo401kElectiveLimitCents - retirement.otherNonCatchUpElectiveDeferralsCents,
                  );
                  const allowedNonCatchUpElectiveCents = Math.min(
                    claimedElectiveCents,
                    remainingNonCatchUpLimit,
                    seNetCompensationBase,
                  );
                  const claimedCatchUpCents = Math.max(0, claimedElectiveCents - allowedNonCatchUpElectiveCents);
                  const catchUpLimit = retirement.ageAtYearEnd >= 60 && retirement.ageAtYearEnd <= 63
                    ? params.solo401kCatchUpAge60To63Cents
                    : retirement.ageAtYearEnd >= 50
                      ? params.solo401kCatchUpCents
                      : 0;
                  const remainingCatchUpLimit = Math.max(
                    0,
                    catchUpLimit - retirement.otherCatchUpElectiveDeferralsCents,
                  );
                  const canUseCatchUp = catchUpLimit > 0 && retirement.planPermitsCatchUpContributions === true;
                  const allowedCatchUpCents = canUseCatchUp
                    ? Math.min(
                      claimedCatchUpCents,
                      remainingCatchUpLimit,
                      Math.max(0, seNetCompensationBase - allowedNonCatchUpElectiveCents),
                    )
                    : 0;

                  if (claimedCatchUpCents > 0 && !canUseCatchUp) {
                    blockers.push(
                      `Self-employed retirement record ${retirement.id}: claimed catch-up deferral requires an age-eligible plan that explicitly permits catch-up contributions; the catch-up amount was excluded.`,
                    );
                  }
                  if (retirement.otherNonCatchUpElectiveDeferralsCents > params.solo401kElectiveLimitCents) {
                    blockers.push(
                      `Self-employed retirement record ${retirement.id}: other non-catch-up elective deferrals exceed the annual limit; no additional non-catch-up deferral was calculated.`,
                    );
                  }
                  if (retirement.otherCatchUpElectiveDeferralsCents > catchUpLimit) {
                    blockers.push(
                      `Self-employed retirement record ${retirement.id}: other catch-up elective deferrals exceed the applicable annual limit; no additional catch-up deferral was calculated.`,
                    );
                  }
                  allowedElectiveCents = allowedNonCatchUpElectiveCents + allowedCatchUpCents;
                }
              }

              let allowedEmployerContributionCents = 0;
              if (hasSoloEmployerContribution) {
                if (!isValidEmployerContributionRateBasisPoints(retirement.employerContributionRateBasisPoints)) {
                  blockers.push(
                    `Self-employed retirement record ${retirement.id}: a verified employer plan contribution rate from 1 to 2,500 basis points is required for Solo 401(k) employer contribution; employer contribution was excluded.`,
                  );
                } else {
                  const employerContributionCap = calculateSelfEmployedEmployerContributionCap(
                    seNetCompensationBase,
                    retirement.employerContributionRateBasisPoints,
                    params,
                  );
                  const nonCatchUpElectiveCents = Math.min(
                    allowedElectiveCents,
                    params.solo401kElectiveLimitCents,
                  );
                  const annualAdditionCapacity = Math.max(
                    0,
                    params.definedContributionAnnualAdditionLimitCents
                      - otherAnnualAdditions
                      - nonCatchUpElectiveCents,
                  );
                  allowedEmployerContributionCents = Math.min(
                    retirement.solo401kEmployerProfitSharingCents ?? 0,
                    employerContributionCap,
                    annualAdditionCapacity,
                  );
                }
              }

              deductibleSolo401kCents = allowedElectiveCents + allowedEmployerContributionCents;
            }
          }
        }
      }
    }
  }

  // 4. Calculate Self-Employed Health Insurance (IRC §162(l))
  let deductibleSelfEmployedHealthInsuranceCents = 0;
  if (input.selfEmployedHealthInsurance && netScheduleCIncomeCents > 0) {
    // Net profit limit after deductible SE tax and SE retirement plans
    const remainingSeProfitCap = Math.max(
      0,
      netScheduleCIncomeCents - deductibleHalfSelfEmploymentTaxCents - deductibleSepIraCents - deductibleSolo401kCents,
    );
    let totalHealthPremiumsPaid = 0;
    const seenHealthInsuranceIds = new Set<string>();

    for (const h of input.selfEmployedHealthInsurance) {
      if (typeof h.id !== 'string' || h.id.trim().length === 0 || typeof h.businessId !== 'string' || h.businessId.trim().length === 0) {
        blockers.push('Self-employed health insurance record requires stable record and business identifiers; the premium was excluded.');
        continue;
      }
      if (seenHealthInsuranceIds.has(h.id)) {
        blockers.push(`Self-employed health insurance ${h.id} is duplicated; the duplicate premium was excluded.`);
        continue;
      }
      seenHealthInsuranceIds.add(h.id);
      if (!isSafeNonNegativeCents(h.annualPremiumPaidCents) || !isValidEligibleMonthsCount(h.eligibleMonthsCount)) {
        blockers.push(`Self-employed health insurance ${h.id}: premium must be safe non-negative integer cents and eligible months must be an integer from 1 through 12; the premium was excluded.`);
        continue;
      }
      if (typeof h.taxpayerOrSpouseEligibleForEmployerPlan !== 'boolean') {
        blockers.push(`Self-employed health insurance ${h.id}: employer-plan eligibility must be explicitly confirmed as true or false; the premium was excluded.`);
        continue;
      }
      if (h.taxpayerOrSpouseEligibleForEmployerPlan === true) {
        // Disallowed under IRC §162(l)(2)(B) if eligible for subsidized employer plan
        warnings.push(`Self-employed health insurance for ${h.businessId} disallowed due to employer-sponsored plan availability.`);
        continue;
      }
      const allocatedPremium = calculatePercent(h.annualPremiumPaidCents, h.eligibleMonthsCount, 12);
      totalHealthPremiumsPaid += allocatedPremium;
    }

    deductibleSelfEmployedHealthInsuranceCents = Math.min(totalHealthPremiumsPaid, remainingSeProfitCap);
  }

  // 5. Calculate HSA Contributions (IRC §223)
  let deductibleHsaContributionCents = 0;
  if (input.hsaContributions) {
    const hsaRecordsByRecipient = new Map<AdjustmentRecipient, number>();
    let familyCoverageRecords = 0;

    for (const hsa of input.hsaContributions) {
      if (
        !isAdjustmentRecipient(hsa.recipient)
        || (hsa.coverageType !== 'individual' && hsa.coverageType !== 'family')
        || !isValidAgeAtYearEnd(hsa.ageAtYearEnd)
        || !isValidEligibleMonthsCount(hsa.eligibleMonthsCount)
      ) {
        blockers.push(`HSA contribution ${hsa.id}: recipient, coverage type, age, or eligible-month facts are invalid; the contribution was excluded.`);
        continue;
      }
      hsaRecordsByRecipient.set(hsa.recipient, (hsaRecordsByRecipient.get(hsa.recipient) ?? 0) + 1);
      if (hsa.coverageType === 'family') familyCoverageRecords += 1;
      if (
        !isSafeNonNegativeCents(hsa.selfFundedContributionCents)
        || (hsa.employerContributionCents !== undefined && !isSafeNonNegativeCents(hsa.employerContributionCents))
      ) {
        blockers.push(`HSA contribution ${hsa.id}: contribution amounts must be safe non-negative integer-cent values.`);
        continue;
      }
      if (
        (hsa.isEnrolledInMedicare !== undefined && typeof hsa.isEnrolledInMedicare !== 'boolean')
        || (hsa.hasDisqualifyingNonHdhpCoverage !== undefined && typeof hsa.hasDisqualifyingNonHdhpCoverage !== 'boolean')
      ) {
        blockers.push(`HSA contribution ${hsa.id}: Medicare and non-HDHP coverage facts must be boolean when supplied; the contribution was excluded.`);
        continue;
      }
      if (hsa.isEnrolledInMedicare === true || hsa.hasDisqualifyingNonHdhpCoverage === true) {
        // Strict disallowance for Medicare or non-HDHP coverage
        warnings.push(`HSA contribution for ${hsa.recipient} disallowed due to Medicare enrollment or non-HDHP coverage.`);
        continue;
      }
      const baseLimit = hsa.coverageType === 'family' ? params.hsaFamilyLimitCents : params.hsaIndividualLimitCents;
      const catchUp = hsa.ageAtYearEnd >= 55 ? params.hsaCatchUpCents : 0;
      const totalAnnualCap = baseLimit + catchUp;
      const proratedCap = calculatePercent(totalAnnualCap, hsa.eligibleMonthsCount, 12);

      // Employer contributions reduce allowable deduction dollar-for-dollar
      const employerAmount = hsa.employerContributionCents ?? 0;
      const allowableSelfFundedCap = Math.max(0, proratedCap - employerAmount);
      const allowedDeduction = Math.min(hsa.selfFundedContributionCents, allowableSelfFundedCap);
      deductibleHsaContributionCents += allowedDeduction;
    }

    if ([...hsaRecordsByRecipient.values()].some((count) => count > 1) || familyCoverageRecords > 1) {
      blockers.push(
        'Multiple HSA records require household-level coverage and employer-contribution allocation; the prototype cannot certify a combined HSA deduction.',
      );
    }
  }

  // 6. Calculate Educator Expenses (IRC §62(a)(2)(D))
  let deductibleEducatorExpensesCents = 0;
  if (input.educatorExpenses) {
    const qualifiedExpensesByRecipient = new Map<AdjustmentRecipient, number>();
    for (const edu of input.educatorExpenses) {
      if (!isSafeNonNegativeCents(edu.qualifiedExpensesCents)) {
        blockers.push(`Educator expense ${edu.id}: qualified expenses must be a safe non-negative integer-cent value.`);
        continue;
      }
      if (typeof edu.meetsK12HoursRequirement !== 'boolean') {
        blockers.push(`Educator expense ${edu.id}: the 900-hour eligibility fact must be a boolean; the expense was excluded.`);
        continue;
      }
      if (edu.meetsK12HoursRequirement !== true) {
        warnings.push(`Educator expense for ${edu.recipient} disallowed: does not meet 900-hour requirement.`);
        continue;
      }
      qualifiedExpensesByRecipient.set(
        edu.recipient,
        (qualifiedExpensesByRecipient.get(edu.recipient) ?? 0) + edu.qualifiedExpensesCents,
      );
    }

    for (const qualified of qualifiedExpensesByRecipient.values()) {
      // The annual ceiling is per eligible educator, not per input record.
      deductibleEducatorExpensesCents += Math.min(qualified, params.educatorExpenseLimitPerEducatorCents);
    }
  }

  // 7. Calculate Other Adjustments (Early withdrawal penalty, pre-2019 alimony, military moving)
  let deductibleEarlyWithdrawalPenaltyCents = 0;
  let deductibleAlimonyPaidCents = 0;
  let deductibleMilitaryAdjustmentsCents = 0;

  if (input.otherAdjustments) {
    const other = input.otherAdjustments;
    if (other.earlyWithdrawalPenaltyCents !== undefined) {
      if (isSafeNonNegativeCents(other.earlyWithdrawalPenaltyCents)) {
        deductibleEarlyWithdrawalPenaltyCents = other.earlyWithdrawalPenaltyCents;
      } else {
        blockers.push('Early-withdrawal penalty must be a safe non-negative integer-cent value; no deduction was calculated.');
      }
    }

    // A date alone is insufficient: Pub. 504 requires a qualifying legacy
    // instrument/payment, and a later modification can elect TCJA treatment.
    // Never substitute a pre-2019 date when these facts are absent.
    if (other.alimonyPaidCents !== undefined) {
      if (!isSafeNonNegativeCents(other.alimonyPaidCents)) {
        blockers.push('Alimony paid must be a safe non-negative integer-cent value; no deduction was calculated.');
      } else if (other.alimonyPaidCents > 0) {
        const agreementDate = other.alimonyAgreementDate;
        if (!isIsoCalendarDate(agreementDate) || agreementDate > `${taxYear}-12-31`) {
          blockers.push('Alimony deduction requires a valid original agreement date no later than the tax year; no deduction was calculated.');
        } else if (agreementDate >= '2019-01-01') {
          warnings.push('Alimony paid under a divorce or separation instrument executed after 2018 is nondeductible under TCJA.');
        } else if (other.legacyAlimonyEligibilityVerified !== true) {
          blockers.push('Alimony under a pre-2019 agreement requires verified legacy payment eligibility; no deduction was calculated.');
        } else if (other.post2018ModificationAppliesTcjaTreatment === undefined) {
          blockers.push('Alimony under a pre-2019 agreement requires an explicit post-2018 modification treatment fact; no deduction was calculated.');
        } else if (typeof other.post2018ModificationAppliesTcjaTreatment !== 'boolean') {
          blockers.push('Alimony post-2018 modification treatment must be a boolean; no deduction was calculated.');
        } else if (other.post2018ModificationAppliesTcjaTreatment === true) {
          warnings.push('Alimony under the pre-2019 agreement is nondeductible because its post-2018 modification expressly applies TCJA treatment.');
        } else {
          deductibleAlimonyPaidCents = other.alimonyPaidCents;
        }
      }
    }

    const reservistTravel = other.militaryReservistTravelCents;
    const armedForcesMoving = other.armedForcesMovingExpensesCents;
    if (
      (reservistTravel !== undefined && !isSafeNonNegativeCents(reservistTravel))
      || (armedForcesMoving !== undefined && !isSafeNonNegativeCents(armedForcesMoving))
    ) {
      blockers.push('Military adjustment amounts must be safe non-negative integer-cent values; no military deduction was calculated.');
    } else {
      deductibleMilitaryAdjustmentsCents = (reservistTravel ?? 0) + (armedForcesMoving ?? 0);
    }
  }

  // 8. Calculate Preliminary MAGI (before IRA and Student Loan)
  const partialAdjustmentsWithoutIraAndStudentLoan = deductibleHalfSelfEmploymentTaxCents
    + deductibleSepIraCents
    + deductibleSolo401kCents
    + deductibleSelfEmployedHealthInsuranceCents
    + deductibleHsaContributionCents
    + deductibleEducatorExpensesCents
    + deductibleEarlyWithdrawalPenaltyCents
    + deductibleAlimonyPaidCents
    + deductibleMilitaryAdjustmentsCents;

  const magiForIraAndStudentLoan = Math.max(0, totalGrossIncomeCents - partialAdjustmentsWithoutIraAndStudentLoan);

  // 9. Calculate Traditional IRA Deduction (IRC §219)
  let deductibleIraContributionCents = 0;
  if (input.traditionalIra) {
    let aggregateIraDeductionClaimed = 0;
    const claimedPerRecipient = new Map<string, number>();

    for (const ira of input.traditionalIra) {
      if (
        !isAdjustmentRecipient(ira.recipient)
        || !isSafeNonNegativeCents(ira.contributionAmountCents)
        || !isValidAgeAtYearEnd(ira.ageAtYearEnd)
      ) {
        blockers.push(`Traditional IRA ${ira.id}: recipient, contribution amount, or age is invalid; the contribution was excluded.`);
        continue;
      }
      if (
        typeof ira.isCoveredByEmployerPlan !== 'boolean'
        || (ira.spouseIsCoveredByEmployerPlan !== undefined && typeof ira.spouseIsCoveredByEmployerPlan !== 'boolean')
        || (ira.isSpousalIra !== undefined && typeof ira.isSpousalIra !== 'boolean')
      ) {
        blockers.push(`Traditional IRA ${ira.id}: employer-plan coverage and spousal-IRA facts must be boolean when supplied; the contribution was excluded.`);
        continue;
      }
      const recipientEarnedIncome = ira.recipient === 'primary' ? primaryEarnedIncomeCents : spouseEarnedIncomeCents;
      // Spousal IRA Kay Bailey Hutchison rule: if recipient earned income is low, can use family earned income minus already claimed IRA
      const availableEarnedIncome = ira.isSpousalIra === true || input.filingStatus === 'married_jointly'
        ? Math.max(0, totalFamilyEarnedIncomeCents - aggregateIraDeductionClaimed)
        : recipientEarnedIncome;

      if (availableEarnedIncome <= 0) {
        warnings.push(`Traditional IRA for ${ira.recipient} disallowed: insufficient earned compensation.`);
        continue;
      }

      const annualCap = params.iraLimitCents + (ira.ageAtYearEnd >= 50 ? params.iraCatchUpCents : 0);
      const priorClaimedForRecipient = claimedPerRecipient.get(ira.recipient) ?? 0;
      const remainingAnnualCapForRecipient = Math.max(0, annualCap - priorClaimedForRecipient);

      const cappedContribution = Math.min(ira.contributionAmountCents, remainingAnnualCapForRecipient, availableEarnedIncome);

      let allowedIraDeduction = cappedContribution;

      // Phaseout evaluation based on employer coverage
      if (ira.isCoveredByEmployerPlan === true) {
        let phaseoutBand = params.iraPhaseoutCoveredSingleCents;
        if (input.filingStatus === 'married_jointly') {
          phaseoutBand = params.iraPhaseoutCoveredMfjCents;
        } else if (input.filingStatus === 'married_separately') {
          phaseoutBand = params.iraPhaseoutCoveredMfsCents;
        }

        if (magiForIraAndStudentLoan <= phaseoutBand.start) {
          allowedIraDeduction = cappedContribution;
        } else if (magiForIraAndStudentLoan >= phaseoutBand.end) {
          allowedIraDeduction = 0;
        } else {
          const excessMagi = magiForIraAndStudentLoan - phaseoutBand.start;
          const range = phaseoutBand.end - phaseoutBand.start;
          const reductionFraction = excessMagi / range;
          const reductionAmount = calculatePercent(cappedContribution, Math.round(reductionFraction * 10000), 10000);
          allowedIraDeduction = Math.max(0, cappedContribution - reductionAmount);
        }
      } else if (input.filingStatus === 'married_jointly' && ira.spouseIsCoveredByEmployerPlan === true) {
        // Spouse covered, but taxpayer not covered (higher phaseout band)
        const phaseoutBand = params.iraPhaseoutSpouseCoveredMfjCents;
        if (magiForIraAndStudentLoan <= phaseoutBand.start) {
          allowedIraDeduction = cappedContribution;
        } else if (magiForIraAndStudentLoan >= phaseoutBand.end) {
          allowedIraDeduction = 0;
        } else {
          const excessMagi = magiForIraAndStudentLoan - phaseoutBand.start;
          const range = phaseoutBand.end - phaseoutBand.start;
          const reductionFraction = excessMagi / range;
          const reductionAmount = calculatePercent(cappedContribution, Math.round(reductionFraction * 10000), 10000);
          allowedIraDeduction = Math.max(0, cappedContribution - reductionAmount);
        }
      }

      deductibleIraContributionCents += allowedIraDeduction;
      aggregateIraDeductionClaimed += allowedIraDeduction;
      claimedPerRecipient.set(ira.recipient, priorClaimedForRecipient + allowedIraDeduction);
    }
  }

  // 10. Calculate Student Loan Interest Deduction (IRC §221)
  let deductibleStudentLoanInterestCents = 0;
  if (input.studentLoanInterest) {
    const sli = input.studentLoanInterest;
    if (
      !isSafeNonNegativeCents(sli.interestPaidCents)
      || typeof sli.id !== 'string'
      || sli.id.trim().length === 0
    ) {
      blockers.push('Student loan interest requires a stable record identifier and safe non-negative integer-cent interest; the interest was excluded.');
    } else if (
      typeof sli.isQualifyingBorrower !== 'boolean'
      || typeof sli.isQualifiedStudentLoan !== 'boolean'
      || (sli.paidByThirdPartyNonDependent !== undefined && typeof sli.paidByThirdPartyNonDependent !== 'boolean')
    ) {
      blockers.push(`Student loan interest ${sli.id}: borrower, qualified-loan, and third-party payment facts must be boolean when supplied; the interest was excluded.`);
    } else if (input.filingStatus === 'married_separately') {
      warnings.push('Student loan interest deduction is strictly unavailable for Married Filing Separately under IRC §221(e)(1).');
    } else if (sli.isQualifyingBorrower !== true || sli.isQualifiedStudentLoan !== true || sli.paidByThirdPartyNonDependent === true) {
      warnings.push('Student loan interest disallowed: borrower or loan does not qualify.');
    } else {
      const interestPaid = sli.interestPaidCents;
      const cappedInterest = Math.min(interestPaid, params.studentLoanMaxDeductionCents);

      const phaseout = input.filingStatus === 'married_jointly'
        ? params.studentLoanPhaseoutMfjCents
        : params.studentLoanPhaseoutSingleCents;

      // Student-loan MAGI starts with AGI after the deductible IRA amount, but
      // before the student-loan-interest deduction itself.
      const magiForStudentLoan = magiForIraAndStudentLoan - deductibleIraContributionCents;

      if (magiForStudentLoan <= phaseout.start) {
        deductibleStudentLoanInterestCents = cappedInterest;
      } else if (magiForStudentLoan >= phaseout.end) {
        deductibleStudentLoanInterestCents = 0;
      } else {
        const excess = magiForStudentLoan - phaseout.start;
        const range = phaseout.end - phaseout.start;
        const reductionFraction = excess / range;
        const reduction = calculatePercent(cappedInterest, Math.round(reductionFraction * 10000), 10000);
        deductibleStudentLoanInterestCents = Math.max(0, cappedInterest - reduction);
      }
    }
  }

  // 11. Total Adjustments & Final AGI
  const totalAdjustmentsCents = partialAdjustmentsWithoutIraAndStudentLoan
    + deductibleIraContributionCents
    + deductibleStudentLoanInterestCents;

  const adjustedGrossIncomeCents = Math.max(0, totalGrossIncomeCents - totalAdjustmentsCents);

  // 12. Standard / Itemized Deduction
  let standardOrItemizedDeductionCents = params.standardDeductionCents[input.filingStatus];
  const isUnmarriedOrHead = input.filingStatus === 'single' || input.filingStatus === 'head_of_household';
  const additionalUnit = isUnmarriedOrHead ? params.additionalStandardDeductionCents.unmarried : params.additionalStandardDeductionCents.married;
  const seniorOrBlindCount = (input.primaryAge65OrOlder === true ? 1 : 0) + (input.primaryIsBlind === true ? 1 : 0) +
    (input.filingStatus === 'married_jointly' && input.spouseAge65OrOlder === true ? 1 : 0) +
    (input.filingStatus === 'married_jointly' && input.spouseIsBlind === true ? 1 : 0);
  standardOrItemizedDeductionCents += seniorOrBlindCount * additionalUnit;

  const taxableIncomeBeforeQbiCents = Math.max(0, adjustedGrossIncomeCents - standardOrItemizedDeductionCents);

  // 13. Form 8995 Qualified Business Income (QBI) Deduction
  let qualifiedBusinessIncomeCents = 0;
  let qbiDeductionCents = 0;
  if (netScheduleCIncomeCents > 0) {
    // QBI base = Schedule C net profit minus deductible SE tax, SE health ins, SEP/retirement
    qualifiedBusinessIncomeCents = Math.max(
      0,
      netScheduleCIncomeCents - deductibleHalfSelfEmploymentTaxCents - deductibleSelfEmployedHealthInsuranceCents - deductibleSepIraCents - deductibleSolo401kCents,
    );
    const tentativeQbi = calculatePercent(qualifiedBusinessIncomeCents, 20, 100);
    const preferredIncome = (input.longTermCapitalGainCents ?? 0) + (input.qualifiedDividendCents ?? 0);
    const taxableIncomeCap = calculatePercent(Math.max(0, taxableIncomeBeforeQbiCents - preferredIncome), 20, 100);
    qbiDeductionCents = Math.min(tentativeQbi, taxableIncomeCap);
  }

  const taxableIncomeCents = Math.max(0, taxableIncomeBeforeQbiCents - qbiDeductionCents);

  // 14. Form 1040 line 16. Final 2024–2025 instructions require the Tax Table
  // below $100,000; positive 2026 taxable income remains unavailable until
  // final instructions replace the draft table.
  const hasPreferentialIncome = (input.longTermCapitalGainCents ?? 0) > 0
    || (input.qualifiedDividendCents ?? 0) > 0;
  if (hasPreferentialIncome) {
    blockers.push('Qualified dividends or net long-term capital gain require the Form 1040 Qualified Dividends and Capital Gain Tax Worksheet or Schedule D Tax Worksheet; Phase 4 does not reconcile those inputs, so line 16 and downstream return amounts are unavailable.');
  }
  const line16TaxCents = hasPreferentialIncome
    ? undefined
    : calculateFederalForm1040Line16TaxCents(taxableIncomeCents, input.filingStatus, input.taxYear);
  if (line16TaxCents === undefined && !hasPreferentialIncome) {
    blockers.push('The IRS has published only draft 2026 Form 1040 tax-table materials; final 2026 instructions are required before calculating line 16 for positive taxable income.');
  }
  const regularIncomeTaxBeforeCreditsCents = line16TaxCents ?? null;

  // 15. Credits & Total Liability
  // Keep only diagnostic credit replays. This input cannot establish the
  // Schedule 8812 or EIC worksheet facts required to apply a credit.
  let prototypeChildTaxCreditCents = 0;
  let prototypeEarnedIncomeCreditCents = 0;

  if (regularIncomeTaxBeforeCreditsCents !== null && input.creditFacts?.ctcEligibilityVerified && input.creditFacts.qualifyingChildrenForCtc) {
    const ctcPhaseoutThreshold = input.filingStatus === 'married_jointly' ? 40_000_000 : 20_000_000;
    const excessAgi = Math.max(0, adjustedGrossIncomeCents - ctcPhaseoutThreshold);
    const phaseoutSteps = Math.ceil(excessAgi / 100_000);
    const rawCtc = Math.max(
      0,
      (input.creditFacts.qualifyingChildrenForCtc * params.childTaxCreditPerChildCents) - (phaseoutSteps * 5_000),
    );
    prototypeChildTaxCreditCents = Math.min(rawCtc, regularIncomeTaxBeforeCreditsCents);
  }

  if (input.creditFacts?.eitcEligibilityVerified && input.creditFacts.qualifyingChildrenForEitc !== undefined) {
    const maxEitcTable = { 0: 649_00, 1: 4328_00, 2: 7152_00, 3: 8046_00 };
    prototypeEarnedIncomeCreditCents = Math.min(maxEitcTable[input.creditFacts.qualifyingChildrenForEitc] ?? 0, 8046_00);
  }

  const creditFactsMayAffectReturn = input.creditFacts !== undefined
    && (
      input.creditFacts.ctcEligibilityVerified === true
      || input.creditFacts.eitcEligibilityVerified === true
      || (input.creditFacts.qualifyingChildrenForCtc ?? 0) > 0
      || (input.creditFacts.qualifyingChildrenForEitc ?? 0) > 0
    );
  const finalLiabilityExcludesUnreconciledCredits = creditFactsMayAffectReturn
    || prototypeChildTaxCreditCents > 0
    || prototypeEarnedIncomeCreditCents > 0;
  const excludedUnreconciledChildTaxCreditCents = finalLiabilityExcludesUnreconciledCredits
    ? (regularIncomeTaxBeforeCreditsCents === null ? null : prototypeChildTaxCreditCents)
    : 0;
  const excludedUnreconciledEarnedIncomeCreditCents = finalLiabilityExcludesUnreconciledCredits
    ? prototypeEarnedIncomeCreditCents
    : 0;
  const childTaxCreditCents = 0;
  const earnedIncomeCreditCents = 0;
  if (finalLiabilityExcludesUnreconciledCredits) {
    blockers.push(
      'Child Tax Credit and/or Earned Income Credit facts are present, but Phase 4 has no independently reconciled Schedule 8812 or EIC worksheet. Research-credit values are excluded from tax, payments, balance due, and refund; zero here means undetermined, not denied.',
    );
  }

  const federalIncomeTaxAfterCreditsCents = regularIncomeTaxBeforeCreditsCents === null
    ? null
    : Math.max(0, regularIncomeTaxBeforeCreditsCents - childTaxCreditCents);

  // Form 8959 Additional Medicare Tax
  let additionalMedicareTaxCents = 0;
  const threshold = params.additionalMedicareThresholdCents[input.filingStatus];
  const combinedMedicareEarnings = totalW2MedicareWagesCents + selfEmploymentNetEarningsCents;
  if (combinedMedicareEarnings > threshold) {
    additionalMedicareTaxCents = calculatePercent(combinedMedicareEarnings - threshold, 9, 1000);
  }

  // Form 8959 Part V (lines 19–24) separates regular 1.45% Medicare
  // withholding in W-2 box 6 from the employer's 0.9% Additional Medicare
  // withholding. Line 24 is a Form 1040 payment, not a reduction of the
  // Form 8959 line 18 tax. A W-2-only approximation cannot capture RRTA,
  // Form W-2 box 12 B/N, corrections, or filing-form rounding facts, so only
  // an explicitly reconciled line-24 amount is included in payments.
  const apparentAdditionalMedicareWithholdingCents = Math.max(
    0,
    totalW2MedicareTaxWithheldCents - calculatePercent(totalW2MedicareWagesCents, 145, 10_000),
  );
  let reconciledAdditionalMedicareTaxWithholdingCents = 0;
  let excludedUnreconciledAdditionalMedicareTaxWithholdingCents = 0;
  let finalPaymentsExcludeUnreconciledAdditionalMedicareTaxWithholding = false;
  if (input.form8959Withholding) {
    const form8959Withholding = input.form8959Withholding;
    if (!isSafeNonNegativeCents(form8959Withholding.additionalMedicareTaxWithholdingCents)) {
      blockers.push('Form 8959 line 24 additional-Medicare-tax withholding must be a safe non-negative integer-cent value; it was excluded from payments.');
    } else if (form8959Withholding.reconciliationVerified !== true) {
      excludedUnreconciledAdditionalMedicareTaxWithholdingCents = form8959Withholding.additionalMedicareTaxWithholdingCents;
      finalPaymentsExcludeUnreconciledAdditionalMedicareTaxWithholding = true;
      blockers.push('Form 8959 additional-Medicare-tax withholding is present but its Part V reconciliation is not verified; it is excluded from Form 1040 payments and refund/balance-due arithmetic.');
    } else {
      reconciledAdditionalMedicareTaxWithholdingCents = form8959Withholding.additionalMedicareTaxWithholdingCents;
    }
  } else if (apparentAdditionalMedicareWithholdingCents > 0) {
    excludedUnreconciledAdditionalMedicareTaxWithholdingCents = apparentAdditionalMedicareWithholdingCents;
    finalPaymentsExcludeUnreconciledAdditionalMedicareTaxWithholding = true;
    blockers.push('W-2 box 6 suggests Additional Medicare Tax withholding, but no verified Form 8959 Part V line 24 reconciliation was supplied; the apparent amount is excluded from Form 1040 payments and refund/balance-due arithmetic.');
  }

  // Form 8960 Net Investment Income Tax
  let netInvestmentIncomeTaxCents = 0;
  const netInvestmentIncome = input.netInvestmentIncomeCents ?? 0;
  if (netInvestmentIncome > 0 && adjustedGrossIncomeCents > threshold) {
    const excessMagi = adjustedGrossIncomeCents - threshold;
    const subjectNiit = Math.min(netInvestmentIncome, excessMagi);
    netInvestmentIncomeTaxCents = calculatePercent(subjectNiit, 38, 1000);
  }

  const returnTaxCents = federalIncomeTaxAfterCreditsCents === null
    ? null
    : federalIncomeTaxAfterCreditsCents + selfEmploymentTaxCents + additionalMedicareTaxCents + netInvestmentIncomeTaxCents;

  const totalEstimatedPaymentsCents = input.estimatedTaxPaymentsCents ?? 0;
  const totalWithholdingCents = totalW2WithholdingCents + reconciledAdditionalMedicareTaxWithholdingCents;
  const totalPaymentsCents = totalWithholdingCents + totalEstimatedPaymentsCents + earnedIncomeCreditCents;

  const balanceDueCents = returnTaxCents === null ? null : Math.max(0, returnTaxCents - totalPaymentsCents);
  const refundCents = returnTaxCents === null ? null : Math.max(0, totalPaymentsCents - returnTaxCents);

  const adjustments: AdjustmentBreakdownOutputs = deepFreeze({
    deductibleIraContributionCents,
    deductibleHsaContributionCents,
    deductibleStudentLoanInterestCents,
    deductibleSelfEmployedHealthInsuranceCents,
    deductibleSepIraCents,
    deductibleSolo401kCents,
    deductibleEducatorExpensesCents,
    deductibleEarlyWithdrawalPenaltyCents,
    deductibleAlimonyPaidCents,
    deductibleMilitaryAdjustmentsCents,
    deductibleHalfSelfEmploymentTaxCents,
    totalAdjustmentsCents,
  });

  const outputs: FederalAdjustmentsAccuracyOutputs = deepFreeze({
    totalGrossIncomeCents,
    totalScheduleCNetProfitCents,
    totalW2WagesCents,
    adjustments,
    adjustedGrossIncomeCents,
    standardOrItemizedDeductionCents,
    qualifiedBusinessIncomeCents,
    qbiDeductionCents,
    taxableIncomeBeforeQbiCents,
    taxableIncomeCents,
    regularIncomeTaxBeforeCreditsCents,
    selfEmploymentTaxCents,
    excludedUnreconciledChildTaxCreditCents,
    excludedUnreconciledEarnedIncomeCreditCents,
    finalLiabilityExcludesUnreconciledCredits,
    childTaxCreditCents,
    earnedIncomeCreditCents,
    federalIncomeTaxAfterCreditsCents,
    additionalMedicareTaxCents,
    reconciledAdditionalMedicareTaxWithholdingCents,
    excludedUnreconciledAdditionalMedicareTaxWithholdingCents,
    finalPaymentsExcludeUnreconciledAdditionalMedicareTaxWithholding,
    netInvestmentIncomeTaxCents,
    returnTaxCents,
    totalWithholdingCents,
    totalEstimatedPaymentsCents,
    totalPaymentsCents,
    balanceDueCents,
    refundCents,
  });

  const unsafeOutputAmount = findUnsafeAdjustmentOutputAmount(outputs);
  if (unsafeOutputAmount) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [
        ...PHASE4_PRERELEASE_REASONS,
        ...blockers,
        `Calculated ${unsafeOutputAmount} exceeded the safe integer-cent range; the calculation was rejected before trace generation.`,
      ],
      warnings,
    };
  }

  const trace = createTrace(input, outputs, params, warnings);

  return {
    // Arithmetic replay is retained for research only. The package is draft,
    // the expected values are self-generated, and no taxpayer return result
    // may be represented as supported.
    status: 'unsupported',
    outputs,
    blockers: [...PHASE4_PRERELEASE_REASONS, ...blockers],
    warnings,
    trace,
  };
}

/**
 * Separates deterministic replay from release evidence. No taxpayer result
 * from this module is supportable until the Phase 4 package has independent
 * fixtures, complete worksheet reconciliation, and required approvals.
 */
export function assessFederalAdjustmentsAccuracySupport(
  input: FederalAdjustmentsAccuracyInput,
): TaxCalculationSupportAssessment {
  const calculation = calculateFederalAdjustmentsAccuracy(input);
  return { band: 'unsupported', reasons: [...calculation.blockers] };
}

function optionalMoneyTrace(key: string, label: string, amountCents: number | null): readonly TaxTraceValue[] {
  return amountCents === null ? [] : [{ key, label, amountCents }];
}

function createTrace(
  input: FederalAdjustmentsAccuracyInput,
  outputs: FederalAdjustmentsAccuracyOutputs,
  params: AdjustmentsAnnualParams,
  warnings: readonly string[],
): TaxScenarioCalculation['trace'] {
  const evaluatedRules: readonly TaxTraceRuleEvaluation[] = FEDERAL_ADJUSTMENTS_2025_RULES.map((def) => ({
    ruleId: def.id,
    ruleVersion: def.version,
    formulaId: def.implementation.formulaId,
    outcome: FEDERAL_ADJUSTMENTS_ACCURACY_RELEASE_STATUS === 'blocked' ? 'blocked' as const : 'applied' as const,
    authorityIds: def.authorityIds,
  }));

  const intermediateValues: readonly TaxTraceValue[] = [
    { key: 'totalGrossIncome', label: 'Form 1040 Line 9 Total Income', amountCents: outputs.totalGrossIncomeCents },
    { key: 'deductibleIraContribution', label: 'Schedule 1 Line 20 IRA Deduction', amountCents: outputs.adjustments.deductibleIraContributionCents },
    { key: 'deductibleHsaContribution', label: 'Schedule 1 Line 13 HSA Deduction', amountCents: outputs.adjustments.deductibleHsaContributionCents },
    { key: 'deductibleStudentLoanInterest', label: 'Schedule 1 Line 21 Student Loan Interest', amountCents: outputs.adjustments.deductibleStudentLoanInterestCents },
    { key: 'deductibleSelfEmployedHealthInsurance', label: 'Schedule 1 Line 17 SE Health Insurance', amountCents: outputs.adjustments.deductibleSelfEmployedHealthInsuranceCents },
    { key: 'deductibleSepIra', label: 'Schedule 1 Line 16 SEP / Solo 401k', amountCents: outputs.adjustments.deductibleSepIraCents + outputs.adjustments.deductibleSolo401kCents },
    { key: 'deductibleEducatorExpenses', label: 'Schedule 1 Line 11 Educator Expenses', amountCents: outputs.adjustments.deductibleEducatorExpensesCents },
    { key: 'deductibleHalfSelfEmploymentTax', label: 'Schedule 1 Line 15 Deductible SE Tax', amountCents: outputs.adjustments.deductibleHalfSelfEmploymentTaxCents },
    { key: 'totalAdjustments', label: 'Schedule 1 Line 26 Total Adjustments', amountCents: outputs.adjustments.totalAdjustmentsCents },
    { key: 'adjustedGrossIncome', label: 'Form 1040 Line 11 AGI', amountCents: outputs.adjustedGrossIncomeCents },
    { key: 'qbiDeduction', label: 'Form 8995 QBI Deduction', amountCents: outputs.qbiDeductionCents },
    { key: 'taxableIncome', label: 'Form 1040 Line 15 Taxable Income', amountCents: outputs.taxableIncomeCents },
    ...optionalMoneyTrace('form1040Line16Tax', 'Form 1040 Line 16 Income Tax', outputs.regularIncomeTaxBeforeCreditsCents),
    ...optionalMoneyTrace('excludedUnreconciledCtc', 'Excluded Unreconciled CTC Research Amount', outputs.excludedUnreconciledChildTaxCreditCents),
    { key: 'excludedUnreconciledEitc', label: 'Excluded Unreconciled EITC Research Amount', amountCents: outputs.excludedUnreconciledEarnedIncomeCreditCents },
    { key: 'finalLiabilityIncomplete', label: 'Final Liability Excludes Unreconciled Credits', displayValue: outputs.finalLiabilityExcludesUnreconciledCredits },
    { key: 'reconciledAdditionalMedicareWithholding', label: 'Form 8959 Line 24 Reconciled Additional Medicare Withholding', amountCents: outputs.reconciledAdditionalMedicareTaxWithholdingCents },
    { key: 'excludedAdditionalMedicareWithholding', label: 'Excluded Unreconciled Form 8959 Withholding', amountCents: outputs.excludedUnreconciledAdditionalMedicareTaxWithholdingCents },
    { key: 'finalPaymentsIncomplete', label: 'Final Payments Exclude Unreconciled Form 8959 Withholding', displayValue: outputs.finalPaymentsExcludeUnreconciledAdditionalMedicareTaxWithholding },
    ...optionalMoneyTrace('returnTax', 'Form 1040 Line 24 Total Tax', outputs.returnTaxCents),
    { key: 'totalPayments', label: 'Form 1040 Line 33 Total Payments', amountCents: outputs.totalPaymentsCents },
  ];

  return {
    schemaVersion: '1.0',
    engineId: FEDERAL_ADJUSTMENTS_ACCURACY_ENGINE_ID,
    engineVersion: FEDERAL_ADJUSTMENTS_ACCURACY_ENGINE_VERSION,
    taxYear: input.taxYear,
    jurisdiction: FEDERAL_JURISDICTION,
    inputFingerprint: createDeterministicFingerprint(input),
    ruleSetFingerprint: createTaxRuleSetFingerprint(FEDERAL_ADJUSTMENTS_2025_RULES),
    precisionPolicy: 'prototype integer-cent arithmetic only; not reconciled to filing-form rounding or certified for taxpayer use',
    evaluatedRules,
    intermediateValues,
    authorityIds: FEDERAL_ADJUSTMENTS_2025_AUTHORITIES.map((a) => a.id),
    warnings,
  };
}

function createEmptyOutputs(): FederalAdjustmentsAccuracyOutputs {
  return deepFreeze({
    totalGrossIncomeCents: 0,
    totalScheduleCNetProfitCents: 0,
    totalW2WagesCents: 0,
    adjustments: {
      deductibleIraContributionCents: 0,
      deductibleHsaContributionCents: 0,
      deductibleStudentLoanInterestCents: 0,
      deductibleSelfEmployedHealthInsuranceCents: 0,
      deductibleSepIraCents: 0,
      deductibleSolo401kCents: 0,
      deductibleEducatorExpensesCents: 0,
      deductibleEarlyWithdrawalPenaltyCents: 0,
      deductibleAlimonyPaidCents: 0,
      deductibleMilitaryAdjustmentsCents: 0,
      deductibleHalfSelfEmploymentTaxCents: 0,
      totalAdjustmentsCents: 0,
    },
    adjustedGrossIncomeCents: 0,
    standardOrItemizedDeductionCents: 0,
    qualifiedBusinessIncomeCents: 0,
    qbiDeductionCents: 0,
    taxableIncomeBeforeQbiCents: 0,
    taxableIncomeCents: 0,
    regularIncomeTaxBeforeCreditsCents: 0,
    selfEmploymentTaxCents: 0,
    excludedUnreconciledChildTaxCreditCents: 0,
    excludedUnreconciledEarnedIncomeCreditCents: 0,
    finalLiabilityExcludesUnreconciledCredits: false,
    childTaxCreditCents: 0,
    earnedIncomeCreditCents: 0,
    federalIncomeTaxAfterCreditsCents: 0,
    additionalMedicareTaxCents: 0,
    reconciledAdditionalMedicareTaxWithholdingCents: 0,
    excludedUnreconciledAdditionalMedicareTaxWithholdingCents: 0,
    finalPaymentsExcludeUnreconciledAdditionalMedicareTaxWithholding: false,
    netInvestmentIncomeTaxCents: 0,
    returnTaxCents: 0,
    totalWithholdingCents: 0,
    totalEstimatedPaymentsCents: 0,
    totalPaymentsCents: 0,
    balanceDueCents: 0,
    refundCents: 0,
  });
}

export const federalAdjustmentsAccuracyScenarioEngine: TaxScenarioEngine = {
  id: FEDERAL_ADJUSTMENTS_ACCURACY_ENGINE_ID,
  calculate(scenario: TaxScenario): TaxScenarioCalculation {
    const input = scenario.input as FederalAdjustmentsAccuracyInput;
    const calc = calculateFederalAdjustmentsAccuracy(input);
    if (calc.status !== 'supported' || calc.outputs.returnTaxCents === null || calc.outputs.balanceDueCents === null || calc.outputs.refundCents === null) {
      return {
        status: 'unsupported',
        outputs: {},
        intermediates: {},
        warnings: [...calc.warnings],
        unsupportedReasons: [...calc.blockers],
      };
    }
    return {
      status: 'supported',
      outputs: {
        returnTaxCents: calc.outputs.returnTaxCents,
        totalPaymentsCents: calc.outputs.totalPaymentsCents,
        balanceDueCents: calc.outputs.balanceDueCents,
        refundCents: calc.outputs.refundCents,
        adjustedGrossIncomeCents: calc.outputs.adjustedGrossIncomeCents,
        totalAdjustmentsCents: calc.outputs.adjustments.totalAdjustmentsCents,
        taxableIncomeCents: calc.outputs.taxableIncomeCents,
      },
      intermediates: {
        totalGrossIncomeCents: calc.outputs.totalGrossIncomeCents,
        qbiDeductionCents: calc.outputs.qbiDeductionCents,
      },
      trace: calc.trace,
      warnings: calc.warnings,
      unsupportedReasons: calc.blockers,
    };
  },
};
