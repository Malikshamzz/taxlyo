/**
 * Tax Intelligence Profile — Canonical TypeScript Types
 *
 * This is the SINGLE SOURCE OF TRUTH for all profile module shapes.
 * Every engine, API route, component, and service imports from here.
 *
 * 11 Profile Modules:
 *  1. Personal   2. Filing   3. Household   4. Income   5. Business
 *  6. Assets     7. Investments  8. Rentals  9. State Residency
 * 10. Deductions 11. Special Tax Situations
 */

// ─── Shared Enums & Literals ────────────────────────────────

export type FilingStatus =
  | 'single'
  | 'married_jointly'
  | 'married_separately'
  | 'head_of_household'
  | 'qualifying_surviving_spouse';

export type ProfileStatus = 'draft' | 'complete' | 'needs_review';

export type DataSource = 'user_entered' | 'document_extracted' | 'estimated' | 'imported';

export type ProfileModuleName =
  | 'personal'
  | 'filing'
  | 'household'
  | 'income'
  | 'business'
  | 'assets'
  | 'investments'
  | 'rentals'
  | 'state_residency'
  | 'deductions'
  | 'special_situations';

export const PROFILE_MODULE_NAMES: readonly ProfileModuleName[] = [
  'personal', 'filing', 'household', 'income', 'business',
  'assets', 'investments', 'rentals', 'state_residency',
  'deductions', 'special_situations',
] as const;

export const PROFILE_MODULE_LABELS: Record<ProfileModuleName, string> = {
  personal: 'Personal Info',
  filing: 'Filing Profile',
  household: 'Household',
  income: 'Income Sources',
  business: 'Business Profile',
  assets: 'Assets',
  investments: 'Investments',
  rentals: 'Rental Properties',
  state_residency: 'State Residency',
  deductions: 'Deductions',
  special_situations: 'Special Situations',
};

// ─── 1. Personal Profile ────────────────────────────────────

export type NameSuffix = 'Jr' | 'Sr' | 'II' | 'III' | 'IV';

/** Tax-year identity fact reported by the taxpayer; unknown stays explicit. */
export type TaxCitizenshipStatus =
  | 'us_citizen'
  | 'us_national'
  | 'resident_alien'
  | 'nonresident_alien'
  | 'unknown';

export interface PersonalProfile {
  id: string;
  taxProfileId: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  suffix: NameSuffix | null;
  dateOfBirth: string | null;
  ssnLast4: string | null;
  taxCitizenshipStatus?: TaxCitizenshipStatus | null;
  /** Tax-year blindness fact; null means not established. */
  taxIsBlind?: boolean | null;
  phone: string | null;
  email: string | null;
  isBlind: boolean;
  isDisabled: boolean;
  isUsCitizen: boolean;
  isResidentAlien: boolean;
  hasItin: boolean;
  itinLast4: string | null;
  /** A tax fact; null means it has not been established and may not be inferred. */
  canBeClaimedAsDependent?: boolean | null;
  /** Stores verification state, never a full SSN/ITIN. */
  hasValidTaxpayerIdentification?: boolean | null;
  /** Verified employment-valid SSN status, distinct from a general TIN/ITIN. */
  hasValidSocialSecurityNumber?: boolean | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

// ─── 2. Filing Profile ──────────────────────────────────────

export type DirectDepositType = 'checking' | 'savings';

/** Legal status at the close of the tax year, separate from a filing election. */
export type MaritalStatusAtYearEnd =
  | 'unmarried'
  | 'married'
  | 'divorced'
  | 'legally_separated'
  | 'widowed'
  | 'unknown';

export interface FilingProfile {
  id: string;
  taxProfileId: string;
  /** User-selected status is optional; the family resolver determines eligibility from facts. */
  filingStatus: FilingStatus | null;
  efileConsent: boolean;
  priorYearAgiCents: number | null;
  priorYearPin: string | null;
  identityProtectionPin: string | null;
  directDepositRouting: string | null;
  directDepositAccount: string | null;
  directDepositType: DirectDepositType | null;
  maritalStatusAtYearEnd?: MaritalStatusAtYearEnd | null;
  spouseDeathDate?: string | null;
  remarriageDate?: string | null;
  filesJointReturn?: boolean | null;
  livedApartFromSpouseLastSixMonths?: boolean | null;
  spouseWasNonresidentAlien?: boolean | null;
  electedToTreatNonresidentSpouseAsResident?: boolean | null;
  spouseItemizesDeductions?: boolean | null;
  eligibleToFileJointInYearOfSpouseDeath?: boolean | null;
  taxpayerPaidHomeCostsCents?: number | null;
  totalHomeCostsCents?: number | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

// ─── 3. Household Profile ───────────────────────────────────

export type HouseholdRelationship =
  | 'spouse' | 'son' | 'daughter' | 'stepson' | 'stepdaughter'
  | 'foster_child' | 'sibling' | 'parent' | 'grandparent'
  | 'grandchild' | 'niece' | 'nephew' | 'uncle' | 'aunt'
  | 'other_relative' | 'none_of_above';

export type CitizenshipStatus = 'us_citizen' | 'us_national' | 'resident_alien' | 'nonresident_alien';

/**
 * Tax-return claimant facts for the ordinary IRC §152(c)(4) rule. Claimant
 * IDs are opaque identifiers; names and taxpayer-identification numbers do
 * not belong in this roster.
 */
export interface QualifyingChildOtherClaimant {
  claimantId: string;
  qualifiesAsQualifyingChild: boolean | null;
  biologicalOrAdoptiveParentCount: 0 | 1 | 2 | null;
  jointReturnOfBothParents: boolean | null;
  claimsChild: boolean | null;
  adjustedGrossIncomeDollars: number | null;
  nightsWithChild: number | null;
}

/**
 * Draft taxpayer-reported §152(e) facts stored with a household member.
 * Evidence-review fields are intentionally absent from this profile type.
 */
export type QualifyingChildSection152eSeparationBasis =
  | 'divorce_or_separate_maintenance_decree'
  | 'written_separation_agreement'
  | 'lived_apart_last_six_months'
  | 'no_qualifying_separation';

export type QualifyingChildSection152eReleaseMethod =
  | 'form_8332_or_similar_statement'
  | 'post_1984_pre_2009_decree'
  | 'pre_1985_decree'
  | 'no_release';

export interface QualifyingChildSection152eProfileParentFacts {
  isBiologicalOrAdoptiveParent?: boolean | null;
  adjustedGrossIncomeDollars?: number | null;
}

export interface QualifyingChildSection152eProfileCustodyFacts {
  nightsWithParent1?: number | null;
  nightsWithParent2?: number | null;
  nightsInCustodyOfEitherParent?: number | null;
  separationOccurredDuringTaxYear?: boolean | null;
  childLivedWithBothParentsBeforeSeparation?: boolean | null;
  postSeparationPeriodNights?: number | null;
  postSeparationNightsWithParent1?: number | null;
  postSeparationNightsWithParent2?: number | null;
  temporaryAbsencesAllocated?: boolean | null;
  nightWorkScheduleAffectsCustodialParent?: boolean | null;
  childEmancipatedDuringTaxYear?: boolean | null;
  nightsExcludeTimeAfterEmancipation?: boolean | null;
}

export interface QualifyingChildSection152eProfileReleaseFacts {
  method?: QualifyingChildSection152eReleaseMethod | null;
  releaseTaxYears?: readonly number[] | null;
  releaseAllFutureYears?: boolean | null;
  releaseSignedYear?: number | null;
  releaseIdentifiesThisChild?: boolean | null;
  releaseContainsRequiredFormInformation?: boolean | null;
  releaseOnlyPurposeIsClaimRelease?: boolean | null;
  signedByCustodialParent?: boolean | null;
  releaseIsUnconditional?: boolean | null;
  attachedToCurrentReturn?: boolean | null;
  decreeEffectiveYear?: number | null;
  decreeStatesNoncustodialParentMayClaim?: boolean | null;
  decreeStatesCustodialParentWillNotClaim?: boolean | null;
  decreePagesAndSignatureAttached?: boolean | null;
  decreeChangedAfter1984ToDisallowClaim?: boolean | null;
  noncustodialParentSupportCents?: number | null;
  revocationStatusReviewed?: boolean | null;
  revocationPresent?: boolean | null;
  revocationTaxYears?: readonly number[] | null;
  revocationNoticeYear?: number | null;
  revocationNoticeProvidedOrReasonablyAttempted?: boolean | null;
}

export interface QualifyingChildSection152eProfileFacts {
  separationBasis?: QualifyingChildSection152eSeparationBasis | null;
  parent1?: QualifyingChildSection152eProfileParentFacts | null;
  parent2?: QualifyingChildSection152eProfileParentFacts | null;
  currentTaxpayerParent?: 'parent_1' | 'parent_2' | null;
  currentReturnIncludesBothParents?: boolean | null;
  totalChildSupportCents?: number | null;
  supportProvidedByOneOrBothParentsCents?: number | null;
  multipleSupportAgreementApplies?: boolean | null;
  custody?: QualifyingChildSection152eProfileCustodyFacts | null;
  release?: QualifyingChildSection152eProfileReleaseFacts | null;
}

/** Taxpayer-reported nights claimed under the temporary-absence rule. */
export type QualifyingChildTemporaryAbsenceReason =
  | 'illness'
  | 'education'
  | 'business'
  | 'vacation'
  | 'military_service'
  | 'juvenile_facility';

export interface QualifyingChildTemporaryAbsencePeriod {
  firstNight: string;
  lastNight: string;
  absentPerson: 'taxpayer' | 'dependent' | 'both';
  reason: QualifyingChildTemporaryAbsenceReason;
  /** Needed for the separate HOH/QSS home-residency test. */
  returnExpected?: boolean | null;
  /** Needed for the separate HOH/QSS home-residency test. */
  homeMaintained?: boolean | null;
}

/** Taxpayer-reported dates and pre/post residency counts for a missing child. */
export interface QualifyingChildKidnappingProfileFacts {
  kidnappingDate?: string | null;
  returnDate?: string | null;
  /** Reported date a determination was made that the missing child is dead. */
  deathDeterminationDate?: string | null;
  lawEnforcementPresumesNonFamilyKidnapping?: boolean | null;
  nightsWithTaxpayerBeforeKidnapping?: number | null;
  nightsWithTaxpayerAfterReturn?: number | null;
}

export interface HouseholdMember {
  id: string;
  taxProfileId: string;
  relationship: HouseholdRelationship;
  firstName: string;
  middleName: string | null;
  lastName: string;
  suffix: NameSuffix | null;
  dateOfBirth: string | null;
  taxCitizenshipStatus?: TaxCitizenshipStatus | null;
  /** Tax-year blindness fact; null means not established. */
  taxIsBlind?: boolean | null;
  /** Tax-year-specific date used to resolve a deceased dependent's residency window. */
  dateOfDeath?: string | null;
  /** Tax-year-specific fact; null means unresolved, never assumed alive. */
  wasAliveAtTaxYearEnd?: boolean | null;
  qualifyingChildResidencyException?: 'none' | 'adoption_or_foster_placement' | 'required_birth_hospital_stay' | 'temporary_absence' | 'kidnapping' | 'divorced_or_separated_parents' | null;
  qualifyingChildPlacementType?: 'lawful_adoption' | 'eligible_foster' | null;
  qualifyingChildPlacementDate?: string | null;
  residencyNightsWithTaxpayerSincePlacement?: number | null;
  qualifyingChildRequiredHospitalStay?: boolean | null;
  qualifyingChildHospitalFirstNight?: string | null;
  qualifyingChildFirstNightHomeAfterHospital?: string | null;
  qualifyingChildHospitalNightsWithTaxpayer?: number | null;
  qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization?: boolean | null;
  qualifyingChildTemporaryAbsencePeriods?: QualifyingChildTemporaryAbsencePeriod[] | null;
  qualifyingChildKidnappingFacts?: QualifyingChildKidnappingProfileFacts | null;
  qualifyingChildTiebreakerNightsWithTaxpayer?: number | null;
  qualifyingChildOtherClaimantsInventoryComplete?: boolean | null;
  qualifyingChildOtherClaimants?: QualifyingChildOtherClaimant[] | null;
  qualifyingChildSection152eFacts?: QualifyingChildSection152eProfileFacts | null;
  isTaxpayerBiologicalOrAdoptiveParent?: boolean | null;
  isSpouseBiologicalOrAdoptiveParent?: boolean | null;
  ssnLast4: string | null;
  isDependent: boolean;
  isQualifyingChild: boolean;
  isQualifyingRelative: boolean;
  isDisabled: boolean;
  isBlind: boolean;
  isStudent: boolean;
  monthsLivedInHome: number | null;
  grossIncomeCents: number | null;
  livesWithTaxpayer: boolean;
  citizenship: CitizenshipStatus;
  residencyNightsWithTaxpayer?: number | null;
  fullTimeStudentMonths?: number | null;
  isPermanentlyAndTotallyDisabled?: boolean | null;
  totalSupportCents?: number | null;
  supportProvidedByTaxpayerCents?: number | null;
  supportProvidedByMemberCents?: number | null;
  filedJointReturn?: boolean | null;
  jointReturnOnlyForRefund?: boolean | null;
  hasValidTaxpayerIdentification?: boolean | null;
  /** Needed for deduction rules that cannot use an ITIN as a substitute. */
  hasValidSocialSecurityNumber?: boolean | null;
  relationshipValidUnderLocalLaw?: boolean | null;
  isQualifyingChildOfAnotherTaxpayer?: boolean | null;
  isDesignatedClaimantUnderMultipleSupportAgreement?: boolean | null;
  sortOrder: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface HouseholdProfile {
  members: HouseholdMember[];
}

// ─── 4. Income Profile ──────────────────────────────────────

export type IncomeType =
  | 'w2' | '1099_nec' | '1099_k' | '1099_misc'
  | 'self_employment' | 'rental' | 'royalties'
  | 'dividends_ordinary' | 'dividends_qualified'
  | 'interest' | 'crypto' | 'stock_gains' | 'stock_losses'
  | 'foreign_income' | 'unemployment' | 'retirement_distribution'
  | 'social_security' | 'alimony' | 'gambling'
  | 'partnership_k1' | 's_corp_k1' | 'trust_k1'
  | 'other';

export type RecurringFrequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annual';

export interface IncomeSource {
  id: string;
  taxProfileId: string;
  businessProfileId: string | null;
  incomeType: IncomeType;
  payerName: string | null;
  amountCents: number;
  federalTaxWithheldCents: number;
  stateTaxWithheldCents: number;
  currency: string;
  stateCode: string | null;
  locality: string | null;
  isRecurring: boolean;
  recurringFrequency: RecurringFrequency | null;
  taxYearEarned: number | null;
  description: string | null;
  dataSource: DataSource;
  confidenceScore: number | null;
  sortOrder: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface IncomeProfile {
  sources: IncomeSource[];
}

// ─── 5. Business Profile ────────────────────────────────────

export type BusinessEntityType =
  | 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other';

export type TaxClassification =
  | 'disregarded_entity' | 'partnership' | 's_corp' | 'c_corp' | 'sole_proprietorship' | 'other';

export type AccountingMethod = 'cash' | 'accrual' | 'other';

export interface BusinessProfileEntry {
  id: string;
  taxProfileId: string;
  businessEntityId: string | null;
  businessName: string | null;
  entityType: BusinessEntityType;
  taxClassification: TaxClassification;
  industry: string | null;
  occupation: string | null;
  naicsCode: string | null;
  businessActivity: string | null;
  // Specialized flags
  isCreator: boolean;
  isAgency: boolean;
  isRealtor: boolean;
  isTrucker: boolean;
  isFarmer: boolean;
  isFisherman: boolean;
  isAirbnbHost: boolean;
  //
  einLast4: string | null;
  stateOfFormation: string | null;
  startDate: string | null;
  endDate: string | null;
  usesHomeOffice: boolean;
  homeOfficeSqft: number | null;
  homeTotalSqft: number | null;
  accountingMethod: AccountingMethod;
  hasEmployees: boolean;
  has1099Contractors: boolean;
  sortOrder: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessProfile {
  businesses: BusinessProfileEntry[];
}

// ─── 6. Asset Profile ───────────────────────────────────────

export type AssetType =
  | 'primary_home' | 'second_home' | 'rental_property'
  | 'vehicle' | 'equipment' | 'land' | 'other';

export type DepreciationMethod = 'straight_line' | 'macrs' | 'section_179' | 'bonus' | 'none';

export interface AssetRecord {
  id: string;
  taxProfileId: string;
  assetType: AssetType;
  description: string;
  acquisitionDate: string | null;
  acquisitionCostCents: number | null;
  currentValueCents: number | null;
  // Address
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  stateCode: string | null;
  zipCode: string | null;
  // Vehicle
  vehicleYear: number | null;
  vehicleMake: string | null;
  vehicleModel: string | null;
  businessUsePercentage: number | null;
  totalMilesDriven: number | null;
  businessMilesDriven: number | null;
  // Depreciation
  isDepreciable: boolean;
  depreciationMethod: DepreciationMethod | null;
  usefulLifeYears: number | null;
  accumulatedDepreciationCents: number | null;
  sortOrder: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AssetProfile {
  assets: AssetRecord[];
}

// ─── 7. Investment Profile ──────────────────────────────────

export type InvestmentAccountType =
  | 'brokerage' | 'crypto_wallet' | 'crypto_exchange'
  | 'mutual_fund' | 'bond' | 'options'
  | 'traditional_ira' | 'roth_ira' | 'sep_ira'
  | 'solo_401k' | 'employer_401k' | 'simple_ira'
  | '403b' | '457b' | 'hsa' | 'esa'
  | 'other';

export type ContributionType = 'employee' | 'employer' | 'owner' | 'rollover' | 'other';

export interface InvestmentAccount {
  id: string;
  taxProfileId: string;
  accountType: InvestmentAccountType;
  institutionName: string | null;
  accountNickname: string | null;
  accountLast4: string | null;
  balanceCents: number | null;
  costBasisCents: number | null;
  annualContributionCents: number;
  employerMatchCents: number;
  catchUpContributionCents: number;
  contributionType: ContributionType | null;
  distributionAmountCents: number;
  isEarlyDistribution: boolean;
  isRothConversion: boolean;
  realizedGainsCents: number;
  realizedLossesCents: number;
  hasWashSales: boolean;
  currency: string;
  sortOrder: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface InvestmentProfile {
  accounts: InvestmentAccount[];
}

// ─── 8. Rental Profile ──────────────────────────────────────

export type RentalPropertyType = 'residential' | 'commercial' | 'vacation' | 'airbnb' | 'other';

export interface RentalProperty {
  id: string;
  taxProfileId: string;
  assetRecordId: string | null;
  propertyType: RentalPropertyType;
  // Address
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  stateCode: string | null;
  zipCode: string | null;
  // Financials
  grossRentalIncomeCents: number;
  mortgageInterestCents: number;
  propertyTaxCents: number;
  insuranceCents: number;
  repairsMaintenanceCents: number;
  hoaFeesCents: number;
  managementFeesCents: number;
  utilitiesCents: number;
  otherExpensesCents: number;
  // Depreciation
  acquisitionDate: string | null;
  acquisitionCostCents: number | null;
  landValueCents: number | null;
  depreciationStartDate: string | null;
  accumulatedDepreciationCents: number;
  // Usage
  personalUseDays: number;
  rentalDays: number;
  isActive: boolean;
  sortOrder: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface RentalProfile {
  properties: RentalProperty[];
}

// ─── 9. State Residency Profile ─────────────────────────────

export type ResidencyType = 'resident' | 'part_year_resident' | 'nonresident';

export interface StateResidencyPeriod {
  id: string;
  taxProfileId: string;
  stateCode: string;
  locality: string | null;
  residencyType: ResidencyType;
  startDate: string;
  endDate: string | null;
  isDomicile: boolean;
  isPrimary: boolean;
  workedInState: boolean;
  incomeEarnedInStateCents: number | null;
  hasLocalIncomeTax: boolean;
  localTaxJurisdiction: string | null;
  hasReciprocityAgreement: boolean;
  reciprocityWithState: string | null;
  allocationPercent: number;
  sortOrder: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface StateResidencyProfile {
  periods: StateResidencyPeriod[];
}

// ─── 10. Deduction Profile ──────────────────────────────────

export type DeductionMethodPreference = 'standard' | 'itemized' | 'undecided';

export interface DeductionPreferences {
  id: string;
  taxProfileId: string;
  deductionMethodPreference: DeductionMethodPreference;
  // Itemized
  mortgageInterestCents: number;
  stateLocalTaxesCents: number;
  propertyTaxesCents: number;
  charitableCashCents: number;
  charitableNoncashCents: number;
  medicalExpensesCents: number;
  studentLoanInterestCents: number;
  educatorExpensesCents: number;
  // Business
  homeOfficeDeductionCents: number;
  vehicleDeductionCents: number;
  travelDeductionCents: number;
  equipmentDeductionCents: number;
  otherBusinessDeductionCents: number;
  // Categories
  expenseCategories: string[];
  // Health
  hasHsa: boolean;
  hsaContributionCents: number;
  hasFsa: boolean;
  fsaContributionCents: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface DeductionProfile {
  preferences: DeductionPreferences;
}

// ─── 11. Special Tax Situations ─────────────────────────────

export interface SpecialTaxSituation {
  id: string;
  taxProfileId: string;
  // Foreign
  hasForeignAccounts: boolean;
  foreignAccountMaxValueCents: number | null;
  hasFbarRequirement: boolean;
  hasFatcaRequirement: boolean;
  foreignCountryCodes: string[];
  // Occupation
  isClergy: boolean;
  isMilitary: boolean;
  isActiveDuty: boolean;
  militaryCombatZone: boolean;
  isEducator: boolean;
  isFirstResponder: boolean;
  // Life events
  hadHealthCoverageGap: boolean;
  receivedAdvancePtc: boolean;
  hadStudentLoans: boolean;
  hadEducationExpenses: boolean;
  adoptedChild: boolean;
  receivedEip: boolean;
  // AMT
  isAmtLikely: boolean;
  exercisedIso: boolean;
  // Other
  hasNetOperatingLoss: boolean;
  nolCarryforwardCents: number | null;
  hasEstimatedTaxPenaltyRisk: boolean;
  hasHobbyIncome: boolean;
  hasGamblingIncome: boolean;
  hasAlimony: boolean;
  alimonyPaidCents: number;
  alimonyReceivedCents: number;
  divorceDateBefore2019: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface SpecialTaxSituationProfile {
  situation: SpecialTaxSituation;
}

// ─── Aggregate: Tax Intelligence Profile ────────────────────

export interface TaxIntelligenceProfile {
  taxProfileId: string;
  userId: string;
  taxYear: number;
  profileStatus: ProfileStatus;
  // Modules
  personal: PersonalProfile | null;
  filing: FilingProfile | null;
  household: HouseholdProfile;
  income: IncomeProfile;
  business: BusinessProfile;
  assets: AssetProfile;
  investments: InvestmentProfile;
  rentals: RentalProfile;
  stateResidency: StateResidencyProfile;
  deductions: DeductionProfile | null;
  specialSituations: SpecialTaxSituationProfile | null;
  // Scores
  completeness: ProfileCompleteness;
  confidence: ProfileConfidence;
  readiness: ProfileReadiness;
  // Meta
  createdAt: string;
  updatedAt: string;
}

// ─── Scoring Types ──────────────────────────────────────────

export interface ModuleScore {
  module: ProfileModuleName;
  label: string;
  score: number; // 0-100
  maxScore: number; // 100
  missingFields: string[];
  isRequired: boolean;
}

export interface ProfileCompleteness {
  overallScore: number; // 0-100
  modules: ModuleScore[];
  missingRequiredFields: string[];
  missingOptionalFields: string[];
  completedModules: number;
  totalModules: number;
}

export interface ConfidenceEntry {
  field: string;
  module: ProfileModuleName;
  source: DataSource;
  score: number; // 0-1
  lastUpdated: string;
  reason: string;
}

export interface ProfileConfidence {
  overallScore: number; // 0-100
  entries: ConfidenceEntry[];
  lowConfidenceCount: number;
  highConfidenceCount: number;
}

export type ReadinessBlocker = {
  module: ProfileModuleName;
  field: string;
  severity: 'blocking' | 'warning' | 'info';
  message: string;
  irsFormRef: string | null;
};

export interface ProfileReadiness {
  overallScore: number; // 0-100
  isReadyToFile: boolean;
  blockers: ReadinessBlocker[];
  warnings: ReadinessBlocker[];
  requiredFormsDetected: string[];
}

// ─── Version & Audit ────────────────────────────────────────

export interface ProfileVersion {
  id: string;
  taxProfileId: string;
  versionNumber: number;
  snapshot: TaxIntelligenceProfile;
  changeSummary: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface ProfileAuditEntry {
  id: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  profileModule: ProfileModuleName | null;
  oldData: Record<string, unknown>;
  newData: Record<string, unknown>;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

// ─── Module Data Maps (for generic operations) ──────────────

/**
 * Maps module name to the data shape that can be sent to the API for save/update.
 */
export interface ProfileModuleDataMap {
  personal: Omit<PersonalProfile, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>;
  filing: Omit<FilingProfile, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>;
  household: { members: Omit<HouseholdMember, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>[] };
  income: { sources: Omit<IncomeSource, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>[] };
  business: { businesses: Omit<BusinessProfileEntry, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>[] };
  assets: { assets: Omit<AssetRecord, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>[] };
  investments: { accounts: Omit<InvestmentAccount, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>[] };
  rentals: { properties: Omit<RentalProperty, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>[] };
  state_residency: { periods: Omit<StateResidencyPeriod, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>[] };
  deductions: Omit<DeductionPreferences, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>;
  special_situations: Omit<SpecialTaxSituation, 'id' | 'taxProfileId' | 'createdAt' | 'updatedAt'>;
}
