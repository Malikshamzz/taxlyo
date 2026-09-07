import type { FilingStatus, TaxRuleReference, TaxYear } from '@/data/tax';
import type { DeductionDiscoverySummary } from '@/engines/deductions';
import type { ScenarioDetectionProfile, ScenarioDetectionSummary } from '@/engines/scenarios';

export type FederalFilingStatusInput = FilingStatus | 'qualifying_surviving_spouse';

export type FederalCalculationEngineId =
  | 'income_classification'
  | 'taxable_income'
  | 'federal_brackets'
  | 'self_employment_tax'
  | 'qbi'
  | 'capital_gains'
  | 'crypto_tax'
  | 'rental_tax'
  | 'credits'
  | 'amt'
  | 'niit'
  | 'additional_medicare'
  | 'loss_carryovers'
  | 'form_mapping'
  | 'cross_form_validation'
  | 'audit_trail';

export type FederalValidationStatus = 'valid' | 'warning' | 'error';

export interface FederalCalculationRecord {
  id: string;
  engine: FederalCalculationEngineId;
  inputs: Record<string, unknown>;
  ruleReferences: TaxRuleReference[];
  formulaLogic: string[];
  outputs: Record<string, unknown>;
  validationStatus: FederalValidationStatus;
  confidenceScore: number;
}

export interface FederalIncomeClassification {
  ordinaryIncome: number;
  selfEmploymentIncome: number;
  passiveIncome: number;
  portfolioIncome: number;
  shortTermCapitalGains: number;
  longTermCapitalGains: number;
  qualifiedDividends: number;
  cryptoShortTermGains: number;
  cryptoLongTermGains: number;
  retirementIncome: number;
  governmentBenefits: number;
  socialSecurityBenefits: number;
  taxableSocialSecurityBenefits: number;
  unemploymentIncome: number;
  otherIncome: number;
  grossIncome: number;
  earnedIncome: number;
  netInvestmentIncome: number;
}

export interface FederalAdjustmentInputs {
  traditionalIra: number;
  hsa: number;
  studentLoanInterest: number;
  educatorExpenses: number;
  selfEmployedHealthInsurance: number;
  sepIra: number;
  solo401kEmployer: number;
  deductibleSelfEmploymentTax: number;
  capitalLossOrdinaryDeduction: number;
  passiveLossApplied: number;
  nolCarryoverApplied: number;
}

export interface FederalCreditInputs {
  qualifyingChildrenUnder17?: number;
  otherDependents?: number;
  dependentCareExpenses?: number;
  educationAotcStudents?: number;
  lifetimeLearningExpenses?: number;
  retirementSaverContribution?: number;
  evCredit?: number;
  solarCredit?: number;
  otherCleanEnergyCredit?: number;
  premiumTaxCredit?: number;
  otherNonRefundableCredits?: number;
  otherRefundableCredits?: number;
}

export interface FederalTaxFacts {
  taxYear?: TaxYear;
  filingStatus?: FederalFilingStatusInput;
  w2Wages?: number;
  bonusIncome?: number;
  tipIncome?: number;
  selfEmploymentIncome?: number;
  passthroughBusinessIncome?: number;
  rentalIncome?: number;
  rentalExpenses?: number;
  rentalDepreciation?: number;
  royalties?: number;
  interestIncome?: number;
  ordinaryDividends?: number;
  qualifiedDividends?: number;
  shortTermCapitalGains?: number;
  longTermCapitalGains?: number;
  cryptoShortTermGains?: number;
  cryptoLongTermGains?: number;
  cryptoProceeds?: number;
  cryptoCostBasis?: number;
  retirementIncome?: number;
  socialSecurityBenefits?: number;
  unemploymentIncome?: number;
  gamblingIncome?: number;
  alimonyIncome?: number;
  otherIncome?: number;
  /**
   * A raw aggregate from the legacy profile's Schedule A preference fields.
   * It is deliberately excluded from `itemizedDeductions` until the Phase 5
   * Schedule A adapter supplies the legal, source-backed facts required to
   * determine an allowable deduction.
   */
  unreconciledScheduleAItemizedCandidate?: number;
  /** True when the profile requested itemizing but has not supplied a Phase 5 result. */
  hasUnreconciledScheduleARequest?: boolean;
  /**
   * May be used only by a source-backed Schedule A calculation adapter. A
   * caller-supplied aggregate is not treated as a verified Schedule A result.
   */
  itemizedDeductions?: number;
  adjustments?: Partial<Omit<FederalAdjustmentInputs, 'deductibleSelfEmploymentTax' | 'capitalLossOrdinaryDeduction' | 'passiveLossApplied' | 'nolCarryoverApplied'>>;
  credits?: FederalCreditInputs;
  capitalLossCarryover?: number;
  passiveLossCarryover?: number;
  nolCarryover?: number;
  qbiW2Wages?: number;
  qbiUbia?: number;
  isSpecifiedServiceTradeOrBusiness?: boolean;
  amtPreferenceAdjustments?: number;
  federalWithholding?: number;
  estimatedTaxPayments?: number;
}

export interface FederalTaxIntelligenceInput {
  profile?: ScenarioDetectionProfile;
  scenarios?: ScenarioDetectionSummary;
  deductions?: DeductionDiscoverySummary;
  facts?: FederalTaxFacts;
}

export interface FederalTaxableIncomeResult {
  grossIncome: number;
  adjustments: FederalAdjustmentInputs;
  totalAdjustments: number;
  adjustedGrossIncome: number;
  standardDeduction: number;
  itemizedDeductions: number;
  /** Raw profile Schedule A candidate excluded pending a verified Phase 5 calculation. */
  unreconciledScheduleAItemizedCandidate: number;
  /** Indicates that the displayed taxable-income amount is a standard-deduction baseline, not a filing result. */
  scheduleAReviewRequired: boolean;
  deductionType: 'standard' | 'itemized';
  taxableIncomeBeforeQbi: number;
  qbiDeduction: number;
  taxableIncome: number;
}

export interface FederalBracketResult {
  ordinaryTaxableIncome: number;
  ordinaryIncomeTax: number;
  preferredIncomeTax: number;
  regularTaxBeforeCredits: number;
  marginalRate: number;
  bracketsApplied: Array<{
    rate: number;
    taxableAmountInBracket: number;
    taxCharged: number;
  }>;
}

export interface FederalQbiResult {
  qualifiedBusinessIncome: number;
  tentativeDeduction: number;
  taxableIncomeLimit: number;
  wageAndBasisLimit: number | null;
  phaseInRatio: number;
  deduction: number;
  warnings: string[];
}

export interface FederalPreferredIncomeResult {
  preferredIncome: number;
  zeroRateAmount: number;
  fifteenRateAmount: number;
  twentyRateAmount: number;
  tax: number;
}

export interface FederalCreditResult {
  childTaxCredit: number;
  otherDependentCredit: number;
  dependentCareCredit: number;
  earnedIncomeCredit: number;
  educationCredits: number;
  saverCredit: number;
  energyCredits: number;
  premiumTaxCredit: number;
  otherNonRefundableCredits: number;
  otherRefundableCredits: number;
  totalNonRefundableCredits: number;
  totalRefundableCredits: number;
}

export interface FederalAdditionalTaxes {
  selfEmploymentTax: number;
  selfEmploymentTaxDeductiblePortion: number;
  netInvestmentIncomeTax: number;
  additionalMedicareTax: number;
  alternativeMinimumTax: number;
  totalAdditionalTaxes: number;
}

export interface FederalLossCarryoverResult {
  capitalLossAppliedAgainstGains: number;
  capitalLossAppliedAgainstOrdinaryIncome: number;
  capitalLossCarryforward: number;
  passiveLossApplied: number;
  passiveLossCarryforward: number;
  nolApplied: number;
  nolCarryforward: number;
}

export interface FederalFormMapping {
  requiredForms: string[];
  formToEngines: Record<string, FederalCalculationEngineId[]>;
  futureFilingDataKeys: string[];
}

export interface FederalValidationIssue {
  id: string;
  severity: FederalValidationStatus;
  form?: string;
  message: string;
}

export interface FederalAccuracyDashboard {
  mathAccuracy: number;
  ruleAccuracy: number;
  profileCompleteness: number;
  evidenceCompleteness: number;
  confidence: number;
  missing: string[];
}

export interface FederalSurfaceOutputs {
  dashboard: {
    taxableIncome: number;
    federalTax: number;
    effectiveTaxRate: number;
    marginalTaxRate: number;
    confidence: number;
  };
  simulations: {
    baselineFederalTax: number;
    adjustableInputs: string[];
  };
  reports: {
    summaryLines: string[];
    auditTrailIds: string[];
  };
  taxReturns: {
    formQueue: string[];
    validationIssues: FederalValidationIssue[];
  };
  stateComparison: {
    federalAgi: number;
    federalTaxableIncome: number;
    federalTaxBeforeState: number;
  };
}

export interface FederalTaxIntelligenceResult {
  taxYear: TaxYear;
  filingStatus: FilingStatus;
  originalFilingStatus: FederalFilingStatusInput;
  taxableIncome: number;
  federalTax: number;
  creditsApplied: FederalCreditResult;
  additionalTaxes: FederalAdditionalTaxes;
  effectiveTaxRate: number;
  marginalTaxRate: number;
  auditTrail: FederalCalculationRecord[];
  income: FederalIncomeClassification;
  taxableIncomeBreakdown: FederalTaxableIncomeResult;
  bracketTax: FederalBracketResult;
  qbi: FederalQbiResult;
  capitalGains: FederalPreferredIncomeResult;
  crypto: {
    proceeds: number;
    costBasis: number;
    netGainOrLoss: number;
    taxableEventsDetected: string[];
    nonTaxableEventsDetected: string[];
  };
  rental: {
    grossRentalIncome: number;
    expenses: number;
    depreciation: number;
    netRentalIncome: number;
    passiveLossLimited: number;
  };
  lossCarryovers: FederalLossCarryoverResult;
  forms: FederalFormMapping;
  validation: {
    status: FederalValidationStatus;
    issues: FederalValidationIssue[];
  };
  accuracy: FederalAccuracyDashboard;
  surfaces: FederalSurfaceOutputs;
}
