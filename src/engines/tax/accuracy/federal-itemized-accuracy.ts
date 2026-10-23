import { calculateFederalAdjustmentsAccuracy } from './federal-adjustments-accuracy';
import type {
  FederalAdjustmentsAccuracyInput,
  FederalAdjustmentsFilingStatus,
  SupportedFederalAdjustmentsTaxYear,
} from './federal-adjustments-accuracy';
import { createDeterministicFingerprint, deepFreeze } from './integrity';
import { createTaxRuleSetFingerprint } from './rule-registry';
import { attachRetainedFederal2025SourceSnapshot } from './federal-source-snapshots-2025';
import {
  calculateFederalForm4952_2025,
  type FederalForm4952Input2025,
  type FederalForm4952WorksheetTrace2025,
} from './federal-form-4952';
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

// ─── Engine identity ──────────────────────────────────────────────────────────

export const FEDERAL_ITEMIZED_ACCURACY_ENGINE_ID = 'federal-itemized-accuracy-v1';
export const FEDERAL_ITEMIZED_ACCURACY_ENGINE_VERSION = '1.2.9';
export const FEDERAL_ITEMIZED_ACCURACY_TAX_YEAR = 2025 as const;
export const SUPPORTED_FEDERAL_ITEMIZED_TAX_YEARS = [2024, 2025, 2026] as const;
export type SupportedFederalItemizedTaxYear = SupportedFederalAdjustmentsTaxYear;

/**
 * This module is a deterministic research prototype for the itemized-deduction
 * pipeline (IRC §§ 63, 164, 213, 163(d), 163(h), 165, 170).  None of its
 * outputs constitute a supported taxpayer return result.  Independent
 * worksheet reconciliation and golden-lock evidence are required before
 * release.
 */
export const FEDERAL_ITEMIZED_ACCURACY_RELEASE_STATUS = 'blocked' as const;

const FORM_1040_LINE16_TAX_RULE_EVIDENCE = createFederalForm1040Line16TaxRuleEvidence(
  FEDERAL_ITEMIZED_ACCURACY_TAX_YEAR,
  'federal.2025.itemized.form-1040-line16-tax',
  ['federal.2025.itemized.taxable-income-propagation'],
);
if (!FORM_1040_LINE16_TAX_RULE_EVIDENCE) {
  throw new Error('The retained 2025 Form 1040 line 16 rule and source authority are required for Phase 5 tracing.');
}

// ─── Sub-input types ──────────────────────────────────────────────────────────

/** A single medical or dental expense item (IRC §213). */
export interface MedicalExpenseInput {
  readonly id: string;
  /**
   * Gross qualified amount paid for this item.  Non-qualified personal
   * expenses must NOT be included here; use a separate record with
   * `isQualifiedExpense: false` if the user mistakenly enters them so the
   * engine can emit a warning and produce $0.
   */
  readonly qualifiedExpensesCents: number;
  /**
   * Insurance reimbursements and any other reimbursements received in the
   * current tax year for this expense.  A reimbursement received in a
   * subsequent year is not modeled here (see FED-ITEM-024).
   */
  readonly reimbursementsCents: number;
  /**
   * Portion of this expense that has already received a federal tax benefit,
   * such as a self-employed health-insurance deduction on Schedule 1 or a
   * premium excluded from Form W-2 wages through a cafeteria plan. It must
   * never also be included in Schedule A line 1.
   */
  readonly amountAlreadyDeductedOrExcludedCents?: number;
  readonly recipient: 'primary' | 'spouse' | 'dependent';
  /** False → engine emits warning and contributes $0 to the deductible pool. */
  readonly isQualifiedExpense: boolean;
  /**
   * The recipient must be the taxpayer, spouse, or a qualifying dependent for
   * the medical-expense deduction. A record label alone is not evidence of
   * that relationship/support test.
   */
  readonly recipientEligibilityVerified?: boolean;
  /**
   * True only when the record has been reconciled to an amount paid in this
   * tax year and to reimbursements received in this tax year for that expense.
   * This prevents a payment in another year, a prior-year reimbursement, or a
   * future reimbursement claim from silently changing Schedule A line 1.
   */
  readonly paymentAndReimbursementTimingVerified?: boolean;
}

/**
 * State and local tax facts (IRC §164).  A taxpayer elects either income
 * taxes or general sales taxes, then adds eligible property taxes.  The
 * selected amount is subject to the applicable annual cap.
 */
export interface SaltInput {
  readonly stateIncomeTaxCents: number;
  readonly localIncomeTaxCents: number;
  readonly realPropertyTaxCents: number;
  /**
   * Qualifying personal-property taxes (ad valorem only — e.g., an annual
   * vehicle registration fee based on value). Non-qualifying fees are $0.
   */
  readonly personalPropertyTaxCents: number;
  /**
   * True only after the taxpayer has verified that these taxes were paid or
   * accrued in the tax year, are eligible for Schedule A, include only
   * ad-valorem personal-property tax where applicable, and were not already
   * deducted against business, rental, or other income. A raw tax-payment
   * amount is not enough to establish an itemized deduction.
   */
  readonly itemizedEligibilityVerified?: boolean;
  /**
   * True means the taxpayer elected general sales taxes instead of state and
   * local income taxes under IRC §164(b)(5).  It is an election, not an
   * instruction to use whichever amount happens to be larger.
   */
  readonly usingSalesTaxElection?: boolean;
  readonly stateAndLocalSalesTaxCents?: number;
  /**
   * Schedule A's 2025–2026 SALT phaseout uses a modified AGI that can differ
   * from Form 1040 AGI (for example, excluded Puerto Rico or foreign earned
   * income).  Supply this fact whenever the candidate amount exceeds the
   * statutory floor; omission deliberately blocks a release result.
   */
  readonly modifiedAdjustedGrossIncomeCents?: number;
}

/** A single mortgage with its debt classification for IRC §163(h) analysis. */
export interface MortgageInterestInput {
  readonly id: string;
  /**
   * Average outstanding principal balance for the year.  The IRS method for
   * computing the average balance (beginning + end ÷ 2) is acceptable for
   * a prototype.
   */
  readonly debtOutstandingAverageCents: number;
  /** Total interest paid during the year on this mortgage. */
  readonly annualInterestPaidCents: number;
  /**
   * - `acquisition_post_tcja`: originated after 12/15/2017 (on or after
   *   12/16/2017) →
   *   $750,000 limit applies.
   * - `acquisition_pre_tcja`: confirmed home-acquisition debt incurred after
   *   10/13/1987 and before 12/16/2017 that is subject to the $1,000,000
   *   ($500,000 MFS) limit. Do not use this category for the distinct
   *   pre-1987 "grandfathered debt" category from Pub. 936.
   * - `grandfathered_requires_worksheet`: debt that may be grandfathered
   *   because it was incurred on or before 10/13/1987. The amount cannot be
   *   mixed into the ordinary $1M/$750k allocation without the complete Pub.
   *   936 Table 1 facts, so Phase 5 records it but excludes it from the
   *   research calculation and blocks release.
   * - `refinance_requires_worksheet`: a refinance for which the original
   *   principal, qualified use of additional proceeds, and applicable Pub. 936
   *   worksheet facts have not been supplied. It is excluded, not assumed to
   *   retain the original debt classification.
   * - `home_equity_non_qualifying`: debt whose proceeds were not used to
   *   buy, build, or substantially improve the qualified home. Its interest
   *   is not qualified residence interest under IRC §163(h)(3), so this
   *   narrow contract treats it as $0 deductible. It must not be confused
   *   with qualifying acquisition debt merely because it is secured by a
   *   home.
   */
  readonly debtClassification:
    | 'acquisition_post_tcja'
    | 'acquisition_pre_tcja'
    | 'grandfathered_requires_worksheet'
    | 'refinance_requires_worksheet'
    | 'home_equity_non_qualifying';
  /** Must be a home that qualifies as the taxpayer's main or second home. */
  readonly isQualifiedHome: boolean;
}

/** A single charitable contribution (IRC §170). */
export interface CharitableContributionInput {
  readonly id: string;
  readonly amountCents: number;
  /**
   * - `cash`: cash, check, or electronic payment.
   * - `ordinary_income_property`: property whose sale would produce ordinary
   *   income (e.g., inventory, short-term capital-gain property).
   * - `capital_gain_property`: property whose sale would produce long-term
   *   capital gain (e.g., appreciated stock held > 1 year).
   * - `non_cash_other`: other non-cash items (clothing, household goods, etc.)
   */
  readonly contributionType:
    | 'cash'
    | 'ordinary_income_property'
    | 'capital_gain_property'
    | 'non_cash_other';
  /**
   * - `qualified_50pct_org`: public charities, most foundations (50%-limit
   *   organizations under IRC §170(b)(1)(A)).  Cash is limited to 60% AGI;
   *   other contributions to 50% AGI.
   * - `qualified_30pct_org`: certain private foundations, veterans
   *   organizations, fraternal societies (30%-limit organizations).
   * - `non_qualifying`: political contributions, gifts to individuals, etc.
   */
  readonly recipientType:
    | 'qualified_50pct_org'
    | 'qualified_30pct_org'
    | 'non_qualifying';
  /**
   * IRC §170(f)(8) requires a contemporaneous written acknowledgment for any
   * single contribution of $250 or more.  Without it the deduction is
   * disallowed.
   */
  readonly hasWrittenAcknowledgment: boolean;
  /**
   * Per-item or group-of-similar-items substantiation. For an item or group
   * with a deduction over $5,000, a qualified appraisal can be required;
   * Form 8283 Section A generally applies at lower reportable values. Set
   * `true` only when all of the applicable item/group documentation exists.
   *
   * This does not replace the separate return-level Form 8283 fact for total
   * non-cash contributions over $500.
   */
  readonly hasRequiredSubstantiation?: boolean;
  /**
   * Required for every non-cash contribution. True only after the property's
   * condition, deductible value, and any basis/FMV reduction facts have been
   * reconciled. It does not by itself select a Pub. 526 limitation category.
   */
  readonly nonCashValuationAndConditionVerified?: boolean;
  /**
   * True only after the recipient's qualified-organization status has been
   * checked for this contribution. `recipientType` is a classification claim,
   * not evidence that the organization qualifies under IRC §170.
   */
  readonly recipientEligibilityVerified?: boolean;
  /**
   * True only after the contribution has been traced to the applicable tax
   * year. A pledge or an amount paid in another year cannot be treated as a
   * current-year Schedule A contribution.
   */
  readonly contributionTimingVerified?: boolean;
  /**
   * A taxpayer-reported historical carryover amount. This is deliberately not
   * a computed or usable carryover: character, originating year, expiration,
   * and Pub. 526 ordering facts are required before it can affect a return.
   */
  readonly reportedPriorYearCarryoverCents?: number;
}

/** A single casualty or theft event (IRC §165). */
export interface CasualtyLossInput {
  readonly id: string;
  /**
   * Gross fair-market-value loss before any reimbursement.  For personal-use
   * property: lesser of FMV decline and adjusted basis.
   */
  readonly grossLossCents: number;
  /** Insurance proceeds and other reimbursements received in the current year. */
  readonly insuranceReimbursementCents: number;
  /**
   * Post-TCJA (2018 through at least 2025) only federally-declared disaster
   * losses are deductible for personal-use property.  Setting this `false`
   * produces a $0 deduction with a warning.
   */
  readonly isFederallyDeclaredDisasterArea: boolean;
  /** Beginning in 2026, a state-declared disaster may also qualify. */
  readonly isStateDeclaredDisasterArea?: boolean;
  /** FEMA or state declaration reference used to verify the disaster status. */
  readonly disasterDeclarationReference?: string;
  /**
   * Qualified-disaster losses can have special statutory treatment.  The
   * current prototype records the fact but does not calculate that worksheet.
   */
  readonly isQualifiedDisaster?: boolean;
  /**
   * True only when `grossLossCents` has been reconciled to the lesser of the
   * adjusted basis and FMV decline, including any required Form 4684 facts.
   */
  readonly lossComputationVerified?: boolean;
  /**
   * True only when received, expected, and reasonably recoverable insurance
   * or other reimbursements have been considered for this tax year.
   */
  readonly reimbursementRecoveryFactsVerified?: boolean;
}

/** Investment interest expense facts (IRC §163(d)). */
export interface InvestmentInterestInput {
  /** Total investment interest expense paid during the year. */
  readonly interestPaidCents: number;
  /**
   * Net investment income for the year (Form 4952 result), which includes
   * interest, dividends, short-term gains, and any long-term gains or
   * qualified dividends the taxpayer elects to include.
   */
  readonly netInvestmentIncomeCents: number;
  /**
   * True only when the amount is the reconciled current-year Form 4952 result,
   * including the capital-gain/qualified-dividend election and carryforward
   * inputs that affect the deduction.
   */
  readonly form4952ComputationVerified?: boolean;
}

/**
 * An itemized-deduction amount the current Phase 5 package cannot place on a
 * supported Schedule A line. Keeping it in a separate ledger prevents a raw
 * user entry from vanishing silently while also preventing it from becoming a
 * deduction by default.
 */
export interface OtherItemizedDeductionInput {
  readonly id: string;
  readonly amountCents: number;
  readonly category:
    | 'unreimbursed_employee_expense'
    | 'tax_preparation_fee'
    | 'miscellaneous_2_percent'
    | 'gambling_loss_requires_winnings_worksheet'
    | 'net_qualified_disaster_loss_requires_form_4684'
    | 'income_producing_property_casualty_or_theft_loss_requires_form_4684_or_4797'
    | 'federal_estate_tax_on_income_in_respect_of_decedent'
    | 'amortizable_bond_premium'
    | 'ordinary_loss_contingent_or_inflation_indexed_debt'
    | 'claim_of_right_repayment_over_3000'
    | 'unrecovered_investment_in_pension'
    | 'impairment_related_work_expense_disabled_person'
    | 'other_unclassified';
  /**
   * Indicates that supporting documents exist, not that the amount is
   * deductible. The required Schedule A/form worksheet is still required.
   */
  readonly documentationVerified?: boolean;
}

// ─── Main input type ──────────────────────────────────────────────────────────

/**
 * Extends Phase 4 AGI/adjustment input with Phase 5 itemized-deduction facts.
 * All Phase 4 fields are used to compute AGI; Phase 5 fields are processed by
 * the itemized limitation pipeline.
 */
export interface FederalItemizedAccuracyInput extends FederalAdjustmentsAccuracyInput {
  readonly medicalExpenses?: readonly MedicalExpenseInput[];
  readonly saltFacts?: SaltInput;
  readonly mortgageInterest?: readonly MortgageInterestInput[];
  readonly charitableContributions?: readonly CharitableContributionInput[];
  /**
   * Return-level Form 8283 evidence for qualifying current-year non-cash
   * contributions. When their total deduction before AGI limits exceeds $500,
   * this must be `true` only after the required Form 8283 has been completed
   * and attached. It is deliberately separate from item/group appraisal and
   * substantiation facts above. A profile-backed adapter maps only a persisted
   * `verified` status to `true`; a missing record or any other status never
   * resolves this requirement favorably.
   */
  readonly hasRequiredNoncashForm8283?: boolean;
  readonly casualtyLosses?: readonly CasualtyLossInput[];
  /** Line-based 2025 Form 4952 facts; aggregate investment-interest facts are retained as a legacy research path. */
  readonly form4952?: FederalForm4952Input2025;
  readonly investmentInterest?: InvestmentInterestInput;
  readonly otherItemizedDeductions?: readonly OtherItemizedDeductionInput[];
  /** Unused investment interest from prior years carried forward to this return. */
  readonly priorYearInvestmentInterestCarryforwardCents?: number;
  /**
   * Must be true only after the Form 1040 standard-deduction eligibility
   * facts have been reviewed (including resident/alien status and any
   * applicable exception). Omission blocks a release result; the arithmetic
   * replay uses the ordinary-deduction branch only as a labelled fallback. A
   * profile-backed adapter maps only a persisted `verified` status to `true`.
   */
  readonly standardDeductionEligibilityVerified?: boolean;
  /**
   * True if the taxpayer (or either spouse on a joint return) can be claimed
   * as a dependent. The dependent standard-deduction worksheet then requires
   * earned income rather than the regular base amount.
   */
  readonly canBeClaimedAsDependent?: boolean;
  /** Earned income already reconciled to the applicable dependent worksheet. */
  readonly dependentStandardDeductionEarnedIncomeCents?: number;
  /**
   * A married-filing-separately taxpayer whose spouse itemizes cannot use the
   * standard deduction.  This fact must be explicit before release.
   */
  readonly spouseItemizes?: boolean;
}

// ─── Output types ─────────────────────────────────────────────────────────────

/** Per-category allowed deduction amounts after all limitations. */
export interface ItemizedDeductionBreakdown {
  // Medical
  readonly grossMedicalExpensesCents: number;
  readonly medicalReimbursementsCents: number;
  readonly medicalAlreadyDeductedOrExcludedCents: number;
  readonly netMedicalExpensesCents: number;
  readonly medicalAgiFloorCents: number;
  readonly deductibleMedicalCents: number;
  // SALT
  readonly saltCandidateCents: number;
  readonly saltApplicableCapCents: number;
  readonly deductibleSaltCents: number;
  // Mortgage interest
  readonly totalMortgageInterestPaidCents: number;
  readonly deductibleMortgageInterestCents: number;
  // Charitable contributions
  readonly grossCharitableCents: number;
  readonly charitableAgiLimitAppliedCents: number;
  readonly charitableAgiFloorCents: number;
  readonly deductibleCharitableCents: number;
  readonly charitableCarryoverCents: number;
  // Casualty losses
  readonly grossCasualtyLossCents: number;
  readonly casualtyReimbursementsCents: number;
  readonly casualtyPerEventFloorsCents: number;
  readonly casualtyAgiFloorCents: number;
  readonly deductibleCasualtyCents: number;
  // Investment interest
  readonly investmentInterestPaidCents: number;
  readonly investmentInterestPriorCarryforwardCents: number;
  readonly investmentInterestNetInvestmentIncomeCents: number;
  readonly deductibleInvestmentInterestCents: number;
  readonly investmentInterestCarryforwardCents: number;
  // Other itemized deductions recorded but excluded from this package
  readonly excludedOtherItemizedCents: number;
  // Aggregate
  readonly totalAllowedItemizedCents: number;
}

/** Deterministic trace of the standard-vs-itemized decision. */
export interface DeductionSelectionTrace {
  readonly baseStandardDeductionCents: number;
  readonly additionalStandardDeductionCents: number;
  readonly effectiveStandardDeductionCents: number;
  readonly allowedItemizedDeductionCents: number;
  readonly selectedDeductionCents: number;
  readonly selectedDeductionType: 'standard' | 'itemized';
  /** Human-readable explanation of why this deduction was selected. */
  readonly reason: string;
}

export interface FederalItemizedAccuracyOutputs {
  readonly totalGrossIncomeCents: number;
  readonly adjustedGrossIncomeCents: number;
  readonly itemizedBreakdown: ItemizedDeductionBreakdown;
  readonly form4952Worksheet?: FederalForm4952WorksheetTrace2025;
  readonly deductionSelection: DeductionSelectionTrace;
  readonly selectedDeductionCents: number;
  readonly qualifiedBusinessIncomeCents: number;
  /**
   * A Form 8995/8995-A research replay retained outside taxable income until
   * the complete QBI worksheet and canonical business facts are reconciled.
   */
  readonly excludedUnreconciledQbiDeductionCents: number;
  /**
   * True means `taxableIncomeCents` intentionally excludes an unreconciled
   * research QBI amount and cannot be treated as a final Form 1040 line 15.
   */
  readonly taxableIncomeExcludesUnreconciledQbiDeduction: boolean;
  readonly qbiDeductionCents: number;
  readonly taxableIncomeBeforeQbiCents: number;
  readonly taxableIncomeCents: number;
  readonly regularIncomeTaxBeforeCreditsCents: number | null;
  readonly selfEmploymentTaxCents: number;
  /**
   * The Phase 4 research CTC amount intentionally excluded from the Phase 5
   * liability calculation until Form 8812 is independently reconciled.
   */
  readonly excludedUnreconciledChildTaxCreditCents: number | null;
  /**
   * The Phase 4 research EITC amount intentionally excluded from the Phase 5
   * payment calculation until the EIC worksheet is independently reconciled.
   */
  readonly excludedUnreconciledEarnedIncomeCreditCents: number;
  /**
   * True means `federalIncomeTaxAfterCreditsCents`, payments, balance due, and
   * refund are deliberately pre-credit/incomplete research figures, not a
   * final-return result.
   */
  readonly finalLiabilityExcludesUnreconciledCredits: boolean;
  readonly childTaxCreditCents: number;
  readonly earnedIncomeCreditCents: number;
  readonly federalIncomeTaxAfterCreditsCents: number | null;
  readonly additionalMedicareTaxCents: number;
  readonly netInvestmentIncomeTaxCents: number;
  readonly returnTaxCents: number | null;
  readonly totalWithholdingCents: number;
  readonly totalEstimatedPaymentsCents: number;
  readonly totalPaymentsCents: number;
  readonly balanceDueCents: number | null;
  readonly refundCents: number | null;
}

export interface FederalItemizedAccuracyCalculation {
  readonly status: 'supported' | 'needs_review' | 'unsupported';
  readonly outputs: FederalItemizedAccuracyOutputs;
  readonly blockers: readonly string[];
  readonly warnings: readonly string[];
  readonly trace?: {
    readonly schemaVersion: '1.0';
    readonly engineId: string;
    readonly engineVersion: string;
    readonly taxYear: number;
    readonly jurisdiction: { readonly country: 'US' };
    readonly inputFingerprint: string;
    readonly ruleSetFingerprint: string;
    readonly precisionPolicy: string;
    readonly evaluatedRules: readonly TaxTraceRuleEvaluation[];
    readonly intermediateValues: readonly TaxTraceValue[];
    readonly authorityIds: readonly string[];
    readonly warnings: readonly string[];
  };
}

// ─── Annual tax parameters ────────────────────────────────────────────────────

interface ItemizedRateBracket {
  readonly ceilingCents: number | null;
  readonly rateNumerator: number;
  readonly rateDenominator: number;
}

interface ItemizedAnnualParams {
  readonly taxYear: SupportedFederalItemizedTaxYear;
  // Standard deduction (all filing statuses)
  readonly standardDeductionCents: Readonly<Record<FederalAdjustmentsFilingStatus, number>>;
  readonly additionalStandardDeductionCents: { readonly unmarried: number; readonly married: number };
  // Dependent standard-deduction worksheet (IRC §63(c)(5)).
  readonly dependentStandardDeductionMinimumCents: number;
  readonly dependentStandardDeductionEarnedIncomeAdditionCents: number;
  // SALT (IRC §164)
  readonly saltCapSingleMfjHohCents: number;
  readonly saltCapMfsCents: number;
  readonly saltFloorSingleMfjHohCents: number;
  readonly saltFloorMfsCents: number;
  readonly saltPhaseoutThresholdSingleMfjHohCents: number | null;
  readonly saltPhaseoutThresholdMfsCents: number | null;
  readonly saltPhaseoutRate: number;
  // Mortgage interest (IRC §163(h))
  readonly mortgageDebtLimitPostTcjaCents: number;       // $750,000
  readonly mortgageDebtLimitPreTcjaAcquisitionCents: number;  // $1,000,000
  // Medical (IRC §213)
  readonly medicalAgiFloorRate: number;  // 0.075 (7.5%)
  // Charitable (IRC §170)
  readonly charitableCashAgiLimit: number;                  // 0.60
  readonly charitableOrdinaryPropertyAgiLimit: number;      // 0.50
  readonly charitable30PctOrgAgiLimit: number;              // 0.30
  readonly charitableItemizedAgiFloorRate: number;          // 0.005 in 2026
  // Casualty (IRC §165)
  readonly casualtyPerEventFloorCents: number;  // $100 = 10_000 cents
  readonly casualtyAgiFloorRate: number;        // 0.10 (10%)
  // Income tax rate schedules (for recomputing tax after deduction selection)
  readonly rateSchedules: Readonly<Record<FederalAdjustmentsFilingStatus, readonly ItemizedRateBracket[]>>;
}

const ITEMIZED_PARAMS_BY_YEAR: Readonly<Record<SupportedFederalItemizedTaxYear, ItemizedAnnualParams>> = deepFreeze({
  2024: {
    taxYear: 2024,
    standardDeductionCents: {
      single:             1_460_000,
      married_jointly:    2_920_000,
      married_separately: 1_460_000,
      head_of_household:  2_190_000,
    },
    additionalStandardDeductionCents: { unmarried: 195_000, married: 155_000 },
    dependentStandardDeductionMinimumCents: 130_000,
    dependentStandardDeductionEarnedIncomeAdditionCents: 45_000,
    saltCapSingleMfjHohCents: 1_000_000,    // $10,000
    saltCapMfsCents:            500_000,    //  $5,000
    saltFloorSingleMfjHohCents: 1_000_000,
    saltFloorMfsCents:            500_000,
    saltPhaseoutThresholdSingleMfjHohCents: null,
    saltPhaseoutThresholdMfsCents: null,
    saltPhaseoutRate: 0,
    mortgageDebtLimitPostTcjaCents:       75_000_000,   // $750,000
    mortgageDebtLimitPreTcjaAcquisitionCents: 100_000_000,   // $1,000,000
    medicalAgiFloorRate: 0.075,
    charitableCashAgiLimit:                0.60,
    charitableOrdinaryPropertyAgiLimit:   0.50,
    charitable30PctOrgAgiLimit:            0.30,
    charitableItemizedAgiFloorRate:        0,
    casualtyPerEventFloorCents: 10_000,     // $100
    casualtyAgiFloorRate: 0.10,
    rateSchedules: {
      single: [
        { ceilingCents: 1_160_000,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 4_715_000,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 10_052_500, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 19_195_000, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 24_372_500, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 60_935_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
      married_jointly: [
        { ceilingCents: 2_320_000,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 9_430_000,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 20_105_000, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 38_390_000, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 48_745_000, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 73_120_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
      married_separately: [
        { ceilingCents: 1_160_000,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 4_715_000,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 10_052_500, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 19_195_000, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 24_372_500, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 36_560_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
      head_of_household: [
        { ceilingCents: 1_655_000,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 6_310_000,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 10_050_000, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 19_195_000, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 24_370_000, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 60_935_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
    },
  },
  2025: {
    taxYear: 2025,
    standardDeductionCents: {
      single:             1_575_000,
      married_jointly:    3_150_000,
      married_separately: 1_575_000,
      head_of_household:  2_362_500,
    },
    additionalStandardDeductionCents: { unmarried: 200_000, married: 160_000 },
    dependentStandardDeductionMinimumCents: 135_000,
    dependentStandardDeductionEarnedIncomeAdditionCents: 45_000,
    // 2025 Schedule A line 5e / worksheet: $40,000 cap, reduced by 30% of
    // MAGI over $500,000 ($250,000 MFS), but never below $10,000/$5,000.
    saltCapSingleMfjHohCents: 4_000_000,
    saltCapMfsCents:          2_000_000,
    saltFloorSingleMfjHohCents: 1_000_000,
    saltFloorMfsCents:            500_000,
    saltPhaseoutThresholdSingleMfjHohCents: 50_000_000,
    saltPhaseoutThresholdMfsCents:          25_000_000,
    saltPhaseoutRate: 0.30,
    mortgageDebtLimitPostTcjaCents:       75_000_000,
    mortgageDebtLimitPreTcjaAcquisitionCents: 100_000_000,
    medicalAgiFloorRate: 0.075,
    charitableCashAgiLimit:                0.60,
    charitableOrdinaryPropertyAgiLimit:   0.50,
    charitable30PctOrgAgiLimit:            0.30,
    charitableItemizedAgiFloorRate:        0,
    casualtyPerEventFloorCents: 10_000,
    casualtyAgiFloorRate: 0.10,
    rateSchedules: {
      single: [
        { ceilingCents: 1_192_500,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 4_847_500,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 10_335_000, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 19_730_000, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 25_052_500, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 62_635_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
      married_jointly: [
        { ceilingCents: 2_385_000,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 9_695_000,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 20_670_000, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 39_460_000, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 50_105_000, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 75_160_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
      married_separately: [
        { ceilingCents: 1_192_500,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 4_847_500,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 10_335_000, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 19_730_000, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 25_052_500, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 37_580_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
      head_of_household: [
        { ceilingCents: 1_700_000,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 6_485_000,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 10_335_000, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 19_730_000, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 25_050_000, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 62_635_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
    },
  },
  2026: {
    taxYear: 2026,
    standardDeductionCents: {
      single:             1_610_000,
      married_jointly:    3_220_000,
      married_separately: 1_610_000,
      head_of_household:  2_415_000,
    },
    additionalStandardDeductionCents: { unmarried: 205_000, married: 165_000 },
    dependentStandardDeductionMinimumCents: 135_000,
    dependentStandardDeductionEarnedIncomeAdditionCents: 45_000,
    // 2026 Schedule A worksheet: $40,400 cap, reduced by 30% of MAGI over
    // $505,000 ($252,500 MFS), but never below $10,000/$5,000.
    saltCapSingleMfjHohCents: 4_040_000,
    saltCapMfsCents:          2_020_000,
    saltFloorSingleMfjHohCents: 1_000_000,
    saltFloorMfsCents:            500_000,
    saltPhaseoutThresholdSingleMfjHohCents: 50_500_000,
    saltPhaseoutThresholdMfsCents:          25_250_000,
    saltPhaseoutRate: 0.30,
    mortgageDebtLimitPostTcjaCents:       75_000_000,
    mortgageDebtLimitPreTcjaAcquisitionCents: 100_000_000,
    medicalAgiFloorRate: 0.075,
    charitableCashAgiLimit:                0.60,
    charitableOrdinaryPropertyAgiLimit:   0.50,
    charitable30PctOrgAgiLimit:            0.30,
    charitableItemizedAgiFloorRate:        0.005,
    casualtyPerEventFloorCents: 10_000,
    casualtyAgiFloorRate: 0.10,
    rateSchedules: {
      single: [
        { ceilingCents: 1_240_000,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 5_040_000,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 10_570_000, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 20_177_500, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 25_622_500, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 64_060_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
      married_jointly: [
        { ceilingCents: 2_480_000,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 10_080_000, rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 21_140_000, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 40_355_000, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 51_245_000, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 76_870_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
      married_separately: [
        { ceilingCents: 1_240_000,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 5_040_000,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 10_570_000, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 20_177_500, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 25_622_500, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 38_435_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
      head_of_household: [
        { ceilingCents: 1_770_000,  rateNumerator: 10,  rateDenominator: 100 },
        { ceilingCents: 6_745_000,  rateNumerator: 12,  rateDenominator: 100 },
        { ceilingCents: 10_570_000, rateNumerator: 22,  rateDenominator: 100 },
        { ceilingCents: 20_175_000, rateNumerator: 24,  rateDenominator: 100 },
        { ceilingCents: 25_620_000, rateNumerator: 32,  rateDenominator: 100 },
        { ceilingCents: 64_060_000, rateNumerator: 35,  rateDenominator: 100 },
        { ceilingCents: null,       rateNumerator: 37,  rateDenominator: 100 },
      ],
    },
  },
});

// ─── Authorities ──────────────────────────────────────────────────────────────

const FEDERAL_JURISDICTION = { country: 'US' } as const;

/**
 * The two live HTML references below are mutable and their checked-in digest
 * could not be reproduced during the 2026-10-01 provenance audit. The other
 * records have retrievable, hash-matching source bytes, but no source artifact
 * is retained in this repository, so none can satisfy the release gate yet.
 */
const UNVERIFIED_ITEMIZED_AUTHORITY_IDS = new Set([
  'irs.rev-proc.2025-32.2026-inflation-adjustments',
  'irs.casualty-disaster-faq.2026',
]);

function itemizedResearchAuthorities(
  authorities: readonly TaxAuthorityCitation[],
): readonly TaxAuthorityCitation[] {
  return deepFreeze(authorities.map((authority) => {
    if (UNVERIFIED_ITEMIZED_AUTHORITY_IDS.has(authority.id)) {
      const unverifiedAuthority = { ...authority };
      delete (unverifiedAuthority as { contentSha256?: string }).contentSha256;
      return attachRetainedFederal2025SourceSnapshot({
        ...unverifiedAuthority,
        sourceEvidenceStatus: 'unverified' as const,
      });
    }

    return attachRetainedFederal2025SourceSnapshot({
      ...authority,
      sourceEvidenceStatus: 'retrieved_unarchived' as const,
    });
  }));
}

const FEDERAL_ITEMIZED_SOURCE_AUTHORITIES: readonly TaxAuthorityCitation[] = itemizedResearchAuthorities([
  {
    id: 'usc.26.63.taxable-income-defined',
    authorityType: 'us_code',
    title: '26 U.S.C. § 63 — Taxable income defined; standard deduction; itemized deductions (2023 GovInfo snapshot)',
    canonicalUrl: 'https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/USCODE-2023-title26-subtitleA-chap1-subchapB-partI-sec63.htm',
    locator: 'Section 63(b) standard deduction; 63(d) itemized deduction definition; 63(e) election; 63(f) additional amount for age or blindness. The 2023 snapshot is contextual; 2025–2026 changes require year-specific IRS instructions.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: 'dff94a8f47611178a8516c9851b235473b5ee540b00e36597a1b0f1287d3ab0d',
  },
  {
    id: 'usc.26.213.medical-dental-expenses',
    authorityType: 'us_code',
    title: '26 U.S.C. § 213 — Medical, dental, etc., expenses (2023 GovInfo snapshot)',
    canonicalUrl: 'https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/USCODE-2023-title26-subtitleA-chap1-subchapB-partVII-sec213.htm',
    locator: 'Section 213(a) 7.5% floor; 213(d) definition of medical care; 213(e) limitation to prescribed amounts',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: '1b01cfb47b6d60656ffadf9e2fda134ed149e61803be6695818d8c0ebebe8f63',
  },
  {
    id: 'usc.26.164.salt-deduction',
    authorityType: 'us_code',
    title: '26 U.S.C. § 164 — Taxes (2023 GovInfo snapshot)',
    canonicalUrl: 'https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/USCODE-2023-title26-subtitleA-chap1-subchapB-partVI-sec164.htm',
    locator: 'Section 164(a)(1)-(3) deductible taxes and 164(b)(5) sales-tax election. The 2025–2026 annual ceiling and phaseout are sourced separately to the applicable Schedule A instructions.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: '9d627bda6632d23886069e8727fc0b9ad5dea95147d6b1f1f113b1f9a210fdb9',
  },
  {
    id: 'usc.26.163h.mortgage-interest',
    authorityType: 'us_code',
    title: '26 U.S.C. § 163(h) — Disallowance of deduction for personal interest; qualified residence interest (2023 GovInfo snapshot)',
    canonicalUrl: 'https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/USCODE-2023-title26-subtitleA-chap1-subchapB-partVI-sec163.htm',
    locator: 'Section 163(h)(3) qualified residence interest; 163(h)(3)(B)(ii) TCJA $750,000 limit; 163(h)(3)(F) home equity suspension 2018–2025',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: 'bc127113c15605b65bd68feea201bbe7d55a9fbdaca441ea06677febf46e9a90',
  },
  {
    id: 'usc.26.170.charitable-contributions',
    authorityType: 'us_code',
    title: '26 U.S.C. § 170 — Charitable, etc., contributions and gifts (2023 GovInfo snapshot)',
    canonicalUrl: 'https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/USCODE-2023-title26-subtitleA-chap1-subchapB-partVI-sec170.htm',
    locator: 'Section 170(b)(1)(A) 50%-limit organizations; 170(b)(1)(B) 30%-limit organizations; 170(b)(1)(G) 60% cash limit; 170(d) carryover; 170(f)(8) written acknowledgment; 170(f)(11) appraisal',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: '5b15ea03856c38c2d3fdcc11deee52ffd6ff398fb38c6dd56e0a66fc866712e2',
  },
  {
    id: 'usc.26.165.casualty-losses',
    authorityType: 'us_code',
    title: '26 U.S.C. § 165 — Losses (2023 GovInfo snapshot)',
    canonicalUrl: 'https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/USCODE-2023-title26-subtitleA-chap1-subchapB-partVI-sec165.htm',
    locator: 'Section 165(c)(3) personal-use casualty; 165(h) limitations ($100 floor, 10% AGI); 165(i) TCJA federal disaster-area restriction 2018–2025',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: 'f454bdc528088c188c232d93de31c73812a767c4ebf1b664e2cb22cf5aaff76d',
  },
  {
    id: 'usc.26.163d.investment-interest',
    authorityType: 'us_code',
    title: '26 U.S.C. § 163(d) — Limitation on investment interest (2023 GovInfo snapshot)',
    canonicalUrl: 'https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/USCODE-2023-title26-subtitleA-chap1-subchapB-partVI-sec163.htm',
    locator: 'Section 163(d)(1) limitation to net investment income; 163(d)(2) carryover; 163(d)(4) net investment income definition',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: 'bc127113c15605b65bd68feea201bbe7d55a9fbdaca441ea06677febf46e9a90',
  },
  {
    id: 'irs.schedule-a-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Schedule A (Form 1040), Itemized Deductions',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sca--2025.pdf',
    locator: 'Lines 1–28; especially line 5e and its SALT limitation worksheet, line 8 mortgage-interest instructions, line 11 gifts, and line 15 casualty losses.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: 'b0999b12d9dc4b13868501a9c1879011c00d2fc035f13a1391251d355a6242c8',
  },
  {
    id: 'irs.pub.502.medical-expenses.2025',
    authorityType: 'irs_publication',
    title: 'IRS Publication 502 (2025) — Medical and Dental Expenses',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p502--2025.pdf',
    locator: 'When To Deduct: expenses are deductible in the year paid; reimbursement treatment and the taxpayer, spouse, or dependent eligibility rules.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-05',
    contentSha256: '11801353ab959ee04dcadc1f799b6c0b87e1879680fe6f8511af3fa113690d25',
  },
  {
    id: 'irs.pub.936.mortgage-interest.2025',
    authorityType: 'irs_publication',
    title: 'IRS Publication 936 (2025) — Home Mortgage Interest Deduction',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p936--2025.pdf',
    locator: 'Table 1 average mortgage balance and qualified-loan-limit calculation; Figure A flowchart; pre-2018 acquisition debt and distinct pre-1987 grandfathered-debt rules',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: 'a4ef802b92ddd40ce2d00331b5012834dd274fd6ce74624586a1ea7dc31c32de',
  },
  {
    id: 'irs.pub.501.standard-deduction.2025',
    authorityType: 'irs_publication',
    title: 'IRS Publication 501 (2025) — Dependents, Standard Deduction, and Filing Information',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2025.pdf',
    locator: 'Married filing separately: a taxpayer cannot take the standard deduction if their spouse itemizes deductions.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
  },
  {
    id: 'irs.pub.526.charitable-contributions.2025',
    authorityType: 'irs_publication',
    title: 'IRS Publication 526 (2025) — Charitable Contributions',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p526--2025.pdf',
    locator: 'Contribution-limit categories, carryover ordering, substantiation, and the worksheets required when contribution categories are combined.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-02',
    contentSha256: '607011d9065a39b2fa3e08eda90c6313c581c2d4515f00fc23b0ae0a145435ae',
  },
  {
    id: 'irs.pub.547.casualty-losses.2025',
    authorityType: 'irs_publication',
    title: 'IRS Publication 547 (2025) — Casualties, Disasters, and Thefts',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p547--2025.pdf',
    locator: 'How To Figure a Loss: adjusted basis, FMV decline, reimbursements, expected recoveries, and the need to determine whether a reasonable prospect of recovery exists.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-05',
    contentSha256: '1389cd83618e75eb8294190fef200af688d876e6bcd850409e274dba00bd73d8',
  },
  {
    id: 'irs.form.4952.investment-interest.2025',
    authorityType: 'irs_form_instruction',
    title: 'Form 4952 (2025) — Investment Interest Expense Deduction',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f4952--2025.pdf',
    locator: 'Lines 1–8: investment-interest expense, net investment income, election-sensitive income, deduction limitation, and carryforward.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-05',
    contentSha256: '5113c1669c7ca4ab49b3e6322c675e14f53d6053b49e59fea27677dbc210df03',
  },
  {
    id: 'irs.pub.550.investment-income.2025',
    authorityType: 'irs_publication',
    title: 'IRS Publication 550 (2025) — Investment Income and Expenses',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p550--2025.pdf',
    locator: 'Investment Interest Expense: what qualifies as investment interest, the net-investment-income limitation, the qualified-dividend/long-term-capital-gain election, and carryforward treatment.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-05',
    contentSha256: '83552968a07e63d1c81e5b4f311fc0e54728b5ff9654b5a0d2ba6292c5574317',
  },
  {
    id: 'irs.schedule-1-a.additional-deductions.2025',
    authorityType: 'irs_form_instruction',
    title: 'Schedule 1-A (Form 1040) (2025) — Additional Deductions',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1040s1a--2025.pdf',
    locator: 'Parts II–V and line 38: qualified tips, qualified overtime compensation, qualified passenger-vehicle loan interest, and enhanced deduction for seniors carry to Form 1040 line 13b.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-02',
    contentSha256: '64f97b38ff4218e2f188fd55a8aab7043556687487c82bbefe0b6dd1a956ecd4',
    referenceOnly: true,
  },
  {
    id: 'irs.rev-proc.2025-32.2026-inflation-adjustments',
    authorityType: 'irs_revenue_procedure',
    title: 'Revenue Procedure 2025-32, 2025-45 I.R.B. — 2026 Inflation Adjustments',
    canonicalUrl: 'https://www.irs.gov/irb/2025-45_IRB#REV-PROC-2025-32',
    locator: 'Section 4.01 tax rate tables and section 4.14 standard deduction. This record supports 2026 research parameters only; a separate reviewed 2026 rule package is still required.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-02',
    referenceOnly: true,
  },
  {
    id: 'irs.pub.505.itemized-limits.2026',
    authorityType: 'irs_publication',
    title: 'IRS Publication 505 (2026) — Tax Withholding and Estimated Tax',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p505--2026.pdf',
    locator: '2026 SALT limitation and phaseout; 0.5% AGI charitable floor; 5.4% overall itemized-deduction limitation; and nonitemizer cash-contribution guidance.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    contentSha256: 'c69e87caa93cdefa4493f0ec1d8478b1ff9ec1329ee18c7b9d442f2dcb79c621',
    referenceOnly: true,
  },
  {
    id: 'irs.pub.6079.itemized-deduction-changes.2026',
    authorityType: 'irs_publication',
    title: 'IRS Publication 6079 (2026) — Itemized Deduction Changes',
    canonicalUrl: 'https://www.irs.gov/pub/irs-pdf/p6079.pdf',
    locator: '2026 changes, including treatment of qualified mortgage insurance premiums as qualified residence interest. Research reference only; a reviewed 2026 rule package is required before calculation.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-02',
    contentSha256: '62dc2bec0633fcf9813fb73f7f0c467346b303274a1dd882e3dff3b22e900aa1',
    referenceOnly: true,
  },
  {
    id: 'irs.casualty-disaster-faq.2026',
    authorityType: 'irs_faq_reference',
    title: 'IRS Wildfire Relief Payments and Casualty Losses Frequently Asked Questions',
    canonicalUrl: 'https://www.irs.gov/newsroom/wildfire-relief-payments-and-casualty-losses-frequently-asked-questions',
    locator: '2026 state-declared-disaster expansion and qualified-disaster special rules. Research reference only; not a sufficient authority for a released calculation rule.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-09-01',
    referenceOnly: true,
  },
]);

export const FEDERAL_ITEMIZED_AUTHORITIES: readonly TaxAuthorityCitation[] = deepFreeze([
  ...FEDERAL_ITEMIZED_SOURCE_AUTHORITIES,
  FORM_1040_LINE16_TAX_RULE_EVIDENCE.authority,
]);

// ─── Rule definitions ─────────────────────────────────────────────────────────

function itemizedRuleId(suffix: string): string {
  return `federal.2025.itemized.${suffix}`;
}

function itemizedRule(
  suffix: string,
  authorityIds: readonly string[],
  dependencies: readonly string[],
  formulaId: string,
): TaxRuleDefinition {
  return {
    id: itemizedRuleId(suffix),
    taxYear: FEDERAL_ITEMIZED_ACCURACY_TAX_YEAR,
    jurisdiction: FEDERAL_JURISDICTION,
    effectiveStart: '2025-01-01',
    expirationDate: '2025-12-31',
    version: '2025.2.9-research',
    status: 'under_review',
    authorityIds,
    dependencies,
    implementation: {
      module: '@/engines/tax/accuracy/federal-itemized-accuracy',
      formulaId,
      precisionPolicy: 'prototype integer-cent arithmetic; filing-form rounding and certification incomplete',
    },
  };
}

export const FEDERAL_ITEMIZED_2025_RULES: readonly TaxRuleDefinition[] = deepFreeze([
  itemizedRule('medical-7pct5-agi-floor',    ['usc.26.213.medical-dental-expenses',      'irs.schedule-a-instructions.2025', 'irs.pub.502.medical-expenses.2025'], [], 'medical-agi-floor-v1'),
  itemizedRule('salt-annual-cap',            ['usc.26.164.salt-deduction',               'irs.schedule-a-instructions.2025'], [], 'salt-cap-v1'),
  itemizedRule('mortgage-interest-tcja-limit', ['usc.26.163h.mortgage-interest',          'irs.pub.936.mortgage-interest.2025'], [], 'mortgage-debt-limit-v2-pub936-three-decimal-ratio'),
  itemizedRule('charitable-agi-limits',      ['usc.26.170.charitable-contributions',     'irs.schedule-a-instructions.2025', 'irs.pub.526.charitable-contributions.2025'], [], 'charitable-limitation-v2-form8283-aggregate'),
  itemizedRule('charitable-carryover',       ['usc.26.170.charitable-contributions',     'irs.schedule-a-instructions.2025', 'irs.pub.526.charitable-contributions.2025'], ['federal.2025.itemized.charitable-agi-limits'], 'charitable-carryover-v1'),
  itemizedRule('casualty-tcja-disaster-gate',['usc.26.165.casualty-losses',              'irs.schedule-a-instructions.2025', 'irs.pub.547.casualty-losses.2025'], [], 'casualty-disaster-gate-v1'),
  itemizedRule('casualty-10pct-agi-floor',   ['usc.26.165.casualty-losses',              'irs.schedule-a-instructions.2025', 'irs.pub.547.casualty-losses.2025'], ['federal.2025.itemized.casualty-tcja-disaster-gate'], 'casualty-agi-floor-v1'),
  itemizedRule('investment-interest-nii-limit',['usc.26.163d.investment-interest',       'irs.schedule-a-instructions.2025', 'irs.form.4952.investment-interest.2025', 'irs.pub.550.investment-income.2025'], [], 'form-4952-lines-1-through-8-v1'),
  itemizedRule('other-itemized-deduction-gate',['irs.schedule-a-instructions.2025'], [], 'other-itemized-gate-v1'),
  itemizedRule('standard-vs-itemized-selector',['usc.26.63.taxable-income-defined',      'irs.schedule-a-instructions.2025', 'irs.pub.501.standard-deduction.2025'], ['federal.2025.itemized.medical-7pct5-agi-floor', 'federal.2025.itemized.salt-annual-cap', 'federal.2025.itemized.mortgage-interest-tcja-limit', 'federal.2025.itemized.charitable-agi-limits', 'federal.2025.itemized.casualty-10pct-agi-floor', 'federal.2025.itemized.investment-interest-nii-limit', 'federal.2025.itemized.other-itemized-deduction-gate'], 'standard-vs-itemized-v3-fail-closed-eligibility-facts'),
  itemizedRule('taxable-income-propagation', ['usc.26.63.taxable-income-defined'],       ['federal.2025.itemized.standard-vs-itemized-selector'], 'taxable-income-propagation-v1'),
  FORM_1040_LINE16_TAX_RULE_EVIDENCE.rule,
]);

export const FEDERAL_ITEMIZED_2025_RULE_IDS = FEDERAL_ITEMIZED_2025_RULES.map((r) => r.id);
export const FEDERAL_ITEMIZED_2025_AUTHORITY_IDS: readonly string[] = deepFreeze([
  ...new Set(FEDERAL_ITEMIZED_2025_RULES.flatMap((rule) => rule.authorityIds)),
]);
const FEDERAL_ITEMIZED_2025_AUTHORITIES = deepFreeze(
  FEDERAL_ITEMIZED_AUTHORITIES
    .filter((authority) => FEDERAL_ITEMIZED_2025_AUTHORITY_IDS.includes(authority.id))
    .map((authority) => ({ ...authority, referenceOnly: true })),
);

const PHASE5_PRERELEASE_REASONS = [
  'Phase 5 has only three independently checked-in, source-backed locks for narrow 2025 worksheet slices; the full scenario matrix has not been independently reviewed.',
  'The medical-floor, SALT-cap, mortgage-allocation, charitable-limitation, casualty-disaster-gate, and investment-interest engines require independent worksheet reconciliation before taxpayer use.',
  'Other Schedule A itemized-deduction categories are recorded only as excluded inputs; their line-specific eligibility and worksheets are not implemented.',
  'The standard-vs-itemized selector is a prototype; its interaction with QBI, AMT, and phased-out itemized deductions (pre-TCJA Pease) is not modeled.',
  'The 2024–2026 statutory parameters require tax-year-specific rule-package review before any taxpayer result can be supported.',
] as const;

export const FEDERAL_ITEMIZED_2025_RULE_PACKAGE: TaxRulePackageManifest = deepFreeze({
  id: 'federal-itemized-accuracy-2025',
  version: '2025.2.9-pre-release',
  status: 'draft',
  jurisdiction: FEDERAL_JURISDICTION,
  taxYear: 2025,
  effectiveStart: '2025-01-01',
  effectiveEnd: '2025-12-31',
  ruleIds: [...FEDERAL_ITEMIZED_2025_RULE_IDS],
  appliesWhen: [
    'U.S. federal 2025 return with itemized deduction facts (medical, SALT, mortgage, charitable, casualty, investment interest).',
  ],
  produces: [
    'Schedule A itemized deduction total with per-category limitation traces.',
    'Standard-vs-itemized decision with deterministic selection trace.',
    'Selected deduction propagated into taxable income.',
  ],
  dependencies: [
    'AGI from Phase 4 above-the-line adjustment engine (FederalAdjustmentsAccuracyInput).',
    'Filing status, tax year, and age/blindness facts for standard deduction.',
  ],
  affectedWorksheets: ['Schedule A', 'Form 4952', 'Form 1040 Line 12'],
  affectedForms: ['Form 1040', 'Schedule A', 'Form 4952'],
  authorities: FEDERAL_ITEMIZED_2025_AUTHORITIES,
  implementation: {
    module: '@/engines/tax/accuracy/federal-itemized-accuracy',
    exportName: 'calculateFederalItemizedAccuracy',
    calculationRevision: '2025.2.9-pre-release',
    precisionPolicy: 'integer cents for preliminary replay only; not an approved form-rounding policy',
  },
  testEvidence: {
    unitTests: ['tests/tax-phase5-itemized-deductions-accuracy.test.ts'],
    officialExamples: [],
    officialExamplesUnavailableReason: 'No independently calculated official worksheet examples are checked in.',
    goldenScenarios: ['PH5-GOLD-FORM4952-LINES-1-8-001'],
    crossYearTests: ['2024, 2025, 2026 standard deductions, SALT caps, and all limitation parameters'],
    worksheetTests: ['Schedule A Lines 1–28', 'Form 4952 Net Investment Income', 'Form 1040 Line 12'],
  },
  authorId: 'taxlyo-phase5-itemized-implementation',
  approvals: [],
});

// ─── Calculation helpers ──────────────────────────────────────────────────────

function isSafeNonNegativeCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isFederalItemizedFilingStatus(value: unknown): value is FederalAdjustmentsFilingStatus {
  return value === 'single'
    || value === 'married_jointly'
    || value === 'married_separately'
    || value === 'head_of_household';
}

/**
 * Converts an exact positive bigint-cent result to a JavaScript safe integer.
 * Every calculation here remains intentionally bounded to safe-integer cents;
 * silently converting an out-of-range bigint would recreate the precision
 * problem this helper exists to avoid.
 */
function asSafeCents(value: bigint, context: string): number {
  const maximumSafeCents = BigInt(Number.MAX_SAFE_INTEGER);
  if (value < 0n || value > maximumSafeCents) {
    throw new RangeError(`${context} exceeds the safe integer-cent range.`);
  }
  return Number(value);
}

/** Round a non-negative rational cent value using the prior Math.round policy. */
function roundPositiveRatioCents(
  amountCents: number,
  numerator: number,
  denominator: number,
): number {
  if (amountCents === 0 || numerator === 0) return 0;
  const divisor = BigInt(denominator);
  const product = BigInt(amountCents) * BigInt(numerator);
  const quotient = product / divisor;
  const remainder = product % divisor;
  return asSafeCents(
    remainder * 2n >= divisor ? quotient + 1n : quotient,
    'Rounded percentage result',
  );
}

function calcPercent(amountCents: number, numerator: number, denominator: number): number {
  return roundPositiveRatioCents(amountCents, numerator, denominator);
}

function calcRate(amountCents: number, rate: number): number {
  if (amountCents === 0 || rate === 0) return 0;
  // The annual parameter records intentionally use decimals for readability.
  // Map their finite, statutory set to exact rational arithmetic before doing
  // any multiplication so large but valid cent amounts cannot lose precision.
  switch (rate) {
    case 0.005:
      return calcPercent(amountCents, 5, 1_000);
    case 0.075:
      return calcPercent(amountCents, 75, 1_000);
    case 0.10:
      return calcPercent(amountCents, 10, 100);
    case 0.30:
      return calcPercent(amountCents, 30, 100);
    case 0.50:
      return calcPercent(amountCents, 50, 100);
    case 0.60:
      return calcPercent(amountCents, 60, 100);
    default:
      throw new RangeError(`Unsupported itemized percentage rate: ${rate}.`);
  }
}

/**
 * Individual inputs can be Number-safe yet overflow after several records are
 * aggregated.  Validate all Phase 5 monetary fields together before invoking
 * category arithmetic. Invalid individual values are deliberately left to the
 * category-specific validators so their diagnostic identifies the record.
 */
function findUnsafeItemizedAggregate(input: FederalItemizedAccuracyInput): string | undefined {
  let aggregateCents = 0;
  let overflowSource: string | undefined;

  const include = (value: unknown, source: string): void => {
    if (overflowSource !== undefined || value === undefined || !isSafeNonNegativeCents(value)) return;
    if (value > Number.MAX_SAFE_INTEGER - aggregateCents) {
      overflowSource = source;
      return;
    }
    aggregateCents += value;
  };

  for (const expense of input.medicalExpenses ?? []) {
    include(expense.qualifiedExpensesCents, `medical expense ${expense.id}`);
    include(expense.reimbursementsCents, `medical reimbursement ${expense.id}`);
    include(expense.amountAlreadyDeductedOrExcludedCents, `medical amount already deducted or excluded ${expense.id}`);
  }
  if (input.saltFacts) {
    include(input.saltFacts.stateIncomeTaxCents, 'state income tax');
    include(input.saltFacts.localIncomeTaxCents, 'local income tax');
    include(input.saltFacts.realPropertyTaxCents, 'real property tax');
    include(input.saltFacts.personalPropertyTaxCents, 'personal property tax');
    include(input.saltFacts.stateAndLocalSalesTaxCents, 'sales tax');
    // MAGI is not an additive deduction fact, but it is used in a percentage
    // calculation and must remain safe on its own.
    if (!isSafeNonNegativeCents(input.saltFacts.modifiedAdjustedGrossIncomeCents)
      && input.saltFacts.modifiedAdjustedGrossIncomeCents !== undefined) {
      return 'SALT modified AGI must be a safe non-negative integer-cent value.';
    }
  }
  for (const mortgage of input.mortgageInterest ?? []) {
    include(mortgage.debtOutstandingAverageCents, `mortgage debt ${mortgage.id}`);
    include(mortgage.annualInterestPaidCents, `mortgage interest ${mortgage.id}`);
  }
  for (const contribution of input.charitableContributions ?? []) {
    include(contribution.amountCents, `charitable contribution ${contribution.id}`);
    include(contribution.reportedPriorYearCarryoverCents, `reported charitable carryover ${contribution.id}`);
  }
  for (const loss of input.casualtyLosses ?? []) {
    include(loss.grossLossCents, `casualty loss ${loss.id}`);
    include(loss.insuranceReimbursementCents, `casualty reimbursement ${loss.id}`);
  }
  if (input.investmentInterest) {
    include(input.investmentInterest.interestPaidCents, 'investment interest');
    include(input.investmentInterest.netInvestmentIncomeCents, 'net investment income');
  }
  include(input.priorYearInvestmentInterestCarryforwardCents, 'investment-interest carryover');
  for (const deduction of input.otherItemizedDeductions ?? []) {
    include(deduction.amountCents, `other itemized deduction ${deduction.id}`);
  }

  return overflowSource === undefined
    ? undefined
    : `Phase 5 itemized monetary facts exceed the safe aggregate integer-cent range while adding ${overflowSource}; no research arithmetic was performed.`;
}

// ─── Per-category limitation engines ─────────────────────────────────────────

interface MedicalResult {
  grossMedicalExpensesCents: number;
  medicalReimbursementsCents: number;
  medicalAlreadyDeductedOrExcludedCents: number;
  netMedicalExpensesCents: number;
  medicalAgiFloorCents: number;
  deductibleMedicalCents: number;
}

function calculateMedicalDeduction(
  expenses: readonly MedicalExpenseInput[] | undefined,
  agiCents: number,
  params: ItemizedAnnualParams,
  blockers: string[],
  warnings: string[],
): MedicalResult {
  if (!expenses || expenses.length === 0) {
    return {
      grossMedicalExpensesCents: 0,
      medicalReimbursementsCents: 0,
      medicalAlreadyDeductedOrExcludedCents: 0,
      netMedicalExpensesCents: 0,
      medicalAgiFloorCents: 0,
      deductibleMedicalCents: 0,
    };
  }

  let grossMedicalExpensesCents = 0;
  let medicalReimbursementsCents = 0;
  let medicalAlreadyDeductedOrExcludedCents = 0;

  for (const exp of expenses) {
    const amountAlreadyDeductedOrExcludedCents = exp.amountAlreadyDeductedOrExcludedCents ?? 0;
    if (
      !isSafeNonNegativeCents(exp.qualifiedExpensesCents)
      || !isSafeNonNegativeCents(exp.reimbursementsCents)
      || !isSafeNonNegativeCents(amountAlreadyDeductedOrExcludedCents)
    ) {
      blockers.push(
        `Medical expense ${exp.id}: expense, reimbursement, and prior tax-benefit amounts must be safe non-negative integer-cent values.`,
      );
      continue;
    }
    if (exp.amountAlreadyDeductedOrExcludedCents === undefined) {
      blockers.push(
        `Medical expense ${exp.id}: the amount already deducted elsewhere or excluded from wages is not reconciled; zero is used only as a research fallback.`,
      );
    }
    if (
      amountAlreadyDeductedOrExcludedCents > exp.qualifiedExpensesCents
      || exp.reimbursementsCents > exp.qualifiedExpensesCents - amountAlreadyDeductedOrExcludedCents
    ) {
      blockers.push(
        `Medical expense ${exp.id}: reimbursements plus amounts already deducted or excluded exceed the qualified expense; the record is excluded pending reconciliation.`,
      );
      continue;
    }
    if (exp.recipientEligibilityVerified === false) {
      warnings.push(`Medical expense ${exp.id}: recipient is not eligible under the taxpayer/spouse/dependent test; excluded from deductible pool.`);
      continue;
    }
    if (exp.recipientEligibilityVerified === undefined) {
      blockers.push(
        `Medical expense ${exp.id}: taxpayer/spouse/dependent eligibility is not verified; the amount is retained only as a research fallback.`,
      );
    }
    if (exp.paymentAndReimbursementTimingVerified === false) {
      warnings.push(
        `Medical expense ${exp.id}: payment or reimbursement timing is not eligible for this tax year; excluded from the deductible pool.`,
      );
      continue;
    }
    if (exp.paymentAndReimbursementTimingVerified === undefined) {
      blockers.push(
        `Medical expense ${exp.id}: payment-year and current-year reimbursement facts are not verified; the amount is retained only as a research fallback.`,
      );
    }
    if (!exp.isQualifiedExpense) {
      warnings.push(`Medical expense ${exp.id}: not a qualified medical expense under IRC §213(d); excluded from deductible pool.`);
      continue;
    }
    grossMedicalExpensesCents += exp.qualifiedExpensesCents;
    medicalReimbursementsCents += exp.reimbursementsCents;
    medicalAlreadyDeductedOrExcludedCents += amountAlreadyDeductedOrExcludedCents;
  }

  const netMedicalExpensesCents = Math.max(
    0,
    grossMedicalExpensesCents - medicalReimbursementsCents - medicalAlreadyDeductedOrExcludedCents,
  );
  const medicalAgiFloorCents = calcRate(agiCents, params.medicalAgiFloorRate);
  const deductibleMedicalCents = Math.max(0, netMedicalExpensesCents - medicalAgiFloorCents);

  return {
    grossMedicalExpensesCents,
    medicalReimbursementsCents,
    medicalAlreadyDeductedOrExcludedCents,
    netMedicalExpensesCents,
    medicalAgiFloorCents,
    deductibleMedicalCents,
  };
}

interface SaltResult {
  saltCandidateCents: number;
  saltApplicableCapCents: number;
  deductibleSaltCents: number;
}

function calculateSaltDeduction(
  salt: SaltInput | undefined,
  filingStatus: FederalAdjustmentsFilingStatus,
  params: ItemizedAnnualParams,
  provisionalAgiCents: number,
  blockers: string[],
  warnings: string[],
): SaltResult {
  if (!salt) {
    return { saltCandidateCents: 0, saltApplicableCapCents: 0, deductibleSaltCents: 0 };
  }

  if (salt.itemizedEligibilityVerified === false) {
    warnings.push(
      'SALT: tax-payment facts are not eligible for Schedule A or were claimed elsewhere; excluded from the itemized tax line.',
    );
    return { saltCandidateCents: 0, saltApplicableCapCents: 0, deductibleSaltCents: 0 };
  }
  if (salt.itemizedEligibilityVerified === undefined) {
    blockers.push(
      'SALT eligibility is not verified for payment timing, ad-valorem property-tax treatment, and amounts claimed elsewhere; the tax-line arithmetic below is a research fallback.',
    );
  }

  const requiredSaltAmounts = [
    salt.stateIncomeTaxCents,
    salt.localIncomeTaxCents,
    salt.realPropertyTaxCents,
    salt.personalPropertyTaxCents,
  ];
  if (requiredSaltAmounts.some((amount) => !isSafeNonNegativeCents(amount))) {
    blockers.push('SALT facts: income and property-tax amounts must be safe non-negative integer-cent values.');
    return { saltCandidateCents: 0, saltApplicableCapCents: 0, deductibleSaltCents: 0 };
  }
  if (
    (salt.stateAndLocalSalesTaxCents !== undefined && !isSafeNonNegativeCents(salt.stateAndLocalSalesTaxCents))
    || (salt.modifiedAdjustedGrossIncomeCents !== undefined && !isSafeNonNegativeCents(salt.modifiedAdjustedGrossIncomeCents))
  ) {
    blockers.push('SALT facts: optional sales-tax and modified-AGI amounts must be safe non-negative integer-cent values when supplied.');
    return { saltCandidateCents: 0, saltApplicableCapCents: 0, deductibleSaltCents: 0 };
  }
  if (salt.usingSalesTaxElection === undefined) {
    blockers.push(
      'SALT requires an explicit income-tax versus general-sales-tax election; the income-tax branch below is retained only as a research fallback.',
    );
  }
  if (salt.usingSalesTaxElection === true && salt.stateAndLocalSalesTaxCents === undefined) {
    blockers.push('SALT: the general-sales-tax election requires a verified sales-tax amount; no provisional SALT deduction is exposed.');
    return { saltCandidateCents: 0, saltApplicableCapCents: 0, deductibleSaltCents: 0 };
  }
  if (filingStatus === 'married_separately' && salt.usingSalesTaxElection === true) {
    blockers.push(
      'Married-filing-separately general-sales-tax treatment requires the spouse election and optional-table-method facts; this narrow SALT input cannot certify that coordination.',
    );
  }

  // A sales-tax election replaces income taxes; it does not authorize choosing
  // the larger amount after the fact.  See IRC §164(b)(5).
  const incomeTaxes = salt.stateIncomeTaxCents + salt.localIncomeTaxCents;
  const salesTaxes = salt.usingSalesTaxElection ? (salt.stateAndLocalSalesTaxCents ?? 0) : 0;
  const incomeTaxComponent = salt.usingSalesTaxElection ? salesTaxes : incomeTaxes;

  if (salt.usingSalesTaxElection) {
    warnings.push('SALT: General-sales-tax election is in use; state and local income taxes are excluded from the Schedule A tax line.');
  }

  // Property taxes component
  const propertyTaxComponent = salt.realPropertyTaxCents + salt.personalPropertyTaxCents;

  const saltCandidateCents = incomeTaxComponent + propertyTaxComponent;

  const isMfs = filingStatus === 'married_separately';
  const statutoryFloorCents = isMfs
    ? params.saltFloorMfsCents
    : params.saltFloorSingleMfjHohCents;

  let saltApplicableCapCents: number;
  const phaseoutThresholdCents = isMfs
    ? params.saltPhaseoutThresholdMfsCents
    : params.saltPhaseoutThresholdSingleMfjHohCents;

  if (phaseoutThresholdCents === null || saltCandidateCents <= statutoryFloorCents) {
    // 2024 has the legacy cap.  For 2025–2026 a candidate at or below the
    // statutory floor is not limited and does not require the MAGI worksheet.
    saltApplicableCapCents = phaseoutThresholdCents === null
      ? (isMfs ? params.saltCapMfsCents : params.saltCapSingleMfjHohCents)
      : statutoryFloorCents;
  } else if (salt.modifiedAdjustedGrossIncomeCents === undefined) {
    // Form 2555, Form 4563, and excluded Puerto Rico income can make the
    // Schedule A worksheet MAGI differ from Form 1040 AGI.  Do not pretend
    // the Phase 4 AGI is a substitute when that statutory input is absent.
    blockers.push(
      'SALT candidate exceeds the statutory floor but Schedule A modified AGI is missing; the research replay falls back to Form 1040 AGI and cannot be released.',
    );
    const fullCeilingCents = isMfs
      ? params.saltCapMfsCents * 2
      : params.saltCapSingleMfjHohCents;
    const fullFloorCents = isMfs
      ? params.saltFloorMfsCents * 2
      : params.saltFloorSingleMfjHohCents;
    const phaseoutReductionCents = calcRate(
      Math.max(0, provisionalAgiCents - phaseoutThresholdCents),
      params.saltPhaseoutRate,
    );
    const postPhaseoutFullCapCents = Math.max(
      fullFloorCents,
      fullCeilingCents - phaseoutReductionCents,
    );
    saltApplicableCapCents = isMfs
      ? Math.floor(postPhaseoutFullCapCents / 2)
      : postPhaseoutFullCapCents;
  } else {
    // Schedule A starts with the full (non-MFS) ceiling and halves the result
    // only at the end for MFS.  Reducing the MFS ceiling before the 30% step
    // would understate the deduction.
    const fullCeilingCents = isMfs
      ? params.saltCapMfsCents * 2
      : params.saltCapSingleMfjHohCents;
    const fullFloorCents = isMfs
      ? params.saltFloorMfsCents * 2
      : params.saltFloorSingleMfjHohCents;
    const phaseoutReductionCents = calcRate(
      Math.max(0, salt.modifiedAdjustedGrossIncomeCents - phaseoutThresholdCents),
      params.saltPhaseoutRate,
    );
    const postPhaseoutFullCapCents = Math.max(
      fullFloorCents,
      fullCeilingCents - phaseoutReductionCents,
    );
    saltApplicableCapCents = isMfs
      ? Math.floor(postPhaseoutFullCapCents / 2)
      : postPhaseoutFullCapCents;
  }

  const deductibleSaltCents = Math.min(saltCandidateCents, saltApplicableCapCents);

  if (saltCandidateCents > saltApplicableCapCents) {
    warnings.push(`SALT: Candidate $${(saltCandidateCents / 100).toFixed(0)} exceeds ${filingStatus === 'married_separately' ? 'MFS' : ''} cap $${(saltApplicableCapCents / 100).toFixed(0)}; deductible amount is $${(deductibleSaltCents / 100).toFixed(0)}.`);
  }

  return { saltCandidateCents, saltApplicableCapCents, deductibleSaltCents };
}

interface MortgageResult {
  totalMortgageInterestPaidCents: number;
  deductibleMortgageInterestCents: number;
}

function calculateMortgageInterestDeduction(
  mortgages: readonly MortgageInterestInput[] | undefined,
  filingStatus: FederalAdjustmentsFilingStatus,
  params: ItemizedAnnualParams,
  blockers: string[],
  warnings: string[],
): MortgageResult {
  if (!mortgages || mortgages.length === 0) {
    return { totalMortgageInterestPaidCents: 0, deductibleMortgageInterestCents: 0 };
  }

  blockers.push(
    'Mortgage-interest records omit Form 1098/recipient allocation, points, loan-proceeds tracing, refinancing, and fair-market-value facts required by the Schedule A and Pub. 936 worksheets; the result is a research replay only.',
  );

  let totalMortgageInterestPaidCents = 0;
  // Aggregate debt and interest for the Pub. 936 Table 1 qualified-loan-limit
  // calculation. The historical legacy label below represents post-10/13/1987,
  // pre-12/16/2017 *home-acquisition* debt subject to the $1M limit. A distinct
  // grandfathered-debt label is deliberately excluded below because its Pub.
  // 936 Table 1 treatment needs facts that this narrow contract does not hold.
  let postTcjaTotalDebtCents = 0;
  let preTcjaAcquisitionTotalDebtCents = 0;
  let postTcjaTotalInterestCents = 0;
  let preTcjaAcquisitionTotalInterestCents = 0;

  for (const m of mortgages) {
    if (
      !isSafeNonNegativeCents(m.debtOutstandingAverageCents)
      || !isSafeNonNegativeCents(m.annualInterestPaidCents)
    ) {
      blockers.push(
        `Mortgage ${m.id}: average debt and annual interest must be safe non-negative integer-cent values.`,
      );
      continue;
    }
    totalMortgageInterestPaidCents += m.annualInterestPaidCents;

    if (!m.isQualifiedHome) {
      warnings.push(`Mortgage ${m.id}: not a qualified home under IRC §163(h)(4); interest disallowed.`);
      continue;
    }
    if (m.debtClassification === 'home_equity_non_qualifying') {
      warnings.push(`Mortgage ${m.id}: loan proceeds are not qualified acquisition/improvement debt under IRC §163(h)(3); $0 deductible.`);
      continue;
    }
    if (m.debtClassification === 'grandfathered_requires_worksheet') {
      blockers.push(
        `Mortgage ${m.id}: possible grandfathered debt requires its original-incurrence, refinanced-principal, and complete Pub. 936 Table 1 facts; its interest is excluded from the research deduction rather than treated as ordinary pre-TCJA acquisition debt.`,
      );
      warnings.push(`Mortgage ${m.id}: grandfathered-debt interest is excluded until its Pub. 936 worksheet is reconciled.`);
      continue;
    }
    if (m.debtClassification === 'acquisition_post_tcja') {
      postTcjaTotalDebtCents += m.debtOutstandingAverageCents;
      postTcjaTotalInterestCents += m.annualInterestPaidCents;
    } else if (m.debtClassification === 'acquisition_pre_tcja') {
      preTcjaAcquisitionTotalDebtCents += m.debtOutstandingAverageCents;
      preTcjaAcquisitionTotalInterestCents += m.annualInterestPaidCents;
    } else {
      blockers.push(
        `Mortgage ${m.id}: refinancing requires original-principal, additional-proceeds, and qualified-use facts for the Pub. 936 worksheet; its interest is excluded from the research deduction.`,
      );
      warnings.push(`Mortgage ${m.id}: refinance interest is excluded until its Pub. 936 refinancing worksheet is reconciled.`);
    }
  }

  const isMfs = filingStatus === 'married_separately';
  const preTcjaAcquisitionDebtLimitCents = isMfs
    ? Math.floor(params.mortgageDebtLimitPreTcjaAcquisitionCents / 2)
    : params.mortgageDebtLimitPreTcjaAcquisitionCents;
  const postTcjaDebtLimitCents = isMfs
    ? Math.floor(params.mortgageDebtLimitPostTcjaCents / 2)
    : params.mortgageDebtLimitPostTcjaCents;

  // Pub. 936 Table 1 first limits pre-2018 acquisition debt at $1M/$500k
  // (line 6), then combines that result with post-2017 acquisition debt via
  // the larger of line 6 or $750k/$375k (lines 7–11). Once the qualified loan
  // limit is known, the deduction is allocated across *all* eligible interest
  // using Part II—not by fully allowing the historical-loan interest first.
  // The latter approach is wrong whenever the loans carry different rates.
  const qualifiedPreTcjaDebtCents = Math.min(
    preTcjaAcquisitionTotalDebtCents,
    preTcjaAcquisitionDebtLimitCents,
  );
  const qualifiedLoanLimitCents = postTcjaTotalDebtCents > 0
    ? Math.min(
      Math.max(qualifiedPreTcjaDebtCents, postTcjaDebtLimitCents),
      qualifiedPreTcjaDebtCents + postTcjaTotalDebtCents,
    )
    : qualifiedPreTcjaDebtCents;
  const totalEligibleDebtCents = preTcjaAcquisitionTotalDebtCents + postTcjaTotalDebtCents;
  const totalEligibleInterestCents = preTcjaAcquisitionTotalInterestCents + postTcjaTotalInterestCents;

  if (postTcjaTotalDebtCents > 0 && preTcjaAcquisitionTotalDebtCents > 0) {
    blockers.push(
      'Mortgage interest includes both pre- and post-December 15, 2017 qualifying debt; the research replay applies Pub. 936 Table 1 aggregation but lacks binding-contract, refinancing, proceeds, and fair-market-value facts required for release.',
    );
  }

  // Pub. 936 Table 1, line 14 specifically requires the qualified-loan ratio
  // to be rounded to three decimal places before it is multiplied by line 13
  // interest on line 15. Do not substitute an exact-ratio allocation: it can
  // disagree with the published worksheet even when all source facts are true.
  const deductibleMortgageInterestCents = totalEligibleDebtCents === 0
    ? 0
    : totalEligibleDebtCents <= qualifiedLoanLimitCents
      ? totalEligibleInterestCents
      : roundPositiveRatioCents(
        totalEligibleInterestCents,
        roundPositiveRatioCents(
          1_000,
          qualifiedLoanLimitCents,
          totalEligibleDebtCents,
        ),
        1_000,
      );

  if (totalEligibleDebtCents > qualifiedLoanLimitCents) {
    warnings.push(
      `Mortgage: eligible debt $${(totalEligibleDebtCents / 100).toFixed(0)} exceeds Pub. 936 qualified-loan limit $${(qualifiedLoanLimitCents / 100).toFixed(0)}; Table 1 requires the combined debt balance ratio to be rounded to three decimal places before allocating eligible interest.`,
    );
  }

  return { totalMortgageInterestPaidCents, deductibleMortgageInterestCents };
}

interface CharitableResult {
  grossCharitableCents: number;
  charitableAgiLimitAppliedCents: number;
  charitableAgiFloorCents: number;
  deductibleCharitableCents: number;
  charitableCarryoverCents: number;
}

const NONCASH_FORM_8283_TOTAL_THRESHOLD_CENTS = 50_000;

function calculateCharitableDeduction(
  contributions: readonly CharitableContributionInput[] | undefined,
  hasRequiredNoncashForm8283: boolean | undefined,
  agiCents: number,
  params: ItemizedAnnualParams,
  blockers: string[],
  warnings: string[],
): CharitableResult {
  if (!contributions || contributions.length === 0) {
    return { grossCharitableCents: 0, charitableAgiLimitAppliedCents: 0, charitableAgiFloorCents: 0, deductibleCharitableCents: 0, charitableCarryoverCents: 0 };
  }

  let grossCharitableCents = 0;
  // Buckets: cash to 50%-org, ordinary property 50%-org, cap-gain property 50%-org, 30%-org total, non-qualifying
  let cash50PctOrgCents = 0;
  let ordinaryProperty50PctOrgCents = 0;
  let capitalGainPropertyCents = 0;
  let contrib30PctOrgCents = 0;
  let unclassifiedNonCashOtherCents = 0;
  let reportedPriorCarryoverCents = 0;
  let qualifyingNoncashContributionsCents = 0;

  for (const c of contributions) {
    if (
      !isSafeNonNegativeCents(c.amountCents)
      || (c.reportedPriorYearCarryoverCents !== undefined && !isSafeNonNegativeCents(c.reportedPriorYearCarryoverCents))
    ) {
      blockers.push(
        `Charitable contribution ${c.id}: contribution and carryover amounts must be safe non-negative integer-cent values.`,
      );
      continue;
    }
    if (c.recipientEligibilityVerified === false) {
      warnings.push(
        `Charitable contribution ${c.id}: recipient qualification was not verified; excluded from the deductible pool.`,
      );
      continue;
    }
    if (c.contributionTimingVerified === false) {
      warnings.push(
        `Charitable contribution ${c.id}: contribution timing is not eligible for this tax year; excluded from the deductible pool.`,
      );
      continue;
    }
    if (c.recipientEligibilityVerified === undefined) {
      blockers.push(
        `Charitable contribution ${c.id}: qualifying-organization status is not verified; the amount is retained only as a research fallback.`,
      );
    }
    if (c.contributionTimingVerified === undefined) {
      blockers.push(
        `Charitable contribution ${c.id}: contribution-year timing is not verified; the amount is retained only as a research fallback.`,
      );
    }
    if (c.contributionType !== 'cash' && c.nonCashValuationAndConditionVerified === false) {
      warnings.push(
        `Charitable contribution ${c.id}: non-cash property value or condition is not verified; excluded from the deductible pool.`,
      );
      continue;
    }
    if (c.contributionType !== 'cash' && c.nonCashValuationAndConditionVerified === undefined) {
      blockers.push(
        `Charitable contribution ${c.id}: non-cash property value, condition, and basis/FMV reduction facts are not verified; the amount is retained only as a research fallback.`,
      );
    }
    grossCharitableCents += c.amountCents;
    if (c.reportedPriorYearCarryoverCents && c.reportedPriorYearCarryoverCents > 0) {
      reportedPriorCarryoverCents += c.reportedPriorYearCarryoverCents;
    }

    if (c.recipientType === 'non_qualifying') {
      warnings.push(`Charitable contribution ${c.id}: recipient is not a qualifying organization; $0 deductible.`);
      grossCharitableCents -= c.amountCents; // subtract non-qualifying from gross
      continue;
    }

    // Documentation requirements
    if (c.amountCents >= 25_000 && !c.hasWrittenAcknowledgment) {
      // $250 = 25_000 cents
      warnings.push(`Charitable contribution ${c.id}: $250+ contribution lacks contemporaneous written acknowledgment (IRC §170(f)(8)); disallowed.`);
      grossCharitableCents -= c.amountCents;
      continue;
    }

    if (
      c.contributionType !== 'cash'
      && c.amountCents > NONCASH_FORM_8283_TOTAL_THRESHOLD_CENTS
      && !c.hasRequiredSubstantiation
    ) {
      // A contribution over $500 has item- or group-specific Form 8283
      // reporting requirements; an amount over $5,000 can also require a
      // qualified appraisal. Keep it out of the provisional pool rather than
      // assume an exception (for example, reasonable cause) applies.
      warnings.push(`Charitable contribution ${c.id}: non-cash contribution over $500 lacks required item/group substantiation; excluded from the provisional deductible pool.`);
      grossCharitableCents -= c.amountCents;
      continue;
    }

    if (c.contributionType !== 'cash') {
      qualifyingNoncashContributionsCents += c.amountCents;
    }

    // Classify into buckets
    if (c.contributionType === 'capital_gain_property') {
      // Capital-gain property can face different 30% or 20% limits depending
      // on the recipient and elections. This narrow contract lacks the basis,
      // holding-period, reduction, and election facts necessary to choose one.
      capitalGainPropertyCents += c.amountCents;
    } else if (c.contributionType === 'non_cash_other') {
      // This catch-all does not establish whether the property is ordinary
      // income, capital-gain, qualified property, or subject to a special
      // valuation rule. Do not assume the 50%-organization limit merely from
      // the recipient label.
      unclassifiedNonCashOtherCents += c.amountCents;
    } else if (c.recipientType === 'qualified_30pct_org') {
      contrib30PctOrgCents += c.amountCents;
    } else if (c.contributionType === 'cash') {
      cash50PctOrgCents += c.amountCents;
    } else if (c.contributionType === 'ordinary_income_property') {
      ordinaryProperty50PctOrgCents += c.amountCents;
    }
  }

  // Publication 526 requires a category-specific ordering worksheet. A
  // carryover does not become a current-year cash gift merely because the
  // old input shape placed it next to one. Keep it out of the provisional
  // deduction unless a future input contract supplies its character, age, and
  // ordering facts.
  const contributionCategoryCount = [
    cash50PctOrgCents > 0,
    ordinaryProperty50PctOrgCents > 0,
    capitalGainPropertyCents > 0,
    contrib30PctOrgCents > 0,
  ].filter(Boolean).length;
  if (reportedPriorCarryoverCents > 0) {
    blockers.push(
      'Charitable contributions include a reported prior-year carryover, but this input contract does not capture the carryover character, originating year, expiration, or Pub. 526 ordering worksheet; it is excluded from both the research deduction and the determinable carryforward output.',
    );
  }
  const requiresAggregateNoncashForm8283 = qualifyingNoncashContributionsCents
    > NONCASH_FORM_8283_TOTAL_THRESHOLD_CENTS;
  const hasUnverifiedAggregateNoncashForm8283 = requiresAggregateNoncashForm8283
    && hasRequiredNoncashForm8283 !== true;
  if (hasUnverifiedAggregateNoncashForm8283) {
    blockers.push(
      `Qualifying non-cash charitable contributions total $${(qualifyingNoncashContributionsCents / 100).toFixed(2)} before AGI limits, exceeding the $500 return-level Form 8283 threshold. The required attached Form 8283 has not been verified, so no provisional charitable deduction or carryforward is exposed.`,
    );
  }
  if (contributionCategoryCount > 1) {
    blockers.push(
      'Charitable contributions span multiple limitation categories; the required Pub. 526 ordering worksheet is not implemented, so no provisional charitable deduction is exposed for those current-year gifts.',
    );
  }
  if (capitalGainPropertyCents > 0) {
    blockers.push(
      'Capital-gain property contributions require basis, fair-market-value, holding-period, recipient-limit, reduction/election, and Pub. 526 category facts that are absent from this input contract; no provisional charitable deduction is exposed for those gifts.',
    );
  }
  if (unclassifiedNonCashOtherCents > 0) {
    blockers.push(
      'Non-cash contributions using the catch-all property type lack a determinable Pub. 526 limitation category; no provisional charitable deduction is exposed for those gifts.',
    );
  }

  // For one simple current-year category, replay the applicable ceiling. The
  // statutory interaction between categories is intentionally fail-closed
  // above rather than summed with independent ceilings.
  const cashLimit     = calcRate(agiCents, params.charitableCashAgiLimit);                  // 60% AGI
  const ordinaryLimit = calcRate(agiCents, params.charitableOrdinaryPropertyAgiLimit);      // 50% AGI
  const thirtyPctOrgLimit = calcRate(agiCents, params.charitable30PctOrgAgiLimit);          // 30% AGI

  let limitedContributionTotalCents = 0;
  let charitableAgiLimitAppliedCents = 0;
  const hasUnmodeledCurrentCategory = contributionCategoryCount > 1
    || capitalGainPropertyCents > 0
    || unclassifiedNonCashOtherCents > 0
    || hasUnverifiedAggregateNoncashForm8283;
  if (!hasUnmodeledCurrentCategory && contributionCategoryCount === 1) {
    if (cash50PctOrgCents > 0) {
      limitedContributionTotalCents = Math.min(cash50PctOrgCents, cashLimit);
      charitableAgiLimitAppliedCents = cashLimit;
    } else if (ordinaryProperty50PctOrgCents > 0) {
      limitedContributionTotalCents = Math.min(ordinaryProperty50PctOrgCents, ordinaryLimit);
      charitableAgiLimitAppliedCents = ordinaryLimit;
    } else if (contrib30PctOrgCents > 0) {
      limitedContributionTotalCents = Math.min(contrib30PctOrgCents, thirtyPctOrgLimit);
      charitableAgiLimitAppliedCents = thirtyPctOrgLimit;
    }
  }

  // Beginning in 2026 itemizers may deduct only contributions above 0.5% of
  // AGI.  The separate 2026 overall itemized-deduction limitation is not
  // represented here, so a 2026 charitable result remains blocked below.
  const charitableAgiFloorCents = calcRate(agiCents, params.charitableItemizedAgiFloorRate);
  const deductibleCharitableCents = Math.max(0, limitedContributionTotalCents - charitableAgiFloorCents);
  if (params.charitableItemizedAgiFloorRate > 0 && contributions.length > 0) {
    blockers.push(
      '2026 charitable deductions require the combined itemized-deduction worksheet (including the 0.5% AGI floor and overall itemized limitation); this prototype has no certified worksheet integration.',
    );
  }

  // Report only an excess generated by a single, modeled current-year
  // category. A reported historical carryover is deliberately *not* added:
  // its source-year, character, expiration, and ordering are absent, so
  // emitting it as a current-year carryforward would falsely certify it.
  // An unresolved capital-gain or mixed-category gift is likewise not
  // silently labeled a statutory carryover.
  const currentYearCarryoverCents = hasUnmodeledCurrentCategory
    ? 0
    : Math.max(0, grossCharitableCents - limitedContributionTotalCents);
  const charitableCarryoverCents = currentYearCarryoverCents;

  return {
    grossCharitableCents,
    charitableAgiLimitAppliedCents,
    charitableAgiFloorCents,
    deductibleCharitableCents,
    charitableCarryoverCents,
  };
}

interface CasualtyResult {
  grossCasualtyLossCents: number;
  casualtyReimbursementsCents: number;
  casualtyPerEventFloorsCents: number;
  casualtyAgiFloorCents: number;
  deductibleCasualtyCents: number;
}

function calculateCasualtyDeduction(
  losses: readonly CasualtyLossInput[] | undefined,
  agiCents: number,
  params: ItemizedAnnualParams,
  blockers: string[],
  warnings: string[],
): CasualtyResult {
  if (!losses || losses.length === 0) {
    return { grossCasualtyLossCents: 0, casualtyReimbursementsCents: 0, casualtyPerEventFloorsCents: 0, casualtyAgiFloorCents: 0, deductibleCasualtyCents: 0 };
  }

  let grossCasualtyLossCents = 0;
  let casualtyReimbursementsCents = 0;
  let casualtyPerEventFloorsCents = 0;
  let afterFloorsTotal = 0;

  for (const loss of losses) {
    if (
      !isSafeNonNegativeCents(loss.grossLossCents)
      || !isSafeNonNegativeCents(loss.insuranceReimbursementCents)
    ) {
      blockers.push(
        `Casualty ${loss.id}: loss and reimbursement amounts must be safe non-negative integer-cent values.`,
      );
      continue;
    }
    if (loss.lossComputationVerified === false) {
      warnings.push(
        `Casualty ${loss.id}: adjusted-basis/FMV loss computation is not verified; excluded from the deductible pool.`,
      );
      continue;
    }
    if (loss.reimbursementRecoveryFactsVerified === false) {
      warnings.push(
        `Casualty ${loss.id}: reimbursement and recovery facts are not verified; excluded from the deductible pool.`,
      );
      continue;
    }
    if (loss.lossComputationVerified === undefined) {
      blockers.push(
        `Casualty ${loss.id}: adjusted-basis/FMV loss computation is not verified; the amount is retained only as a research fallback.`,
      );
    }
    if (loss.reimbursementRecoveryFactsVerified === undefined) {
      blockers.push(
        `Casualty ${loss.id}: received, expected, and recoverable reimbursement facts are not verified; the amount is retained only as a research fallback.`,
      );
    }
    grossCasualtyLossCents += loss.grossLossCents;
    casualtyReimbursementsCents += loss.insuranceReimbursementCents;

    // A reimbursement greater than the computed loss can create a personal
    // casualty gain.  That gain must be netted with other casualty events and
    // can affect whether an otherwise non-disaster loss is deductible.  This
    // input contract records only a single loss event, not the Form 4684 gain
    // netting worksheet, so never silently turn the excess into a $0 loss
    // determination or an ordinary Schedule A deduction.
    if (loss.insuranceReimbursementCents > loss.grossLossCents) {
      blockers.push(
        `Casualty ${loss.id}: reimbursements exceed the computed loss, creating a possible personal casualty gain; Form 4684 gain recognition and cross-event netting facts are not represented, so the event is excluded from the research deduction.`,
      );
      warnings.push(
        `Casualty ${loss.id}: possible casualty gain requires Form 4684 review and is excluded from this research calculation.`,
      );
      continue;
    }

    const qualifiesByDisasterArea = loss.isFederallyDeclaredDisasterArea
      || (params.taxYear >= 2026 && loss.isStateDeclaredDisasterArea === true);
    if (!qualifiesByDisasterArea) {
      // Personal-use losses are limited to federally declared disasters through
      // 2025. Beginning in 2026 state-declared disasters may also qualify.
      // A separate exception can apply to the extent of personal casualty
      // gains. This narrow input contract carries no gain netting facts, so a
      // $0 result must remain expressly unresolved rather than a determination
      // that the loss is categorically nondeductible.
      blockers.push(
        `Casualty ${loss.id}: no qualifying ${params.taxYear >= 2026 ? 'federal or state' : 'federal'} disaster-area fact and no personal-casualty-gain netting facts are represented; the loss is excluded only as a research fallback.`,
      );
      warnings.push(`Casualty ${loss.id}: no qualifying ${params.taxYear >= 2026 ? 'federal or state' : 'federal'} disaster-area fact; excluded from this research calculation.`);
      continue;
    }

    if (!loss.disasterDeclarationReference?.trim()) {
      blockers.push(
        `Casualty ${loss.id}: a federal or state disaster status is asserted without a declaration reference; the Form 4684 eligibility fact is not release-ready.`,
      );
    }

    if (loss.isQualifiedDisaster === undefined) {
      blockers.push(
        `Casualty ${loss.id}: qualified-disaster status is missing; the ordinary $100/10%-of-AGI branch is retained only as a research fallback.`,
      );
    }

    if (loss.isQualifiedDisaster === true) {
      blockers.push(
        `Casualty ${loss.id}: qualified-disaster treatment is asserted but its special Form 4684/Schedule A or increased-standard-deduction worksheet is not implemented; the loss is excluded from the provisional deduction.`,
      );
      warnings.push(`Casualty ${loss.id}: qualified-disaster loss is excluded from the research replay pending its special statutory worksheet.`);
      continue;
    }

    const netLoss = Math.max(0, loss.grossLossCents - loss.insuranceReimbursementCents);
    const afterPerEventFloor = Math.max(0, netLoss - params.casualtyPerEventFloorCents);
    // Report the amount actually removed by the per-event floor rather than
    // overstating a $100 reduction when the remaining event loss is smaller.
    casualtyPerEventFloorsCents += Math.min(netLoss, params.casualtyPerEventFloorCents);
    afterFloorsTotal += afterPerEventFloor;
  }

  const casualtyAgiFloorCents = calcRate(agiCents, params.casualtyAgiFloorRate);
  const deductibleCasualtyCents = Math.max(0, afterFloorsTotal - casualtyAgiFloorCents);

  return { grossCasualtyLossCents, casualtyReimbursementsCents, casualtyPerEventFloorsCents, casualtyAgiFloorCents, deductibleCasualtyCents };
}

interface InvestmentInterestResult {
  investmentInterestPaidCents: number;
  investmentInterestPriorCarryforwardCents: number;
  investmentInterestNetInvestmentIncomeCents: number;
  deductibleInvestmentInterestCents: number;
  investmentInterestCarryforwardCents: number;
}

function calculateInvestmentInterestDeduction(
  investmentInterest: InvestmentInterestInput | undefined,
  priorCarryforwardCents: number,
  blockers: string[],
  warnings: string[],
): InvestmentInterestResult {
  if (!isSafeNonNegativeCents(priorCarryforwardCents)) {
    blockers.push('Investment interest: prior-year carryforward must be a safe non-negative integer-cent value.');
    return {
      investmentInterestPaidCents: 0,
      investmentInterestPriorCarryforwardCents: 0,
      investmentInterestNetInvestmentIncomeCents: 0,
      deductibleInvestmentInterestCents: 0,
      investmentInterestCarryforwardCents: 0,
    };
  }
  if (!investmentInterest) {
    if (priorCarryforwardCents > 0) {
      blockers.push(
        'Investment-interest carryover is present without a current-year Form 4952 net-investment-income result; no deduction or current-year carryforward can be determined from the reported prior-year amount alone.',
      );
    }
    return {
      investmentInterestPaidCents: 0,
      investmentInterestPriorCarryforwardCents: 0,
      investmentInterestNetInvestmentIncomeCents: 0,
      deductibleInvestmentInterestCents: 0,
      investmentInterestCarryforwardCents: 0,
    };
  }

  if (
    !isSafeNonNegativeCents(investmentInterest.interestPaidCents)
    || !isSafeNonNegativeCents(investmentInterest.netInvestmentIncomeCents)
  ) {
    blockers.push('Investment interest: interest, net-investment-income, and carryforward amounts must be safe non-negative integer-cent values.');
    return {
      investmentInterestPaidCents: 0,
      investmentInterestPriorCarryforwardCents: 0,
      investmentInterestNetInvestmentIncomeCents: 0,
      deductibleInvestmentInterestCents: 0,
      investmentInterestCarryforwardCents: 0,
    };
  }

  if (investmentInterest.form4952ComputationVerified === false) {
    warnings.push(
      'Investment interest: the Form 4952 computation is not verified; no investment-interest deduction or carryforward is determined.',
    );
    return {
      investmentInterestPaidCents: 0,
      investmentInterestPriorCarryforwardCents: 0,
      investmentInterestNetInvestmentIncomeCents: 0,
      deductibleInvestmentInterestCents: 0,
      investmentInterestCarryforwardCents: 0,
    };
  }
  if (investmentInterest.form4952ComputationVerified === undefined) {
    blockers.push(
      'Investment interest: the Form 4952 computation is not verified; the aggregate arithmetic below is retained only as a research fallback.',
    );
  }

  blockers.push(
    'Investment interest requires Form 4952 line-level reconciliation for investment-interest eligibility, net-investment-income components, capital-gain or qualified-dividend elections, and carryforward facts; this prototype cannot release a supplied aggregate fact.',
  );

  const totalInterestToDeduct = investmentInterest.interestPaidCents + priorCarryforwardCents;
  const nii = investmentInterest.netInvestmentIncomeCents;

  const deductibleInvestmentInterestCents = Math.min(totalInterestToDeduct, nii);
  const investmentInterestCarryforwardCents = Math.max(0, totalInterestToDeduct - nii);

  if (investmentInterestCarryforwardCents > 0) {
    warnings.push(`Investment interest: $${(investmentInterestCarryforwardCents / 100).toFixed(0)} disallowed in current year; carried forward to next year.`);
  }

  return {
    investmentInterestPaidCents: investmentInterest.interestPaidCents,
    investmentInterestPriorCarryforwardCents: priorCarryforwardCents,
    investmentInterestNetInvestmentIncomeCents: nii,
    deductibleInvestmentInterestCents,
    investmentInterestCarryforwardCents,
  };
}

function calculateExcludedOtherItemizedDeductions(
  deductions: readonly OtherItemizedDeductionInput[] | undefined,
  taxYear: SupportedFederalItemizedTaxYear,
  blockers: string[],
  warnings: string[],
): number {
  if (!deductions || deductions.length === 0) return 0;

  let excludedOtherItemizedCents = 0;
  for (const deduction of deductions) {
    if (!isSafeNonNegativeCents(deduction.amountCents)) {
      blockers.push(
        `Other itemized deduction ${deduction.id}: amount must be a safe non-negative integer-cent value.`,
      );
      continue;
    }
    excludedOtherItemizedCents += deduction.amountCents;

    if (deduction.category === 'unreimbursed_employee_expense'
      || deduction.category === 'tax_preparation_fee'
      || deduction.category === 'miscellaneous_2_percent') {
      if (taxYear <= 2025) {
        warnings.push(
          `Other itemized deduction ${deduction.id}: ${deduction.category.replaceAll('_', ' ')} is a suspended miscellaneous itemized deduction for ${taxYear}; excluded from Schedule A.`,
        );
      } else {
        blockers.push(
          `Other itemized deduction ${deduction.id}: the ${taxYear} treatment of ${deduction.category.replaceAll('_', ' ')} is not implemented; excluded from this research calculation.`,
        );
      }
      continue;
    }

    // The remaining named categories are the current Schedule A, line 16
    // items, but each depends on a separate form, worksheet, election, or
    // qualified-disaster interaction. Record the taxpayer fact without
    // promoting it to a deduction until that source-specific computation is
    // implemented and independently reconciled.
    const documentationState = deduction.documentationVerified === true
      ? 'supporting documents were reported'
      : 'supporting documents were not verified';
    blockers.push(
      `Other itemized deduction ${deduction.id}: ${deduction.category.replaceAll('_', ' ')} requires a category-specific Schedule A/form worksheet (${documentationState}); it is recorded but excluded from this research calculation.`,
    );
  }

  return excludedOtherItemizedCents;
}

// ─── Empty outputs ────────────────────────────────────────────────────────────

function createEmptyOutputs(): FederalItemizedAccuracyOutputs {
  const emptyBreakdown: ItemizedDeductionBreakdown = {
    grossMedicalExpensesCents: 0, medicalReimbursementsCents: 0, medicalAlreadyDeductedOrExcludedCents: 0, netMedicalExpensesCents: 0,
    medicalAgiFloorCents: 0, deductibleMedicalCents: 0,
    saltCandidateCents: 0, saltApplicableCapCents: 0, deductibleSaltCents: 0,
    totalMortgageInterestPaidCents: 0, deductibleMortgageInterestCents: 0,
    grossCharitableCents: 0, charitableAgiLimitAppliedCents: 0, charitableAgiFloorCents: 0, deductibleCharitableCents: 0, charitableCarryoverCents: 0,
    grossCasualtyLossCents: 0, casualtyReimbursementsCents: 0, casualtyPerEventFloorsCents: 0, casualtyAgiFloorCents: 0, deductibleCasualtyCents: 0,
    investmentInterestPaidCents: 0, investmentInterestPriorCarryforwardCents: 0, investmentInterestNetInvestmentIncomeCents: 0, deductibleInvestmentInterestCents: 0, investmentInterestCarryforwardCents: 0,
    excludedOtherItemizedCents: 0,
    totalAllowedItemizedCents: 0,
  };
  const emptySelection: DeductionSelectionTrace = {
    baseStandardDeductionCents: 0, additionalStandardDeductionCents: 0,
    effectiveStandardDeductionCents: 0, allowedItemizedDeductionCents: 0,
    selectedDeductionCents: 0, selectedDeductionType: 'standard', reason: 'unsupported — no params',
  };
  return deepFreeze({
    totalGrossIncomeCents: 0, adjustedGrossIncomeCents: 0,
    itemizedBreakdown: emptyBreakdown, deductionSelection: emptySelection,
    selectedDeductionCents: 0, qualifiedBusinessIncomeCents: 0,
    excludedUnreconciledQbiDeductionCents: 0, taxableIncomeExcludesUnreconciledQbiDeduction: false,
    qbiDeductionCents: 0,
    taxableIncomeBeforeQbiCents: 0, taxableIncomeCents: 0,
    regularIncomeTaxBeforeCreditsCents: 0, selfEmploymentTaxCents: 0,
    excludedUnreconciledChildTaxCreditCents: 0, excludedUnreconciledEarnedIncomeCreditCents: 0,
    finalLiabilityExcludesUnreconciledCredits: false,
    childTaxCreditCents: 0, earnedIncomeCreditCents: 0, federalIncomeTaxAfterCreditsCents: 0,
    additionalMedicareTaxCents: 0, netInvestmentIncomeTaxCents: 0, returnTaxCents: 0,
    totalWithholdingCents: 0, totalEstimatedPaymentsCents: 0,
    totalPaymentsCents: 0, balanceDueCents: 0, refundCents: 0,
  });
}

// ─── Main calculation function ────────────────────────────────────────────────

/**
 * Phase 5 Federal Itemized Deductions Accuracy Engine.
 *
 * Calculation pipeline:
 *   1. Run Phase 4 engine to derive AGI and above-the-line facts.
 *   2. Apply per-category itemized limitation engines.
 *   3. Compare allowed itemized total to standard deduction.
 *   4. Propagate selected deduction into taxable income and regular tax.
 *
 * Status is always `'unsupported'` — this is a research prototype.
 */
export function calculateFederalItemizedAccuracy(
  input: FederalItemizedAccuracyInput,
): FederalItemizedAccuracyCalculation {
  const blockers: string[] = [];
  const warnings: string[] = [];

  // 1. Validate tax year
  const taxYear = input.taxYear as SupportedFederalItemizedTaxYear;
  const params = ITEMIZED_PARAMS_BY_YEAR[taxYear];
  if (!params) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [`Tax year ${input.taxYear} is not supported by the itemized accuracy engine.`],
      warnings: [],
    };
  }
  if (!isFederalItemizedFilingStatus(input.filingStatus)) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Filing status must be single, married_jointly, married_separately, or head_of_household; no itemized-deduction return arithmetic was performed.'],
      warnings: [],
    };
  }
  if (taxYear !== 2025) {
    blockers.push(
      `Phase 5 has no reviewed, tax-year-specific rule package for ${taxYear}; the calculation trace must not represent the 2025 rules as applied.`,
    );
  }

  const unsafeItemizedAggregate = findUnsafeItemizedAggregate(input);
  if (unsafeItemizedAggregate) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [...PHASE5_PRERELEASE_REASONS, unsafeItemizedAggregate],
      warnings: [],
    };
  }

  // 2. Phase 4: derive AGI, SE tax, credits, withholding
  const phase4 = calculateFederalAdjustmentsAccuracy(input);
  if (!phase4.trace) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [
        ...PHASE5_PRERELEASE_REASONS,
        ...phase4.blockers,
        'Phase 4 did not produce a deterministic calculation trace, so Phase 5 refused to apply itemized-deduction arithmetic.',
      ],
      warnings: [...phase4.warnings],
    };
  }
  const agiCents = phase4.outputs.adjustedGrossIncomeCents;
  const totalGrossIncomeCents = phase4.outputs.totalGrossIncomeCents;
  const qualifiedBusinessIncomeCents = phase4.outputs.qualifiedBusinessIncomeCents;
  const selfEmploymentTaxCents = phase4.outputs.selfEmploymentTaxCents;
  const additionalMedicareTaxCents = phase4.outputs.additionalMedicareTaxCents;
  const netInvestmentIncomeTaxCents = phase4.outputs.netInvestmentIncomeTaxCents;
  const phase4ChildTaxCreditCents = phase4.outputs.excludedUnreconciledChildTaxCreditCents;
  const phase4EarnedIncomeCreditCents = phase4.outputs.excludedUnreconciledEarnedIncomeCreditCents;
  const totalWithholdingCents = phase4.outputs.totalWithholdingCents;
  const totalEstimatedPaymentsCents = phase4.outputs.totalEstimatedPaymentsCents;

  const phase4AmountsUsedByPhase5: readonly [string, number | null][] = [
    ['adjusted gross income', agiCents],
    ['total gross income', totalGrossIncomeCents],
    ['qualified business income', qualifiedBusinessIncomeCents],
    ['self-employment tax', selfEmploymentTaxCents],
    ['additional Medicare tax', additionalMedicareTaxCents],
    ['net investment income tax', netInvestmentIncomeTaxCents],
    ['excluded child tax credit research amount', phase4ChildTaxCreditCents],
    ['excluded earned income credit research amount', phase4EarnedIncomeCreditCents],
    ['withholding', totalWithholdingCents],
    ['estimated payments', totalEstimatedPaymentsCents],
  ];
  const unsafePhase4Amount = phase4AmountsUsedByPhase5.find(([, value]) => value !== null && !isSafeNonNegativeCents(value));
  if (unsafePhase4Amount) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [
        ...PHASE5_PRERELEASE_REASONS,
        ...phase4.blockers,
        `Phase 4 supplied an unsafe ${unsafePhase4Amount[0]} amount; Phase 5 refused to apply itemized arithmetic.`,
      ],
      warnings: [...phase4.warnings],
    };
  }

  // A Phase 5 output depends on Phase 4 AGI, deductions, credits, and tax
  // values.  Do not drop the upstream support blockers in a downstream result.
  blockers.push(...phase4.blockers);
  warnings.push(...phase4.warnings);

  // Phase 4's simplified input is not the Phase 2 W-2/Schedule 1-A adapter.
  // It cannot carry the additional deductions that reduce Form 1040 line 13b
  // beginning in 2025. Without a reconciled Schedule 1-A, taxable income and
  // every downstream tax figure are only a research replay.
  if (taxYear >= 2025) {
    blockers.push(
      'The Phase 5 upstream input does not represent Schedule 1-A additional deductions (qualified tips, qualified overtime, qualified passenger-vehicle loan interest, and enhanced senior deduction); Form 1040 line 13b is not integrated into this taxable-income pipeline.',
    );
  }
  if ((input.longTermCapitalGainCents ?? 0) > 0 || (input.qualifiedDividendCents ?? 0) > 0) {
    blockers.push(
      'Qualified dividends or net long-term capital gain require the Qualified Dividends and Capital Gain Tax Worksheet (or an applicable alternative); this pipeline applies ordinary progressive rates only and cannot release the regular-income-tax result.',
    );
  }

  // The inherited Phase 4 CTC/EITC fields are intentionally simplified and do
  // not carry the dependent, residency, SSN, earned-income, investment-income,
  // Schedule 8812, or EIC worksheet facts needed to determine a credit. A
  // deduction-selection change can also change the nonrefundable-credit
  // limitation. Keep any reported research amount visible as excluded data,
  // but never use it to lower tax or raise payments in this Phase 5 result.
  const creditFactsMayAffectReturn = input.creditFacts !== undefined
    && (
      input.creditFacts.ctcEligibilityVerified === true
      || input.creditFacts.eitcEligibilityVerified === true
      || (input.creditFacts.qualifyingChildrenForCtc ?? 0) > 0
      || (input.creditFacts.qualifyingChildrenForEitc ?? 0) > 0
    );
  const finalLiabilityExcludesUnreconciledCredits = creditFactsMayAffectReturn
    || (phase4ChildTaxCreditCents ?? 0) > 0
    || phase4EarnedIncomeCreditCents > 0;
  const excludedUnreconciledChildTaxCreditCents = finalLiabilityExcludesUnreconciledCredits
    ? phase4ChildTaxCreditCents
    : 0;
  const excludedUnreconciledEarnedIncomeCreditCents = finalLiabilityExcludesUnreconciledCredits
    ? phase4EarnedIncomeCreditCents
    : 0;
  const childTaxCreditCents = 0;
  const earnedIncomeCreditCents = 0;
  if (finalLiabilityExcludesUnreconciledCredits) {
    blockers.push(
      'Child Tax Credit and/or Earned Income Credit facts are present, but Phase 5 has no independently reconciled Form 8812 or EIC worksheet. Their Phase 4 research amounts are excluded from tax, payments, balance due, and refund; zero here means undetermined, not denied.',
    );
  }

  // 3. Medical expenses (IRC §213)
  const medicalResult = calculateMedicalDeduction(input.medicalExpenses, agiCents, params, blockers, warnings);

  // 4. SALT (IRC §164)
  const saltResult = calculateSaltDeduction(input.saltFacts, input.filingStatus, params, agiCents, blockers, warnings);

  // 5. Mortgage interest (IRC §163(h))
  const mortgageResult = calculateMortgageInterestDeduction(input.mortgageInterest, input.filingStatus, params, blockers, warnings);

  // 6. Charitable contributions (IRC §170)
  const charitableResult = calculateCharitableDeduction(
    input.charitableContributions,
    input.hasRequiredNoncashForm8283,
    agiCents,
    params,
    blockers,
    warnings,
  );

  // 7. Casualty and disaster losses (IRC §165)
  const casualtyResult = calculateCasualtyDeduction(input.casualtyLosses, agiCents, params, blockers, warnings);

  // 8. Investment interest (IRC §163(d))
  const form4952Result = input.form4952
    ? calculateFederalForm4952_2025(input.form4952)
    : null;
  let investmentInterestResult: InvestmentInterestResult;
  if (input.form4952) {
    if (!form4952Result?.calculation) {
      blockers.push(...(form4952Result?.blockers ?? ['Form 4952 line facts are unavailable.']));
      investmentInterestResult = {
        investmentInterestPaidCents: 0,
        investmentInterestPriorCarryforwardCents: 0,
        investmentInterestNetInvestmentIncomeCents: 0,
        deductibleInvestmentInterestCents: 0,
        investmentInterestCarryforwardCents: 0,
      };
    } else {
      const lineAmount = (line: FederalForm4952WorksheetTrace2025['lines'][number]['line']) =>
        form4952Result.calculation!.lines.find((entry) => entry.line === line)?.amountCents ?? 0;
      const conflictingAggregate = input.investmentInterest !== undefined
        && (input.investmentInterest.interestPaidCents !== lineAmount('1')
          || input.investmentInterest.netInvestmentIncomeCents !== lineAmount('6')
          || input.investmentInterest.form4952ComputationVerified === false);
      const conflictingCarryforward = input.priorYearInvestmentInterestCarryforwardCents !== undefined
        && input.priorYearInvestmentInterestCarryforwardCents !== lineAmount('2');
      if (conflictingAggregate || conflictingCarryforward) {
        blockers.push('Separate aggregate investment-interest facts conflict with the reported Form 4952 line 1, line 2, or line 6 values; no Form 4952 deduction is propagated.');
        investmentInterestResult = {
          investmentInterestPaidCents: 0,
          investmentInterestPriorCarryforwardCents: 0,
          investmentInterestNetInvestmentIncomeCents: 0,
          deductibleInvestmentInterestCents: 0,
          investmentInterestCarryforwardCents: 0,
        };
      } else {
        blockers.push('Form 4952 line arithmetic is calculated from reported subtotals only; investment-interest eligibility, source completeness, income and expense classification, election validity, and carryforward support remain unverified.');
        investmentInterestResult = {
          investmentInterestPaidCents: lineAmount('1'),
          investmentInterestPriorCarryforwardCents: lineAmount('2'),
          investmentInterestNetInvestmentIncomeCents: lineAmount('6'),
          deductibleInvestmentInterestCents: lineAmount('8'),
          investmentInterestCarryforwardCents: lineAmount('7'),
        };
      }
    }
  } else {
    investmentInterestResult = calculateInvestmentInterestDeduction(
      input.investmentInterest,
      input.priorYearInvestmentInterestCarryforwardCents ?? 0,
      blockers,
      warnings,
    );
  }

  // 9. Other entered itemized deductions are tracked explicitly and excluded
  // until their own line-specific rule package and worksheet exist.
  const excludedOtherItemizedCents = calculateExcludedOtherItemizedDeductions(
    input.otherItemizedDeductions,
    taxYear,
    blockers,
    warnings,
  );

  // 10. Total allowed itemized deductions
  const totalAllowedItemizedCents =
    medicalResult.deductibleMedicalCents +
    saltResult.deductibleSaltCents +
    mortgageResult.deductibleMortgageInterestCents +
    charitableResult.deductibleCharitableCents +
    casualtyResult.deductibleCasualtyCents +
    investmentInterestResult.deductibleInvestmentInterestCents;

  // 11. Effective standard deduction (base + additional for age/blindness).
  // The standard deduction is favorable return treatment. Do not estimate it
  // from an omitted, malformed, or unresolved eligibility fact: calculate
  // only itemized deductions until the taxpayer facts establish that it is
  // available. This preserves a bounded research output and prevents an
  // unknown dependency or MFS spouse status from increasing a tax benefit.
  const standardDeductionEligibilityVerified = input.standardDeductionEligibilityVerified === true;
  let standardDeductionUnavailable = !standardDeductionEligibilityVerified;
  if (!standardDeductionEligibilityVerified) {
    blockers.push(
      'Standard-deduction eligibility has not been verified for dependent and resident/alien-status restrictions; the standard deduction is excluded from research arithmetic until that fact is verified.',
    );
    if (input.canBeClaimedAsDependent === undefined) {
      blockers.push(
        'Whether the taxpayer (or spouse on a joint return) can be claimed as a dependent is missing; the standard deduction is excluded from research arithmetic until that fact is supplied.',
      );
    } else if (input.canBeClaimedAsDependent !== true && input.canBeClaimedAsDependent !== false) {
      blockers.push(
        'Whether the taxpayer (or spouse on a joint return) can be claimed as a dependent must be a boolean fact; the standard deduction is excluded from research arithmetic.',
      );
    }
  }

  let baseStandardDeductionCents = standardDeductionEligibilityVerified
    ? params.standardDeductionCents[input.filingStatus]
    : 0;
  if (standardDeductionEligibilityVerified && input.canBeClaimedAsDependent === true) {
    if (input.dependentStandardDeductionEarnedIncomeCents === undefined) {
      // The taxpayer is known to be a dependent, so the statutory floor is a
      // safe lower bound. The larger earned-income amount cannot be inferred.
      baseStandardDeductionCents = params.dependentStandardDeductionMinimumCents;
      blockers.push(
        'A taxpayer who can be claimed as a dependent requires the tax-year dependent standard-deduction worksheet and an explicit earned-income fact; only the statutory dependent minimum was retained.',
      );
    } else if (!isSafeNonNegativeCents(input.dependentStandardDeductionEarnedIncomeCents)) {
      // Pub. 501 / Form 1040's worksheet guarantees this floor for a valid
      // dependent but the additional earned-income amount cannot be inferred
      // from a malformed fact. Keep only the statutory minimum so NaN,
      // negative, fractional, or unsafe input cannot contaminate the return
      // arithmetic or create an overstated standard deduction.
      baseStandardDeductionCents = params.dependentStandardDeductionMinimumCents;
      blockers.push(
        'Dependent standard-deduction earned income must be a safe non-negative integer-cent value; only the statutory dependent minimum was retained and the worksheet result is not releasable.',
      );
    } else {
      const worksheetBaseCents = Math.max(
        params.dependentStandardDeductionMinimumCents,
        input.dependentStandardDeductionEarnedIncomeCents
          + params.dependentStandardDeductionEarnedIncomeAdditionCents,
      );
      baseStandardDeductionCents = Math.min(
        baseStandardDeductionCents,
        worksheetBaseCents,
      );
    }
  } else if (standardDeductionEligibilityVerified && input.canBeClaimedAsDependent === false) {
    // Explicitly eligible for the regular filing-status standard deduction.
  } else if (standardDeductionEligibilityVerified) {
    standardDeductionUnavailable = true;
    baseStandardDeductionCents = 0;
    if (input.canBeClaimedAsDependent === undefined) {
      blockers.push(
        'Whether the taxpayer (or spouse on a joint return) can be claimed as a dependent is missing; the standard deduction is excluded from research arithmetic until that fact is supplied.',
      );
    } else {
      blockers.push(
        'Whether the taxpayer (or spouse on a joint return) can be claimed as a dependent must be a boolean fact; the standard deduction is excluded from research arithmetic.',
      );
    }
  }

  const mfsSpouseItemizes = input.filingStatus === 'married_separately' && input.spouseItemizes === true;
  const mfsSpouseItemizationUnresolved = input.filingStatus === 'married_separately'
    && input.spouseItemizes !== true
    && input.spouseItemizes !== false;
  if (mfsSpouseItemizes || mfsSpouseItemizationUnresolved) {
    standardDeductionUnavailable = true;
    baseStandardDeductionCents = 0;
  }
  if (mfsSpouseItemizationUnresolved) {
    if (input.spouseItemizes === undefined) {
      blockers.push(
        'Married-filing-separately standard-deduction eligibility requires an explicit spouseItemizes fact; the standard deduction is excluded until it is supplied.',
      );
    } else {
      blockers.push(
        'Married-filing-separately spouseItemizes must be a boolean fact; the standard deduction is excluded from research arithmetic.',
      );
    }
  }

  const booleanFactInputs: readonly [string, unknown][] = [
    ['primaryAge65OrOlder', input.primaryAge65OrOlder],
    ['primaryIsBlind', input.primaryIsBlind],
    ['spouseAge65OrOlder', input.spouseAge65OrOlder],
    ['spouseIsBlind', input.spouseIsBlind],
  ];
  for (const [field, value] of booleanFactInputs) {
    if (value !== undefined && typeof value !== 'boolean') {
      blockers.push(`Standard-deduction fact ${field} must be a boolean; it was not used to increase the deduction.`);
    }
  }
  if (
    input.filingStatus === 'married_separately'
    && !mfsSpouseItemizes
    && (input.spouseAge65OrOlder === true || input.spouseIsBlind === true)
  ) {
    blockers.push(
      'A married-filing-separately spouse age/blindness additional-standard-deduction claim requires spouse income and dependency facts that this input contract does not represent; no spouse additional amount is included in the research fallback.',
    );
  }
  const isUnmarried = input.filingStatus === 'single' || input.filingStatus === 'head_of_household';
  const additionalUnit = isUnmarried
    ? params.additionalStandardDeductionCents.unmarried
    : params.additionalStandardDeductionCents.married;
  const seniorOrBlindCount =
    (input.primaryAge65OrOlder === true ? 1 : 0) +
    (input.primaryIsBlind === true ? 1 : 0) +
    (input.filingStatus === 'married_jointly' && input.spouseAge65OrOlder === true ? 1 : 0) +
    (input.filingStatus === 'married_jointly' && input.spouseIsBlind === true ? 1 : 0);
  const additionalStandardDeductionCents = standardDeductionUnavailable
    ? 0
    : seniorOrBlindCount * additionalUnit;
  const effectiveStandardDeductionCents = standardDeductionUnavailable
    ? 0
    : baseStandardDeductionCents + additionalStandardDeductionCents;

  // 12. Standard-vs-itemized selector (IRC §63(e))
  let selectedDeductionCents: number;
  let selectedDeductionType: 'standard' | 'itemized';
  let selectionReason: string;

  if (mfsSpouseItemizes) {
    selectedDeductionCents = totalAllowedItemizedCents;
    selectedDeductionType = 'itemized';
    selectionReason = 'Married filing separately: spouse itemizes, so the standard deduction is unavailable under IRC §63(c)(6).';
  } else if (standardDeductionUnavailable) {
    selectedDeductionCents = totalAllowedItemizedCents;
    selectedDeductionType = 'itemized';
    selectionReason = 'Standard deduction eligibility is unresolved or invalid, so only entered itemized deductions remain in this unsupported research result.';
  } else if (totalAllowedItemizedCents > effectiveStandardDeductionCents) {
    selectedDeductionCents = totalAllowedItemizedCents;
    selectedDeductionType = 'itemized';
    selectionReason = `Itemized deductions ($${(totalAllowedItemizedCents / 100).toFixed(0)}) exceed standard deduction ($${(effectiveStandardDeductionCents / 100).toFixed(0)})`;
  } else if (totalAllowedItemizedCents === effectiveStandardDeductionCents && totalAllowedItemizedCents > 0) {
    selectedDeductionCents = effectiveStandardDeductionCents;
    selectedDeductionType = 'standard';
    selectionReason = `Standard deduction ($${(effectiveStandardDeductionCents / 100).toFixed(0)}) equals itemized deductions — standard deduction selected by default`;
  } else {
    selectedDeductionCents = effectiveStandardDeductionCents;
    selectedDeductionType = 'standard';
    selectionReason = `Standard deduction ($${(effectiveStandardDeductionCents / 100).toFixed(0)}) exceeds itemized deductions ($${(totalAllowedItemizedCents / 100).toFixed(0)})`;
  }

  // 13. Taxable income before QBI
  const taxableIncomeBeforeQbiCents = Math.max(0, agiCents - selectedDeductionCents);

  if (taxYear === 2026 && totalAllowedItemizedCents > 0) {
    blockers.push(
      '2026 total itemized deductions may require the statutory 5.4% overall limitation worksheet; that downstream limitation is not implemented in Phase 5.',
    );
  }
  if (taxYear === 2026 && (input.mortgageInterest?.length ?? 0) > 0) {
    blockers.push(
      'The 2026 mortgage input contract cannot represent separately deductible qualified mortgage insurance premiums; the mortgage-itemized research result is incomplete and cannot be released.',
    );
  }
  if (
    taxYear === 2026
    && selectedDeductionType === 'standard'
    && input.charitableContributions?.some(
      (contribution) => contribution.contributionType === 'cash' && contribution.recipientType !== 'non_qualifying',
    )
  ) {
    blockers.push(
      '2026 may allow a separate nonitemizer cash-contribution deduction for eligible gifts; this Phase 5 input and taxable-income pipeline do not model its eligibility, limit, or ordering.',
    );
  }

  // 14. QBI deduction. A simple 20% replay is useful for audit diagnostics,
  // but it cannot be carried into taxable income without Form 8995/8995-A and
  // the canonical Phase 3 business facts. Keep it explicitly outside the
  // applied deduction amount, just as unreconciled credits are kept outside
  // liability and payments below.
  let excludedUnreconciledQbiDeductionCents = 0;
  let taxableIncomeExcludesUnreconciledQbiDeduction = false;
  const qbiDeductionCents = 0;
  if (qualifiedBusinessIncomeCents > 0) {
    blockers.push(
      'Qualified business income is present, but the Phase 5 input does not represent the full Form 8995/8995-A taxable-income threshold, SSTB, W-2 wage, UBIA, aggregation, loss-carryforward, and canonical business-fact requirements. The QBI research replay is excluded from taxable income; zero here means undetermined, not denied.',
    );
    const tentativeQbi = calcPercent(qualifiedBusinessIncomeCents, 20, 100);
    const preferredIncome = (input.longTermCapitalGainCents ?? 0) + (input.qualifiedDividendCents ?? 0);
    const taxableIncomeCap = calcPercent(Math.max(0, taxableIncomeBeforeQbiCents - preferredIncome), 20, 100);
    excludedUnreconciledQbiDeductionCents = Math.min(tentativeQbi, taxableIncomeCap);
    taxableIncomeExcludesUnreconciledQbiDeduction = true;
  }

  const taxableIncomeCents = Math.max(0, taxableIncomeBeforeQbiCents - qbiDeductionCents);

  // 15. Form 1040 line 16 (recomputed with Phase 5 taxable income). The
  // preferential-income worksheet is explicitly blocked above; positive 2026
  // taxable income remains unavailable until final instructions are issued.
  const hasPreferentialIncome = (input.longTermCapitalGainCents ?? 0) > 0
    || (input.qualifiedDividendCents ?? 0) > 0;
  const line16TaxCents = hasPreferentialIncome
    ? undefined
    : calculateFederalForm1040Line16TaxCents(taxableIncomeCents, input.filingStatus, input.taxYear);
  if (line16TaxCents === undefined && !hasPreferentialIncome) {
    blockers.push('The IRS has published only draft 2026 Form 1040 tax-table materials; final 2026 instructions are required before calculating line 16 for positive taxable income.');
  }
  const regularIncomeTaxBeforeCreditsCents = line16TaxCents ?? null;

  // 16. Credits and liability (non-deduction-dependent values from Phase 4)
  const federalIncomeTaxAfterCreditsCents = regularIncomeTaxBeforeCreditsCents === null
    ? null
    : Math.max(0, regularIncomeTaxBeforeCreditsCents - childTaxCreditCents);
  const returnTaxCents = federalIncomeTaxAfterCreditsCents === null
    ? null
    : federalIncomeTaxAfterCreditsCents + selfEmploymentTaxCents + additionalMedicareTaxCents + netInvestmentIncomeTaxCents;

  // 17. Payments, balance, refund
  const totalPaymentsCents = totalWithholdingCents + totalEstimatedPaymentsCents + earnedIncomeCreditCents;
  const balanceDueCents = returnTaxCents === null ? null : Math.max(0, returnTaxCents - totalPaymentsCents);
  const refundCents = returnTaxCents === null ? null : Math.max(0, totalPaymentsCents - returnTaxCents);

  // ── Build output objects ──

  const itemizedBreakdown: ItemizedDeductionBreakdown = deepFreeze({
    ...medicalResult,
    ...saltResult,
    ...mortgageResult,
    ...charitableResult,
    ...casualtyResult,
    ...investmentInterestResult,
    excludedOtherItemizedCents,
    totalAllowedItemizedCents,
  });

  const deductionSelection: DeductionSelectionTrace = deepFreeze({
    baseStandardDeductionCents,
    additionalStandardDeductionCents,
    effectiveStandardDeductionCents,
    allowedItemizedDeductionCents: totalAllowedItemizedCents,
    selectedDeductionCents,
    selectedDeductionType,
    reason: selectionReason,
  });

  const outputs: FederalItemizedAccuracyOutputs = deepFreeze({
    totalGrossIncomeCents,
    adjustedGrossIncomeCents: agiCents,
    itemizedBreakdown,
    ...(form4952Result?.calculation ? { form4952Worksheet: form4952Result.calculation } : {}),
    deductionSelection,
    selectedDeductionCents,
    qualifiedBusinessIncomeCents,
    excludedUnreconciledQbiDeductionCents,
    taxableIncomeExcludesUnreconciledQbiDeduction,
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
    netInvestmentIncomeTaxCents,
    returnTaxCents,
    totalWithholdingCents,
    totalEstimatedPaymentsCents,
    totalPaymentsCents,
    balanceDueCents,
    refundCents,
  });

  const trace = createItemizedTrace(input, outputs, warnings);

  return {
    status: 'unsupported',
    outputs,
    blockers: [...PHASE5_PRERELEASE_REASONS, ...blockers],
    warnings,
    trace,
  };
}

// ─── Support assessment ───────────────────────────────────────────────────────

export function assessFederalItemizedAccuracySupport(
  input: FederalItemizedAccuracyInput,
): TaxCalculationSupportAssessment {
  const calc = calculateFederalItemizedAccuracy(input);
  return { band: 'unsupported', reasons: [...calc.blockers] };
}

// ─── Trace builder ────────────────────────────────────────────────────────────

function optionalMoneyTrace(key: string, label: string, amountCents: number | null): readonly TaxTraceValue[] {
  return amountCents === null ? [] : [{ key, label, amountCents }];
}

function createItemizedTrace(
  input: FederalItemizedAccuracyInput,
  outputs: FederalItemizedAccuracyOutputs,
  warnings: readonly string[],
): FederalItemizedAccuracyCalculation['trace'] {
  // A 2025-only draft package must never be replayed as if it were the 2024
  // or 2026 authority set.  Those years remain deliberately untraced until
  // their own reviewed rule packages exist.
  const traceRules = input.taxYear === 2025 ? FEDERAL_ITEMIZED_2025_RULES : [];
  const evaluatedRules: readonly TaxTraceRuleEvaluation[] = traceRules.map((def) => ({
    ruleId: def.id,
    ruleVersion: def.version,
    formulaId: def.implementation.formulaId,
    outcome: FEDERAL_ITEMIZED_ACCURACY_RELEASE_STATUS === 'blocked' ? 'blocked' as const : 'applied' as const,
    authorityIds: def.authorityIds,
  }));

  const intermediateValues: readonly TaxTraceValue[] = [
    { key: 'adjustedGrossIncome',       label: 'Form 1040 Line 11 AGI',              amountCents: outputs.adjustedGrossIncomeCents },
    { key: 'grossMedicalExpenses',      label: 'Schedule A Line 1 Gross Medical',     amountCents: outputs.itemizedBreakdown.grossMedicalExpensesCents },
    { key: 'medicalAlreadyDeductedOrExcluded', label: 'Medical Amount Already Deducted or Excluded', amountCents: outputs.itemizedBreakdown.medicalAlreadyDeductedOrExcludedCents },
    { key: 'medicalAgiFloor',           label: 'Schedule A Line 3 7.5% AGI Floor',    amountCents: outputs.itemizedBreakdown.medicalAgiFloorCents },
    { key: 'deductibleMedical',         label: 'Schedule A Line 4 Medical Deduction', amountCents: outputs.itemizedBreakdown.deductibleMedicalCents },
    { key: 'saltCandidate',             label: 'Schedule A Line 5 SALT Candidate',    amountCents: outputs.itemizedBreakdown.saltCandidateCents },
    { key: 'saltCap',                   label: 'Schedule A Line 5 SALT Cap',          amountCents: outputs.itemizedBreakdown.saltApplicableCapCents },
    { key: 'deductibleSalt',            label: 'Schedule A Line 5e SALT Deduction',   amountCents: outputs.itemizedBreakdown.deductibleSaltCents },
    { key: 'deductibleMortgage',        label: 'Schedule A Line 8a Mortgage Interest',amountCents: outputs.itemizedBreakdown.deductibleMortgageInterestCents },
    { key: 'charitableAgiFloor',        label: 'Charitable AGI Floor',                 amountCents: outputs.itemizedBreakdown.charitableAgiFloorCents },
    { key: 'deductibleCharitable',      label: 'Schedule A Line 14 Charitable',       amountCents: outputs.itemizedBreakdown.deductibleCharitableCents },
    { key: 'charitableCarryover',       label: 'Schedule A Charitable Carryover',     amountCents: outputs.itemizedBreakdown.charitableCarryoverCents },
    { key: 'deductibleCasualty',        label: 'Schedule A Line 15 Casualty',         amountCents: outputs.itemizedBreakdown.deductibleCasualtyCents },
    ...(outputs.form4952Worksheet?.lines.map(({ line, amountCents }) => ({
      key: `form4952Line${line.replace(/[^a-zA-Z0-9]/g, '')}`,
      label: `Form 4952 Line ${line}`,
      amountCents,
    })) ?? []),
    ...(outputs.form4952Worksheet ? [{
      key: 'form4952ScheduleDTaxWorksheetLine4',
      label: 'Schedule D Tax Worksheet Line 4 from Form 4952 line 4e or dotted-line election',
      amountCents: outputs.form4952Worksheet.scheduleDTaxWorksheetLine4Cents,
    }] : []),
    { key: 'deductibleInvInterest',     label: 'Schedule A Line 9 Inv. Interest',     amountCents: outputs.itemizedBreakdown.deductibleInvestmentInterestCents },
    { key: 'excludedOtherItemized',     label: 'Excluded Other Itemized Amounts',     amountCents: outputs.itemizedBreakdown.excludedOtherItemizedCents },
    { key: 'totalAllowedItemized',      label: 'Schedule A Line 17 Total Itemized',   amountCents: outputs.itemizedBreakdown.totalAllowedItemizedCents },
    { key: 'standardDeduction',         label: 'Form 1040 deduction-line standard amount', amountCents: outputs.deductionSelection.effectiveStandardDeductionCents },
    { key: 'selectedDeduction',         label: 'Form 1040 deduction-line selected amount',amountCents: outputs.selectedDeductionCents },
    { key: 'selectedDeductionType',     label: 'Deduction Type',                      displayValue: outputs.deductionSelection.selectedDeductionType },
    { key: 'selectionReason',           label: 'Selection Reason',                    displayValue: outputs.deductionSelection.reason },
    {
      key: 'excludedUnreconciledQbi',
      label: 'Excluded Unreconciled QBI Research Amount',
      amountCents: outputs.excludedUnreconciledQbiDeductionCents,
    },
    {
      key: 'taxableIncome',
      label: outputs.taxableIncomeExcludesUnreconciledQbiDeduction
        ? 'Research Taxable Income Before Unreconciled QBI'
        : 'Form 1040 Line 15 Taxable Income',
      amountCents: outputs.taxableIncomeCents,
    },
    ...optionalMoneyTrace('form1040Line16Tax', 'Form 1040 Line 16 Income Tax', outputs.regularIncomeTaxBeforeCreditsCents),
    ...optionalMoneyTrace('excludedUnreconciledCtc', 'Excluded Unreconciled CTC Research Amount', outputs.excludedUnreconciledChildTaxCreditCents),
    { key: 'excludedUnreconciledEitc',  label: 'Excluded Unreconciled EITC Research Amount', amountCents: outputs.excludedUnreconciledEarnedIncomeCreditCents },
    { key: 'finalLiabilityIncomplete',  label: 'Final Liability Excludes Unreconciled Credits', displayValue: outputs.finalLiabilityExcludesUnreconciledCredits },
    ...optionalMoneyTrace(
      'returnTax',
      outputs.finalLiabilityExcludesUnreconciledCredits || outputs.taxableIncomeExcludesUnreconciledQbiDeduction
        ? 'Research Return Tax Before Unreconciled QBI and/or Credits'
        : 'Form 1040 Line 24 Total Tax',
      outputs.returnTaxCents,
    ),
  ];

  return {
    schemaVersion: '1.0',
    engineId: FEDERAL_ITEMIZED_ACCURACY_ENGINE_ID,
    engineVersion: FEDERAL_ITEMIZED_ACCURACY_ENGINE_VERSION,
    taxYear: input.taxYear,
    jurisdiction: FEDERAL_JURISDICTION,
    inputFingerprint: createDeterministicFingerprint(input),
    ruleSetFingerprint: createTaxRuleSetFingerprint(traceRules),
    precisionPolicy: 'prototype integer-cent arithmetic only; not reconciled to filing-form rounding or certified for taxpayer use',
    evaluatedRules,
    intermediateValues,
    authorityIds: traceRules.length > 0 ? FEDERAL_ITEMIZED_2025_AUTHORITY_IDS : [],
    warnings,
  };
}

// ─── Scenario engine adapter ──────────────────────────────────────────────────

export const federalItemizedAccuracyScenarioEngine: TaxScenarioEngine = {
  id: FEDERAL_ITEMIZED_ACCURACY_ENGINE_ID,
  calculate(scenario: TaxScenario): TaxScenarioCalculation {
    const input = scenario.input as FederalItemizedAccuracyInput;
    const calc = calculateFederalItemizedAccuracy(input);
    // TaxScenarioEngine is a release-facing boundary.  Research arithmetic is
    // intentionally unavailable here while the package is unsupported.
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
        returnTaxCents:              calc.outputs.returnTaxCents,
        totalPaymentsCents:          calc.outputs.totalPaymentsCents,
        balanceDueCents:             calc.outputs.balanceDueCents,
        refundCents:                 calc.outputs.refundCents,
        adjustedGrossIncomeCents:    calc.outputs.adjustedGrossIncomeCents,
        taxableIncomeCents:          calc.outputs.taxableIncomeCents,
        selectedDeductionCents:      calc.outputs.selectedDeductionCents,
        totalAllowedItemizedCents:   calc.outputs.itemizedBreakdown.totalAllowedItemizedCents,
      },
      intermediates: {
        totalGrossIncomeCents:       calc.outputs.totalGrossIncomeCents,
        deductibleMedicalCents:      calc.outputs.itemizedBreakdown.deductibleMedicalCents,
        deductibleSaltCents:         calc.outputs.itemizedBreakdown.deductibleSaltCents,
        deductibleMortgageCents:     calc.outputs.itemizedBreakdown.deductibleMortgageInterestCents,
        deductibleCharitableCents:   calc.outputs.itemizedBreakdown.deductibleCharitableCents,
        deductibleCasualtyCents:     calc.outputs.itemizedBreakdown.deductibleCasualtyCents,
        deductibleInvInterestCents:  calc.outputs.itemizedBreakdown.deductibleInvestmentInterestCents,
        qbiDeductionCents:           calc.outputs.qbiDeductionCents,
      },
      trace: calc.trace,
      warnings: calc.warnings,
      unsupportedReasons: calc.blockers,
    };
  },
};
