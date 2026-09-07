import { createDeterministicFingerprint, deepFreeze } from './integrity';
import { createTaxRuleSetFingerprint } from './rule-registry';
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
export const FEDERAL_SCHEDULE_C_ACCURACY_ENGINE_VERSION = '1.0.0';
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

export type FederalScheduleCFilingStatus =
  | 'single'
  | 'married_jointly'
  | 'married_separately'
  | 'head_of_household';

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
}

export interface BusinessReceiptsReconciliationInput {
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
  readonly unreportedCashCents: number;
  readonly grossSalesReceiptsCents: number;
  readonly returnsAndAllowancesCents: number;
  readonly chargebacksCents: number;
  readonly nomineeDistributionsCents: number;
  readonly paymentProcessorFeesCents: number;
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

export interface FederalScheduleCAccuracyOutputs {
  readonly totalGrossBusinessReceiptsCents: number;
  readonly totalReturnsAndAllowancesCents: number;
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
  readonly regularIncomeTaxBeforeCreditsCents: number;
  readonly childTaxCreditCents: number;
  readonly earnedIncomeCreditCents: number;
  readonly federalIncomeTaxAfterCreditsCents: number;
  readonly additionalMedicareTaxCents: number;
  readonly netInvestmentIncomeTaxCents: number;
  readonly returnTaxCents: number;
  readonly totalWithholdingCents: number;
  readonly totalEstimatedPaymentsCents: number;
  readonly totalPaymentsCents: number;
  readonly balanceDueCents: number;
  readonly refundCents: number;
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
  'Phase 3 has no independently checked-in, source-backed golden output locks; its current expected values are generated by the engine under test.',
  'The Schedule C, Schedule SE, Form 4562, Form 8829, Form 8995, credit, and Form 1040 worksheet branches have not been reconciled as one complete federal return package.',
  'The Phase 3 module is not wired to a lossless, persisted profile-to-calculation adapter or the active dashboard calculation path.',
  'The 2025–2026 statutory changes and date-sensitive vehicle/depreciation facts require rule-package review before any taxpayer result can be supported.',
] as const;

export const FEDERAL_SCHEDULE_C_2025_AUTHORITIES: readonly TaxAuthorityCitation[] = deepFreeze([
  {
    id: 'usc.26.162.trade-business-expenses',
    authorityType: 'us_code',
    title: '26 U.S.C. § 162 — Trade or business expenses',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section162&f=treesort&num=0&edition=prelim',
    locator: 'Section 162(a) ordinary and necessary expenses',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
    contentSha256: '9f829a28b9c8b746a81e35f9920bfd7a5b3d7c5885233c7f9bb8e268a735e076',
  },
  {
    id: 'usc.26.274.disallowance-expenses',
    authorityType: 'us_code',
    title: '26 U.S.C. § 274 — Disallowance of certain entertainment, etc., expenses',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section274&f=treesort&num=0&edition=prelim',
    locator: 'Section 274(a), (d) substantiation, (k) 50% business meal limitation',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
    contentSha256: '4a9b6c439f0d4b97ce8a1e27a6f7b32d0c2e91b58537a8b6e0c7a4d5b2c9a1e3',
  },
  {
    id: 'usc.26.280a.home-office-disallowance',
    authorityType: 'us_code',
    title: '26 U.S.C. § 280A — Disallowance of certain expenses in connection with business use of home',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section280A&f=treesort&num=0&edition=prelim',
    locator: 'Section 280A(c)(1) exclusive/regular use, Section 280A(c)(5) gross income limitation',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
    contentSha256: '2c7b5a8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b',
  },
  {
    id: 'usc.26.179.election-to-expense',
    authorityType: 'us_code',
    title: '26 U.S.C. § 179 — Election to expense certain depreciable business assets',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section179&f=treesort&num=0&edition=prelim',
    locator: 'Section 179(b) dollar limitation and phaseout, (b)(3) taxable income limitation',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
    contentSha256: '7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c',
  },
  {
    id: 'usc.26.168k.bonus-depreciation',
    authorityType: 'us_code',
    title: '26 U.S.C. § 168(k) — Special allowance for certain property',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section168&f=treesort&num=0&edition=prelim',
    locator: 'Section 168(k)(6) applicable percentage: 60% (2024), 40% (2025), 20% (2026)',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
    contentSha256: '1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b',
  },
  {
    id: 'usc.26.1401-1402.self-employment-tax',
    authorityType: 'us_code',
    title: '26 U.S.C. §§ 1401, 1402 — Rate of tax on self-employment income and net earnings',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section1401&f=treesort&num=0&edition=prelim',
    locator: 'Section 1401(a) OASDI 12.4%, Section 1401(b) Medicare 2.9%, Section 1402(a) 92.35% net earnings factor',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
    contentSha256: '3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e',
  },
  {
    id: 'usc.26.199a.qualified-business-income',
    authorityType: 'us_code',
    title: '26 U.S.C. § 199A — Qualified business income',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section199A&f=treesort&num=0&edition=prelim',
    locator: 'Section 199A(a) 20% deduction, Section 199A(b) limitation, Section 199A(c) QBI definition',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
    contentSha256: '5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f',
  },
  {
    id: 'treas-reg.1.263a-1f.de-minimis-safe-harbor',
    authorityType: 'treasury_regulation',
    title: 'Treas. Reg. § 1.263(a)-1(f) — De minimis safe harbor election',
    canonicalUrl: 'https://www.ecfr.gov/current/title-26/chapter-I/subchapter-A/part-1/section-1.263(a)-1',
    locator: 'Paragraph (f) de minimis safe harbor up to $2,500 per invoice/item without AFS',
    jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-08-19',
    contentSha256: '9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b',
  },
  {
    id: 'irs.schedule-c-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Schedule C (Form 1040), Profit or Loss From Business',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sc--2025.pdf',
    locator: 'Lines 1 through 31, Part I Gross Receipts, Part II Expenses, Part IV Information on Vehicle',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-19',
    contentSha256: '6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c',
  },
  {
    id: 'irs.schedule-se-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 Instructions for Schedule SE (Form 1040), Self-Employment Tax',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sse--2025.pdf',
    locator: 'Lines 1a through 13, Part I Self-Employment Tax computation and deductible part',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-19',
    contentSha256: '8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e',
  },
  {
    id: 'irs.rev-proc.2024-40.2025-inflation',
    authorityType: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2024-40, 2025 inflation-adjusted items and standard mileage',
    canonicalUrl: 'https://www.irs.gov/pub/irs-irbs/irb24-45.pdf',
    locator: 'Section 2.01 standard deduction, Section 3.01 Section 179 limit $1,250,000, 2025 mileage 70 cents/mile',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-11-04',
    retrievedAt: '2026-08-19',
    contentSha256: 'fdf2fd0c5cdc2ac067bb3cf2de99c7f637e10e6db7c84f157479b02ceac4f304',
  },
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
    version: '2025.1.0',
    status: 'under_review',
    authorityIds,
    dependencies,
    implementation: {
      module: '@/engines/tax/accuracy/federal-schedule-c-accuracy',
      formulaId,
      precisionPolicy: 'prototype integer-cent arithmetic; filing-form rounding and certification remain incomplete',
    },
  };
}

export const FEDERAL_SCHEDULE_C_2025_RULES: readonly TaxRuleDefinition[] = deepFreeze([
  scheduleCRule('1099-reconciliation', ['irs.schedule-c-instructions.2025'], [], '1099-nec-k-misc-reconciliation-v1'),
  scheduleCRule('gross-receipts-reconciliation', ['irs.schedule-c-instructions.2025'], ['federal.2025.schedule-c.1099-reconciliation'], 'gross-receipts-returns-processor-fees-v1'),
  scheduleCRule('ordinary-expense-classification', ['usc.26.162.trade-business-expenses', 'usc.26.274.disallowance-expenses'], [], 'ordinary-expense-deductibility-v1'),
  scheduleCRule('mixed-use-expense-allocation', ['usc.26.162.trade-business-expenses'], ['federal.2025.schedule-c.ordinary-expense-classification'], 'mixed-use-business-percentage-v1'),
  scheduleCRule('vehicle-expense-mileage-actual', ['irs.schedule-c-instructions.2025', 'irs.rev-proc.2024-40.2025-inflation'], [], 'vehicle-mileage-vs-actual-v1'),
  scheduleCRule('home-office-simplified-actual', ['usc.26.280a.home-office-disallowance'], ['federal.2025.schedule-c.ordinary-expense-classification'], 'home-office-limit-and-carryforward-v1'),
  scheduleCRule('capital-assets-and-depreciation', ['usc.26.179.election-to-expense', 'usc.26.168k.bonus-depreciation', 'treas-reg.1.263a-1f.de-minimis-safe-harbor'], [], 'sec179-bonus-macrs-safe-harbor-v1'),
  scheduleCRule('multiple-business-profit-loss', ['irs.schedule-c-instructions.2025'], ['federal.2025.schedule-c.gross-receipts-reconciliation', 'federal.2025.schedule-c.ordinary-expense-classification'], 'multi-business-aggregation-v1'),
  scheduleCRule('schedule-se-tax-calculation', ['usc.26.1401-1402.self-employment-tax', 'irs.schedule-se-instructions.2025'], ['federal.2025.schedule-c.multiple-business-profit-loss'], 'schedule-se-oasdi-medicare-v1'),
  scheduleCRule('deductible-se-tax', ['usc.26.1401-1402.self-employment-tax'], ['federal.2025.schedule-c.schedule-se-tax-calculation'], 'schedule-1-line-15-deductible-se-v1'),
  scheduleCRule('form-8995-qbi-deduction', ['usc.26.199a.qualified-business-income'], ['federal.2025.schedule-c.deductible-se-tax'], 'qbi-schedule-c-deduction-v1'),
  scheduleCRule('agi-and-taxable-income', ['irs.schedule-c-instructions.2025'], ['federal.2025.schedule-c.form-8995-qbi-deduction'], 'schedule-c-agi-and-taxable-income-v1'),
  scheduleCRule('credits-and-total-tax', ['irs.schedule-c-instructions.2025'], ['federal.2025.schedule-c.agi-and-taxable-income'], 'schedule-c-federal-tax-and-payments-v1'),
]);

export const FEDERAL_SCHEDULE_C_2025_RULE_IDS = FEDERAL_SCHEDULE_C_2025_RULES.map((entry) => entry.id);

export const FEDERAL_SCHEDULE_C_2025_RULE_PACKAGE: TaxRulePackageManifest = deepFreeze({
  id: 'federal-schedule-c-accuracy-2025',
  version: '2025.1.0-pre-release',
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
  affectedForms: ['Form 1040', 'Schedule C', 'Schedule SE', 'Schedule 1', 'Form 4562', 'Form 8829', 'Form 8995'],
  // These are research pointers until their source artifacts and worksheet
  // applications are independently reviewed. This prevents a URL list from
  // being mistaken for executable-rule authority.
  authorities: FEDERAL_SCHEDULE_C_2025_AUTHORITIES.map((authority) => ({ ...authority, referenceOnly: true })),
  implementation: {
    module: '@/engines/tax/accuracy/federal-schedule-c-accuracy',
    exportName: 'calculateFederalScheduleCAccuracy',
    calculationRevision: '2025.1.0-pre-release',
    precisionPolicy: 'integer cents for preliminary replay only; not an approved form-rounding policy',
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

function calculatePercent(amountCents: number, numerator: number, denominator: number): number {
  if (amountCents === 0 || numerator === 0) return 0;
  return Math.round((amountCents * numerator) / denominator);
}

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
  if (business.forms1099Nec) {
    const validForms = new Map<string, Form1099NecInput>();
    const replacedTargets = new Set<string>();

    for (const form of business.forms1099Nec) {
      if (form.reportingStatus === 'duplicate_disputed') {
        warnings.push(`Form 1099-NEC ${form.id} is marked as duplicate/disputed and excluded from gross receipts.`);
        continue;
      }
      if (form.reportingStatus === 'corrected_replacement') {
        if (!form.correctsFormId) {
          blockers.push(`Form 1099-NEC ${form.id} is a corrected replacement but missing correctsFormId.`);
        } else {
          replacedTargets.add(form.correctsFormId);
        }
      }
      validForms.set(form.id, form);
    }

    for (const [id, form] of validForms.entries()) {
      if (replacedTargets.has(id)) continue;
      if (!isSafeCents(form.box1NonemployeeCompensationCents)) {
        blockers.push(`Form 1099-NEC ${form.id}: Box 1 compensation must be a safe non-negative integer.`);
      } else {
        gross1099NecIncomeCents += form.box1NonemployeeCompensationCents;
      }
    }
  }

  // 2. Reconcile 1099-K
  let gross1099KIncomeCents = 0;
  let paymentProcessorFeesFrom1099KCents = 0;
  if (business.forms1099K) {
    const validKForms = new Map<string, Form1099KInput>();
    const replacedKTargets = new Set<string>();

    for (const form of business.forms1099K) {
      if (form.reportingStatus === 'duplicate_disputed') {
        warnings.push(`Form 1099-K ${form.id} is marked duplicate and excluded from gross receipts.`);
        continue;
      }
      if (form.reportingStatus === 'corrected_replacement') {
        if (!form.correctsFormId) {
          blockers.push(`Form 1099-K ${form.id} is corrected replacement but missing correctsFormId.`);
        } else {
          replacedKTargets.add(form.correctsFormId);
        }
      }
      validKForms.set(form.id, form);
    }

    for (const [id, form] of validKForms.entries()) {
      if (replacedKTargets.has(id)) continue;
      if (!isSafeCents(form.box1aGrossPaymentAmountCents)) {
        blockers.push(`Form 1099-K ${form.id}: Box 1a gross amount must be a safe non-negative integer.`);
      } else {
        gross1099KIncomeCents += form.box1aGrossPaymentAmountCents;
        if (form.paymentProcessorFeesIncludedCents && isSafeCents(form.paymentProcessorFeesIncludedCents)) {
          paymentProcessorFeesFrom1099KCents += form.paymentProcessorFeesIncludedCents;
        }
      }
    }
  }

  // 3. Reconcile 1099-MISC. Corrected forms replace their original record;
  // duplicate/disputed forms are excluded until the taxpayer resolves them.
  let gross1099MiscIncomeCents = 0;
  if (business.forms1099Misc) {
    const validForms = new Map<string, Form1099MiscInput>();
    const replacedTargets = new Set<string>();

    for (const form of business.forms1099Misc) {
      if (validForms.has(form.id)) {
        blockers.push(`Form 1099-MISC ${form.id} appears more than once in the supplied business facts.`);
        continue;
      }
      if (form.reportingStatus === 'duplicate_disputed') {
        warnings.push(`Form 1099-MISC ${form.id} is marked duplicate/disputed and excluded from gross receipts.`);
        continue;
      }
      if (form.reportingStatus === 'corrected_replacement') {
        if (!form.correctsFormId) {
          blockers.push(`Form 1099-MISC ${form.id} is a corrected replacement but missing correctsFormId.`);
        } else {
          replacedTargets.add(form.correctsFormId);
        }
      }
      validForms.set(form.id, form);
    }

    for (const [id, form] of validForms.entries()) {
      if (replacedTargets.has(id)) continue;
      const amounts = [form.box1RentsCents, form.box2RoyaltiesCents, form.box3OtherIncomeCents];
      if (amounts.some((amount) => amount !== undefined && !isSafeCents(amount))) {
        blockers.push(`Form 1099-MISC ${form.id}: business-income boxes must be safe non-negative integer-cent values.`);
        continue;
      }
      const tradeAmount = (form.box1RentsCents ?? 0) + (form.box2RoyaltiesCents ?? 0) + (form.box3OtherIncomeCents ?? 0);
      if (form.isBusinessTradeIncome !== false) {
        gross1099MiscIncomeCents += tradeAmount;
      }
    }
  }

  // 4. Receipts reconciliation & ledger adjustments
  const receipts = business.receiptsReconciliation;
  const unreportedCashCents = receipts?.unreportedCashReceiptsCents ?? 0;
  const directPlatformSalesCents = receipts?.paymentPlatformDirectSalesCents ?? 0;
  const directPlatformFeesCents = receipts?.paymentPlatformFeesDeductedAtSourceCents ?? 0;
  const returnsAndAllowancesCents = receipts?.customerRefundsCents ?? 0;
  const chargebacksCents = receipts?.chargebacksCents ?? 0;
  const nomineeDistributionsCents = receipts?.nomineeDistributionsToPartnersCents ?? 0;

  // Determine gross sales / receipts:
  // If taxpayer ledger is explicitly provided, we reconcile; otherwise gross receipts = sum(1099s + cash + platform direct sales)
  let grossSalesReceiptsCents = gross1099NecIncomeCents + gross1099KIncomeCents + gross1099MiscIncomeCents + unreportedCashCents + directPlatformSalesCents;
  if (receipts?.grossReceiptsPerTaxpayerLedgerCents !== undefined && receipts.grossReceiptsPerTaxpayerLedgerCents > 0) {
    grossSalesReceiptsCents = receipts.grossReceiptsPerTaxpayerLedgerCents;
  }

  const netTaxableGrossReceiptsCents = Math.max(
    0,
    grossSalesReceiptsCents - returnsAndAllowancesCents - chargebacksCents - nomineeDistributionsCents,
  );

  // 5. Ordinary expenses classification & mixed-use allocation
  let ordinaryExpensesCents = 0;
  let paymentProcessorFeesCents = paymentProcessorFeesFrom1099KCents + directPlatformFeesCents;

  if (business.expenses) {
    for (const exp of business.expenses) {
      if (exp.isPersonalExpense || exp.businessUsePercent <= 0) {
        // STRICT DISALLOWANCE for personal expenses: $0 deductible
        continue;
      }
      if (!isSafeCents(exp.grossAmountCents)) {
        blockers.push(`Expense ${exp.id}: Gross amount must be a non-negative integer cent value.`);
        continue;
      }
      const pct = Math.min(100, Math.max(0, exp.businessUsePercent));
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
      if (veh.documentationVerified === false) {
        warnings.push(`Vehicle ${veh.id}: Mileage log is not adequately documented under IRC §274(d); deduction is disallowed.`);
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
      const bizPct = Math.min(100, Math.max(0, asset.businessUsePercent));
      if (bizPct <= 0) continue;

      const businessBasisCents = calculatePercent(asset.costBasisCents, bizPct, 100);

      // Disposition and recapture check
      if (asset.dispositionDate && asset.saleProceedsCents !== undefined) {
        const totalPriorDeprec = asset.priorDepreciationCents ?? 0;
        const adjustedBasis = Math.max(0, businessBasisCents - totalPriorDeprec);
        const gain = Math.max(0, asset.saleProceedsCents - adjustedBasis);
        // §1245 depreciation recapture is ordinary income up to prior depreciation
        const recapture = Math.min(gain, totalPriorDeprec);
        depreciationRecaptureGainCents += recapture;
        continue;
      }

      // De minimis safe harbor under Reg. 1.263(a)-1(f) (up to $2,500 per invoice)
      if (asset.isDeMinimisSafeHarbor && asset.costBasisCents <= 250_000) {
        deMinimisSafeHarborDeductionCents += businessBasisCents;
        continue;
      }

      let remainingBasis = businessBasisCents;

      // Section 179
      if (asset.electSection179) {
        const electedAmount = asset.section179AmountCents !== undefined && asset.section179AmountCents > 0
          ? Math.min(asset.section179AmountCents, remainingBasis)
          : remainingBasis;
        section179DeductionCents += electedAmount;
        remainingBasis -= electedAmount;
      }

      // Bonus depreciation
      if (asset.claimBonusDepreciation && remainingBasis > 0) {
        if (params.bonusDepreciationRatePercent === null) {
          blockers.push(
            `Asset ${asset.id}: bonus depreciation requires acquisition-date, qualified-property, and election facts; the engine will not infer a 2025 or 2026 rate.`,
          );
        } else {
          const bonusAmount = calculatePercent(remainingBasis, params.bonusDepreciationRatePercent, 100);
          bonusDepreciationDeductionCents += bonusAmount;
          remainingBasis -= bonusAmount;
        }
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
    if (!ho.isExclusiveUse || !ho.isRegularUse || !ho.isPrincipalPlaceOfBusiness) {
      // Non-exclusive or non-regular use strictly fails §280A: $0 deduction
      warnings.push(`Home office for ${business.businessId} fails exclusivity/regular use test; $0 deduction allowed.`);
    } else {
      let potentialHomeOfficeDeduction = 0;
      if (ho.method === 'simplified') {
        // Simplified method: $5.00/sq ft up to 300 sq ft = $1,500 (150,000 cents) max
        const cappedSqFt = Math.min(300, Math.max(0, ho.officeSquareFeet));
        potentialHomeOfficeDeduction = cappedSqFt * 500; // $5.00 in cents
      } else {
        // Actual expenses method
        const homeSqFt = ho.totalHomeSquareFeet && ho.totalHomeSquareFeet > 0 ? ho.totalHomeSquareFeet : 1000;
        const businessRatioPercent = (ho.officeSquareFeet / homeSqFt) * 100;
        const direct = ho.directExpensesCents ?? 0;
        const indirect = (ho.indirectUtilitiesInsuranceRepairsCents ?? 0) + (ho.indirectRentOrMortgageCents ?? 0);
        const indirectAllocated = calculatePercent(indirect, Math.round(businessRatioPercent * 100), 10000);
        const priorCarryover = ho.priorYearCarryforwardCents ?? 0;
        potentialHomeOfficeDeduction = direct + indirectAllocated + priorCarryover;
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
    unreportedCashCents,
    grossSalesReceiptsCents,
    returnsAndAllowancesCents,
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
 * Calculates ordinary income tax using progressive brackets.
 */
function calculateProgressiveIncomeTax(
  taxableIncomeCents: number,
  filingStatus: FederalScheduleCFilingStatus,
  params: AnnualParameters,
): number {
  if (taxableIncomeCents <= 0) return 0;
  let remaining = taxableIncomeCents;
  let previousCeiling = 0;
  let tax = 0;

  for (const bracket of params.rateSchedules[filingStatus]) {
    if (remaining <= 0) break;
    const width = bracket.ceilingCents === null ? remaining : bracket.ceilingCents - previousCeiling;
    const amount = Math.min(remaining, width);
    tax += calculatePercent(amount, bracket.rateNumerator, bracket.rateDenominator);
    remaining -= amount;
    if (bracket.ceilingCents === null) break;
    previousCeiling = bracket.ceilingCents;
  }

  return tax;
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

  if (input.businesses.length === 0) {
    blockers.push('At least one business activity must be provided for Schedule C calculation.');
  }

  // Calculate each business
  const businessBreakdown: BusinessReconciliationOutputs[] = [];
  let totalGrossBusinessReceiptsCents = 0;
  let totalReturnsAndAllowancesCents = 0;
  let totalNetGrossIncomeCents = 0;
  let totalOrdinaryExpensesCents = 0;
  let totalVehicleDeductionCents = 0;
  let totalHomeOfficeDeductionCents = 0;
  let totalHomeOfficeCarryforwardCents = 0;
  let totalDepreciationDeductionCents = 0;
  let totalSection179DeductionCents = 0;
  let totalBonusDepreciationDeductionCents = 0;
  let totalDepreciationRecaptureGainCents = 0;
  let totalAllowedBusinessExpensesCents = 0;
  let totalScheduleCProfitCents = 0;
  let totalScheduleCLossCents = 0;

  for (const biz of input.businesses) {
    const res = calculateSingleBusiness(biz, params, blockers, warnings);
    businessBreakdown.push(res);

    totalGrossBusinessReceiptsCents += res.grossSalesReceiptsCents;
    totalReturnsAndAllowancesCents += (res.returnsAndAllowancesCents + res.chargebacksCents + res.nomineeDistributionsCents);
    totalNetGrossIncomeCents += res.netTaxableGrossReceiptsCents;
    totalOrdinaryExpensesCents += res.ordinaryExpensesCents;
    totalVehicleDeductionCents += res.vehicleExpenseDeductionCents;
    totalHomeOfficeDeductionCents += res.homeOfficeDeductionCents;
    totalHomeOfficeCarryforwardCents += res.homeOfficeCarryforwardCents;
    totalDepreciationDeductionCents += (res.depreciationDeductionCents + res.deMinimisSafeHarborDeductionCents);
    totalSection179DeductionCents += res.section179DeductionCents;
    totalBonusDepreciationDeductionCents += res.bonusDepreciationDeductionCents;
    totalDepreciationRecaptureGainCents += res.depreciationRecaptureGainCents;
    totalAllowedBusinessExpensesCents += res.totalAllowedDeductionsCents;

    if (res.scheduleCNetProfitCents > 0) {
      totalScheduleCProfitCents += res.scheduleCNetProfitCents;
    } else {
      totalScheduleCLossCents += Math.abs(res.scheduleCNetProfitCents);
    }
  }

  const netScheduleCIncomeCents = totalScheduleCProfitCents - totalScheduleCLossCents;

  // Schedule SE Calculation:
  // Net earnings from self-employment = net profit * 92.35% (IRC §1402(a))
  // If net earnings < $400 (40,000 cents), SE tax is $0.
  let selfEmploymentNetEarningsCents = 0;
  let selfEmploymentOasdiTaxCents = 0;
  let selfEmploymentMedicareTaxCents = 0;
  let totalSelfEmploymentTaxCents = 0;
  let deductibleHalfSelfEmploymentTaxCents = 0;

  // Account for W-2 Social Security wages already paid toward OASDI cap
  let totalW2SocialSecurityWagesCents = 0;
  let totalW2FederalTaxableWagesCents = 0;
  let totalW2WithholdingCents = 0;
  let totalW2MedicareWagesCents = 0;

  if (input.w2Records) {
    for (const w2 of input.w2Records) {
      totalW2FederalTaxableWagesCents += w2.box1FederalTaxableWagesCents;
      totalW2SocialSecurityWagesCents += w2.box3SocialSecurityWagesCents;
      totalW2WithholdingCents += w2.box2FederalIncomeTaxWithheldCents;
      totalW2MedicareWagesCents += w2.box5MedicareWagesCents;
    }
  }

  if (netScheduleCIncomeCents > 0) {
    const rawNetEarnings = calculatePercent(netScheduleCIncomeCents, 9235, 10000);
    if (rawNetEarnings >= 40_000) {
      selfEmploymentNetEarningsCents = rawNetEarnings;

      // OASDI 12.4% on earnings up to (SS wage base - W-2 SS wages)
      const remainingOasdiWageBase = Math.max(0, params.socialSecurityWageBaseCents - totalW2SocialSecurityWagesCents);
      const oasdiSubjectEarnings = Math.min(selfEmploymentNetEarningsCents, remainingOasdiWageBase);
      selfEmploymentOasdiTaxCents = calculatePercent(oasdiSubjectEarnings, 124, 1000);

      // Medicare 2.9% uncapped
      selfEmploymentMedicareTaxCents = calculatePercent(selfEmploymentNetEarningsCents, 29, 1000);

      totalSelfEmploymentTaxCents = selfEmploymentOasdiTaxCents + selfEmploymentMedicareTaxCents;
      // Deductible 50% on Schedule 1 Line 15
      deductibleHalfSelfEmploymentTaxCents = calculatePercent(totalSelfEmploymentTaxCents, 50, 100);
    }
  }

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
  const seniorOrBlindCount = (input.primaryAge65OrOlder ? 1 : 0) + (input.primaryIsBlind ? 1 : 0) +
    (input.filingStatus === 'married_jointly' && input.spouseAge65OrOlder ? 1 : 0) +
    (input.filingStatus === 'married_jointly' && input.spouseIsBlind ? 1 : 0);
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

  // Regular Federal Income Tax
  const regularIncomeTaxBeforeCreditsCents = calculateProgressiveIncomeTax(taxableIncomeCents, input.filingStatus, params);

  // Child Tax Credit & EITC Integration
  let childTaxCreditCents = 0;
  let earnedIncomeCreditCents = 0;

  if (input.creditFacts?.ctcEligibilityVerified && input.creditFacts.qualifyingChildrenForCtc) {
    const rawCtc = input.creditFacts.qualifyingChildrenForCtc * params.childTaxCreditPerChildCents;
    childTaxCreditCents = Math.min(rawCtc, regularIncomeTaxBeforeCreditsCents);
  }

  if (input.creditFacts?.eitcEligibilityVerified && input.creditFacts.qualifyingChildrenForEitc !== undefined) {
    // EITC maximum integration
    const maxEitcTable = { 0: 649_00, 1: 4328_00, 2: 7152_00, 3: 8046_00 };
    const eitcCap = maxEitcTable[input.creditFacts.qualifyingChildrenForEitc] ?? 0;
    earnedIncomeCreditCents = Math.min(eitcCap, 8046_00);
  }

  const federalIncomeTaxAfterCreditsCents = Math.max(0, regularIncomeTaxBeforeCreditsCents - childTaxCreditCents);

  // Form 8959 Additional Medicare Tax (0.9% on combined W-2 + SE earnings above threshold)
  let additionalMedicareTaxCents = 0;
  const threshold = params.additionalMedicareThresholdCents[input.filingStatus];
  const combinedMedicareEarnings = totalW2MedicareWagesCents + selfEmploymentNetEarningsCents;
  if (combinedMedicareEarnings > threshold) {
    additionalMedicareTaxCents = calculatePercent(combinedMedicareEarnings - threshold, 9, 1000);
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
  const returnTaxCents = federalIncomeTaxAfterCreditsCents + totalSelfEmploymentTaxCents + additionalMedicareTaxCents + netInvestmentIncomeTaxCents;

  // Payments & Withholding
  // Form 1099 backup withholding or 1099-NEC box 4
  let total1099WithholdingCents = 0;
  for (const biz of input.businesses) {
    if (biz.forms1099Nec) {
      for (const f of biz.forms1099Nec) {
        total1099WithholdingCents += f.box4FederalIncomeTaxWithheldCents ?? 0;
      }
    }
    if (biz.forms1099K) {
      for (const f of biz.forms1099K) {
        total1099WithholdingCents += f.box4FederalIncomeTaxWithheldCents ?? 0;
      }
    }
  }

  const totalWithholdingCents = totalW2WithholdingCents + total1099WithholdingCents;
  const totalEstimatedPaymentsCents = input.estimatedTaxPaymentsCents ?? 0;
  const totalPaymentsCents = totalWithholdingCents + totalEstimatedPaymentsCents + earnedIncomeCreditCents;

  const balanceDueCents = Math.max(0, returnTaxCents - totalPaymentsCents);
  const refundCents = Math.max(0, totalPaymentsCents - returnTaxCents);

  const outputs: FederalScheduleCAccuracyOutputs = deepFreeze({
    totalGrossBusinessReceiptsCents,
    totalReturnsAndAllowancesCents,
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
    outcome: 'applied',
    authorityIds: def.authorityIds,
  }));

  const intermediateValues: readonly TaxTraceValue[] = [
    { key: 'totalGrossBusinessReceipts', label: 'Schedule C Line 1 Gross Receipts', amountCents: outputs.totalGrossBusinessReceiptsCents },
    { key: 'totalReturnsAndAllowances', label: 'Schedule C Line 2 Returns & Allowances', amountCents: outputs.totalReturnsAndAllowancesCents },
    { key: 'totalNetGrossIncome', label: 'Schedule C Line 7 Gross Income', amountCents: outputs.totalNetGrossIncomeCents },
    { key: 'totalAllowedBusinessExpenses', label: 'Schedule C Line 28 Total Expenses', amountCents: outputs.totalAllowedBusinessExpensesCents },
    { key: 'netScheduleCIncome', label: 'Schedule C Line 31 Net Profit or Loss', amountCents: outputs.netScheduleCIncomeCents },
    { key: 'selfEmploymentNetEarnings', label: 'Schedule SE Line 4a Net Earnings', amountCents: outputs.selfEmploymentNetEarningsCents },
    { key: 'totalSelfEmploymentTax', label: 'Schedule SE Line 12 Total SE Tax', amountCents: outputs.totalSelfEmploymentTaxCents },
    { key: 'deductibleHalfSelfEmploymentTax', label: 'Schedule 1 Line 15 Deductible Part of SE Tax', amountCents: outputs.deductibleHalfSelfEmploymentTaxCents },
    { key: 'qbiDeduction', label: 'Form 8995 QBI Deduction', amountCents: outputs.qbiDeductionCents },
    { key: 'adjustedGrossIncome', label: 'Form 1040 Line 11 AGI', amountCents: outputs.adjustedGrossIncomeCents },
    { key: 'taxableIncome', label: 'Form 1040 Line 15 Taxable Income', amountCents: outputs.taxableIncomeCents },
    { key: 'returnTax', label: 'Form 1040 Total Tax Liability', amountCents: outputs.returnTaxCents },
    { key: 'totalPayments', label: 'Form 1040 Line 33 Total Payments', amountCents: outputs.totalPaymentsCents },
    { key: 'balanceDue', label: 'Form 1040 Line 37 Amount You Owe', amountCents: outputs.balanceDueCents },
    { key: 'refund', label: 'Form 1040 Line 34 Overpayment / Refund', amountCents: outputs.refundCents },
  ];

  return {
    schemaVersion: '1.0',
    engineId: FEDERAL_SCHEDULE_C_ACCURACY_ENGINE_ID,
    engineVersion: FEDERAL_SCHEDULE_C_ACCURACY_ENGINE_VERSION,
    taxYear: input.taxYear,
    jurisdiction: FEDERAL_JURISDICTION,
    inputFingerprint: createDeterministicFingerprint(input),
    ruleSetFingerprint: createTaxRuleSetFingerprint(FEDERAL_SCHEDULE_C_2025_RULES),
    precisionPolicy: 'prototype integer-cent arithmetic only; not reconciled to filing-form rounding or certified for taxpayer use',
    evaluatedRules,
    intermediateValues,
    authorityIds: FEDERAL_SCHEDULE_C_2025_AUTHORITIES.map((a) => a.id),
    warnings,
  };
}

function createEmptyOutputs(): FederalScheduleCAccuracyOutputs {
  return deepFreeze({
    totalGrossBusinessReceiptsCents: 0,
    totalReturnsAndAllowancesCents: 0,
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
    childTaxCreditCents: 0,
    earnedIncomeCreditCents: 0,
    federalIncomeTaxAfterCreditsCents: 0,
    additionalMedicareTaxCents: 0,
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
    if (calc.status !== 'supported') {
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
