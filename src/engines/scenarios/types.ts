import type {
  AssetType,
  BusinessEntityType,
  BusinessProfileEntry,
  DeductionPreferences,
  FilingStatus,
  HouseholdMember,
  IncomeSource,
  IncomeType,
  InvestmentAccountType,
  RentalPropertyType,
  SpecialTaxSituation,
  TaxClassification,
  TaxIntelligenceProfile,
} from '@/types/profile.types';

export type ScenarioCategory =
  | 'employment'
  | 'self_employment'
  | 'gig_economy'
  | 'business_entity'
  | 'real_estate'
  | 'investment'
  | 'family'
  | 'housing'
  | 'retirement'
  | 'education'
  | 'farm'
  | 'fishing'
  | 'military'
  | 'foreign_income'
  | 'energy_credit'
  | 'healthcare'
  | 'special';

export type ScenarioModule =
  | 'income'
  | 'business'
  | 'rentals'
  | 'investments'
  | 'assets'
  | 'household'
  | 'deductions'
  | 'state'
  | 'special_situations'
  | 'documents'
  | 'risk_review';

export type ScenarioRiskLevel = 'low' | 'medium' | 'high';

export type BusinessFlag = keyof Pick<
  BusinessProfileEntry,
  | 'isCreator'
  | 'isAgency'
  | 'isRealtor'
  | 'isTrucker'
  | 'isFarmer'
  | 'isFisherman'
  | 'isAirbnbHost'
  | 'usesHomeOffice'
  | 'hasEmployees'
  | 'has1099Contractors'
>;

export type DeductionFlag = keyof Pick<DeductionPreferences, 'hasHsa' | 'hasFsa'>;

export type SpecialSituationFlag = keyof {
  [K in keyof SpecialTaxSituation as SpecialTaxSituation[K] extends boolean ? K : never]: boolean;
};

export type FieldCheck = (context: ScenarioDetectionContext) => boolean;

export interface ScenarioMissingInfoRule {
  id: string;
  label: string;
  module: ScenarioModule;
  fieldPath: string;
  severity: 'required' | 'recommended';
  questionId?: string;
  check: FieldCheck;
}

export interface ScenarioDetectionSignals {
  incomeTypes?: IncomeType[];
  incomeSourceCountAtLeast?: number;
  incomePayerKeywords?: string[];
  incomeDescriptionKeywords?: string[];
  businessEntityTypes?: BusinessEntityType[];
  taxClassifications?: TaxClassification[];
  businessFlags?: BusinessFlag[];
  businessTextKeywords?: string[];
  rentalPropertyTypes?: RentalPropertyType[];
  investmentAccountTypes?: InvestmentAccountType[];
  assetTypes?: AssetType[];
  filingStatuses?: FilingStatus[];
  householdRelationships?: HouseholdMember['relationship'][];
  householdFlags?: Array<'isDependent' | 'isDisabled' | 'isStudent' | 'isBlind' | 'isQualifyingChild' | 'isQualifyingRelative'>;
  deductionFlags?: DeductionFlag[];
  deductionExpenseCategories?: string[];
  specialFlags?: SpecialSituationFlag[];
  stateCodes?: string[];
  multiState?: boolean;
  workedInAnyState?: boolean;
  hasLocalIncomeTax?: boolean;
  noIncomeTaxState?: boolean;
  custom?: (context: ScenarioDetectionContext) => ScenarioSignalResult;
}

export interface ScenarioSignalResult {
  matched: boolean;
  weight: number;
  matchedWeight: number;
  evidence: string[];
  dataConfidenceScores?: number[];
}

export interface ScenarioDefinition {
  id: string;
  name: string;
  category: ScenarioCategory;
  version: string;
  effectiveTaxYear: number;
  minConfidenceScore: number;
  activatedModules: ScenarioModule[];
  detection: ScenarioDetectionSignals;
  missingInfoRules: ScenarioMissingInfoRule[];
  eligibleDeductions: string[];
  eligibleCredits: string[];
  requiredForms: string[];
  stateRuleTriggers: string[];
  stateConsiderations: string[];
  riskIndicators: string[];
  questionIds: string[];
  notes?: string;
}

export type ScenarioDetectionProfile = Partial<
  Pick<
    TaxIntelligenceProfile,
    | 'taxProfileId'
    | 'userId'
    | 'taxYear'
    | 'personal'
    | 'filing'
    | 'household'
    | 'income'
    | 'business'
    | 'assets'
    | 'investments'
    | 'rentals'
    | 'stateResidency'
    | 'deductions'
    | 'specialSituations'
    | 'completeness'
    | 'confidence'
    | 'readiness'
  >
>;

export interface ScenarioDetectionContext {
  profile: ScenarioDetectionProfile;
  taxYear: number;
  incomeSources: IncomeSource[];
  businesses: BusinessProfileEntry[];
  householdMembers: HouseholdMember[];
  rentalProperties: NonNullable<TaxIntelligenceProfile['rentals']>['properties'];
  investmentAccounts: NonNullable<TaxIntelligenceProfile['investments']>['accounts'];
  assets: NonNullable<TaxIntelligenceProfile['assets']>['assets'];
  deductionPreferences: DeductionPreferences | null;
  specialSituation: SpecialTaxSituation | null;
  stateCodes: string[];
  searchableText: string;
}

export interface ScenarioOutput {
  scenarioId: string;
  scenarioName: string;
  category: ScenarioCategory;
  confidenceScore: number;
  readinessScore: number;
  missingInformation: string[];
  eligibleDeductions: string[];
  eligibleCredits: string[];
  requiredForms: string[];
  stateConsiderations: string[];
  riskIndicators: string[];
  activatedModules: ScenarioModule[];
  dynamicQuestionIds: string[];
  evidence: string[];
}

export interface DynamicScenarioQuestion {
  id: string;
  module: ScenarioModule;
  prompt: string;
  priority: number;
  requiredForScenarioIds: string[];
}

export interface ScenarioDetectionSummary {
  taxYear: number;
  registryVersion: string;
  scenarios: ScenarioOutput[];
  activatedModules: ScenarioModule[];
  dynamicQuestions: DynamicScenarioQuestion[];
  missingInformation: string[];
  eligibleDeductions: string[];
  eligibleCredits: string[];
  requiredForms: string[];
  stateConsiderations: string[];
  riskIndicators: string[];
  overallReadinessScore: number;
  overallConfidenceScore: number;
}
