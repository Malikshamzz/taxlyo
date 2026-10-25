import { createDeterministicFingerprint, deepFreeze } from './integrity';
import { resolve1099Forms } from './1099-correction-integrity';
import { createTaxRuleSetFingerprint } from './rule-registry';
import {
  calculateFederalForm1040Line16TaxCents,
  createFederalForm1040Line16TaxRuleEvidence,
} from './federal-ordinary-income-engine';
import { attachRetainedFederal2025SourceSnapshot } from './federal-source-snapshots-2025';
import { getScheduleSEOptionalMethodYearRules } from './phase3-schedule-se-optional-method-rule-package';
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

export const FEDERAL_SCHEDULE_C_ACCURACY_ENGINE_ID = 'federal-schedule-c-accuracy-v1';
export const FEDERAL_SCHEDULE_C_ACCURACY_ENGINE_VERSION = '1.0.21';
export const FEDERAL_SCHEDULE_C_ACCURACY_TAX_YEAR = 2025 as const;
export const SUPPORTED_FEDERAL_SCHEDULE_C_TAX_YEARS = [2024, 2025, 2026] as const;
export type SupportedFederalScheduleCTaxYear = (typeof SUPPORTED_FEDERAL_SCHEDULE_C_TAX_YEARS)[number];

/**
 * This implementation is retained as a deterministic research prototype, not
 * a released federal-return calculation package. Its Schedule C, Schedule SE,
 * Form 4562, Form 8829, Form 8995, credit, and return branches still require
 * independent worksheet reconciliation for every supported fact combination.
 */
export const FEDERAL_SCHEDULE_C_ACCURACY_RELEASE_STATUS = 'blocked' as const;

const FORM_1040_LINE16_TAX_RULE_EVIDENCE = createFederalForm1040Line16TaxRuleEvidence(
  FEDERAL_SCHEDULE_C_ACCURACY_TAX_YEAR,
  'federal.2025.schedule-c.form-1040-line16-tax',
  ['federal.2025.schedule-c.agi-and-taxable-income'],
);
if (!FORM_1040_LINE16_TAX_RULE_EVIDENCE) {
  throw new Error('The retained 2025 Form 1040 line 16 rule and source authority are required for Phase 3 tracing.');
}

export type FederalScheduleCFilingStatus =
  | 'single'
  | 'married_jointly'
  | 'married_separately'
  | 'head_of_household';

function isFederalScheduleCFilingStatus(value: unknown): value is FederalScheduleCFilingStatus {
  return value === 'single'
    || value === 'married_jointly'
    || value === 'married_separately'
    || value === 'head_of_household';
}

export type ScheduleCRecipient = 'primary' | 'spouse';

export type ScheduleCExpenseCategory =
  | 'advertising'
  | 'software_subscription'
  | 'professional_services'
  | 'accounting'
  | 'legal'
  | 'business_insurance'
  | 'office_supplies'
  | 'business_internet'
  | 'business_telephone'
  | 'bank_and_processing_fees'
  | 'commissions_and_fees'
  | 'contract_labor'
  | 'employee_benefits'
  | 'rent_lease_vehicles_machinery'
  | 'rent_lease_other_property'
  | 'repairs_and_maintenance'
  | 'taxes_and_licenses'
  | 'travel'
  | 'deductible_meals_50'
  | 'utilities'
  | 'other_expenses';

export type VehicleExpenseMethod = 'standard_mileage' | 'actual_expenses';
export type HomeOfficeMethod = 'simplified' | 'actual_expenses';
export type AssetDepreciationMethod = 'macrs_200_db' | 'straight_line' | 'section_179_only' | 'de_minimis_safe_harbor';

export interface Form1099NecInput {
  readonly id: string;
  readonly payerName: string;
  readonly recipient: ScheduleCRecipient;
  readonly reportingStatus: 'original' | 'corrected_replacement' | 'duplicate_disputed';
  readonly correctsFormId?: string;
  readonly box1NonemployeeCompensationCents: number;
  readonly box4FederalIncomeTaxWithheldCents?: number;
}

export interface Form1099KInput {
  readonly id: string;
  readonly platformName: string;
  readonly recipient: ScheduleCRecipient;
  readonly reportingStatus: 'original' | 'corrected_replacement' | 'duplicate_disputed';
  readonly correctsFormId?: string;
  readonly box1aGrossPaymentAmountCents: number;
  readonly paymentProcessorFeesIncludedCents?: number;
  readonly box4FederalIncomeTaxWithheldCents?: number;
}

export interface Form1099MiscInput {
  readonly id: string;
  readonly payerName: string;
  readonly recipient: ScheduleCRecipient;
  readonly reportingStatus: 'original' | 'corrected_replacement' | 'duplicate_disputed';
  readonly correctsFormId?: string;
  readonly box1RentsCents?: number;
  readonly box2RoyaltiesCents?: number;
  readonly box3OtherIncomeCents?: number;
  readonly box4FederalIncomeTaxWithheldCents?: number;
  readonly isBusinessTradeIncome?: boolean;
  /** Verified activity facts establish whether applicable boxes belong on Schedule C. */
  readonly businessIncomeClassificationVerified?: boolean;
}

export interface BusinessReceiptsReconciliationInput {
  /** Schedule C Part III line 42 result, carried to Part I line 4. */
  readonly costOfGoodsSoldCents?: number;
  /** True only after the Schedule C Part III computation and source reconciliation are complete. */
  readonly costOfGoodsSoldReconciliationVerified?: boolean;
  /** Additional Schedule C Part I line 6 income, excluding Form 1099-MISC Box 3 mapped below. */
  readonly otherBusinessIncomeCents?: number;
  /** True only after line 6 income is reconciled to the business records and source forms. */
  readonly otherBusinessIncomeReconciliationVerified?: boolean;
  readonly unreportedCashReceiptsCents?: number;
  readonly paymentPlatformDirectSalesCents?: number;
  readonly paymentPlatformFeesDeductedAtSourceCents?: number;
  readonly customerRefundsCents?: number;
  readonly chargebacksCents?: number;
  readonly nomineeDistributionsToPartnersCents?: number;
  readonly grossReceiptsPerTaxpayerLedgerCents?: number;
}

export interface ScheduleCExpenseInput {
  readonly id: string;
  readonly category: ScheduleCExpenseCategory;
  readonly description?: string;
  readonly grossAmountCents: number;
  /** Percentage of business use: 0 to 100 */
  readonly businessUsePercent: number;
  readonly paymentSource?: 'business_bank_account' | 'personal_bank_account' | 'credit_card' | 'cash';
  readonly documentationVerified?: boolean;
  readonly isPersonalExpense?: boolean;
}

export interface VehicleExpenseInput {
  readonly id: string;
  readonly vehicleDescription: string;
  readonly method: VehicleExpenseMethod;
  readonly businessMiles: number;
  readonly personalMiles?: number;
  readonly commutingMiles?: number;
  readonly documentationVerified?: boolean;
  readonly placedInServiceDate?: string;
  readonly actualFuelRepairsInsuranceCents?: number;
  readonly actualDepreciationCents?: number;
  readonly dispositionDate?: string;
  readonly saleProceedsCents?: number;
}

export interface HomeOfficeExpenseInput {
  readonly id: string;
  readonly method: HomeOfficeMethod;
  readonly officeSquareFeet: number;
  readonly totalHomeSquareFeet?: number;
  readonly isExclusiveUse: boolean;
  readonly isRegularUse: boolean;
  readonly isPrincipalPlaceOfBusiness: boolean;
  readonly directExpensesCents?: number;
  readonly indirectUtilitiesInsuranceRepairsCents?: number;
  readonly indirectRentOrMortgageCents?: number;
  readonly priorYearCarryforwardCents?: number;
}

export interface DepreciationAssetInput {
  readonly id: string;
  readonly description: string;
  readonly assetType: 'computer' | 'camera_equipment' | 'furniture' | 'machinery' | 'software' | 'other';
  readonly costBasisCents: number;
  readonly placedInServiceDate: string;
  readonly businessUsePercent: number;
  readonly isDeMinimisSafeHarbor?: boolean;
  readonly electSection179?: boolean;
  readonly section179AmountCents?: number;
  readonly claimBonusDepreciation?: boolean;
  /**
   * Confirms review of the applicable-year bonus-depreciation treatment,
   * including acquisition/contract dates, qualified-property status, and
   * elections. Required for 2025–2026 assets with basis left after Section
   * 179. This cannot supply a bonus amount; a claimed 2025–2026 allowance
   * remains blocked until its Form 4562 facts and rules are complete.
   */
  readonly bonusDepreciationTreatmentVerified?: boolean;
  readonly recoveryPeriodYears?: number;
  readonly priorDepreciationCents?: number;
  readonly dispositionDate?: string;
  readonly saleProceedsCents?: number;
}

export interface FederalScheduleCBusinessInput {
  readonly businessId: string;
  readonly businessName: string;
  readonly recipient: ScheduleCRecipient;
  readonly accountingMethod?: 'cash' | 'accrual';
  readonly forms1099Nec?: readonly Form1099NecInput[];
  readonly forms1099K?: readonly Form1099KInput[];
  readonly forms1099Misc?: readonly Form1099MiscInput[];
  readonly receiptsReconciliation?: BusinessReceiptsReconciliationInput;
  readonly expenses?: readonly ScheduleCExpenseInput[];
  readonly vehicles?: readonly VehicleExpenseInput[];
  readonly homeOffice?: HomeOfficeExpenseInput;
  readonly capitalAssets?: readonly DepreciationAssetInput[];
  readonly isSpecifiedServiceTradeOrBusiness?: boolean;
  readonly usesAgriculturalOrHorticulturalCooperative?: boolean;
}

export interface FederalScheduleCW2Record {
  readonly id: string;
  readonly employerId: string;
  readonly recipient: ScheduleCRecipient;
  readonly box1FederalTaxableWagesCents: number;
  readonly box2FederalIncomeTaxWithheldCents: number;
  readonly box3SocialSecurityWagesCents: number;
  readonly box4SocialSecurityTaxWithheldCents: number;
  readonly box5MedicareWagesCents: number;
  readonly box6MedicareTaxWithheldCents: number;
  /** Form W-2 box 7; added to box 3 for Schedule SE line 8a. */
  readonly box7SocialSecurityTipsCents: number;
}

/**
 * Completed, recipient-specific wage-coordination amounts used by Schedule SE
 * lines 8a–9. The caller must supply explicit zeroes after reviewing whether
 * Forms 4137/8919 and RRTA compensation apply; omission is not treated as zero.
 * This is a pass-through contract for completed form values, not a Form 4137,
 * Form 8919, or RRTA tax calculation.
 */
export interface FederalScheduleCSeWageCoordinationRecord {
  readonly recipient: ScheduleCRecipient;
  /** Reviewed Form W-2 church-employee income reported on Schedule SE line 5a. */
  readonly churchEmployeeIncomeCents: number;
  readonly churchEmployeeIncomeReconciliationVerified: boolean;
  readonly form4137Filed: boolean;
  /** Completed Form 4137 line 10, unreported tips subject to Social Security tax. */
  readonly form4137Line10SocialSecurityTipsCents: number;
  readonly form8919Filed: boolean;
  /** Completed Form 8919 line 10, wages subject to Social Security tax. */
  readonly form8919Line10SocialSecurityWagesCents: number;
  /** RRTA Tier 1 compensation subject to 6.2%, capped at the annual wage base. */
  readonly railroadTier1CompensationCents: number;
  /** Confirms presence or explicit absence of these facts was reconciled for this recipient. */
  readonly reconciliationVerified: boolean;
}

export interface FederalScheduleSEPriorYearEarningsRecord {
  readonly taxYear: number;
  /** Actual net earnings from self-employment before an optional method. */
  readonly actualNetEarningsCents: number;
  readonly reconciliationVerified: boolean;
}

export interface FederalScheduleSEFarmOptionalMethodFacts {
  readonly scheduleFLine9GrossIncomeCents: number;
  readonly scheduleFLine34NetProfitCents: number;
  /** Amount that would be entered on Schedule SE line 1b without the optional method. */
  readonly scheduleSeLine1bConservationReservePaymentsCents: number;
  readonly scheduleFLineReconciliationVerified: boolean;
  /** Confirms farm earnings are fully represented by this Schedule F, with no farm K-1 or Form 4835 amounts. */
  readonly scheduleFOnlyFarmIncomeScopeVerified: boolean;
}

/**
 * Optional-method election facts for narrow, year-specific Schedule SE branches.
 * A missing record means the regular method is used. Farm support is limited
 * to reviewed Schedule F lines; farm/nonfarm elections require both reviewed
 * fact sets and the separate scope/history gates documented below.
 */
export interface FederalScheduleSEOptionalMethodElection {
  readonly recipient: ScheduleCRecipient;
  readonly method: 'farm' | 'nonfarm' | 'both';
  readonly electionReconciliationVerified: boolean;
  /** Confirms all recipient nonfarm SE earnings used for the nonfarm method are reconciled to Schedule C, with no unmodeled source or exemption. */
  readonly scheduleCOnlyIncomeScopeVerified?: boolean;
  /** Reviewed Schedule F values used by the year-specific 2024/2025 farm optional method preview. */
  readonly farmOptionalMethodFacts?: FederalScheduleSEFarmOptionalMethodFacts;
  readonly priorThreeTaxYearsEarnings?: readonly FederalScheduleSEPriorYearEarningsRecord[];
  readonly priorNonfarmOptionalMethodYearsUsed?: number;
  readonly usageHistoryVerified?: boolean;
}

/**
 * The completed Form 8959 Part V, line 24 amount. This is a return-payment
 * fact, not the Form 8959 liability on line 18. It includes the Form W-2 box
 * 6 reconciliation (and any applicable RRTA amount on line 23). A raw W-2
 * Medicare-tax amount alone cannot be safely promoted to a Form 1040 payment
 * when the complete Form 8959 reconciliation has not been verified.
 */
export interface FederalScheduleCForm8959WithholdingInput {
  readonly additionalMedicareTaxWithholdingCents: number;
  readonly reconciliationVerified: boolean;
}

export interface FederalScheduleCCreditFacts {
  readonly ctcEligibilityVerified?: boolean;
  readonly qualifyingChildrenForCtc?: 0 | 1 | 2 | 3 | 4;
  readonly eitcEligibilityVerified?: boolean;
  readonly qualifyingChildrenForEitc?: 0 | 1 | 2 | 3;
}

export interface FederalScheduleCAccuracyInput {
  readonly taxYear: number;
  readonly filingStatus: FederalScheduleCFilingStatus;
  readonly primaryHasValidEmploymentSsn: boolean;
  readonly spouseHasValidEmploymentSsn?: boolean;
  readonly primaryAge65OrOlder?: boolean;
  readonly spouseAge65OrOlder?: boolean;
  readonly primaryIsBlind?: boolean;
  readonly spouseIsBlind?: boolean;
  readonly businesses: readonly FederalScheduleCBusinessInput[];
  readonly w2Records?: readonly FederalScheduleCW2Record[];
  /** Explicit Schedule SE wage-base coordination facts for each return recipient. */
  readonly scheduleSeWageCoordinationByRecipient?: readonly FederalScheduleCSeWageCoordinationRecord[];
  /** Optional Schedule SE elections; omission means the regular method was selected. */
  readonly scheduleSeOptionalMethodElections?: readonly FederalScheduleSEOptionalMethodElection[];
  readonly form8959Withholding?: FederalScheduleCForm8959WithholdingInput;
  readonly otherOrdinaryIncomeCents?: number;
  readonly shortTermCapitalGainCents?: number;
  readonly longTermCapitalGainCents?: number;
  readonly qualifiedDividendCents?: number;
  readonly netInvestmentIncomeCents?: number;
  readonly rentalIncomeCents?: number;
  readonly sepIraContributionCents?: number;
  readonly solo401kEmployerContributionCents?: number;
  readonly creditFacts?: FederalScheduleCCreditFacts;
  readonly estimatedTaxPaymentsCents?: number;
}

export interface BusinessReconciliationOutputs {
  readonly businessId: string;
  readonly gross1099NecIncomeCents: number;
  readonly gross1099KIncomeCents: number;
  readonly gross1099MiscIncomeCents: number;
  /** Form 1099-MISC boxes 1 and 2 included on Schedule C line 1 after verified business classification. */
  readonly gross1099MiscLine1IncomeCents: number;
  /** Form 1099-MISC box 3 income classified as business income and carried to Schedule C line 6. */
  readonly gross1099MiscOtherBusinessIncomeCents: number;
  /** Reconciled Form 1099 federal withholding available as a return payment. */
  readonly federalIncomeTaxWithheldCents: number;
  readonly unreportedCashCents: number;
  readonly grossSalesReceiptsCents: number;
  readonly returnsAndAllowancesCents: number;
  /** Schedule C line 3 result after returns and the currently modeled offsets. */
  readonly netSalesReceiptsCents: number;
  readonly costOfGoodsSoldCents: number;
  /** Schedule C line 5 gross profit before separately reported other income. */
  readonly grossProfitCents: number;
  /** Schedule C line 6 total, including verified business-classified Form 1099-MISC box 3 income. */
  readonly otherBusinessIncomeCents: number;
  readonly chargebacksCents: number;
  readonly nomineeDistributionsCents: number;
  readonly paymentProcessorFeesCents: number;
  /** Schedule C line 7 gross income (line 5 plus line 6); may be negative. */
  readonly netTaxableGrossReceiptsCents: number;
  readonly ordinaryExpensesCents: number;
  readonly vehicleExpenseDeductionCents: number;
  readonly homeOfficeDeductionCents: number;
  readonly homeOfficeCarryforwardCents: number;
  readonly depreciationDeductionCents: number;
  readonly section179DeductionCents: number;
  readonly bonusDepreciationDeductionCents: number;
  readonly deMinimisSafeHarborDeductionCents: number;
  readonly depreciationRecaptureGainCents: number;
  readonly totalAllowedDeductionsCents: number;
  readonly scheduleCNetProfitCents: number;
  readonly qualifiedBusinessIncomeCents: number;
}

export interface SelfEmploymentRecipientOutputs {
  readonly recipient: ScheduleCRecipient;
  /** Net profit or loss across this recipient's Schedule C businesses. */
  readonly scheduleCProfitOrLossCents: number;
  /** Schedule SE line 2; zero when the nonfarm optional method requires line 2 to be skipped. */
  readonly scheduleSeLine2Cents: number;
  /** W-2 box 3 wages plus box 7 Social Security tips, before RRTA. */
  readonly socialSecurityWagesCents: number;
  /** Schedule SE line 1a; zero when the farm optional method skips line 1a. */
  readonly scheduleSeLine1aCents?: number;
  /** Schedule SE line 1b; zero when the farm optional method skips line 1b. */
  readonly scheduleSeLine1bCents?: number;
  /** Railroad Tier 1 compensation included on Schedule SE line 8a. */
  readonly railroadTier1CompensationCents: number;
  /** Schedule SE line 8a: W-2 box 3/7 wages and RRTA Tier 1 compensation. */
  readonly scheduleSeLine8aCents: number;
  /** Schedule SE line 8b: completed Form 4137 line 10. */
  readonly form4137Line10SocialSecurityTipsCents: number;
  /** Schedule SE line 8c: completed Form 8919 line 10. */
  readonly form8919Line10SocialSecurityWagesCents: number;
  /** Schedule SE line 8d: sum of lines 8a through 8c. */
  readonly scheduleSeLine8dCents: number;
  /** Schedule SE line 4a for this recipient. */
  readonly netEarningsCents: number;
  /** Schedule SE line 4b: year-specific farm and nonfarm optional-method amounts. */
  readonly optionalMethodNetEarningsCents: number;
  /** Schedule SE line 4c; for church-employee income, the under-$400 exception enters zero. */
  readonly scheduleSeLine4cCents: number;
  readonly scheduleSeOptionalMethodLine15Cents: number;
  readonly scheduleSeOptionalMethodLine16Cents: number;
  readonly scheduleSeOptionalMethodLine17Cents: number;
  readonly farmOptionalMethodFacts?: FederalScheduleSEFarmOptionalMethodFacts;
  /** Schedule SE line 5a, pass-through from reviewed church-employee W-2 wages. */
  readonly scheduleSeLine5aCents: number;
  /** Schedule SE line 5b, 92.35% of line 5a unless under $100. */
  readonly scheduleSeLine5bCents: number;
  /** Schedule SE line 6: line 4c after its $400 rule plus line 5b. */
  readonly scheduleSeLine6Cents: number;
  /** Schedule SE line 6 earnings used for lines 10 and 11. */
  readonly netEarningsSubjectToSelfEmploymentTaxCents: number;
  /** Schedule SE line 9 remaining Social Security wage base for this recipient. */
  readonly remainingSocialSecurityWageBaseCents: number;
  /** Schedule SE line 10. */
  readonly oasdiTaxCents: number;
  /** Schedule SE line 11. */
  readonly medicareTaxCents: number;
  /** Schedule SE line 12. */
  readonly totalSelfEmploymentTaxCents: number;
  /** Schedule SE line 13. */
  readonly deductibleHalfSelfEmploymentTaxCents: number;
}

export interface FederalScheduleCAccuracyOutputs {
  readonly totalGrossBusinessReceiptsCents: number;
  readonly totalReturnsAndAllowancesCents: number;
  readonly totalNetSalesReceiptsCents: number;
  readonly totalCostOfGoodsSoldCents: number;
  readonly totalGrossProfitCents: number;
  readonly totalOtherBusinessIncomeCents: number;
  readonly totalNetGrossIncomeCents: number;
  readonly totalOrdinaryExpensesCents: number;
  readonly totalVehicleDeductionCents: number;
  readonly totalHomeOfficeDeductionCents: number;
  readonly totalHomeOfficeCarryforwardCents: number;
  readonly totalDepreciationDeductionCents: number;
  readonly totalSection179DeductionCents: number;
  readonly totalBonusDepreciationDeductionCents: number;
  readonly totalDepreciationRecaptureGainCents: number;
  readonly totalAllowedBusinessExpensesCents: number;
  readonly totalScheduleCProfitCents: number;
  readonly totalScheduleCLossCents: number;
  readonly netScheduleCIncomeCents: number;
  /** Separate Schedule SE calculations; a joint return may have one per spouse. */
  readonly selfEmploymentByRecipient: readonly SelfEmploymentRecipientOutputs[];
  readonly selfEmploymentNetEarningsCents: number;
  readonly selfEmploymentOasdiTaxCents: number;
  readonly selfEmploymentMedicareTaxCents: number;
  readonly totalSelfEmploymentTaxCents: number;
  readonly deductibleHalfSelfEmploymentTaxCents: number;
  readonly qualifiedBusinessIncomeCents: number;
  readonly qbiDeductionCents: number;
  readonly totalW2FederalTaxableWagesCents: number;
  readonly adjustedGrossIncomeCents: number;
  readonly standardOrItemizedDeductionCents: number;
  readonly taxableIncomeBeforeQbiCents: number;
  readonly taxableIncomeCents: number;
  readonly regularIncomeTaxBeforeCreditsCents: number | null;
  /**
   * Simplified CTC replay retained as audit data only. It is not applied to
   * tax until Schedule 8812 is independently reconciled.
   */
  readonly excludedUnreconciledChildTaxCreditCents: number | null;
  /**
   * Simplified EITC replay retained as audit data only. It is not applied to
   * payments until the EIC worksheet is independently reconciled.
   */
  readonly excludedUnreconciledEarnedIncomeCreditCents: number;
  /**
   * True means tax, payments, balance due, and refund deliberately exclude
   * the research-credit values and are not final-return figures.
   */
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
  readonly businessBreakdown: readonly BusinessReconciliationOutputs[];
}

export interface FederalScheduleCAccuracyCalculation {
  readonly status: 'supported' | 'needs_review' | 'unsupported';
  readonly outputs: FederalScheduleCAccuracyOutputs;
  readonly blockers: readonly string[];
  readonly warnings: readonly string[];
  readonly trace?: TaxScenarioCalculation['trace'];
}

const FEDERAL_JURISDICTION = { country: 'US' } as const;

const PHASE3_PRERELEASE_REASONS = [
  'Phase 3 has only fourteen independently checked-in, source-backed locks for narrow 2025 slices; the full scenario matrix has not been independently reviewed.',
  'The Schedule C, Schedule SE, Form 4562, Form 8829, Form 8995, credit, and Form 1040 worksheet branches have not been reconciled as one complete federal return package.',
  'The persisted-profile envelope is review-only; it does not yet map calculation-complete Phase 3 inputs and the Schedule C engine is not wired to the active dashboard calculation path.',
  'The 2025–2026 statutory changes and date-sensitive vehicle/depreciation facts require rule-package review before any taxpayer result can be supported.',
] as const;

/**
 * Selected 2025 IRS references now point to retained source snapshots. All
 * other references remain unverified until their exact source bytes and
 * effective-period locators are retained and reviewed.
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

const FEDERAL_SCHEDULE_C_2025_SOURCE_AUTHORITIES: readonly TaxAuthorityCitation[] = researchAuthoritiesWithRetainedSnapshots([
  {
    id: 'usc.26.162.trade-business-expenses',
    authorityType: 'us_code',
    title: '26 U.S.C. § 162 — Trade or business expenses',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section162&f=treesort&num=0&edition=prelim',
    locator: 'Section 162(a) ordinary and necessary expenses',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
  },
  {
    id: 'usc.26.274.disallowance-expenses',
    authorityType: 'us_code',
    title: '26 U.S.C. § 274 — Disallowance of certain entertainment, etc., expenses',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section274&f=treesort&num=0&edition=prelim',
    locator: 'Section 274(a), (d) substantiation, (k) 50% business meal limitation',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
  },
  {
    id: 'usc.26.280a.home-office-disallowance',
    authorityType: 'us_code',
    title: '26 U.S.C. § 280A — Disallowance of certain expenses in connection with business use of home',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section280A&f=treesort&num=0&edition=prelim',
    locator: 'Section 280A(c)(1) exclusive/regular use, Section 280A(c)(5) gross income limitation',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
  },
  {
    id: 'usc.26.179.election-to-expense',
    authorityType: 'us_code',
    title: '26 U.S.C. § 179 — Election to expense certain depreciable business assets',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section179&f=treesort&num=0&edition=prelim',
    locator: 'Section 179(b) dollar limitation and phaseout, (b)(3) taxable income limitation',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
  },
  {
    id: 'usc.26.168k.bonus-depreciation',
    authorityType: 'us_code',
    title: '26 U.S.C. § 168(k) — Special allowance for certain property',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section168&f=treesort&num=0&edition=prelim',
    locator: 'Section 168(k) special depreciation allowance. Post-January-19, 2025 property and elections require year- and fact-specific Form 4562 reconciliation.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
  },
  {
    id: 'usc.26.1401-1402.self-employment-tax',
    authorityType: 'us_code',
    title: '26 U.S.C. §§ 1401, 1402 — Rate of tax on self-employment income and net earnings',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section1401&f=treesort&num=0&edition=prelim',
    locator: 'Section 1401(a) OASDI 12.4%, Section 1401(b) Medicare 2.9%, Section 1402(a) 92.35% net earnings factor',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
  },
  {
    id: 'usc.26.199a.qualified-business-income',
    authorityType: 'us_code',
    title: '26 U.S.C. § 199A — Qualified business income',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section199A&f=treesort&num=0&edition=prelim',
    locator: 'Section 199A(a) 20% deduction, Section 199A(b) limitation, Section 199A(c) QBI definition',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
  },
  {
    id: 'treas-reg.1.263a-1f.de-minimis-safe-harbor',
    authorityType: 'treasury_regulation',
    title: 'Treas. Reg. § 1.263(a)-1(f) — De minimis safe harbor election',
    canonicalUrl: 'https://www.ecfr.gov/current/title-26/chapter-I/subchapter-A/part-1/section-1.263(a)-1',
    locator: 'Paragraph (f) de minimis safe harbor up to $2,500 per invoice/item without AFS',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
  },
  {
    id: 'irs.schedule-c-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Schedule C (Form 1040), Profit or Loss From Business',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sc--2025.pdf',
    locator: 'Part I lines 1–7: line 1 gross receipts, line 2 returns and allowances, line 3 net receipts, line 4 cost of goods sold, line 5 gross profit, line 6 business income not reported elsewhere in Part I, and line 7 gross income; includes other-income examples and Form 1099-MISC Box 3 treatment.',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-19',
  },
  {
    id: 'irs.schedule-c-form.2025',
    authorityType: 'irs_form_instruction',
    title: 'Schedule C (Form 1040), Profit or Loss From Business, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1040sc--2025.pdf',
    locator: 'Part I lines 1–7; line 4 carries from Part III line 42, line 5 subtracts line 4 from line 3, line 6 reports other business income, and line 7 adds lines 5 and 6.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-10-08',
  },
  {
    id: 'irs.schedule-f-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Schedule F (Form 1040), Profit or Loss From Farming',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sf--2025.pdf',
    locator: 'Schedule F line 9 gross farm income and line 34 net profit or loss; source inputs to Schedule SE optional method eligibility and line 15 calculation',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-10-08',
  },
  {
    id: 'irs.schedule-f-form.2025',
    authorityType: 'irs_form_instruction',
    title: 'Schedule F (Form 1040), Profit or Loss From Farming, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1040sf--2025.pdf',
    locator: 'Part I line 9 gross farm income and line 34 net profit or loss',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-05-06',
    retrievedAt: '2026-10-08',
  },
  {
    id: 'irs.form-1099-misc.2025',
    authorityType: 'irs_form_instruction',
    title: 'Form 1099-MISC, Miscellaneous Information, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1099msc--2025.pdf',
    locator: 'Instructions to recipient for boxes 1–3; Box 3 is generally reported as Schedule 1 other income, but if it is trade or business income report it on Schedule C or F.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-10-08',
  },
  {
    id: 'irs.form-4562-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Form 4562, Depreciation and Amortization',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i4562--2025.pdf',
    locator: 'Part II, line 14 and the instructions for qualified property acquired after January 19, 2025; 100% special depreciation allowance and the transitional election to use 40% for eligible property in the first tax year ending after that date.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-10-08',
  },
  {
    id: 'irs.form-1099-misc-nec-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Forms 1099-MISC and 1099-NEC',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1099mec--2025.pdf',
    locator: 'Corrections to Forms 1099-MISC and 1099-NEC; form-type-specific recipient statements and box reporting. Use with the General Instructions for Certain Information Returns for correction procedures.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-10-06',
  },
  {
    id: 'irs.general-information-return-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 General Instructions for Certain Information Returns',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1099gi--2025.pdf',
    locator: 'Part H, Corrections; identify and correct the previously filed or furnished information return using the procedures for the applicable error type.',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-10-06',
  },
  {
    id: 'irs.schedule-se-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Schedule SE (Form 1040), Self-Employment Tax',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sse--2025.pdf',
    locator: 'Part I lines 1a through 13, including line 8a W-2 box 3/7 and railroad Tier 1 compensation, lines 8b/8c Form 4137/8919 line 10, line 8d total, line 9 remaining base, and lines 10–13 tax and deduction; Part II farm/nonfarm optional methods and eligibility instructions',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-19',
  },
  {
    id: 'irs.schedule-se-form.2025',
    authorityType: 'irs_form_instruction',
    title: 'Schedule SE (Form 1040), Self-Employment Tax, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1040sse--2025.pdf',
    locator: 'Part I lines 1a–1b skip instruction for the farm optional method, lines 4a–6, lines 10–13; Part II lines 14–17 farm and nonfarm optional methods',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-05-07',
    retrievedAt: '2026-10-08',
  },
  {
    id: 'irs.w2-w3-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 General Instructions for Forms W-2 and W-3',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/iw2w3--2025.pdf',
    locator: 'Form W-2 box 3 and box 7 Social Security amounts used on Schedule SE line 8a; railroad-employer W-2 box 14 reports RRTA compensation separately from FICA boxes 3–7',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-09',
  },
  {
    id: 'irs.form-4137.2025',
    authorityType: 'irs_form_instruction',
    title: 'Form 4137, Social Security and Medicare Tax on Unreported Tip Income, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f4137--2025.pdf',
    locator: 'Lines 7–10: the 2025 wage base, W-2 box 3/7 and RRTA compensation, remaining wage base, and line 10 tips subject to Social Security tax; separate Form 4137 for each spouse',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-03-27',
    retrievedAt: '2026-10-08',
  },
  {
    id: 'irs.form-8919.2025',
    authorityType: 'irs_form_instruction',
    title: 'Form 8919, Uncollected Social Security and Medicare Tax on Wages, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8919--2025.pdf',
    locator: 'Lines 6–10: wages reported on Form 1040 line 1g, W-2 box 3/7 and RRTA coordination, Form 4137 line 10, remaining wage base, and line 10 wages subject to Social Security tax; separate Form 8919 for each spouse',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-10-22',
    retrievedAt: '2026-10-08',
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
    id: 'irs.rev-proc.2024-40.2025-inflation',
    authorityType: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2024-40, 2025 inflation-adjusted items',
    canonicalUrl: 'https://www.irs.gov/pub/irs-irbs/irb24-45.pdf',
    locator: 'Inflation-adjusted 2025 tax parameters. It is not the authority for the 2025 business standard mileage rate or post-OBBBA Section 179 limits.',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-11-04',
    retrievedAt: '2026-08-19',
  },
]);

export const FEDERAL_SCHEDULE_C_2025_AUTHORITIES: readonly TaxAuthorityCitation[] = deepFreeze([
  ...FEDERAL_SCHEDULE_C_2025_SOURCE_AUTHORITIES,
  FORM_1040_LINE16_TAX_RULE_EVIDENCE.authority,
]);

function scheduleCRuleId(suffix: string): string {
  return `federal.2025.schedule-c.${suffix}`;
}

function scheduleCRule(
  suffix: string,
  authorityIds: readonly string[],
  dependencies: readonly string[],
  formulaId: string,
): TaxRuleDefinition {
  return {
    id: scheduleCRuleId(suffix),
    taxYear: FEDERAL_SCHEDULE_C_ACCURACY_TAX_YEAR,
    jurisdiction: FEDERAL_JURISDICTION,
    effectiveStart: '2025-01-01',
    expirationDate: '2025-12-31',
    version: '2025.1.19',
    status: 'under_review',
    authorityIds,
    dependencies,
    implementation: {
      module: '@/engines/tax/accuracy/federal-schedule-c-accuracy',
      formulaId,
  precisionPolicy: 'prototype integer-cent arithmetic; Form 1040 instructions permit cents, but complete form and worksheet reconciliation remains incomplete',
    },
  };
}

export const FEDERAL_SCHEDULE_C_2025_RULES: readonly TaxRuleDefinition[] = deepFreeze([
  scheduleCRule('1099-correction-resolution', ['irs.form-1099-misc-nec-instructions.2025', 'irs.general-information-return-instructions.2025'], [], '1099-correction-links-v2-same-type-recipient-acyclic-unambiguous-fail-closed'),
  scheduleCRule('1099-reconciliation', ['irs.schedule-c-instructions.2025', 'irs.form-1099-misc-nec-instructions.2025'], ['federal.2025.schedule-c.1099-correction-resolution'], '1099-nec-k-misc-reconciliation-v3-reconciled-withholding-and-corrections'),
  scheduleCRule('gross-receipts-reconciliation', ['irs.schedule-c-form.2025', 'irs.schedule-c-instructions.2025', 'irs.form-1099-misc.2025'], ['federal.2025.schedule-c.1099-reconciliation'], 'gross-receipts-returns-cogs-and-other-income-v4-misc-box3-line6-verified'),
  scheduleCRule('ordinary-expense-classification', ['usc.26.162.trade-business-expenses', 'usc.26.274.disallowance-expenses'], [], 'ordinary-expense-deductibility-v2-documentation-gate'),
  scheduleCRule('mixed-use-expense-allocation', ['usc.26.162.trade-business-expenses'], ['federal.2025.schedule-c.ordinary-expense-classification'], 'mixed-use-business-percentage-v2-validated-range'),
  scheduleCRule('vehicle-expense-mileage-actual', ['irs.schedule-c-instructions.2025', 'irs.rev-proc.2024-40.2025-inflation'], [], 'vehicle-mileage-vs-actual-v2-documentation-gate'),
  scheduleCRule('home-office-simplified-actual', ['usc.26.280a.home-office-disallowance'], ['federal.2025.schedule-c.ordinary-expense-classification'], 'home-office-limit-and-carryforward-v2-no-home-size-default'),
  scheduleCRule('capital-assets-and-depreciation', ['usc.26.179.election-to-expense', 'usc.26.168k.bonus-depreciation', 'irs.form-4562-instructions.2025', 'treas-reg.1.263a-1f.de-minimis-safe-harbor'], [], 'sec179-bonus-macrs-safe-harbor-v2-year-scoped-fail-closed'),
  scheduleCRule('multiple-business-profit-loss', ['irs.schedule-c-instructions.2025'], ['federal.2025.schedule-c.gross-receipts-reconciliation', 'federal.2025.schedule-c.ordinary-expense-classification'], 'multi-business-aggregation-v1'),
  scheduleCRule('schedule-se-tax-calculation', ['usc.26.1401-1402.self-employment-tax', 'irs.schedule-se-form.2025', 'irs.schedule-se-instructions.2025', 'irs.schedule-f-form.2025', 'irs.schedule-f-instructions.2025', 'irs.w2-w3-instructions.2025', 'irs.form-4137.2025', 'irs.form-8919.2025'], ['federal.2025.schedule-c.multiple-business-profit-loss'], 'schedule-se-recipient-wage-base-church-employee-farm-nonfarm-combined-optional-method-lines-2-17-v9'),
  scheduleCRule('deductible-se-tax', ['usc.26.1401-1402.self-employment-tax'], ['federal.2025.schedule-c.schedule-se-tax-calculation'], 'schedule-1-line-15-deductible-se-v1'),
  scheduleCRule('form-8995-qbi-deduction', ['usc.26.199a.qualified-business-income'], ['federal.2025.schedule-c.deductible-se-tax'], 'qbi-schedule-c-deduction-v1'),
  scheduleCRule('agi-and-taxable-income', ['irs.schedule-c-instructions.2025'], ['federal.2025.schedule-c.form-8995-qbi-deduction'], 'schedule-c-agi-and-taxable-income-v1'),
  FORM_1040_LINE16_TAX_RULE_EVIDENCE.rule,
  scheduleCRule('credits-and-total-tax', ['irs.schedule-c-instructions.2025', 'irs.form-8959-instructions.2025'], ['federal.2025.schedule-c.agi-and-taxable-income', 'federal.2025.schedule-c.form-1040-line16-tax'], 'schedule-c-federal-tax-and-payments-v3-reconcile-form-8959-withholding'),
]);

export const FEDERAL_SCHEDULE_C_2025_RULE_IDS = FEDERAL_SCHEDULE_C_2025_RULES.map((entry) => entry.id);

export const FEDERAL_SCHEDULE_C_2025_RULE_PACKAGE: TaxRulePackageManifest = deepFreeze({
  id: 'federal-schedule-c-accuracy-2025',
  version: '2025.1.19-pre-release',
  status: 'draft',
  jurisdiction: FEDERAL_JURISDICTION,
  taxYear: 2025,
  effectiveStart: '2025-01-01',
  effectiveEnd: '2025-12-31',
  ruleIds: [...FEDERAL_SCHEDULE_C_2025_RULE_IDS],
  appliesWhen: [
    'U.S. federal 2025 freelance, gig economy, contractor, creator, or sole proprietorship business activity facts are complete.',
  ],
  produces: [
    'Schedule C gross income, returns & allowances, categorized expenses, vehicle deductions, home office deductions, and depreciation.',
    'Schedule SE net earnings, OASDI, Medicare, Additional Medicare coordination, and deductible SE tax.',
    'Form 8995 QBI deduction, AGI, credits, and final federal tax liability.',
  ],
  dependencies: [
    'Federal 2025 filing-status facts, 1099 records, ledger receipts, business expenses, assets, vehicle and home office facts.',
  ],
  affectedWorksheets: ['Schedule C', 'Schedule SE', 'Form 4562', 'Form 8829', 'Form 8995', 'Form 8959', 'Form 1040'],
  affectedForms: ['Form 1040', 'Schedule C', 'Schedule SE', 'Schedule 1', 'Form 4562', 'Form 8829', 'Form 8959', 'Form 8995'],
  // These are research pointers until their source artifacts and worksheet
  // applications are independently reviewed. This prevents a URL list from
  // being mistaken for executable-rule authority.
  authorities: FEDERAL_SCHEDULE_C_2025_AUTHORITIES.map((authority) => ({ ...authority, referenceOnly: true })),
  implementation: {
    module: '@/engines/tax/accuracy/federal-schedule-c-accuracy',
    exportName: 'calculateFederalScheduleCAccuracy',
    calculationRevision: '2025.1.19-pre-release',
    precisionPolicy: 'integer cents for preliminary replay; Form 1040 instructions permit cents, but full form and worksheet reconciliation remains incomplete',
  },
  testEvidence: {
    unitTests: ['tests/tax-phase3-schedule-c-accuracy.test.ts'],
    officialExamples: [],
    officialExamplesUnavailableReason: 'No independently calculated official worksheet examples are checked in for the current implementation.',
    goldenScenarios: [],
    crossYearTests: ['2024, 2025, 2026 annual rule sets and rate parameters'],
    worksheetTests: ['Schedule C Lines 1-31, Schedule SE Lines 1-13, Form 8829 Home Office, Form 4562 Depreciation, Form 8995 QBI'],
  },
  authorId: 'taxlyo-phase3-schedule-c-implementation',
  approvals: [],
});

interface AnnualParameters {
  readonly taxYear: SupportedFederalScheduleCTaxYear;
  /** May contain a half-cent rate; final form rounding is not implemented here. */
  readonly standardMileageRateCentsPerMile: number;
  /** Null where the supplied fact model cannot determine a lawful bonus rate. */
  readonly bonusDepreciationRatePercent: number | null;
  readonly section179DollarCapCents: number;
  readonly section179PhaseoutStartCents: number;
  readonly socialSecurityWageBaseCents: number;
  readonly standardDeductionCents: Readonly<Record<FederalScheduleCFilingStatus, number>>;
  readonly additionalStandardDeductionCents: { readonly unmarried: number; readonly married: number };
  readonly additionalMedicareThresholdCents: Readonly<Record<FederalScheduleCFilingStatus, number>>;
  readonly qbiThresholdCents: Readonly<Record<FederalScheduleCFilingStatus, number>>;
  readonly childTaxCreditPerChildCents: number;
  readonly rateSchedules: Readonly<Record<FederalScheduleCFilingStatus, readonly { readonly ceilingCents: number | null; readonly rateNumerator: number; readonly rateDenominator: number }[]>>;
}

const ANNUAL_PARAMS_BY_YEAR: Readonly<Record<SupportedFederalScheduleCTaxYear, AnnualParameters>> = deepFreeze({
  2024: {
    taxYear: 2024,
    standardMileageRateCentsPerMile: 67, // 67 cents/mile
    bonusDepreciationRatePercent: 60, // 60% in 2024
    section179DollarCapCents: 122_000_000, // $1,220,000
    section179PhaseoutStartCents: 305_000_000, // $3,050,000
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
    qbiThresholdCents: {
      single: 19_195_000,
      married_jointly: 38_390_000,
      married_separately: 19_195_000,
      head_of_household: 19_195_000,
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
    standardMileageRateCentsPerMile: 70, // 70 cents/mile
    // Post-January-19, 2025 property may be eligible for 100% bonus
    // depreciation, with a limited 40% election for the first affected tax
    // year. This fact model has no acquisition-date or election fields, so it
    // must not infer a rate from the tax year alone.
    bonusDepreciationRatePercent: null,
    section179DollarCapCents: 250_000_000, // $2,500,000
    section179PhaseoutStartCents: 400_000_000, // $4,000,000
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
    qbiThresholdCents: {
      single: 19_730_000,
      married_jointly: 39_460_000,
      married_separately: 19_730_000,
      head_of_household: 19_730_000,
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
    // 72.5 cents applies January 1–June 30, 2026. The IRS announced a
    // separate 76-cent rate for July 1–December 31, so a tax-year-only input
    // is insufficient to produce a supported 2026 mileage result.
    standardMileageRateCentsPerMile: 72.5,
    // The post-January-19, 2025 100% rule and its elections cannot be
    // resolved from a tax-year-only asset record.
    bonusDepreciationRatePercent: null,
    section179DollarCapCents: 256_000_000, // $2,560,000
    section179PhaseoutStartCents: 409_000_000, // $4,090,000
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
    qbiThresholdCents: {
      single: 20_200_000,
      married_jointly: 40_400_000,
      married_separately: 20_200_000,
      head_of_household: 20_200_000,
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

function isSafeCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isSafeSignedCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/**
 * The calculation engine is also invoked through JSON/API boundaries, where
 * TypeScript's compile-time `number` type cannot prevent NaN, infinities,
 * fractional cents, or out-of-range values. Do not let an invalid top-level
 * return fact contaminate AGI, QBI, NIIT, or payments.
 */
function findInvalidReturnLevelMonetaryInput(
  input: FederalScheduleCAccuracyInput,
): string | null {
  const signedInputs: readonly [string, unknown][] = [
    ['otherOrdinaryIncomeCents', input.otherOrdinaryIncomeCents],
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
    ['qualifiedDividendCents', input.qualifiedDividendCents],
    ['netInvestmentIncomeCents', input.netInvestmentIncomeCents],
    ['sepIraContributionCents', input.sepIraContributionCents],
    ['solo401kEmployerContributionCents', input.solo401kEmployerContributionCents],
    ['estimatedTaxPaymentsCents', input.estimatedTaxPaymentsCents],
  ];
  const invalidNonNegativeInput = nonNegativeInputs.find(
    ([, value]) => value !== undefined && !isSafeCents(value),
  );
  if (invalidNonNegativeInput) {
    return `Return-level monetary input ${invalidNonNegativeInput[0]} must be a safe non-negative integer-cent value when supplied.`;
  }

  return null;
}

function appendInvalidStandardDeductionBooleanFactBlockers(
  input: FederalScheduleCAccuracyInput,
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

function hasValidW2Amounts(w2: FederalScheduleCW2Record): boolean {
  return isSafeCents(w2.box1FederalTaxableWagesCents)
    && isSafeCents(w2.box2FederalIncomeTaxWithheldCents)
    && isSafeCents(w2.box3SocialSecurityWagesCents)
    && isSafeCents(w2.box4SocialSecurityTaxWithheldCents)
    && isSafeCents(w2.box5MedicareWagesCents)
    && isSafeCents(w2.box6MedicareTaxWithheldCents)
    && isSafeCents(w2.box7SocialSecurityTipsCents);
}

function isFiniteNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isValidBusinessUsePercent(value: unknown): value is number {
  return isFiniteNonNegativeNumber(value) && value <= 100;
}

/** Validates the explicit, timezone-independent YYYY-MM-DD fact contract. */
function isIsoCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function calculatePercent(amountCents: number, numerator: number, denominator: number): number {
  if (amountCents === 0 || numerator === 0) return 0;
  return Math.round((amountCents * numerator) / denominator);
}

function calculatePositiveRatioCents(amountCents: number, numerator: number, denominator: number): number {
  if (amountCents <= 0 || numerator === 0) return 0;
  const product = BigInt(amountCents) * BigInt(numerator);
  const divisor = BigInt(denominator);
  return Number((product + (divisor / 2n)) / divisor);
}

function formatWholeDollarAmount(cents: number): string {
  return String(Math.trunc(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatSmallInteger(value: number): string {
  const words: Readonly<Record<number, string>> = {
    0: 'zero',
    1: 'one',
    2: 'two',
    3: 'three',
    4: 'four',
    5: 'five',
  };
  return words[value] ?? String(value);
}

const SCHEDULE_SE_CHURCH_EMPLOYEE_EARNINGS = {
  netEarningsPercentNumerator: 9_235,
  netEarningsPercentDenominator: 10_000,
  minimumLine5bCents: 10_000,
} as const;

/**
 * Calculates Schedule C business activities for a single business.
 */
function calculateSingleBusiness(
  business: FederalScheduleCBusinessInput,
  params: AnnualParameters,
  blockers: string[],
  warnings: string[],
): BusinessReconciliationOutputs {
  // 1. Reconcile 1099-NEC
  let gross1099NecIncomeCents = 0;
  let federalIncomeTaxWithheldCents = 0;
  if (business.forms1099Nec) {
    const activeForms = resolve1099Forms(
      business.forms1099Nec,
      'Form 1099-NEC',
      blockers,
      warnings,
    );

    for (const form of activeForms) {
      if (
        !isSafeCents(form.box1NonemployeeCompensationCents)
        || (form.box4FederalIncomeTaxWithheldCents !== undefined
          && !isSafeCents(form.box4FederalIncomeTaxWithheldCents))
      ) {
        blockers.push(
          `Form 1099-NEC ${form.id}: Box 1 compensation and Box 4 federal withholding must be safe non-negative integer-cent values when supplied.`,
        );
        continue;
      }
      gross1099NecIncomeCents += form.box1NonemployeeCompensationCents;
      federalIncomeTaxWithheldCents += form.box4FederalIncomeTaxWithheldCents ?? 0;
    }
  }

  // 2. Reconcile 1099-K
  let gross1099KIncomeCents = 0;
  let paymentProcessorFeesFrom1099KCents = 0;
  if (business.forms1099K) {
    const activeForms = resolve1099Forms(
      business.forms1099K,
      'Form 1099-K',
      blockers,
      warnings,
    );

    for (const form of activeForms) {
      if (
        !isSafeCents(form.box1aGrossPaymentAmountCents)
        || (form.paymentProcessorFeesIncludedCents !== undefined
          && !isSafeCents(form.paymentProcessorFeesIncludedCents))
        || (form.box4FederalIncomeTaxWithheldCents !== undefined
          && !isSafeCents(form.box4FederalIncomeTaxWithheldCents))
      ) {
        blockers.push(
          `Form 1099-K ${form.id}: Box 1a, processor-fee, and Box 4 federal-withholding amounts must be safe non-negative integer-cent values when supplied.`,
        );
        continue;
      }
      gross1099KIncomeCents += form.box1aGrossPaymentAmountCents;
      paymentProcessorFeesFrom1099KCents += form.paymentProcessorFeesIncludedCents ?? 0;
      federalIncomeTaxWithheldCents += form.box4FederalIncomeTaxWithheldCents ?? 0;
    }
  }

  // 3. Reconcile 1099-MISC. Corrected forms replace their original record;
  // duplicate/disputed forms are excluded until the taxpayer resolves them.
  let gross1099MiscIncomeCents = 0;
  let gross1099MiscLine1IncomeCents = 0;
  let gross1099MiscOtherBusinessIncomeCents = 0;
  if (business.forms1099Misc) {
    const activeForms = resolve1099Forms(
      business.forms1099Misc,
      'Form 1099-MISC',
      blockers,
      warnings,
    );

    for (const form of activeForms) {
      const amounts = [form.box1RentsCents, form.box2RoyaltiesCents, form.box3OtherIncomeCents];
      if (
        amounts.some((amount) => amount !== undefined && !isSafeCents(amount))
        || (form.box4FederalIncomeTaxWithheldCents !== undefined
          && !isSafeCents(form.box4FederalIncomeTaxWithheldCents))
      ) {
        blockers.push(
          `Form 1099-MISC ${form.id}: business-income boxes and Box 4 federal withholding must be safe non-negative integer-cent values when supplied.`,
        );
        continue;
      }
      const tradeAmount = (form.box1RentsCents ?? 0) + (form.box2RoyaltiesCents ?? 0) + (form.box3OtherIncomeCents ?? 0);
      if (form.isBusinessTradeIncome !== undefined && typeof form.isBusinessTradeIncome !== 'boolean') {
        blockers.push(`Form 1099-MISC ${form.id}: isBusinessTradeIncome must be a boolean when supplied; its income was excluded from Schedule C.`);
      } else if (tradeAmount > 0 && typeof form.isBusinessTradeIncome !== 'boolean') {
        blockers.push(`Form 1099-MISC ${form.id}: business-versus-nonbusiness classification must be explicitly provided; Boxes 1–3 income was excluded from Schedule C.`);
      } else if (tradeAmount > 0 && form.businessIncomeClassificationVerified !== true) {
        blockers.push(`Form 1099-MISC ${form.id}: Schedule C business-versus-nonbusiness classification must be verified; Boxes 1–3 income was excluded from Schedule C.`);
      } else if (form.isBusinessTradeIncome === true) {
        const line1IncomeCents = (form.box1RentsCents ?? 0) + (form.box2RoyaltiesCents ?? 0);
        gross1099MiscIncomeCents += tradeAmount;
        gross1099MiscLine1IncomeCents += line1IncomeCents;
        gross1099MiscOtherBusinessIncomeCents += form.box3OtherIncomeCents ?? 0;
      }
      federalIncomeTaxWithheldCents += form.box4FederalIncomeTaxWithheldCents ?? 0;
    }
  }

  // 4. Receipts reconciliation & ledger adjustments
  const receipts = business.receiptsReconciliation;
  const receiptAmount = (label: string, value: number | undefined): number => {
    if (value === undefined) return 0;
    if (isSafeCents(value)) return value;
    blockers.push(`Receipts reconciliation for ${business.businessId}: ${label} must be a safe non-negative integer-cent value; zero is used only as a research fallback.`);
    return 0;
  };
  const unreportedCashCents = receiptAmount('unreported cash receipts', receipts?.unreportedCashReceiptsCents);
  const directPlatformSalesCents = receiptAmount('direct platform sales', receipts?.paymentPlatformDirectSalesCents);
  const directPlatformFeesCents = receiptAmount('processor fees deducted at source', receipts?.paymentPlatformFeesDeductedAtSourceCents);
  const returnsAndAllowancesCents = receiptAmount('customer refunds', receipts?.customerRefundsCents);
  const chargebacksCents = receiptAmount('chargebacks', receipts?.chargebacksCents);
  const nomineeDistributionsCents = receiptAmount('nominee distributions', receipts?.nomineeDistributionsToPartnersCents);
  let additionalOtherBusinessIncomeCents = 0;
  if (receipts?.otherBusinessIncomeCents === undefined) {
    blockers.push(`Receipts reconciliation for ${business.businessId}: additional Schedule C line 6 business income must be explicitly provided; a missing amount is not a verified zero.`);
  } else if (!isSafeCents(receipts.otherBusinessIncomeCents)) {
    blockers.push(`Receipts reconciliation for ${business.businessId}: additional line 6 business income must be a safe non-negative integer-cent amount.`);
  } else if (receipts.otherBusinessIncomeReconciliationVerified !== true) {
    blockers.push(`Receipts reconciliation for ${business.businessId}: additional line 6 business income must be reconciled to business records and source forms; the reported amount is excluded.`);
  } else {
    additionalOtherBusinessIncomeCents = receipts.otherBusinessIncomeCents;
  }
  let costOfGoodsSoldCents = 0;
  if (receipts?.costOfGoodsSoldCents === undefined) {
    blockers.push(`Receipts reconciliation for ${business.businessId}: Schedule C cost of goods sold must be explicitly provided; a missing amount is not a verified zero.`);
  } else if (!isSafeCents(receipts.costOfGoodsSoldCents)) {
    blockers.push(`Receipts reconciliation for ${business.businessId}: cost of goods sold must be a safe non-negative integer-cent amount.`);
  } else if (receipts.costOfGoodsSoldReconciliationVerified !== true) {
    blockers.push(`Receipts reconciliation for ${business.businessId}: cost of goods sold must be reconciled to Schedule C Part III and source records; the reported amount is excluded.`);
  } else {
    costOfGoodsSoldCents = receipts.costOfGoodsSoldCents;
  }

  // Determine gross sales / receipts:
  // If taxpayer ledger is explicitly provided, we reconcile; otherwise gross receipts = sum(1099s + cash + platform direct sales)
  const reportedOrDirectReceiptsCents = gross1099NecIncomeCents
    + gross1099KIncomeCents
    + gross1099MiscLine1IncomeCents
    + unreportedCashCents
    + directPlatformSalesCents;
  let grossSalesReceiptsCents = reportedOrDirectReceiptsCents;
  if (receipts?.grossReceiptsPerTaxpayerLedgerCents !== undefined) {
    const ledgerGrossReceiptsCents = receipts.grossReceiptsPerTaxpayerLedgerCents;
    if (!isSafeCents(ledgerGrossReceiptsCents)) {
      blockers.push(`Receipts reconciliation for ${business.businessId}: taxpayer ledger gross receipts must be a safe non-negative integer-cent value.`);
    } else if (ledgerGrossReceiptsCents === 0 && reportedOrDirectReceiptsCents > 0) {
      // Do not silently erase an information return merely because an asserted
      // ledger is zero. A real return needs the discrepancy resolved; retain
      // the reported branch only as an explicitly blocked research fallback.
      blockers.push(`Receipts reconciliation for ${business.businessId}: a zero taxpayer ledger conflicts with $${(reportedOrDirectReceiptsCents / 100).toFixed(2)} of reconciled Forms 1099/direct receipts; the reported amount is retained only as a research fallback until resolved.`);
    } else {
      grossSalesReceiptsCents = ledgerGrossReceiptsCents;
    }
  }

  const line3ReceiptsCents = Math.max(
    0,
    grossSalesReceiptsCents - returnsAndAllowancesCents - chargebacksCents - nomineeDistributionsCents,
  );
  const grossProfitCents = line3ReceiptsCents - costOfGoodsSoldCents;
  const otherBusinessIncomeCents = gross1099MiscOtherBusinessIncomeCents + additionalOtherBusinessIncomeCents;
  const netTaxableGrossReceiptsCents = grossProfitCents + otherBusinessIncomeCents;

  // 5. Ordinary expenses classification & mixed-use allocation
  let ordinaryExpensesCents = 0;
  let paymentProcessorFeesCents = paymentProcessorFeesFrom1099KCents + directPlatformFeesCents;

  if (business.expenses) {
    for (const exp of business.expenses) {
      if (!isSafeCents(exp.grossAmountCents)) {
        blockers.push(`Expense ${exp.id}: Gross amount must be a non-negative integer cent value.`);
        continue;
      }
      if (!isValidBusinessUsePercent(exp.businessUsePercent)) {
        blockers.push(`Expense ${exp.id}: business-use percentage must be a finite number from 0 through 100; the expense is excluded.`);
        continue;
      }
      if (exp.isPersonalExpense !== undefined && typeof exp.isPersonalExpense !== 'boolean') {
        blockers.push(`Expense ${exp.id}: isPersonalExpense must be a boolean when supplied; the expense is excluded.`);
        continue;
      }
      if (exp.documentationVerified !== undefined && typeof exp.documentationVerified !== 'boolean') {
        blockers.push(`Expense ${exp.id}: documentationVerified must be a boolean when supplied; the expense is excluded.`);
        continue;
      }
      if (exp.isPersonalExpense === true || exp.businessUsePercent === 0) {
        // STRICT DISALLOWANCE for personal expenses: $0 deductible
        continue;
      }
      if (exp.documentationVerified === false) {
        warnings.push(`Expense ${exp.id}: supporting documentation is not verified; deduction is excluded.`);
        continue;
      }
      if (exp.documentationVerified === undefined) {
        blockers.push(`Expense ${exp.id}: supporting documentation is not verified; the allocation below is a research fallback.`);
      }
      const pct = exp.businessUsePercent;
      let allowedCents = calculatePercent(exp.grossAmountCents, pct, 100);

      // Meal expense 50% limit under IRC §274(k)
      if (exp.category === 'deductible_meals_50') {
        allowedCents = calculatePercent(allowedCents, 50, 100);
      }

      if (exp.category === 'bank_and_processing_fees') {
        paymentProcessorFeesCents += allowedCents;
      } else {
        ordinaryExpensesCents += allowedCents;
      }
    }
  }
  ordinaryExpensesCents += paymentProcessorFeesCents;

  // 6. Vehicle expense calculation
  let vehicleExpenseDeductionCents = 0;
  if (business.vehicles) {
    for (const veh of business.vehicles) {
      if (veh.documentationVerified !== true) {
        if (veh.documentationVerified === false) {
          warnings.push(`Vehicle ${veh.id}: Mileage log is not adequately documented under IRC §274(d); deduction is disallowed.`);
        } else {
          blockers.push(`Vehicle ${veh.id}: mileage and business-use documentation is not verified under IRC §274(d); deduction is not exposed.`);
        }
        continue;
      }
      if (
        !isFiniteNonNegativeNumber(veh.businessMiles)
        || (veh.personalMiles !== undefined && !isFiniteNonNegativeNumber(veh.personalMiles))
        || (veh.commutingMiles !== undefined && !isFiniteNonNegativeNumber(veh.commutingMiles))
      ) {
        blockers.push(`Vehicle ${veh.id}: business, personal, and commuting mileage must be finite non-negative values; deduction is not exposed.`);
        continue;
      }
      if (
        (veh.actualFuelRepairsInsuranceCents !== undefined && !isSafeCents(veh.actualFuelRepairsInsuranceCents))
        || (veh.actualDepreciationCents !== undefined && !isSafeCents(veh.actualDepreciationCents))
      ) {
        blockers.push(`Vehicle ${veh.id}: actual expense amounts must be safe non-negative integer-cent values; deduction is not exposed.`);
        continue;
      }
      // Commuting is strictly nondeductible
      const totalMiles = veh.businessMiles + (veh.personalMiles ?? 0) + (veh.commutingMiles ?? 0);
      if (totalMiles <= 0 || veh.businessMiles <= 0) continue;

      if (veh.method === 'standard_mileage') {
        if (params.taxYear === 2026) {
          blockers.push(
            `Vehicle ${veh.id}: 2026 business mileage has multiple IRS rate periods; travel-date allocation is required before this deduction can be supported.`,
          );
        }
        const deduction = Math.round(veh.businessMiles * params.standardMileageRateCentsPerMile);
        vehicleExpenseDeductionCents += deduction;
      } else {
        // Actual expenses method
        const businessUsePct = (veh.businessMiles / totalMiles) * 100;
        const totalActualCents = (veh.actualFuelRepairsInsuranceCents ?? 0) + (veh.actualDepreciationCents ?? 0);
        const actualDeduction = calculatePercent(totalActualCents, Math.round(businessUsePct * 100), 10000);
        vehicleExpenseDeductionCents += actualDeduction;
      }
    }
  }

  // 7. Capital assets, safe harbor & depreciation
  let depreciationDeductionCents = 0;
  let section179DeductionCents = 0;
  let bonusDepreciationDeductionCents = 0;
  let deMinimisSafeHarborDeductionCents = 0;
  let depreciationRecaptureGainCents = 0;

  if (business.capitalAssets) {
    for (const asset of business.capitalAssets) {
      if (!isSafeCents(asset.costBasisCents)) {
        blockers.push(`Asset ${asset.id}: Cost basis must be a safe non-negative integer.`);
        continue;
      }
      if (!isValidBusinessUsePercent(asset.businessUsePercent)) {
        blockers.push(`Asset ${asset.id}: business-use percentage must be a finite number from 0 through 100; the asset is excluded.`);
        continue;
      }
      if (!isIsoCalendarDate(asset.placedInServiceDate) || asset.placedInServiceDate > `${params.taxYear}-12-31`) {
        blockers.push(`Asset ${asset.id}: placed-in-service date must be a valid date in or before the tax year; the asset is excluded.`);
        continue;
      }
      if (
        (asset.section179AmountCents !== undefined && !isSafeCents(asset.section179AmountCents))
        || (asset.priorDepreciationCents !== undefined && !isSafeCents(asset.priorDepreciationCents))
        || (asset.saleProceedsCents !== undefined && !isSafeCents(asset.saleProceedsCents))
      ) {
        blockers.push(`Asset ${asset.id}: Section 179, prior-depreciation, and sale-proceeds amounts must be safe non-negative integer-cent values when supplied; the asset is excluded.`);
        continue;
      }
      const assetBooleanFacts: readonly [string, unknown][] = [
        ['isDeMinimisSafeHarbor', asset.isDeMinimisSafeHarbor],
        ['electSection179', asset.electSection179],
        ['claimBonusDepreciation', asset.claimBonusDepreciation],
        ['bonusDepreciationTreatmentVerified', asset.bonusDepreciationTreatmentVerified],
      ];
      const invalidAssetBoolean = assetBooleanFacts.find(
        ([, value]) => value !== undefined && typeof value !== 'boolean',
      );
      if (invalidAssetBoolean) {
        blockers.push(`Asset ${asset.id}: ${invalidAssetBoolean[0]} must be a boolean when supplied; the asset is excluded.`);
        continue;
      }
      if (asset.recoveryPeriodYears !== undefined && asset.recoveryPeriodYears !== 5 && asset.recoveryPeriodYears !== 7) {
        blockers.push(`Asset ${asset.id}: only supported 5-year and 7-year recovery periods may be replayed; the asset is excluded.`);
        continue;
      }
      const bizPct = asset.businessUsePercent;
      if (bizPct <= 0) continue;

      const businessBasisCents = calculatePercent(asset.costBasisCents, bizPct, 100);

      // Disposition and recapture check
      const hasDispositionDate = asset.dispositionDate !== undefined;
      const hasSaleProceeds = asset.saleProceedsCents !== undefined;
      if (hasDispositionDate !== hasSaleProceeds) {
        blockers.push(`Asset ${asset.id}: disposition date and sale proceeds must be supplied together; the asset is excluded.`);
        continue;
      }
      if (hasDispositionDate && hasSaleProceeds) {
        if (
          !isIsoCalendarDate(asset.dispositionDate)
          || asset.dispositionDate < asset.placedInServiceDate
          || asset.dispositionDate > `${params.taxYear}-12-31`
        ) {
          blockers.push(`Asset ${asset.id}: disposition date must be valid, no earlier than placed in service, and within the tax year; the asset is excluded.`);
          continue;
        }
        const totalPriorDeprec = asset.priorDepreciationCents ?? 0;
        if (totalPriorDeprec > businessBasisCents) {
          blockers.push(`Asset ${asset.id}: prior depreciation cannot exceed the business-use basis in this limited recapture replay; the asset is excluded.`);
          continue;
        }
        const adjustedBasis = Math.max(0, businessBasisCents - totalPriorDeprec);
        const gain = Math.max(0, asset.saleProceedsCents - adjustedBasis);
        // §1245 depreciation recapture is ordinary income up to prior depreciation
        const recapture = Math.min(gain, totalPriorDeprec);
        depreciationRecaptureGainCents += recapture;
        continue;
      }

      // De minimis safe harbor under Reg. 1.263(a)-1(f) (up to $2,500 per invoice)
      if (asset.isDeMinimisSafeHarbor === true && asset.costBasisCents <= 250_000) {
        deMinimisSafeHarborDeductionCents += businessBasisCents;
        continue;
      }

      let remainingBasis = businessBasisCents;

      // Section 179
      if (asset.electSection179 === true) {
        const electedAmount = asset.section179AmountCents !== undefined && asset.section179AmountCents > 0
          ? Math.min(asset.section179AmountCents, remainingBasis)
          : remainingBasis;
        section179DeductionCents += electedAmount;
        remainingBasis -= electedAmount;
      }

      // The 2025–2026 special-depreciation rules cannot be selected from the
      // tax year or placed-in-service date alone. Without verified transition
      // and election facts, neither the claimed allowance nor the remaining
      // regular MACRS basis is safe to calculate.
      if (remainingBasis > 0 && params.bonusDepreciationRatePercent === null) {
        if (
          asset.bonusDepreciationTreatmentVerified !== true
          || typeof asset.claimBonusDepreciation !== 'boolean'
        ) {
          blockers.push(
            `Asset ${asset.id}: 2025–2026 bonus-depreciation applicability and election treatment must be verified; no bonus or regular MACRS deduction is exposed.`,
          );
          continue;
        }
        if (asset.claimBonusDepreciation) {
          blockers.push(
            `Asset ${asset.id}: a claimed 2025–2026 special depreciation allowance requires complete Form 4562 acquisition, qualified-property, rate, and election facts; no depreciation amount is exposed.`,
          );
          continue;
        }
      }

      // Bonus depreciation under years with a single reviewed prototype rate.
      if (asset.claimBonusDepreciation === true && remainingBasis > 0) {
        const bonusAmount = calculatePercent(remainingBasis, params.bonusDepreciationRatePercent!, 100);
        bonusDepreciationDeductionCents += bonusAmount;
        remainingBasis -= bonusAmount;
      }

      // Regular MACRS depreciation on remaining basis
      if (remainingBasis > 0) {
        const recoveryYears = asset.recoveryPeriodYears ?? (asset.assetType === 'computer' ? 5 : 7);
        // Half-year convention MACRS 200% DB Year 1 rates: 5-yr is 20%, 7-yr is 14.29%
        const macrsRateNumerator = recoveryYears === 5 ? 20 : 14;
        const macrsAmount = calculatePercent(remainingBasis, macrsRateNumerator, 100);
        depreciationDeductionCents += macrsAmount;
      }
    }
  }

  const totalDepreciationAndExpensing = depreciationDeductionCents + section179DeductionCents + bonusDepreciationDeductionCents + deMinimisSafeHarborDeductionCents;

  // 8. Tentative profit before Home Office (for IRC §280A limit)
  const tentativeDeductionsBeforeHomeOffice = ordinaryExpensesCents + vehicleExpenseDeductionCents + totalDepreciationAndExpensing;
  const tentativeProfit = (netTaxableGrossReceiptsCents + depreciationRecaptureGainCents) - tentativeDeductionsBeforeHomeOffice;

  // 9. Home Office deduction (IRC §280A)
  let homeOfficeDeductionCents = 0;
  let homeOfficeCarryforwardCents = 0;

  if (business.homeOffice) {
    const ho = business.homeOffice;
    const homeOfficeBooleanFacts: readonly [string, unknown][] = [
      ['isExclusiveUse', ho.isExclusiveUse],
      ['isRegularUse', ho.isRegularUse],
      ['isPrincipalPlaceOfBusiness', ho.isPrincipalPlaceOfBusiness],
    ];
    const invalidHomeOfficeBoolean = homeOfficeBooleanFacts.find(([, value]) => typeof value !== 'boolean');
    if (invalidHomeOfficeBoolean) {
      blockers.push(`Home office ${ho.id}: ${invalidHomeOfficeBoolean[0]} must be an explicit boolean; no home-office deduction was calculated.`);
    } else if (ho.isExclusiveUse !== true || ho.isRegularUse !== true || ho.isPrincipalPlaceOfBusiness !== true) {
      // Non-exclusive or non-regular use strictly fails §280A: $0 deduction
      warnings.push(`Home office for ${business.businessId} fails exclusivity/regular use test; $0 deduction allowed.`);
    } else {
      let potentialHomeOfficeDeduction = 0;
      if (ho.method === 'simplified') {
        if (!isFiniteNonNegativeNumber(ho.officeSquareFeet)) {
          blockers.push(`Home office ${ho.id}: simplified-method square footage must be a finite non-negative value; deduction is not exposed.`);
        } else {
        // Simplified method: $5.00/sq ft up to 300 sq ft = $1,500 (150,000 cents) max
          const cappedSqFt = Math.min(300, ho.officeSquareFeet);
          potentialHomeOfficeDeduction = cappedSqFt * 500; // $5.00 in cents
        }
      } else {
        // Actual expenses method
        if (
          !isFiniteNonNegativeNumber(ho.officeSquareFeet)
          || !isFiniteNonNegativeNumber(ho.totalHomeSquareFeet)
          || ho.totalHomeSquareFeet <= 0
          || ho.officeSquareFeet > ho.totalHomeSquareFeet
        ) {
          blockers.push(`Home office ${ho.id}: actual-method office and total-home square footage must be finite, positive, and internally consistent; deduction is not exposed.`);
        } else if (
          (ho.directExpensesCents !== undefined && !isSafeCents(ho.directExpensesCents))
          || (ho.indirectUtilitiesInsuranceRepairsCents !== undefined && !isSafeCents(ho.indirectUtilitiesInsuranceRepairsCents))
          || (ho.indirectRentOrMortgageCents !== undefined && !isSafeCents(ho.indirectRentOrMortgageCents))
          || (ho.priorYearCarryforwardCents !== undefined && !isSafeCents(ho.priorYearCarryforwardCents))
        ) {
          blockers.push(`Home office ${ho.id}: actual-method expense and carryforward amounts must be safe non-negative integer-cent values; deduction is not exposed.`);
        } else {
          const businessRatioPercent = (ho.officeSquareFeet / ho.totalHomeSquareFeet) * 100;
          const direct = ho.directExpensesCents ?? 0;
          const indirect = (ho.indirectUtilitiesInsuranceRepairsCents ?? 0) + (ho.indirectRentOrMortgageCents ?? 0);
          const indirectAllocated = calculatePercent(indirect, Math.round(businessRatioPercent * 100), 10000);
          const priorCarryover = ho.priorYearCarryforwardCents ?? 0;
          potentialHomeOfficeDeduction = direct + indirectAllocated + priorCarryover;
        }
      }

      // §280A limitation: home office deduction cannot create or increase a net loss
      const maxAllowedHomeOffice = Math.max(0, tentativeProfit);
      if (potentialHomeOfficeDeduction <= maxAllowedHomeOffice) {
        homeOfficeDeductionCents = potentialHomeOfficeDeduction;
      } else {
        homeOfficeDeductionCents = maxAllowedHomeOffice;
        if (ho.method === 'actual_expenses') {
          homeOfficeCarryforwardCents = potentialHomeOfficeDeduction - maxAllowedHomeOffice;
        }
      }
    }
  }

  const totalAllowedDeductionsCents = tentativeDeductionsBeforeHomeOffice + homeOfficeDeductionCents;
  const scheduleCNetProfitCents = (netTaxableGrossReceiptsCents + depreciationRecaptureGainCents) - totalAllowedDeductionsCents;

  // QBI per business
  const qualifiedBusinessIncomeCents = Math.max(0, scheduleCNetProfitCents);

  return {
    businessId: business.businessId,
    gross1099NecIncomeCents,
    gross1099KIncomeCents,
    gross1099MiscIncomeCents,
    gross1099MiscLine1IncomeCents,
    gross1099MiscOtherBusinessIncomeCents,
    federalIncomeTaxWithheldCents,
    unreportedCashCents,
    grossSalesReceiptsCents,
    returnsAndAllowancesCents,
    netSalesReceiptsCents: line3ReceiptsCents,
    costOfGoodsSoldCents,
    grossProfitCents,
    otherBusinessIncomeCents,
    chargebacksCents,
    nomineeDistributionsCents,
    paymentProcessorFeesCents,
    netTaxableGrossReceiptsCents,
    ordinaryExpensesCents,
    vehicleExpenseDeductionCents,
    homeOfficeDeductionCents,
    homeOfficeCarryforwardCents,
    depreciationDeductionCents,
    section179DeductionCents,
    bonusDepreciationDeductionCents,
    deMinimisSafeHarborDeductionCents,
    depreciationRecaptureGainCents,
    totalAllowedDeductionsCents,
    scheduleCNetProfitCents,
    qualifiedBusinessIncomeCents,
  };
}

/**
 * Main calculation engine for Phase 3 Schedule C, 1099, Freelance & Gig Economy accuracy.
 */
export function calculateFederalScheduleCAccuracy(
  input: FederalScheduleCAccuracyInput,
): FederalScheduleCAccuracyCalculation {
  const blockers: string[] = [];
  const warnings: string[] = [];

  const taxYear = input.taxYear as SupportedFederalScheduleCTaxYear;
  const params = ANNUAL_PARAMS_BY_YEAR[taxYear];
  if (!params) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [`Tax year ${input.taxYear} is not supported by the Schedule C accuracy engine.`],
      warnings: [],
    };
  }
  const scheduleSeOptionalMethodRules = getScheduleSEOptionalMethodYearRules(input.taxYear);
  if (!scheduleSeOptionalMethodRules) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [`Schedule SE optional-method rules are not available for tax year ${input.taxYear}; no Schedule C arithmetic was performed.`],
      warnings: [],
    };
  }
  if (!isFederalScheduleCFilingStatus(input.filingStatus)) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Filing status must be single, married_jointly, married_separately, or head_of_household; no Schedule C return arithmetic was performed.'],
      warnings: [],
    };
  }
  if (!Array.isArray(input.businesses)) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Schedule C businesses must be provided as an array; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  const invalidBusinessRecipient = input.businesses.find((business) =>
    typeof business !== 'object'
    || business === null
    || (business.recipient !== 'primary' && business.recipient !== 'spouse'),
  );
  if (invalidBusinessRecipient) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Each Schedule C business must be an object with recipient primary or spouse; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  if (input.w2Records !== undefined && !Array.isArray(input.w2Records)) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['W-2 records must be provided as an array; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  const invalidW2Record = input.w2Records?.find((w2) => typeof w2 !== 'object' || w2 === null);
  if (invalidW2Record) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Each W-2 record must be an object; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  if (input.scheduleSeWageCoordinationByRecipient !== undefined
    && !Array.isArray(input.scheduleSeWageCoordinationByRecipient)) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Schedule SE wage-coordination records must be provided as an array; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  const invalidScheduleSeWageCoordinationRecord = input.scheduleSeWageCoordinationByRecipient?.find((record) =>
    typeof record !== 'object' || record === null,
  );
  if (invalidScheduleSeWageCoordinationRecord) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Each Schedule SE wage-coordination record must be an object; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  const scheduleSeWageCoordinationByRecipient = new Map<ScheduleCRecipient, FederalScheduleCSeWageCoordinationRecord>();
  for (const record of input.scheduleSeWageCoordinationByRecipient ?? []) {
    if (record.recipient !== 'primary' && record.recipient !== 'spouse') {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: ['Each Schedule SE wage-coordination record must identify recipient primary or spouse; no return arithmetic was performed.'],
        warnings: [],
      };
    }
    if (scheduleSeWageCoordinationByRecipient.has(record.recipient)) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE wage-coordination record for ${record.recipient} is duplicated; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    if (typeof record.form4137Filed !== 'boolean' || typeof record.form8919Filed !== 'boolean') {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE wage-coordination record for ${record.recipient} must explicitly identify whether Form 4137 and Form 8919 were filed; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    if (
      !isSafeCents(record.churchEmployeeIncomeCents)
      || !isSafeCents(record.form4137Line10SocialSecurityTipsCents)
      || !isSafeCents(record.form8919Line10SocialSecurityWagesCents)
      || !isSafeCents(record.railroadTier1CompensationCents)
    ) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE wage-coordination record for ${record.recipient} must contain safe non-negative integer-cent amounts, including explicit church-employee income; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    if (record.churchEmployeeIncomeReconciliationVerified !== true) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE church-employee income for ${record.recipient} is not verified; an explicit reviewed W-2 amount (including zero) is required before return arithmetic.`],
        warnings: [],
      };
    }
    if (record.churchEmployeeIncomeCents > 0 && input.taxYear !== 2025) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE church-employee income is modeled only for tax year 2025; ${input.taxYear} line 5 rules and thresholds are not verified, so no return arithmetic was performed.`],
        warnings: [],
      };
    }
    if (
      (!record.form4137Filed && record.form4137Line10SocialSecurityTipsCents !== 0)
      || (!record.form8919Filed && record.form8919Line10SocialSecurityWagesCents !== 0)
    ) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE wage-coordination record for ${record.recipient} contains a Form 4137/8919 line 10 amount although that form is marked not filed; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    if (record.reconciliationVerified !== true) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE wage-coordination record for ${record.recipient} is not verified; explicit reviewed amounts (including zeroes) are required and no return arithmetic was performed.`],
        warnings: [],
      };
    }
    if (record.railroadTier1CompensationCents > params.socialSecurityWageBaseCents) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE RRTA Tier 1 compensation for ${record.recipient} exceeds the ${input.taxYear} Social Security wage base; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    scheduleSeWageCoordinationByRecipient.set(record.recipient, record);
  }
  const requiredScheduleSeRecipients: readonly ScheduleCRecipient[] = input.filingStatus === 'married_jointly'
    ? ['primary', 'spouse']
    : ['primary'];
  const missingScheduleSeRecipient = requiredScheduleSeRecipients.find((recipient) =>
    !scheduleSeWageCoordinationByRecipient.has(recipient),
  );
  if (missingScheduleSeRecipient) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [`Schedule SE wage-coordination facts for ${missingScheduleSeRecipient} are missing; reviewed Form 4137 line 10, Form 8919 line 10, and RRTA Tier 1 compensation (including explicit zeroes) are required before return arithmetic.`],
      warnings: [],
    };
  }
  const hasSpouseOwnedScheduleC = input.businesses.some((business) => business.recipient === 'spouse');
  const hasSpouseW2 = Array.isArray(input.w2Records)
    && input.w2Records.some((w2) => w2?.recipient === 'spouse');
  if (input.filingStatus !== 'married_jointly' && (hasSpouseOwnedScheduleC || hasSpouseW2)) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Spouse-owned Schedule C or W-2 facts cannot be combined into a non-joint return; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  if (input.filingStatus !== 'married_jointly' && scheduleSeWageCoordinationByRecipient.has('spouse')) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Spouse Schedule SE wage-coordination facts cannot be combined into a non-joint return; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  if (input.scheduleSeOptionalMethodElections !== undefined
    && !Array.isArray(input.scheduleSeOptionalMethodElections)) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Schedule SE optional-method elections must be provided as an array; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  const invalidOptionalMethodRecord = input.scheduleSeOptionalMethodElections?.find((record) =>
    typeof record !== 'object' || record === null,
  );
  if (invalidOptionalMethodRecord) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Each Schedule SE optional-method election must be an object; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  const scheduleSeOptionalMethodByRecipient = new Map<ScheduleCRecipient, FederalScheduleSEOptionalMethodElection>();
  for (const election of input.scheduleSeOptionalMethodElections ?? []) {
    if (election.recipient !== 'primary' && election.recipient !== 'spouse') {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: ['Each Schedule SE optional-method election must identify recipient primary or spouse; no return arithmetic was performed.'],
        warnings: [],
      };
    }
    if (scheduleSeOptionalMethodByRecipient.has(election.recipient)) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE optional-method election for ${election.recipient} is duplicated; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    if (election.method !== 'farm' && election.method !== 'nonfarm' && election.method !== 'both') {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE optional-method election for ${election.recipient} has an unsupported method value; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    if (election.electionReconciliationVerified !== true) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE optional-method election for ${election.recipient} is not verified; no Schedule SE arithmetic was performed.`],
        warnings: [],
      };
    }
    if (scheduleSeOptionalMethodRules.sourceState !== 'final') {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`The ${input.taxYear} Schedule SE ${election.method} optional-method authority is draft-only; no optional-method or return arithmetic was performed.`],
        warnings: [],
      };
    }
    if (election.method === 'farm' || election.method === 'both') {
      const farmFacts = election.farmOptionalMethodFacts;
      if (typeof farmFacts !== 'object' || farmFacts === null) {
        return {
          status: 'unsupported',
          outputs: createEmptyOutputs(),
          blockers: [`Schedule SE farm optional method for ${election.recipient} requires reviewed Schedule F line 9, line 34, and line 1b facts; no return arithmetic was performed.`],
          warnings: [],
        };
      }
      if (
        !isSafeCents(farmFacts.scheduleFLine9GrossIncomeCents)
        || !isSafeSignedCents(farmFacts.scheduleFLine34NetProfitCents)
        || !isSafeCents(farmFacts.scheduleSeLine1bConservationReservePaymentsCents)
      ) {
        return {
          status: 'unsupported',
          outputs: createEmptyOutputs(),
          blockers: [`Schedule SE farm optional method for ${election.recipient} requires safe non-negative line 9/line 1b cents and safe signed line 34 cents; no return arithmetic was performed.`],
          warnings: [],
        };
      }
      if (
        farmFacts.scheduleFLineReconciliationVerified !== true
        || farmFacts.scheduleFOnlyFarmIncomeScopeVerified !== true
      ) {
        return {
          status: 'unsupported',
          outputs: createEmptyOutputs(),
          blockers: [`Schedule SE farm optional method for ${election.recipient} requires verified Schedule F lines and complete farm-source scope, excluding farm K-1, Form 4835, or other unmodeled farm income; no return arithmetic was performed.`],
          warnings: [],
        };
      }
      const netFarmProfitsCents = farmFacts.scheduleFLine34NetProfitCents
        - farmFacts.scheduleSeLine1bConservationReservePaymentsCents;
      if (!isSafeSignedCents(netFarmProfitsCents)) {
        return {
          status: 'unsupported',
          outputs: createEmptyOutputs(),
          blockers: [`Schedule SE farm optional-method net-profit calculation for ${election.recipient} exceeded the safe integer-cent range; no return arithmetic was performed.`],
          warnings: [],
        };
      }
      const farmOptionalMethodEligible = farmFacts.scheduleFLine9GrossIncomeCents
        <= scheduleSeOptionalMethodRules.grossFarmIncomeLimitCents
        || netFarmProfitsCents < scheduleSeOptionalMethodRules.netFarmProfitLimitCents;
      if (!farmOptionalMethodEligible) {
        return {
          status: 'unsupported',
          outputs: createEmptyOutputs(),
          blockers: [`Schedule SE farm optional method for ${election.recipient} is ineligible: ${input.taxYear} Schedule F line 9 must be $${formatWholeDollarAmount(scheduleSeOptionalMethodRules.grossFarmIncomeLimitCents)} or less, or adjusted farm net profits must be less than $${formatWholeDollarAmount(scheduleSeOptionalMethodRules.netFarmProfitLimitCents)}.`],
          warnings: [],
        };
      }
      if (election.method === 'farm') {
        scheduleSeOptionalMethodByRecipient.set(election.recipient, election);
        continue;
      }
    }
    if (election.scheduleCOnlyIncomeScopeVerified !== true) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE nonfarm optional method for ${election.recipient} requires verified complete Schedule C-only self-employment scope and recipient attribution, excluding farm, partnership, church employee, statutory employee, clergy, other Schedule SE income, and Schedule SE exemptions; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    if ((scheduleSeWageCoordinationByRecipient.get(election.recipient)?.churchEmployeeIncomeCents ?? 0) > 0) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE nonfarm optional method for ${election.recipient} cannot run with church-employee income; line 5a/5b coordination is outside the election's Schedule C-only scope.`,
        ],
        warnings: [],
      };
    }
    const priorYears = election.priorThreeTaxYearsEarnings;
    if (!Array.isArray(priorYears) || priorYears.length !== 3) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE nonfarm optional method for ${election.recipient} requires reviewed actual self-employment earnings for each of the prior three tax years; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    const malformedHistory = priorYears.some((priorYear, index) =>
      typeof priorYear !== 'object'
      || priorYear === null
      || priorYear.taxYear !== input.taxYear - 3 + index
      || !isSafeSignedCents(priorYear.actualNetEarningsCents)
      || priorYear.reconciliationVerified !== true,
    );
    if (malformedHistory) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE nonfarm optional-method history for ${election.recipient} must contain verified safe signed-cent amounts for tax years ${input.taxYear - 3} through ${input.taxYear - 1}; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    if (
      election.usageHistoryVerified !== true
      || !Number.isSafeInteger(election.priorNonfarmOptionalMethodYearsUsed)
      || (election.priorNonfarmOptionalMethodYearsUsed as number) < 0
      || (election.priorNonfarmOptionalMethodYearsUsed as number) > scheduleSeOptionalMethodRules.maxPriorYearsUsed
    ) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE nonfarm optional-method use history for ${election.recipient} must be verified and show zero through ${formatSmallInteger(scheduleSeOptionalMethodRules.maxPriorYearsUsed)} prior uses; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    const qualifyingPriorYears = priorYears.filter((priorYear) =>
      priorYear.actualNetEarningsCents >= scheduleSeOptionalMethodRules.priorYearEarningsThresholdCents,
    ).length;
    if (qualifyingPriorYears < 2) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [`Schedule SE nonfarm optional method for ${election.recipient} is not available because verified actual net earnings were at least $400 in fewer than two of the prior three tax years; no return arithmetic was performed.`],
        warnings: [],
      };
    }
    scheduleSeOptionalMethodByRecipient.set(election.recipient, election);
  }
  if (input.filingStatus !== 'married_jointly' && scheduleSeOptionalMethodByRecipient.has('spouse')) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: ['Spouse Schedule SE optional-method facts cannot be combined into a non-joint return; no return arithmetic was performed.'],
      warnings: [],
    };
  }
  const invalidReturnLevelMonetaryInput = findInvalidReturnLevelMonetaryInput(input);
  if (invalidReturnLevelMonetaryInput) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [`${invalidReturnLevelMonetaryInput} No Schedule C return arithmetic was performed.`],
      warnings: [],
    };
  }
  appendInvalidStandardDeductionBooleanFactBlockers(input, blockers);

  if (input.businesses.length === 0) {
    blockers.push('At least one business activity must be provided for Schedule C calculation.');
  }

  // Calculate each business
  const businessBreakdown: BusinessReconciliationOutputs[] = [];
  let totalGrossBusinessReceiptsCents = 0;
  let totalReturnsAndAllowancesCents = 0;
  let totalNetSalesReceiptsCents = 0;
  let totalCostOfGoodsSoldCents = 0;
  let totalGrossProfitCents = 0;
  let totalOtherBusinessIncomeCents = 0;
  let totalNetGrossIncomeCents = 0;
  let totalOrdinaryExpensesCents = 0;
  let totalVehicleDeductionCents = 0;
  let totalHomeOfficeDeductionCents = 0;
  let totalHomeOfficeCarryforwardCents = 0;
  let totalDepreciationDeductionCents = 0;
  let totalSection179DeductionCents = 0;
  let totalBonusDepreciationDeductionCents = 0;
  let totalDepreciationRecaptureGainCents = 0;
  let total1099WithholdingCents = 0;
  let totalAllowedBusinessExpensesCents = 0;
  let totalScheduleCProfitCents = 0;
  let totalScheduleCLossCents = 0;
  const scheduleCIncomeByRecipientCents: Record<ScheduleCRecipient, number> = {
    primary: 0,
    spouse: 0,
  };
  const scheduleCGrossIncomeByRecipientCents: Record<ScheduleCRecipient, number> = {
    primary: 0,
    spouse: 0,
  };

  for (const biz of input.businesses) {
    const res = calculateSingleBusiness(biz, params, blockers, warnings);
    const unsafeBusinessAmount = Object.entries(res).find(([key, value]) =>
      key !== 'businessId'
      && (
        !Number.isSafeInteger(value)
        || (key !== 'scheduleCNetProfitCents'
          && key !== 'grossProfitCents'
          && key !== 'netTaxableGrossReceiptsCents'
          && (value as number) < 0)
      ),
    );
    if (unsafeBusinessAmount) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [
          ...PHASE3_PRERELEASE_REASONS,
          ...blockers,
          `Business ${biz.businessId}: ${unsafeBusinessAmount[0]} exceeded the safe integer-cent range; no consolidated Schedule C return arithmetic was performed.`,
        ],
        warnings,
      };
    }
    businessBreakdown.push(res);

    totalGrossBusinessReceiptsCents += res.grossSalesReceiptsCents;
    totalReturnsAndAllowancesCents += (res.returnsAndAllowancesCents + res.chargebacksCents + res.nomineeDistributionsCents);
    totalNetSalesReceiptsCents += res.netSalesReceiptsCents;
    totalCostOfGoodsSoldCents += res.costOfGoodsSoldCents;
    totalGrossProfitCents += res.grossProfitCents;
    totalOtherBusinessIncomeCents += res.otherBusinessIncomeCents;
    totalNetGrossIncomeCents += res.netTaxableGrossReceiptsCents;
    totalOrdinaryExpensesCents += res.ordinaryExpensesCents;
    totalVehicleDeductionCents += res.vehicleExpenseDeductionCents;
    totalHomeOfficeDeductionCents += res.homeOfficeDeductionCents;
    totalHomeOfficeCarryforwardCents += res.homeOfficeCarryforwardCents;
    totalDepreciationDeductionCents += (res.depreciationDeductionCents + res.deMinimisSafeHarborDeductionCents);
    totalSection179DeductionCents += res.section179DeductionCents;
    totalBonusDepreciationDeductionCents += res.bonusDepreciationDeductionCents;
    totalDepreciationRecaptureGainCents += res.depreciationRecaptureGainCents;
    total1099WithholdingCents += res.federalIncomeTaxWithheldCents;
    totalAllowedBusinessExpensesCents += res.totalAllowedDeductionsCents;
    scheduleCIncomeByRecipientCents[biz.recipient as ScheduleCRecipient] += res.scheduleCNetProfitCents;
    scheduleCGrossIncomeByRecipientCents[biz.recipient as ScheduleCRecipient] += res.netTaxableGrossReceiptsCents;

    if (res.scheduleCNetProfitCents > 0) {
      totalScheduleCProfitCents += res.scheduleCNetProfitCents;
    } else {
      totalScheduleCLossCents += Math.abs(res.scheduleCNetProfitCents);
    }
  }

  const unsafeConsolidatedBusinessAmount = [
    ['gross receipts', totalGrossBusinessReceiptsCents],
    ['returns, chargebacks, and nominee distributions', totalReturnsAndAllowancesCents],
    ['net sales', totalNetSalesReceiptsCents],
    ['cost of goods sold', totalCostOfGoodsSoldCents],
    ['gross profit', totalGrossProfitCents],
    ['other business income', totalOtherBusinessIncomeCents],
    ['net gross income', totalNetGrossIncomeCents],
    ['ordinary expenses', totalOrdinaryExpensesCents],
    ['vehicle deductions', totalVehicleDeductionCents],
    ['home-office deductions', totalHomeOfficeDeductionCents],
    ['home-office carryforward', totalHomeOfficeCarryforwardCents],
    ['depreciation deductions', totalDepreciationDeductionCents],
    ['section 179 deductions', totalSection179DeductionCents],
    ['bonus depreciation deductions', totalBonusDepreciationDeductionCents],
    ['depreciation recapture', totalDepreciationRecaptureGainCents],
    ['1099 withholding', total1099WithholdingCents],
    ['allowed business expenses', totalAllowedBusinessExpensesCents],
    ['Schedule C profit', totalScheduleCProfitCents],
    ['Schedule C loss', totalScheduleCLossCents],
    ['primary Schedule C net profit or loss', scheduleCIncomeByRecipientCents.primary],
    ['spouse Schedule C net profit or loss', scheduleCIncomeByRecipientCents.spouse],
    ['primary Schedule C line 7 gross income', scheduleCGrossIncomeByRecipientCents.primary],
    ['spouse Schedule C line 7 gross income', scheduleCGrossIncomeByRecipientCents.spouse],
  ].find(([name, value]) => !Number.isSafeInteger(value)
    || (![
      'gross profit',
      'net gross income',
      'primary Schedule C net profit or loss',
      'spouse Schedule C net profit or loss',
      'primary Schedule C line 7 gross income',
      'spouse Schedule C line 7 gross income',
    ].includes(name as string) && (value as number) < 0));
  if (unsafeConsolidatedBusinessAmount) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [
        ...PHASE3_PRERELEASE_REASONS,
        ...blockers,
        `Consolidated ${unsafeConsolidatedBusinessAmount[0]} exceeded the safe integer-cent range; no Schedule SE or return arithmetic was performed.`,
      ],
      warnings,
    };
  }

  const netScheduleCIncomeCents = totalScheduleCProfitCents - totalScheduleCLossCents;

  const scheduleSeOptionalMethodAmountsByRecipient = new Map<ScheduleCRecipient, {
    readonly method: 'farm' | 'nonfarm' | 'both';
    readonly line15Cents: number;
    readonly line16Cents: number;
    readonly line17Cents: number;
    readonly line4bCents: number;
    readonly farmOptionalMethodFacts?: FederalScheduleSEFarmOptionalMethodFacts;
  }>();
  for (const [recipient, election] of scheduleSeOptionalMethodByRecipient) {
    const farmFacts = election.method === 'farm' || election.method === 'both'
      ? election.farmOptionalMethodFacts!
      : undefined;
    const line15Cents = farmFacts
      ? Math.min(
        scheduleSeOptionalMethodRules.maxEarningsCents,
        calculatePositiveRatioCents(farmFacts.scheduleFLine9GrossIncomeCents, 2, 3),
      )
      : 0;
    if (election.method === 'farm') {
      const line16Cents = scheduleSeOptionalMethodRules.maxEarningsCents - line15Cents;
      scheduleSeOptionalMethodAmountsByRecipient.set(recipient, {
        method: 'farm',
        line15Cents,
        line16Cents,
        line17Cents: 0,
        line4bCents: line15Cents,
        farmOptionalMethodFacts: farmFacts!,
      });
      blockers.push(`The ${input.taxYear} farm optional method for ${recipient} is calculated for Schedule SE lines 1a–1b skip, 4b, 4c, and 15–16 only; Schedule F/Form 1040 income, QBI, credit, self-employed health-insurance, and downstream worksheet effects are not integrated.`);
      continue;
    }
    const netNonfarmProfitsCents = scheduleCIncomeByRecipientCents[recipient];
    const grossNonfarmIncomeCents = scheduleCGrossIncomeByRecipientCents[recipient];
    if (grossNonfarmIncomeCents <= 0) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [
          ...PHASE3_PRERELEASE_REASONS,
          `Schedule SE nonfarm optional method for ${recipient} requires positive reconciled Schedule C line 7 gross nonfarm income; its zero or negative gross-income branch is not implemented.`,
        ],
        warnings,
      };
    }
    const belowProfitLimit = netNonfarmProfitsCents
      < scheduleSeOptionalMethodRules.netNonfarmProfitLimitCents;
    const belowGrossIncomeRatio = BigInt(netNonfarmProfitsCents)
      * BigInt(scheduleSeOptionalMethodRules.profitToGrossDenominator)
      < BigInt(grossNonfarmIncomeCents)
      * BigInt(scheduleSeOptionalMethodRules.profitToGrossNumerator);
    if (!belowProfitLimit || !belowGrossIncomeRatio) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [
          ...PHASE3_PRERELEASE_REASONS,
          `Schedule SE nonfarm optional method for ${recipient} is ineligible: ${input.taxYear} Schedule C net nonfarm profits must be less than $${formatWholeDollarAmount(scheduleSeOptionalMethodRules.netNonfarmProfitLimitCents)} and less than 72.189% of positive gross nonfarm income.`,
        ],
        warnings,
      };
    }
    const line16Cents = scheduleSeOptionalMethodRules.maxEarningsCents - line15Cents;
    const line17Cents = Math.min(line16Cents, calculatePositiveRatioCents(
      grossNonfarmIncomeCents,
      2,
      3,
    ));
    const actualNetNonfarmEarningsCents = netNonfarmProfitsCents > 0
      ? calculatePercent(netNonfarmProfitsCents, 9235, 10000)
      : netNonfarmProfitsCents;
    if (line17Cents < Math.max(0, actualNetNonfarmEarningsCents)) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [
          ...PHASE3_PRERELEASE_REASONS,
          `Schedule SE optional-method line 17 for ${recipient} would be less than actual net earnings from nonfarm self-employment; no return arithmetic was performed.`,
        ],
        warnings,
      };
    }
    scheduleSeOptionalMethodAmountsByRecipient.set(recipient, {
      method: election.method,
      line15Cents,
      line16Cents,
      line17Cents,
      line4bCents: line15Cents + line17Cents,
      ...(farmFacts ? { farmOptionalMethodFacts: farmFacts } : {}),
    });
    blockers.push(election.method === 'both'
      ? `The ${input.taxYear} combined farm/nonfarm optional method is calculated for Schedule SE lines 1a–1b skip, 2 skip, 4b–4c, and 15–17 only; Schedule F/Form 1040 income and downstream EITC, ACTC, child-care, self-employed health-insurance, and other worksheet effects are not integrated.`
      : `The ${input.taxYear} nonfarm optional method is calculated for Schedule SE lines 2, 4a–4c, and 16–17 only; its EITC, ACTC, child-care, self-employed health-insurance, and other downstream worksheet effects are not integrated.`);
    if (election.priorNonfarmOptionalMethodYearsUsed === scheduleSeOptionalMethodRules.maxPriorYearsUsed) {
      warnings.push(`Schedule SE nonfarm optional method for ${recipient} is its fifth permitted use; the reviewed use history must be preserved with the return record.`);
    }
  }

  // Schedule SE Calculation:
  // Net earnings from self-employment = net profit * 92.35% (IRC §1402(a))
  // If net earnings < $400 (40,000 cents), SE tax is $0.
  let selfEmploymentNetEarningsCents = 0;
  let selfEmploymentOasdiTaxCents = 0;
  let selfEmploymentMedicareTaxCents = 0;
  let totalSelfEmploymentTaxCents = 0;
  let deductibleHalfSelfEmploymentTaxCents = 0;

  // Account for W-2 Social Security wages already paid toward OASDI cap
  const totalW2SocialSecurityWagesCentsByRecipient: Record<ScheduleCRecipient, number> = {
    primary: 0,
    spouse: 0,
  };
  let totalW2FederalTaxableWagesCents = 0;
  let totalW2WithholdingCents = 0;
  let totalW2MedicareWagesCents = 0;
  let totalW2MedicareTaxWithheldCents = 0;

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
      if (!isSafeCents(w2.box3SocialSecurityWagesCents) || !isSafeCents(w2.box7SocialSecurityTipsCents)) {
        return {
          status: 'unsupported',
          outputs: createEmptyOutputs(),
          blockers: [
            ...PHASE3_PRERELEASE_REASONS,
            ...blockers,
            `W-2 record ${w2.id}: Schedule SE line 8a requires safe non-negative integer-cent values for both box 3 wages and box 7 Social Security tips; no return arithmetic was performed.`,
          ],
          warnings,
        };
      }
      if (!hasValidW2Amounts(w2)) {
        blockers.push(`W-2 record ${w2.id}: Boxes 1–7 must be safe non-negative integer-cent values; the record was excluded.`);
        continue;
      }

      const nextW2FederalTaxableWages = totalW2FederalTaxableWagesCents + w2.box1FederalTaxableWagesCents;
      const recipient = w2.recipient as ScheduleCRecipient;
      const recordSocialSecurityWagesCents = w2.box3SocialSecurityWagesCents + w2.box7SocialSecurityTipsCents;
      const nextW2SocialSecurityWages = totalW2SocialSecurityWagesCentsByRecipient[recipient] + recordSocialSecurityWagesCents;
      const nextW2Withholding = totalW2WithholdingCents + w2.box2FederalIncomeTaxWithheldCents;
      const nextW2MedicareWages = totalW2MedicareWagesCents + w2.box5MedicareWagesCents;
      const nextW2MedicareTaxWithheld = totalW2MedicareTaxWithheldCents + w2.box6MedicareTaxWithheldCents;
      if (
        !Number.isSafeInteger(nextW2FederalTaxableWages)
        || !Number.isSafeInteger(recordSocialSecurityWagesCents)
        || !Number.isSafeInteger(nextW2SocialSecurityWages)
        || !Number.isSafeInteger(nextW2Withholding)
        || !Number.isSafeInteger(nextW2MedicareWages)
        || !Number.isSafeInteger(nextW2MedicareTaxWithheld)
      ) {
        if (!Number.isSafeInteger(recordSocialSecurityWagesCents) || !Number.isSafeInteger(nextW2SocialSecurityWages)) {
          return {
            status: 'unsupported',
            outputs: createEmptyOutputs(),
            blockers: [
              ...PHASE3_PRERELEASE_REASONS,
              ...blockers,
              `W-2 record ${w2.id}: Schedule SE line 8a wage aggregation exceeded the safe integer-cent range; no return arithmetic was performed.`,
            ],
            warnings,
          };
        }
        blockers.push(`W-2 record ${w2.id}: aggregating the record would exceed the safe integer-cent range; the record was excluded.`);
        continue;
      }

      totalW2FederalTaxableWagesCents = nextW2FederalTaxableWages;
      totalW2SocialSecurityWagesCentsByRecipient[recipient] = nextW2SocialSecurityWages;
      totalW2WithholdingCents = nextW2Withholding;
      totalW2MedicareWagesCents = nextW2MedicareWages;
      totalW2MedicareTaxWithheldCents = nextW2MedicareTaxWithheld;
    }
  }

  const scheduleSeWageLinesByRecipient: Record<ScheduleCRecipient, {
    readonly railroadTier1CompensationCents: number;
    readonly scheduleSeLine8aCents: number;
    readonly form4137Line10SocialSecurityTipsCents: number;
    readonly form8919Line10SocialSecurityWagesCents: number;
    readonly scheduleSeLine8dCents: number;
  }> = {
    primary: {
      railroadTier1CompensationCents: 0,
      scheduleSeLine8aCents: 0,
      form4137Line10SocialSecurityTipsCents: 0,
      form8919Line10SocialSecurityWagesCents: 0,
      scheduleSeLine8dCents: 0,
    },
    spouse: {
      railroadTier1CompensationCents: 0,
      scheduleSeLine8aCents: 0,
      form4137Line10SocialSecurityTipsCents: 0,
      form8919Line10SocialSecurityWagesCents: 0,
      scheduleSeLine8dCents: 0,
    },
  };
  for (const recipient of requiredScheduleSeRecipients) {
    const coordination = scheduleSeWageCoordinationByRecipient.get(recipient)!;
    const scheduleSeLine8aCents = totalW2SocialSecurityWagesCentsByRecipient[recipient]
      + coordination.railroadTier1CompensationCents;
    const availableAfterLine8aCents = Math.max(0, params.socialSecurityWageBaseCents - scheduleSeLine8aCents);
    const form4137Line10SocialSecurityTipsCents = coordination.form4137Line10SocialSecurityTipsCents;
    if (!Number.isSafeInteger(scheduleSeLine8aCents)) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [
          ...PHASE3_PRERELEASE_REASONS,
          ...blockers,
          `Schedule SE line 8a wage aggregation for ${recipient} exceeded the safe integer-cent range; no return arithmetic was performed.`,
        ],
        warnings,
      };
    }
    if (form4137Line10SocialSecurityTipsCents > availableAfterLine8aCents) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [
          ...PHASE3_PRERELEASE_REASONS,
          ...blockers,
          `Form 4137 line 10 for ${recipient} exceeds the remaining Social Security wage base after Schedule SE line 8a; no return arithmetic was performed.`,
        ],
        warnings,
      };
    }
    const availableAfterLine8bCents = Math.max(
      0,
      params.socialSecurityWageBaseCents - scheduleSeLine8aCents - form4137Line10SocialSecurityTipsCents,
    );
    const form8919Line10SocialSecurityWagesCents = coordination.form8919Line10SocialSecurityWagesCents;
    if (form8919Line10SocialSecurityWagesCents > availableAfterLine8bCents) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [
          ...PHASE3_PRERELEASE_REASONS,
          ...blockers,
          `Form 8919 line 10 for ${recipient} exceeds the remaining Social Security wage base after Schedule SE line 8a and line 8b; no return arithmetic was performed.`,
        ],
        warnings,
      };
    }
    const scheduleSeLine8dCents = scheduleSeLine8aCents
      + form4137Line10SocialSecurityTipsCents
      + form8919Line10SocialSecurityWagesCents;
    if (!Number.isSafeInteger(scheduleSeLine8dCents)) {
      return {
        status: 'unsupported',
        outputs: createEmptyOutputs(),
        blockers: [
          ...PHASE3_PRERELEASE_REASONS,
          ...blockers,
          `Schedule SE line 8d wage aggregation for ${recipient} exceeded the safe integer-cent range; no return arithmetic was performed.`,
        ],
        warnings,
      };
    }
    scheduleSeWageLinesByRecipient[recipient] = {
      railroadTier1CompensationCents: coordination.railroadTier1CompensationCents,
      scheduleSeLine8aCents,
      form4137Line10SocialSecurityTipsCents,
      form8919Line10SocialSecurityWagesCents,
      scheduleSeLine8dCents,
    };
    if (coordination.form4137Filed || coordination.form8919Filed) {
      blockers.push('Form 4137 and Form 8919 amounts are consumed only for Schedule SE lines 8b–8c; their separate income, payroll-tax, and Form 8959 worksheet effects are not integrated in the Phase 3 return calculation.');
    }
    if (coordination.railroadTier1CompensationCents > 0) {
      blockers.push('RRTA Tier 1 compensation is consumed only for Schedule SE line 8a; Form 8959 RRTA Additional Medicare Tax and withholding reconciliation are not integrated in the Phase 3 return calculation.');
    }
  }

  const invalidScheduleSeLine4cRecipient = requiredScheduleSeRecipients.find((recipient) => {
    const optionalMethod = scheduleSeOptionalMethodAmountsByRecipient.get(recipient)?.method;
    const isUsingNonfarmOptionalMethod = optionalMethod === 'nonfarm' || optionalMethod === 'both';
    const line2Cents = isUsingNonfarmOptionalMethod ? 0 : scheduleCIncomeByRecipientCents[recipient];
    const line4aCents = line2Cents > 0 ? calculatePercent(line2Cents, 9235, 10000) : line2Cents;
    const line4bCents = scheduleSeOptionalMethodAmountsByRecipient.get(recipient)?.line4bCents ?? 0;
    return !Number.isSafeInteger(line4aCents + line4bCents);
  });
  if (invalidScheduleSeLine4cRecipient) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [
        ...PHASE3_PRERELEASE_REASONS,
        ...blockers,
        `Schedule SE line 4c for ${invalidScheduleSeLine4cRecipient} exceeded the safe integer-cent range; no return arithmetic was performed.`,
      ],
      warnings,
    };
  }
  const invalidScheduleSeLine6Recipient = requiredScheduleSeRecipients.find((recipient) => {
    const optionalMethod = scheduleSeOptionalMethodAmountsByRecipient.get(recipient)?.method;
    const isUsingNonfarmOptionalMethod = optionalMethod === 'nonfarm' || optionalMethod === 'both';
    const line2Cents = isUsingNonfarmOptionalMethod ? 0 : scheduleCIncomeByRecipientCents[recipient];
    const line4aCents = line2Cents > 0 ? calculatePercent(line2Cents, 9235, 10000) : line2Cents;
    const line4bCents = scheduleSeOptionalMethodAmountsByRecipient.get(recipient)?.line4bCents ?? 0;
    const line4cCandidateCents = line4aCents + line4bCents;
    const churchIncomeCents = scheduleSeWageCoordinationByRecipient.get(recipient)!.churchEmployeeIncomeCents;
    const line4cCents = churchIncomeCents > 0 && line4cCandidateCents < 40_000
      ? 0
      : line4cCandidateCents;
    const line5bCandidateCents = calculatePositiveRatioCents(
      churchIncomeCents,
      SCHEDULE_SE_CHURCH_EMPLOYEE_EARNINGS.netEarningsPercentNumerator,
      SCHEDULE_SE_CHURCH_EMPLOYEE_EARNINGS.netEarningsPercentDenominator,
    );
    const line5bCents = line5bCandidateCents >= SCHEDULE_SE_CHURCH_EMPLOYEE_EARNINGS.minimumLine5bCents
      ? line5bCandidateCents
      : 0;
    const line6Cents = (line4cCents >= 40_000 ? line4cCents : 0) + line5bCents;
    return !Number.isSafeInteger(line6Cents);
  });
  if (invalidScheduleSeLine6Recipient) {
    return {
      status: 'unsupported',
      outputs: createEmptyOutputs(),
      blockers: [
        ...PHASE3_PRERELEASE_REASONS,
        ...blockers,
        `Schedule SE line 6 for ${invalidScheduleSeLine6Recipient} exceeded the safe integer-cent range; no return arithmetic was performed.`,
      ],
      warnings,
    };
  }

  const selfEmploymentByRecipient: SelfEmploymentRecipientOutputs[] = requiredScheduleSeRecipients.map((recipient) => {
    const scheduleCProfitOrLossCents = scheduleCIncomeByRecipientCents[recipient];
    const optionalMethodAmounts = scheduleSeOptionalMethodAmountsByRecipient.get(recipient);
    const scheduleSeLine2Cents = optionalMethodAmounts?.method === 'nonfarm' || optionalMethodAmounts?.method === 'both'
      ? 0
      : scheduleCProfitOrLossCents;
    // Schedule SE is filed separately by each spouse on a joint return. A
    // spouse's W-2 Social Security wages cannot consume the other spouse's
    // Social Security wage base.
    const netEarningsCents = scheduleSeLine2Cents > 0
      ? calculatePercent(scheduleSeLine2Cents, 9235, 10000)
      : scheduleSeLine2Cents;
    const optionalMethodNetEarningsCents = optionalMethodAmounts?.line4bCents ?? 0;
    const churchEmployeeIncomeCents = scheduleSeWageCoordinationByRecipient.get(recipient)!.churchEmployeeIncomeCents;
    const scheduleSeLine4cCandidateCents = netEarningsCents + optionalMethodNetEarningsCents;
    const scheduleSeLine4cCents = churchEmployeeIncomeCents > 0 && scheduleSeLine4cCandidateCents < 40_000
      ? 0
      : scheduleSeLine4cCandidateCents;
    const calculatedChurchEmployeeNetEarningsCents = calculatePositiveRatioCents(
      churchEmployeeIncomeCents,
      SCHEDULE_SE_CHURCH_EMPLOYEE_EARNINGS.netEarningsPercentNumerator,
      SCHEDULE_SE_CHURCH_EMPLOYEE_EARNINGS.netEarningsPercentDenominator,
    );
    const churchEmployeeNetEarningsCents = calculatedChurchEmployeeNetEarningsCents
      >= SCHEDULE_SE_CHURCH_EMPLOYEE_EARNINGS.minimumLine5bCents
      ? calculatedChurchEmployeeNetEarningsCents
      : 0;
    const earningsFromLine4cAfterFilingGateCents = scheduleSeLine4cCents >= 40_000
      ? scheduleSeLine4cCents
      : 0;
    const netEarningsSubjectToSelfEmploymentTaxCents = earningsFromLine4cAfterFilingGateCents
      + churchEmployeeNetEarningsCents;
    if (churchEmployeeIncomeCents > 0) {
      blockers.push(`Church-employee line 5a for ${recipient} is a reviewed W-2 amount pass-through; church-exemption classification, source-form linkage, withholding, Form 8959, and downstream worksheet effects remain unreconciled.`);
    }
    const socialSecurityWagesCents = totalW2SocialSecurityWagesCentsByRecipient[recipient];
    const wageLines = scheduleSeWageLinesByRecipient[recipient];
    const remainingSocialSecurityWageBaseCents = Math.max(
      0,
      params.socialSecurityWageBaseCents - wageLines.scheduleSeLine8dCents,
    );
    let oasdiTaxCents = 0;
    let medicareTaxCents = 0;
    if (netEarningsSubjectToSelfEmploymentTaxCents > 0) {
      const oasdiSubjectEarningsCents = Math.min(netEarningsSubjectToSelfEmploymentTaxCents, remainingSocialSecurityWageBaseCents);
      oasdiTaxCents = calculatePercent(oasdiSubjectEarningsCents, 124, 1000);
      medicareTaxCents = calculatePercent(netEarningsSubjectToSelfEmploymentTaxCents, 29, 1000);
    }
    const recipientSelfEmploymentTaxCents = oasdiTaxCents + medicareTaxCents;
    const recipientDeductibleHalfSelfEmploymentTaxCents = calculatePercent(recipientSelfEmploymentTaxCents, 50, 100);

    // Schedule SE is recipient-specific: a spouse's negative line 4a cannot
    // reduce the other spouse's line 6 earnings used for SE tax or Form 8959.
    selfEmploymentNetEarningsCents += netEarningsSubjectToSelfEmploymentTaxCents;
    selfEmploymentOasdiTaxCents += oasdiTaxCents;
    selfEmploymentMedicareTaxCents += medicareTaxCents;
    totalSelfEmploymentTaxCents += recipientSelfEmploymentTaxCents;
    deductibleHalfSelfEmploymentTaxCents += recipientDeductibleHalfSelfEmploymentTaxCents;

    return {
      recipient,
      scheduleCProfitOrLossCents,
      scheduleSeLine2Cents,
      ...(optionalMethodAmounts?.method === 'farm' || optionalMethodAmounts?.method === 'both'
        ? { scheduleSeLine1aCents: 0, scheduleSeLine1bCents: 0 }
        : {}),
      socialSecurityWagesCents,
      railroadTier1CompensationCents: wageLines.railroadTier1CompensationCents,
      scheduleSeLine8aCents: wageLines.scheduleSeLine8aCents,
      form4137Line10SocialSecurityTipsCents: wageLines.form4137Line10SocialSecurityTipsCents,
      form8919Line10SocialSecurityWagesCents: wageLines.form8919Line10SocialSecurityWagesCents,
      scheduleSeLine8dCents: wageLines.scheduleSeLine8dCents,
      netEarningsCents,
      optionalMethodNetEarningsCents,
      scheduleSeLine4cCents,
      scheduleSeOptionalMethodLine15Cents: optionalMethodAmounts?.line15Cents ?? 0,
      scheduleSeOptionalMethodLine16Cents: optionalMethodAmounts?.line16Cents ?? 0,
      scheduleSeOptionalMethodLine17Cents: optionalMethodAmounts?.line17Cents ?? 0,
      ...(optionalMethodAmounts?.farmOptionalMethodFacts
        ? { farmOptionalMethodFacts: optionalMethodAmounts.farmOptionalMethodFacts }
        : {}),
      scheduleSeLine5aCents: churchEmployeeIncomeCents,
      scheduleSeLine5bCents: churchEmployeeNetEarningsCents,
      scheduleSeLine6Cents: netEarningsSubjectToSelfEmploymentTaxCents,
      netEarningsSubjectToSelfEmploymentTaxCents,
      remainingSocialSecurityWageBaseCents,
      oasdiTaxCents,
      medicareTaxCents,
      totalSelfEmploymentTaxCents: recipientSelfEmploymentTaxCents,
      deductibleHalfSelfEmploymentTaxCents: recipientDeductibleHalfSelfEmploymentTaxCents,
    };
  });

  // Retirement contributions (SEP IRA / Solo 401k)
  const sepIraCents = input.sepIraContributionCents ?? 0;
  const solo401kCents = input.solo401kEmployerContributionCents ?? 0;
  const totalRetirementDeductionCents = sepIraCents + solo401kCents;

  // Adjusted Gross Income (AGI)
  const otherOrdinaryIncome = input.otherOrdinaryIncomeCents ?? 0;
  const rentalIncome = input.rentalIncomeCents ?? 0;
  const capitalGains = (input.shortTermCapitalGainCents ?? 0) + (input.longTermCapitalGainCents ?? 0);
  const totalGrossIncome = totalW2FederalTaxableWagesCents + netScheduleCIncomeCents + otherOrdinaryIncome + rentalIncome + capitalGains;

  const totalAboveTheLineDeductions = deductibleHalfSelfEmploymentTaxCents + totalRetirementDeductionCents;
  const adjustedGrossIncomeCents = Math.max(0, totalGrossIncome - totalAboveTheLineDeductions);

  // Standard Deduction
  let standardOrItemizedDeductionCents = params.standardDeductionCents[input.filingStatus];
  const isUnmarriedOrHead = input.filingStatus === 'single' || input.filingStatus === 'head_of_household';
  const additionalUnit = isUnmarriedOrHead ? params.additionalStandardDeductionCents.unmarried : params.additionalStandardDeductionCents.married;
  const seniorOrBlindCount = (input.primaryAge65OrOlder === true ? 1 : 0) + (input.primaryIsBlind === true ? 1 : 0) +
    (input.filingStatus === 'married_jointly' && input.spouseAge65OrOlder === true ? 1 : 0) +
    (input.filingStatus === 'married_jointly' && input.spouseIsBlind === true ? 1 : 0);
  standardOrItemizedDeductionCents += seniorOrBlindCount * additionalUnit;

  const taxableIncomeBeforeQbiCents = Math.max(0, adjustedGrossIncomeCents - standardOrItemizedDeductionCents);

  // Form 8995 Qualified Business Income (QBI) Deduction
  // QBI is net Schedule C profit reduced by deductible SE tax, SEP IRA, etc.
  let qualifiedBusinessIncomeCents = 0;
  let qbiDeductionCents = 0;
  if (netScheduleCIncomeCents > 0) {
    qualifiedBusinessIncomeCents = Math.max(0, netScheduleCIncomeCents - deductibleHalfSelfEmploymentTaxCents - totalRetirementDeductionCents);
    const tentativeQbiDeduction = calculatePercent(qualifiedBusinessIncomeCents, 20, 100);
    // Capped at 20% of (taxable income before QBI - net capital gains)
    const preferredIncome = (input.longTermCapitalGainCents ?? 0) + (input.qualifiedDividendCents ?? 0);
    const taxableIncomeCap = calculatePercent(Math.max(0, taxableIncomeBeforeQbiCents - preferredIncome), 20, 100);
    qbiDeductionCents = Math.min(tentativeQbiDeduction, taxableIncomeCap);
  }

  const taxableIncomeCents = Math.max(0, taxableIncomeBeforeQbiCents - qbiDeductionCents);

  // Form 1040 line 16. Final 2024–2025 instructions require the Tax Table
  // below $100,000; positive 2026 taxable income remains unavailable until
  // final instructions replace the draft table.
  const hasPreferentialIncome = (input.longTermCapitalGainCents ?? 0) > 0
    || (input.qualifiedDividendCents ?? 0) > 0;
  if (hasPreferentialIncome) {
    blockers.push('Qualified dividends or net long-term capital gain require the Form 1040 Qualified Dividends and Capital Gain Tax Worksheet or Schedule D Tax Worksheet; Phase 3 does not reconcile those inputs, so line 16 and downstream return amounts are unavailable.');
  }
  const line16TaxCents = hasPreferentialIncome
    ? undefined
    : calculateFederalForm1040Line16TaxCents(taxableIncomeCents, input.filingStatus, input.taxYear);
  if (line16TaxCents === undefined && !hasPreferentialIncome) {
    blockers.push('The IRS has published only draft 2026 Form 1040 tax-table materials; final 2026 instructions are required before calculating line 16 for positive taxable income.');
  }
  const regularIncomeTaxBeforeCreditsCents = line16TaxCents ?? null;

  // Credit replays are diagnostic only. Form 8812 and the EIC worksheet need
  // facts this package does not model, so they must never lower return tax or
  // inflate payments/refund merely because a caller asserted eligibility.
  let prototypeChildTaxCreditCents = 0;
  let prototypeEarnedIncomeCreditCents = 0;

  if (regularIncomeTaxBeforeCreditsCents !== null && input.creditFacts?.ctcEligibilityVerified === true && input.creditFacts.qualifyingChildrenForCtc) {
    const rawCtc = input.creditFacts.qualifyingChildrenForCtc * params.childTaxCreditPerChildCents;
    prototypeChildTaxCreditCents = Math.min(rawCtc, regularIncomeTaxBeforeCreditsCents);
  }

  if (input.creditFacts?.eitcEligibilityVerified === true && input.creditFacts.qualifyingChildrenForEitc !== undefined) {
    // Diagnostic maximum only: income, investment-income, filing-status, and
    // qualifying-child worksheets are deliberately not inferred here.
    const maxEitcTable = { 0: 649_00, 1: 4328_00, 2: 7152_00, 3: 8046_00 };
    const eitcCap = maxEitcTable[input.creditFacts.qualifyingChildrenForEitc] ?? 0;
    prototypeEarnedIncomeCreditCents = Math.min(eitcCap, 8046_00);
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
      'Child Tax Credit and/or Earned Income Credit facts are present, but Phase 3 has no independently reconciled Schedule 8812 or EIC worksheet. Research-credit values are excluded from tax, payments, balance due, and refund; zero here means undetermined, not denied.',
    );
  }

  const federalIncomeTaxAfterCreditsCents = regularIncomeTaxBeforeCreditsCents === null
    ? null
    : Math.max(0, regularIncomeTaxBeforeCreditsCents - childTaxCreditCents);

  // Form 8959 Additional Medicare Tax (0.9% on combined W-2 + SE earnings above threshold)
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
    if (!isSafeCents(form8959Withholding.additionalMedicareTaxWithholdingCents)) {
      finalPaymentsExcludeUnreconciledAdditionalMedicareTaxWithholding = true;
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

  // Form 8960 Net Investment Income Tax (3.8% on lesser of NII or MAGI excess)
  let netInvestmentIncomeTaxCents = 0;
  const netInvestmentIncome = input.netInvestmentIncomeCents ?? 0;
  if (netInvestmentIncome > 0 && adjustedGrossIncomeCents > threshold) {
    const excessMagi = adjustedGrossIncomeCents - threshold;
    const subjectNiit = Math.min(netInvestmentIncome, excessMagi);
    netInvestmentIncomeTaxCents = calculatePercent(subjectNiit, 38, 1000);
  }

  // Total Return Tax = Federal Income Tax After Credits + Self-Employment Tax + Additional Medicare + NIIT
  const returnTaxCents = federalIncomeTaxAfterCreditsCents === null
    ? null
    : federalIncomeTaxAfterCreditsCents + totalSelfEmploymentTaxCents + additionalMedicareTaxCents + netInvestmentIncomeTaxCents;

  // Payments & Withholding
  // Form 1099 backup withholding is counted only from the same reconciled
  // records used above for gross receipts. This prevents a corrected form and
  // its replaced original from generating two payment credits and includes
  // Form 1099-MISC Box 4 alongside NEC and K withholding.

  const totalWithholdingCents = totalW2WithholdingCents
    + total1099WithholdingCents
    + reconciledAdditionalMedicareTaxWithholdingCents;
  const totalEstimatedPaymentsCents = input.estimatedTaxPaymentsCents ?? 0;
  const totalPaymentsCents = totalWithholdingCents + totalEstimatedPaymentsCents + earnedIncomeCreditCents;

  const balanceDueCents = returnTaxCents === null ? null : Math.max(0, returnTaxCents - totalPaymentsCents);
  const refundCents = returnTaxCents === null ? null : Math.max(0, totalPaymentsCents - returnTaxCents);

  const outputs: FederalScheduleCAccuracyOutputs = deepFreeze({
    totalGrossBusinessReceiptsCents,
    totalReturnsAndAllowancesCents,
    totalNetSalesReceiptsCents,
    totalCostOfGoodsSoldCents,
    totalGrossProfitCents,
    totalOtherBusinessIncomeCents,
    totalNetGrossIncomeCents,
    totalOrdinaryExpensesCents,
    totalVehicleDeductionCents,
    totalHomeOfficeDeductionCents,
    totalHomeOfficeCarryforwardCents,
    totalDepreciationDeductionCents,
    totalSection179DeductionCents,
    totalBonusDepreciationDeductionCents,
    totalDepreciationRecaptureGainCents,
    totalAllowedBusinessExpensesCents,
    totalScheduleCProfitCents,
    totalScheduleCLossCents,
    netScheduleCIncomeCents,
    selfEmploymentByRecipient,
    selfEmploymentNetEarningsCents,
    selfEmploymentOasdiTaxCents,
    selfEmploymentMedicareTaxCents,
    totalSelfEmploymentTaxCents,
    deductibleHalfSelfEmploymentTaxCents,
    qualifiedBusinessIncomeCents,
    qbiDeductionCents,
    totalW2FederalTaxableWagesCents,
    adjustedGrossIncomeCents,
    standardOrItemizedDeductionCents,
    taxableIncomeBeforeQbiCents,
    taxableIncomeCents,
    regularIncomeTaxBeforeCreditsCents,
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
    businessBreakdown,
  });

  const trace = createTrace(input, outputs, params, warnings);

  return {
    // This is deliberately unsupported, even where a prototype branch has
    // produced deterministic arithmetic.  The rule package is draft and its
    // expected values are self-generated rather than independent evidence.
    status: 'unsupported',
    outputs,
    blockers: [...PHASE3_PRERELEASE_REASONS, ...blockers],
    warnings,
    trace,
  };
}

/**
 * Separates deterministic replay from release evidence. No taxpayer result
 * from this module is supportable until the Phase 3 package has independent
 * fixtures, complete worksheet reconciliation, and required approvals.
 */
export function assessFederalScheduleCAccuracySupport(
  input: FederalScheduleCAccuracyInput,
): TaxCalculationSupportAssessment {
  const calculation = calculateFederalScheduleCAccuracy(input);
  return { band: 'unsupported', reasons: [...calculation.blockers] };
}

function optionalMoneyTrace(key: string, label: string, amountCents: number | null): readonly TaxTraceValue[] {
  return amountCents === null ? [] : [{ key, label, amountCents }];
}

function createTrace(
  input: FederalScheduleCAccuracyInput,
  outputs: FederalScheduleCAccuracyOutputs,
  params: AnnualParameters,
  warnings: readonly string[],
): TaxScenarioCalculation['trace'] {
  const evaluatedRules: readonly TaxTraceRuleEvaluation[] = FEDERAL_SCHEDULE_C_2025_RULES.map((def) => ({
    ruleId: def.id,
    ruleVersion: def.version,
    formulaId: def.implementation.formulaId,
    outcome: FEDERAL_SCHEDULE_C_ACCURACY_RELEASE_STATUS === 'blocked' ? 'blocked' as const : 'applied' as const,
    authorityIds: def.authorityIds,
  }));
  const hasOptionalMethodElection = (input.scheduleSeOptionalMethodElections?.length ?? 0) > 0;
  const optionalMethodYearRules = hasOptionalMethodElection
    ? getScheduleSEOptionalMethodYearRules(input.taxYear)
    : null;
  const optionalMethodAuthorityIds = optionalMethodYearRules
    ? [optionalMethodYearRules.formAuthorityId, optionalMethodYearRules.instructionsAuthorityId]
    : [];
  const traceEvaluatedRules = optionalMethodYearRules
    ? [...evaluatedRules, {
      ruleId: optionalMethodYearRules.ruleId,
      ruleVersion: optionalMethodYearRules.ruleVersion,
      formulaId: optionalMethodYearRules.formulaId,
      outcome: 'blocked' as const,
      authorityIds: optionalMethodAuthorityIds,
    }]
    : evaluatedRules;
  const baseRuleSetFingerprint = createTaxRuleSetFingerprint(FEDERAL_SCHEDULE_C_2025_RULES);
  const traceRuleSetFingerprint = optionalMethodYearRules
    ? createDeterministicFingerprint({
      baseRuleSetFingerprint,
      optionalMethodRuleId: optionalMethodYearRules.ruleId,
      optionalMethodRuleVersion: optionalMethodYearRules.ruleVersion,
      sourceState: optionalMethodYearRules.sourceState,
      formAuthoritySha256: optionalMethodYearRules.formAuthority.sha256,
      instructionsAuthoritySha256: optionalMethodYearRules.instructionsAuthority.sha256,
    })
    : baseRuleSetFingerprint;

  const intermediateValues: readonly TaxTraceValue[] = [
    { key: 'totalGrossBusinessReceipts', label: 'Schedule C Line 1 Gross Receipts', amountCents: outputs.totalGrossBusinessReceiptsCents },
    { key: 'totalReturnsAndAllowances', label: 'Schedule C Line 2 Returns & Allowances', amountCents: outputs.totalReturnsAndAllowancesCents },
    { key: 'totalNetSalesReceipts', label: 'Schedule C Line 3 Net Receipts', amountCents: outputs.totalNetSalesReceiptsCents },
    { key: 'totalCostOfGoodsSold', label: 'Schedule C Line 4 Cost of Goods Sold', amountCents: outputs.totalCostOfGoodsSoldCents },
    { key: 'totalGrossProfit', label: 'Schedule C Line 5 Gross Profit', amountCents: outputs.totalGrossProfitCents },
    { key: 'totalOtherBusinessIncome', label: 'Schedule C Line 6 Other Business Income', amountCents: outputs.totalOtherBusinessIncomeCents },
    { key: 'totalNetGrossIncome', label: 'Schedule C Line 7 Gross Income', amountCents: outputs.totalNetGrossIncomeCents },
    { key: 'totalAllowedBusinessExpenses', label: 'Schedule C Line 28 Total Expenses', amountCents: outputs.totalAllowedBusinessExpensesCents },
    { key: 'netScheduleCIncome', label: 'Schedule C Line 31 Net Profit or Loss', amountCents: outputs.netScheduleCIncomeCents },
    { key: 'selfEmploymentNetEarnings', label: 'Combined Schedule SE net earnings used for tax after recipient-level $400 gates', amountCents: outputs.selfEmploymentNetEarningsCents },
    ...outputs.selfEmploymentByRecipient.flatMap((recipientOutput) => {
      const prefix = `scheduleSe-${recipientOutput.recipient}`;
      const recipientName = recipientOutput.recipient === 'primary' ? 'Primary' : 'Spouse';
      return [
        { key: `${prefix}-line2`, label: `${recipientName} Schedule SE Line 2 Net Profit or Loss (zero when the nonfarm optional method skips line 2)`, amountCents: recipientOutput.scheduleSeLine2Cents },
        { key: `${prefix}-line4a`, label: `${recipientName} Schedule SE Line 4a Net Earnings`, amountCents: recipientOutput.netEarningsCents },
        { key: `${prefix}-line4b`, label: `${recipientName} Schedule SE Line 4b Optional-Method Earnings`, amountCents: recipientOutput.optionalMethodNetEarningsCents },
        { key: `${prefix}-line4c`, label: `${recipientName} Schedule SE Line 4c Combined Earnings (church-employee exception applied)`, amountCents: recipientOutput.scheduleSeLine4cCents },
        ...(recipientOutput.farmOptionalMethodFacts ? [
          { key: `${prefix}-line1a`, label: `${recipientName} Schedule SE Line 1a Skipped for the Farm Optional Method`, amountCents: recipientOutput.scheduleSeLine1aCents ?? 0 },
          { key: `${prefix}-line1b`, label: `${recipientName} Schedule SE Line 1b Skipped for the Farm Optional Method`, amountCents: recipientOutput.scheduleSeLine1bCents ?? 0 },
          { key: `${prefix}-farm-line9-gross-income`, label: `${recipientName} Schedule F Line 9 Gross Farm Income Used for Schedule SE Line 15`, amountCents: recipientOutput.farmOptionalMethodFacts.scheduleFLine9GrossIncomeCents },
          { key: `${prefix}-farm-line34-net-profit`, label: `${recipientName} Schedule F Line 34 Net Profit Used for Farm Optional-Method Eligibility`, amountCents: recipientOutput.farmOptionalMethodFacts.scheduleFLine34NetProfitCents },
          { key: `${prefix}-farm-line1b-crp-eligibility-adjustment`, label: `${recipientName} Schedule SE Line 1b CRP Amount Deducted for Farm Optional-Method Eligibility`, amountCents: recipientOutput.farmOptionalMethodFacts.scheduleSeLine1bConservationReservePaymentsCents },
        ] : []),
        { key: `${prefix}-line5a`, label: `${recipientName} Schedule SE Line 5a Church Employee Income from Form W-2`, amountCents: recipientOutput.scheduleSeLine5aCents },
        { key: `${prefix}-line5b`, label: `${recipientName} Schedule SE Line 5b Church Employee Net Earnings`, amountCents: recipientOutput.scheduleSeLine5bCents },
        { key: `${prefix}-line6`, label: `${recipientName} Schedule SE Line 6 Total Net Earnings`, amountCents: recipientOutput.scheduleSeLine6Cents },
        { key: `${prefix}-line6-taxable`, label: `${recipientName} Schedule SE Line 6 Earnings Used for Tax`, amountCents: recipientOutput.netEarningsSubjectToSelfEmploymentTaxCents },
        { key: `${prefix}-line15`, label: `${recipientName} Schedule SE Line 15 Farm Optional-Method Earnings`, amountCents: recipientOutput.scheduleSeOptionalMethodLine15Cents },
        { key: `${prefix}-line16`, label: `${recipientName} Schedule SE Line 16 Maximum Remaining for the Nonfarm Optional Method`, amountCents: recipientOutput.scheduleSeOptionalMethodLine16Cents },
        { key: `${prefix}-line17`, label: `${recipientName} Schedule SE Line 17 Nonfarm Optional-Method Earnings`, amountCents: recipientOutput.scheduleSeOptionalMethodLine17Cents },
        { key: `${prefix}-line8a-box3-and-box7`, label: `${recipientName} Schedule SE Line 8a W-2 Box 3 Wages Plus Box 7 Social Security Tips`, amountCents: recipientOutput.socialSecurityWagesCents },
        { key: `${prefix}-line8a-rrta-tier1`, label: `${recipientName} Schedule SE Line 8a Railroad Tier 1 Compensation`, amountCents: recipientOutput.railroadTier1CompensationCents },
        { key: `${prefix}-line8a`, label: `${recipientName} Schedule SE Line 8a Total W-2 Social Security Wages and RRTA Tier 1 Compensation`, amountCents: recipientOutput.scheduleSeLine8aCents },
        { key: `${prefix}-line8b`, label: `${recipientName} Schedule SE Line 8b Form 4137 Line 10 Social Security Tips`, amountCents: recipientOutput.form4137Line10SocialSecurityTipsCents },
        { key: `${prefix}-line8c`, label: `${recipientName} Schedule SE Line 8c Form 8919 Line 10 Social Security Wages`, amountCents: recipientOutput.form8919Line10SocialSecurityWagesCents },
        { key: `${prefix}-line8d`, label: `${recipientName} Schedule SE Line 8d Total Lines 8a Through 8c`, amountCents: recipientOutput.scheduleSeLine8dCents },
        { key: `${prefix}-line9`, label: `${recipientName} Schedule SE Line 9 Remaining Social Security Wage Base`, amountCents: recipientOutput.remainingSocialSecurityWageBaseCents },
        { key: `${prefix}-line10`, label: `${recipientName} Schedule SE Line 10 OASDI Tax`, amountCents: recipientOutput.oasdiTaxCents },
        { key: `${prefix}-line11`, label: `${recipientName} Schedule SE Line 11 Medicare Tax`, amountCents: recipientOutput.medicareTaxCents },
        { key: `${prefix}-line12`, label: `${recipientName} Schedule SE Line 12 Total Self-Employment Tax`, amountCents: recipientOutput.totalSelfEmploymentTaxCents },
        { key: `${prefix}-line13`, label: `${recipientName} Schedule SE Line 13 Deductible Half`, amountCents: recipientOutput.deductibleHalfSelfEmploymentTaxCents },
      ];
    }),
    { key: 'totalSelfEmploymentTax', label: 'Schedule SE Line 12 Total SE Tax', amountCents: outputs.totalSelfEmploymentTaxCents },
    { key: 'deductibleHalfSelfEmploymentTax', label: 'Schedule 1 Line 15 Deductible Part of SE Tax', amountCents: outputs.deductibleHalfSelfEmploymentTaxCents },
    { key: 'qbiDeduction', label: 'Form 8995 QBI Deduction', amountCents: outputs.qbiDeductionCents },
    { key: 'adjustedGrossIncome', label: 'Form 1040 Line 11 AGI', amountCents: outputs.adjustedGrossIncomeCents },
    { key: 'taxableIncome', label: 'Form 1040 Line 15 Taxable Income', amountCents: outputs.taxableIncomeCents },
    ...optionalMoneyTrace('form1040Line16Tax', 'Form 1040 Line 16 Income Tax', outputs.regularIncomeTaxBeforeCreditsCents),
    ...optionalMoneyTrace('excludedUnreconciledCtc', 'Excluded Unreconciled CTC Research Amount', outputs.excludedUnreconciledChildTaxCreditCents),
    { key: 'excludedUnreconciledEitc', label: 'Excluded Unreconciled EITC Research Amount', amountCents: outputs.excludedUnreconciledEarnedIncomeCreditCents },
    { key: 'finalLiabilityIncomplete', label: 'Final Liability Excludes Unreconciled Credits', displayValue: outputs.finalLiabilityExcludesUnreconciledCredits },
    { key: 'reconciledAdditionalMedicareWithholding', label: 'Form 8959 Line 24 Reconciled Additional Medicare Withholding', amountCents: outputs.reconciledAdditionalMedicareTaxWithholdingCents },
    { key: 'excludedAdditionalMedicareWithholding', label: 'Excluded Unreconciled Form 8959 Withholding', amountCents: outputs.excludedUnreconciledAdditionalMedicareTaxWithholdingCents },
    { key: 'finalPaymentsIncomplete', label: 'Final Payments Exclude Unreconciled Form 8959 Withholding', displayValue: outputs.finalPaymentsExcludeUnreconciledAdditionalMedicareTaxWithholding },
    ...optionalMoneyTrace('returnTax', 'Form 1040 Total Tax Liability', outputs.returnTaxCents),
    { key: 'totalPayments', label: 'Form 1040 Line 33 Total Payments', amountCents: outputs.totalPaymentsCents },
    ...optionalMoneyTrace('balanceDue', 'Form 1040 Line 37 Amount You Owe', outputs.balanceDueCents),
    ...optionalMoneyTrace('refund', 'Form 1040 Line 34 Overpayment / Refund', outputs.refundCents),
  ];

  return {
    schemaVersion: '1.0',
    engineId: FEDERAL_SCHEDULE_C_ACCURACY_ENGINE_ID,
    engineVersion: FEDERAL_SCHEDULE_C_ACCURACY_ENGINE_VERSION,
    taxYear: input.taxYear,
    jurisdiction: FEDERAL_JURISDICTION,
    inputFingerprint: createDeterministicFingerprint(input),
    ruleSetFingerprint: traceRuleSetFingerprint,
    precisionPolicy: 'prototype integer-cent arithmetic; exact-year form currency instructions are retained separately, but the complete return remains unreconciled and uncertified',
    evaluatedRules: traceEvaluatedRules,
    intermediateValues,
    authorityIds: [...new Set([...FEDERAL_SCHEDULE_C_2025_AUTHORITIES.map((a) => a.id), ...optionalMethodAuthorityIds])],
    warnings,
  };
}

function createEmptyOutputs(): FederalScheduleCAccuracyOutputs {
  return deepFreeze({
    totalGrossBusinessReceiptsCents: 0,
    totalReturnsAndAllowancesCents: 0,
    totalNetSalesReceiptsCents: 0,
    totalCostOfGoodsSoldCents: 0,
    totalGrossProfitCents: 0,
    totalOtherBusinessIncomeCents: 0,
    totalNetGrossIncomeCents: 0,
    totalOrdinaryExpensesCents: 0,
    totalVehicleDeductionCents: 0,
    totalHomeOfficeDeductionCents: 0,
    totalHomeOfficeCarryforwardCents: 0,
    totalDepreciationDeductionCents: 0,
    totalSection179DeductionCents: 0,
    totalBonusDepreciationDeductionCents: 0,
    totalDepreciationRecaptureGainCents: 0,
    totalAllowedBusinessExpensesCents: 0,
    totalScheduleCProfitCents: 0,
    totalScheduleCLossCents: 0,
    netScheduleCIncomeCents: 0,
    selfEmploymentByRecipient: [],
    selfEmploymentNetEarningsCents: 0,
    selfEmploymentOasdiTaxCents: 0,
    selfEmploymentMedicareTaxCents: 0,
    totalSelfEmploymentTaxCents: 0,
    deductibleHalfSelfEmploymentTaxCents: 0,
    qualifiedBusinessIncomeCents: 0,
    qbiDeductionCents: 0,
    totalW2FederalTaxableWagesCents: 0,
    adjustedGrossIncomeCents: 0,
    standardOrItemizedDeductionCents: 0,
    taxableIncomeBeforeQbiCents: 0,
    taxableIncomeCents: 0,
    regularIncomeTaxBeforeCreditsCents: 0,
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
    businessBreakdown: [],
  });
}

export const federalScheduleCAccuracyScenarioEngine: TaxScenarioEngine = {
  id: FEDERAL_SCHEDULE_C_ACCURACY_ENGINE_ID,
  calculate(scenario: TaxScenario): TaxScenarioCalculation {
    const input = scenario.input as FederalScheduleCAccuracyInput;
    const calc = calculateFederalScheduleCAccuracy(input);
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
        netScheduleCIncomeCents: calc.outputs.netScheduleCIncomeCents,
        totalSelfEmploymentTaxCents: calc.outputs.totalSelfEmploymentTaxCents,
        qbiDeductionCents: calc.outputs.qbiDeductionCents,
        adjustedGrossIncomeCents: calc.outputs.adjustedGrossIncomeCents,
      },
      intermediates: {
        totalGrossBusinessReceiptsCents: calc.outputs.totalGrossBusinessReceiptsCents,
        totalAllowedBusinessExpensesCents: calc.outputs.totalAllowedBusinessExpensesCents,
        selfEmploymentNetEarningsCents: calc.outputs.selfEmploymentNetEarningsCents,
        deductibleHalfSelfEmploymentTaxCents: calc.outputs.deductibleHalfSelfEmploymentTaxCents,
        taxableIncomeCents: calc.outputs.taxableIncomeCents,
      },
      trace: calc.trace,
      warnings: calc.warnings,
      unsupportedReasons: calc.blockers,
    };
  },
};
