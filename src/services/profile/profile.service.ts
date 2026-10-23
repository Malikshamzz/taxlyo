import { SupabaseClient } from '@supabase/supabase-js';
import { Database, type Json } from '@/types/database';
import {
  TaxIntelligenceProfile,
  PersonalProfile,
  FilingProfile,
  HouseholdMember,
  QualifyingChildOtherClaimant,
  QualifyingChildSection152eProfileFacts,
  QualifyingChildTemporaryAbsencePeriod,
  QualifyingChildKidnappingProfileFacts,
  IncomeSource,
  BusinessProfileEntry,
  AssetRecord,
  InvestmentAccount,
  RentalProperty,
  StateResidencyPeriod,
  DeductionPreferences,
  SpecialTaxSituation,
  ProfileModuleName,
} from '@/types/profile.types';
import {
  personalProfileSchema,
  personalProfileDraftSchema,
  filingProfileSchema,
  filingProfileDraftSchema,
  householdProfileSchema,
  householdProfileDraftSchema,
  qualifyingChildOtherClaimantsSchema,
  qualifyingChildSection152eFactsSchema,
  qualifyingChildTemporaryAbsencePeriodsSchema,
  qualifyingChildKidnappingFactsSchema,
  incomeProfileSchema,
  incomeProfileDraftSchema,
  businessProfileSchema,
  businessProfileDraftSchema,
  assetProfileSchema,
  assetProfileDraftSchema,
  investmentProfileSchema,
  investmentProfileDraftSchema,
  rentalProfileSchema,
  rentalProfileDraftSchema,
  stateResidencyProfileSchema,
  stateResidencyProfileDraftSchema,
  deductionProfileSchema,
  deductionProfileDraftSchema,
  specialTaxSituationProfileSchema,
  specialTaxSituationProfileDraftSchema,
} from '@/schemas/profile.schemas';
import { calculateCompleteness } from '@/engines/profile/completeness.engine';
import { calculateConfidence } from '@/engines/profile/confidence.engine';
import { calculateReadiness } from '@/engines/profile/readiness.engine';
import { logProfileChange } from './profile-audit.service';
import { createVersionSnapshot as createSnapshot } from './profile-version.service';

type Tables = Database['public']['Tables'];
type TaxProfileRow = Tables['tax_profiles']['Row'];
type PersonalProfileRow = Tables['personal_profiles']['Row'];
type PersonalProfileInsert = Tables['personal_profiles']['Insert'];
type FilingProfileRow = Tables['filing_profiles']['Row'];
type FilingProfileInsert = Tables['filing_profiles']['Insert'];
type HouseholdMemberRow = Tables['household_members']['Row'];
type IncomeSourceRow = Tables['income_sources']['Row'];
type BusinessProfileRow = Tables['business_profiles']['Row'];
type AssetRecordRow = Tables['asset_records']['Row'];
type InvestmentAccountRow = Tables['investment_accounts']['Row'];
type RentalPropertyRow = Tables['rental_properties']['Row'];
type StateResidencyPeriodRow = Tables['state_residency_periods']['Row'];
type DeductionPreferencesRow = Tables['deduction_preferences']['Row'];
type DeductionPreferencesInsert = Tables['deduction_preferences']['Insert'];
type SpecialTaxSituationRow = Tables['special_tax_situations']['Row'];
type SpecialTaxSituationInsert = Tables['special_tax_situations']['Insert'];
type CollectionTableName =
  | 'household_members'
  | 'income_sources'
  | 'business_profiles'
  | 'asset_records'
  | 'investment_accounts'
  | 'rental_properties'
  | 'state_residency_periods';

type CollectionItem = { id?: string };
type DbPayload = Record<string, unknown>;

function toJson(value: unknown): Json {
  return value === undefined ? null : (value as Json);
}

function toMetadata(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

// ─── DB MAPPING HELPERS ─────────────────────────────────────

function mapPersonalDbToTs(row: PersonalProfileRow): PersonalProfile {
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    suffix: row.suffix,
    dateOfBirth: row.date_of_birth,
    ssnLast4: row.ssn_last4,
    taxCitizenshipStatus: row.tax_citizenship_status,
    taxIsBlind: row.tax_is_blind,
    phone: row.phone,
    email: row.email,
    isBlind: row.is_blind,
    isDisabled: row.is_disabled,
    isUsCitizen: row.is_us_citizen,
    isResidentAlien: row.is_resident_alien,
    hasItin: row.has_itin,
    itinLast4: row.itin_last4,
    canBeClaimedAsDependent: row.can_be_claimed_as_dependent,
    hasValidTaxpayerIdentification: row.has_valid_taxpayer_identification,
    hasValidSocialSecurityNumber: row.has_valid_social_security_number,
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPersonalTsToDb(data: Partial<PersonalProfile>): DbPayload {
  return {
    first_name: data.firstName || '',
    middle_name: data.middleName || null,
    last_name: data.lastName || '',
    suffix: data.suffix || null,
    date_of_birth: data.dateOfBirth || null,
    ssn_last4: data.ssnLast4 || null,
    tax_citizenship_status: data.taxCitizenshipStatus ?? null,
    tax_is_blind: data.taxIsBlind ?? null,
    phone: data.phone || null,
    email: data.email || null,
    is_blind: !!data.isBlind,
    is_disabled: !!data.isDisabled,
    is_us_citizen: !!data.isUsCitizen,
    is_resident_alien: !!data.isResidentAlien,
    has_itin: !!data.hasItin,
    itin_last4: data.itinLast4 || null,
    can_be_claimed_as_dependent: data.canBeClaimedAsDependent,
    // User profile writes cannot assert that an identity document was verified.
    has_valid_taxpayer_identification: null,
    has_valid_social_security_number: null,
    metadata: toJson(data.metadata || {}),
  };
}

function mapFilingDbToTs(row: FilingProfileRow): FilingProfile {
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    filingStatus: row.filing_status,
    efileConsent: row.efile_consent,
    priorYearAgiCents: row.prior_year_agi_cents,
    priorYearPin: row.prior_year_pin,
    identityProtectionPin: row.identity_protection_pin,
    directDepositRouting: row.direct_deposit_routing,
    directDepositAccount: row.direct_deposit_account,
    directDepositType: row.direct_deposit_type,
    maritalStatusAtYearEnd: row.marital_status_at_year_end,
    spouseDeathDate: row.spouse_death_date,
    remarriageDate: row.remarriage_date,
    filesJointReturn: row.files_joint_return,
    livedApartFromSpouseLastSixMonths: row.lived_apart_from_spouse_last_six_months,
    spouseWasNonresidentAlien: row.spouse_was_nonresident_alien,
    electedToTreatNonresidentSpouseAsResident: row.elected_to_treat_nonresident_spouse_as_resident,
    spouseItemizesDeductions: row.spouse_itemizes_deductions,
    eligibleToFileJointInYearOfSpouseDeath: row.eligible_to_file_joint_in_year_of_spouse_death,
    taxpayerPaidHomeCostsCents: row.taxpayer_paid_home_costs_cents,
    totalHomeCostsCents: row.total_home_costs_cents,
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapFilingTsToDb(data: Partial<FilingProfile>): DbPayload {
  return {
    filing_status: data.filingStatus,
    efile_consent: !!data.efileConsent,
    prior_year_agi_cents: data.priorYearAgiCents || null,
    prior_year_pin: data.priorYearPin || null,
    identity_protection_pin: data.identityProtectionPin || null,
    direct_deposit_routing: data.directDepositRouting || null,
    direct_deposit_account: data.directDepositAccount || null,
    direct_deposit_type: data.directDepositType || null,
    marital_status_at_year_end: data.maritalStatusAtYearEnd,
    spouse_death_date: data.spouseDeathDate,
    remarriage_date: data.remarriageDate,
    files_joint_return: data.filesJointReturn,
    lived_apart_from_spouse_last_six_months: data.livedApartFromSpouseLastSixMonths,
    spouse_was_nonresident_alien: data.spouseWasNonresidentAlien,
    elected_to_treat_nonresident_spouse_as_resident: data.electedToTreatNonresidentSpouseAsResident,
    spouse_itemizes_deductions: data.spouseItemizesDeductions,
    eligible_to_file_joint_in_year_of_spouse_death: data.eligibleToFileJointInYearOfSpouseDeath,
    taxpayer_paid_home_costs_cents: data.taxpayerPaidHomeCostsCents,
    total_home_costs_cents: data.totalHomeCostsCents,
    metadata: toJson(data.metadata || {}),
  };
}

/** Exported for profile contract tests; production reads use the owner-scoped profile service. */
export function mapHouseholdMemberDbToTs(row: HouseholdMemberRow): HouseholdMember {
  const otherClaimantsParse = row.qualifying_child_other_claimants === null
    ? null
    : qualifyingChildOtherClaimantsSchema.safeParse(row.qualifying_child_other_claimants);
  const otherClaimants = otherClaimantsParse?.success ? otherClaimantsParse.data : null;
  const section152eFactsParse = row.qualifying_child_section152e_facts === null
    ? null
    : qualifyingChildSection152eFactsSchema.safeParse(row.qualifying_child_section152e_facts);
  const section152eFacts = section152eFactsParse?.success
    ? section152eFactsParse.data as QualifyingChildSection152eProfileFacts
    : row.qualifying_child_section152e_facts === null ? null : {};
  const temporaryAbsencePeriodsParse = row.qualifying_child_temporary_absence_periods === null
    ? null
    : qualifyingChildTemporaryAbsencePeriodsSchema.safeParse(row.qualifying_child_temporary_absence_periods);
  const temporaryAbsencePeriods = temporaryAbsencePeriodsParse?.success
    ? temporaryAbsencePeriodsParse.data as QualifyingChildTemporaryAbsencePeriod[] | null
    : row.qualifying_child_temporary_absence_periods === null ? null : [];
  const kidnappingFactsParse = row.qualifying_child_kidnapping_facts === null
    ? null
    : qualifyingChildKidnappingFactsSchema.safeParse(row.qualifying_child_kidnapping_facts);
  const kidnappingFacts = kidnappingFactsParse?.success
    ? kidnappingFactsParse.data as QualifyingChildKidnappingProfileFacts | null
    : row.qualifying_child_kidnapping_facts === null ? null : {};
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    relationship: row.relationship,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    suffix: row.suffix,
    dateOfBirth: row.date_of_birth,
    taxCitizenshipStatus: row.tax_citizenship_status,
    taxIsBlind: row.tax_is_blind,
    dateOfDeath: row.date_of_death,
    wasAliveAtTaxYearEnd: row.was_alive_at_tax_year_end,
    qualifyingChildResidencyException: row.qualifying_child_residency_exception,
    qualifyingChildPlacementType: row.qualifying_child_placement_type,
    qualifyingChildPlacementDate: row.qualifying_child_placement_date,
    residencyNightsWithTaxpayerSincePlacement: row.residency_nights_since_placement,
    qualifyingChildRequiredHospitalStay: row.qualifying_child_required_hospital_stay,
    qualifyingChildHospitalFirstNight: row.qualifying_child_hospital_first_night,
    qualifyingChildFirstNightHomeAfterHospital: row.qualifying_child_first_night_home_after_hospital,
    qualifyingChildHospitalNightsWithTaxpayer: row.qualifying_child_hospital_nights_with_taxpayer,
    qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: row.qualifying_child_would_have_resided_but_for_hospitalization,
    qualifyingChildTemporaryAbsencePeriods: temporaryAbsencePeriods,
    qualifyingChildKidnappingFacts: kidnappingFacts,
    qualifyingChildTiebreakerNightsWithTaxpayer: row.qualifying_child_tiebreaker_nights_with_taxpayer,
    qualifyingChildOtherClaimantsInventoryComplete: otherClaimantsParse && !otherClaimantsParse.success
      ? false
      : row.qualifying_child_other_claimants_inventory_complete,
    qualifyingChildOtherClaimants: otherClaimants as QualifyingChildOtherClaimant[] | null,
    qualifyingChildSection152eFacts: section152eFacts,
    isTaxpayerBiologicalOrAdoptiveParent: row.is_taxpayer_biological_or_adoptive_parent,
    isSpouseBiologicalOrAdoptiveParent: row.is_spouse_biological_or_adoptive_parent,
    ssnLast4: row.ssn_last4,
    isDependent: row.is_dependent,
    isQualifyingChild: row.is_qualifying_child,
    isQualifyingRelative: row.is_qualifying_relative,
    isDisabled: row.is_disabled,
    isBlind: row.is_blind,
    isStudent: row.is_student,
    monthsLivedInHome: row.months_lived_in_home,
    grossIncomeCents: row.gross_income_cents,
    livesWithTaxpayer: row.lives_with_taxpayer,
    citizenship: row.citizenship,
    residencyNightsWithTaxpayer: row.residency_nights_with_taxpayer,
    fullTimeStudentMonths: row.full_time_student_months,
    isPermanentlyAndTotallyDisabled: row.is_permanently_and_totally_disabled,
    totalSupportCents: row.total_support_cents,
    supportProvidedByTaxpayerCents: row.support_provided_by_taxpayer_cents,
    supportProvidedByMemberCents: row.support_provided_by_member_cents,
    filedJointReturn: row.filed_joint_return,
    jointReturnOnlyForRefund: row.joint_return_only_for_refund,
    hasValidTaxpayerIdentification: row.has_valid_taxpayer_identification,
    hasValidSocialSecurityNumber: row.has_valid_social_security_number,
    relationshipValidUnderLocalLaw: row.relationship_valid_under_local_law,
    isQualifyingChildOfAnotherTaxpayer: row.is_qualifying_child_of_another_taxpayer,
    isDesignatedClaimantUnderMultipleSupportAgreement: row.is_designated_claimant_under_multiple_support_agreement,
    sortOrder: row.sort_order,
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Keeps exact zero-dollar household facts intact for the legal tax resolver.
 * Exported for contract tests; callers should use the profile service APIs.
 */
export function mapHouseholdMemberTsToDb(data: Partial<HouseholdMember>): DbPayload {
  return {
    relationship: data.relationship,
    first_name: data.firstName,
    middle_name: data.middleName || null,
    last_name: data.lastName,
    suffix: data.suffix || null,
    date_of_birth: data.dateOfBirth || null,
    tax_citizenship_status: data.taxCitizenshipStatus ?? null,
    tax_is_blind: data.taxIsBlind ?? null,
    date_of_death: data.dateOfDeath || null,
    was_alive_at_tax_year_end: data.wasAliveAtTaxYearEnd ?? null,
    qualifying_child_residency_exception: data.qualifyingChildResidencyException ?? null,
    qualifying_child_placement_type: data.qualifyingChildPlacementType ?? null,
    qualifying_child_placement_date: data.qualifyingChildPlacementDate ?? null,
    residency_nights_since_placement: data.residencyNightsWithTaxpayerSincePlacement ?? null,
    qualifying_child_required_hospital_stay: data.qualifyingChildRequiredHospitalStay ?? null,
    qualifying_child_hospital_first_night: data.qualifyingChildHospitalFirstNight ?? null,
    qualifying_child_first_night_home_after_hospital: data.qualifyingChildFirstNightHomeAfterHospital ?? null,
    qualifying_child_hospital_nights_with_taxpayer: data.qualifyingChildHospitalNightsWithTaxpayer ?? null,
    qualifying_child_would_have_resided_but_for_hospitalization: data.qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization ?? null,
    qualifying_child_temporary_absence_periods: toJson(data.qualifyingChildTemporaryAbsencePeriods ?? null),
    qualifying_child_kidnapping_facts: toJson(data.qualifyingChildKidnappingFacts ?? null),
    qualifying_child_tiebreaker_nights_with_taxpayer: data.qualifyingChildTiebreakerNightsWithTaxpayer ?? null,
    qualifying_child_other_claimants_inventory_complete: data.qualifyingChildOtherClaimantsInventoryComplete ?? null,
    qualifying_child_other_claimants: toJson(data.qualifyingChildOtherClaimants ?? null),
    qualifying_child_section152e_facts: toJson(data.qualifyingChildSection152eFacts ?? null),
    is_taxpayer_biological_or_adoptive_parent: data.isTaxpayerBiologicalOrAdoptiveParent ?? null,
    is_spouse_biological_or_adoptive_parent: data.isSpouseBiologicalOrAdoptiveParent ?? null,
    ssn_last4: data.ssnLast4 || null,
    is_dependent: !!data.isDependent,
    is_qualifying_child: !!data.isQualifyingChild,
    is_qualifying_relative: !!data.isQualifyingRelative,
    is_disabled: !!data.isDisabled,
    is_blind: !!data.isBlind,
    is_student: !!data.isStudent,
    months_lived_in_home: data.monthsLivedInHome ?? null,
    gross_income_cents: data.grossIncomeCents ?? null,
    lives_with_taxpayer: !!data.livesWithTaxpayer,
    citizenship: data.citizenship || 'us_citizen',
    residency_nights_with_taxpayer: data.residencyNightsWithTaxpayer,
    full_time_student_months: data.fullTimeStudentMonths,
    is_permanently_and_totally_disabled: data.isPermanentlyAndTotallyDisabled,
    total_support_cents: data.totalSupportCents,
    support_provided_by_taxpayer_cents: data.supportProvidedByTaxpayerCents,
    support_provided_by_member_cents: data.supportProvidedByMemberCents,
    filed_joint_return: data.filedJointReturn,
    joint_return_only_for_refund: data.jointReturnOnlyForRefund,
    // Identity validity is controlled by the separate evidence-review path.
    has_valid_taxpayer_identification: null,
    has_valid_social_security_number: null,
    relationship_valid_under_local_law: data.relationshipValidUnderLocalLaw,
    is_qualifying_child_of_another_taxpayer: data.isQualifyingChildOfAnotherTaxpayer,
    is_designated_claimant_under_multiple_support_agreement: data.isDesignatedClaimantUnderMultipleSupportAgreement,
    sort_order: data.sortOrder || 0,
    metadata: toJson(data.metadata || {}),
  };
}

function mapIncomeSourceDbToTs(row: IncomeSourceRow): IncomeSource {
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    businessProfileId: row.business_profile_id,
    incomeType: row.income_type,
    payerName: row.payer_name,
    amountCents: Number(row.amount_cents),
    federalTaxWithheldCents: Number(row.federal_tax_withheld_cents),
    stateTaxWithheldCents: Number(row.state_tax_withheld_cents),
    currency: row.currency,
    stateCode: row.state_code,
    locality: row.locality,
    isRecurring: row.is_recurring,
    recurringFrequency: row.recurring_frequency,
    taxYearEarned: row.tax_year_earned,
    description: row.description,
    dataSource: row.data_source,
    confidenceScore: row.confidence_score ? Number(row.confidence_score) : null,
    sortOrder: row.sort_order,
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapIncomeSourceTsToDb(data: Partial<IncomeSource>): DbPayload {
  return {
    business_profile_id: data.businessProfileId || null,
    income_type: data.incomeType,
    payer_name: data.payerName || null,
    amount_cents: data.amountCents || 0,
    federal_tax_withheld_cents: data.federalTaxWithheldCents || 0,
    state_tax_withheld_cents: data.stateTaxWithheldCents || 0,
    currency: data.currency || 'USD',
    state_code: data.stateCode || null,
    locality: data.locality || null,
    is_recurring: !!data.isRecurring,
    recurring_frequency: data.recurringFrequency || null,
    tax_year_earned: data.taxYearEarned || null,
    description: data.description || null,
    data_source: data.dataSource || 'user_entered',
    confidence_score: data.confidenceScore || null,
    sort_order: data.sortOrder || 0,
    metadata: toJson(data.metadata || {}),
  };
}

function mapBusinessDbToTs(row: BusinessProfileRow): BusinessProfileEntry {
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    businessEntityId: row.business_entity_id,
    businessName: row.business_name,
    entityType: row.entity_type,
    taxClassification: row.tax_classification,
    industry: row.industry,
    occupation: row.occupation,
    naicsCode: row.naics_code,
    businessActivity: row.business_activity,
    isCreator: row.is_creator,
    isAgency: row.is_agency,
    isRealtor: row.is_realtor,
    isTrucker: row.is_trucker,
    isFarmer: row.is_farmer,
    isFisherman: row.is_fisherman,
    isAirbnbHost: row.is_airbnb_host,
    einLast4: row.ein_last4,
    stateOfFormation: row.state_of_formation,
    startDate: row.start_date,
    endDate: row.end_date,
    usesHomeOffice: row.uses_home_office,
    homeOfficeSqft: row.home_office_sqft,
    homeTotalSqft: row.home_total_sqft,
    accountingMethod: row.accounting_method,
    hasEmployees: row.has_employees,
    has1099Contractors: row.has_1099_contractors,
    sortOrder: row.sort_order,
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapBusinessTsToDb(data: Partial<BusinessProfileEntry>): DbPayload {
  return {
    business_entity_id: data.businessEntityId || null,
    business_name: data.businessName || null,
    entity_type: data.entityType,
    tax_classification: data.taxClassification,
    industry: data.industry || null,
    occupation: data.occupation || null,
    naics_code: data.naicsCode || null,
    business_activity: data.businessActivity || null,
    is_creator: !!data.isCreator,
    is_agency: !!data.isAgency,
    is_realtor: !!data.isRealtor,
    is_trucker: !!data.isTrucker,
    is_farmer: !!data.isFarmer,
    is_fisherman: !!data.isFisherman,
    is_airbnb_host: !!data.isAirbnbHost,
    ein_last4: data.einLast4 || null,
    state_of_formation: data.stateOfFormation || null,
    start_date: data.startDate || null,
    end_date: data.endDate || null,
    uses_home_office: !!data.usesHomeOffice,
    home_office_sqft: data.homeOfficeSqft || null,
    home_total_sqft: data.homeTotalSqft || null,
    accounting_method: data.accountingMethod || 'cash',
    has_employees: !!data.hasEmployees,
    has_1099_contractors: !!data.has1099Contractors,
    sort_order: data.sortOrder || 0,
    metadata: toJson(data.metadata || {}),
  };
}

function mapAssetDbToTs(row: AssetRecordRow): AssetRecord {
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    assetType: row.asset_type,
    description: row.description,
    acquisitionDate: row.acquisition_date,
    acquisitionCostCents: row.acquisition_cost_cents ? Number(row.acquisition_cost_cents) : null,
    currentValueCents: row.current_value_cents ? Number(row.current_value_cents) : null,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    city: row.city,
    stateCode: row.state_code,
    zipCode: row.zip_code,
    vehicleYear: row.vehicle_year,
    vehicleMake: row.vehicle_make,
    vehicleModel: row.vehicle_model,
    businessUsePercentage: row.business_use_percentage ? Number(row.business_use_percentage) : null,
    totalMilesDriven: row.total_miles_driven,
    businessMilesDriven: row.business_miles_driven,
    isDepreciable: row.is_depreciable,
    depreciationMethod: row.depreciation_method,
    usefulLifeYears: row.useful_life_years,
    accumulatedDepreciationCents: row.accumulated_depreciation_cents ? Number(row.accumulated_depreciation_cents) : null,
    sortOrder: row.sort_order,
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAssetTsToDb(data: Partial<AssetRecord>): DbPayload {
  return {
    asset_type: data.assetType,
    description: data.description,
    acquisition_date: data.acquisitionDate || null,
    acquisition_cost_cents: data.acquisitionCostCents || null,
    current_value_cents: data.currentValueCents || null,
    address_line1: data.addressLine1 || null,
    address_line2: data.addressLine2 || null,
    city: data.city || null,
    state_code: data.stateCode || null,
    zip_code: data.zipCode || null,
    vehicle_year: data.vehicleYear || null,
    vehicle_make: data.vehicleMake || null,
    vehicle_model: data.vehicleModel || null,
    business_use_percentage: data.businessUsePercentage || null,
    total_miles_driven: data.totalMilesDriven || null,
    business_miles_driven: data.businessMilesDriven || null,
    is_depreciable: !!data.isDepreciable,
    depreciation_method: data.depreciationMethod || null,
    useful_life_years: data.usefulLifeYears || null,
    accumulated_depreciation_cents: data.accumulatedDepreciationCents || null,
    sort_order: data.sortOrder || 0,
    metadata: toJson(data.metadata || {}),
  };
}

function mapInvestmentDbToTs(row: InvestmentAccountRow): InvestmentAccount {
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    accountType: row.account_type,
    institutionName: row.institution_name,
    accountNickname: row.account_nickname,
    accountLast4: row.account_last4,
    balanceCents: row.balance_cents ? Number(row.balance_cents) : null,
    costBasisCents: row.cost_basis_cents ? Number(row.cost_basis_cents) : null,
    annualContributionCents: Number(row.annual_contribution_cents),
    employerMatchCents: Number(row.employer_match_cents),
    catchUpContributionCents: Number(row.catch_up_contribution_cents),
    contributionType: row.contribution_type,
    distributionAmountCents: Number(row.distribution_amount_cents),
    isEarlyDistribution: row.is_early_distribution,
    isRothConversion: row.is_roth_conversion,
    realizedGainsCents: Number(row.realized_gains_cents),
    realizedLossesCents: Number(row.realized_losses_cents),
    hasWashSales: row.has_wash_sales,
    currency: row.currency,
    sortOrder: row.sort_order,
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapInvestmentTsToDb(data: Partial<InvestmentAccount>): DbPayload {
  return {
    account_type: data.accountType,
    institution_name: data.institutionName || null,
    account_nickname: data.accountNickname || null,
    account_last4: data.accountLast4 || null,
    balance_cents: data.balanceCents || null,
    cost_basis_cents: data.costBasisCents || null,
    annual_contribution_cents: data.annualContributionCents || 0,
    employer_match_cents: data.employerMatchCents || 0,
    catch_up_contribution_cents: data.catchUpContributionCents || 0,
    contribution_type: data.contributionType || null,
    distribution_amount_cents: data.distributionAmountCents || 0,
    is_early_distribution: !!data.isEarlyDistribution,
    is_roth_conversion: !!data.isRothConversion,
    realized_gains_cents: data.realizedGainsCents || 0,
    realized_losses_cents: data.realizedLossesCents || 0,
    has_wash_sales: !!data.hasWashSales,
    currency: data.currency || 'USD',
    sort_order: data.sortOrder || 0,
    metadata: toJson(data.metadata || {}),
  };
}

function mapRentalDbToTs(row: RentalPropertyRow): RentalProperty {
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    assetRecordId: row.asset_record_id,
    propertyType: row.property_type,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    city: row.city,
    stateCode: row.state_code,
    zipCode: row.zip_code,
    grossRentalIncomeCents: Number(row.gross_rental_income_cents),
    mortgageInterestCents: Number(row.mortgage_interest_cents),
    propertyTaxCents: Number(row.property_tax_cents),
    insuranceCents: Number(row.insurance_cents),
    repairsMaintenanceCents: Number(row.repairs_maintenance_cents),
    hoaFeesCents: Number(row.hoa_fees_cents),
    managementFeesCents: Number(row.management_fees_cents),
    utilitiesCents: Number(row.utilities_cents),
    otherExpensesCents: Number(row.other_expenses_cents),
    acquisitionDate: row.acquisition_date,
    acquisitionCostCents: row.acquisition_cost_cents ? Number(row.acquisition_cost_cents) : null,
    landValueCents: row.land_value_cents ? Number(row.land_value_cents) : null,
    depreciationStartDate: row.depreciation_start_date,
    accumulatedDepreciationCents: Number(row.accumulated_depreciation_cents),
    personalUseDays: row.personal_use_days,
    rentalDays: row.rental_days,
    isActive: row.is_active,
    sortOrder: row.sort_order,
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRentalTsToDb(data: Partial<RentalProperty>): DbPayload {
  return {
    asset_record_id: data.assetRecordId || null,
    property_type: data.propertyType || 'residential',
    address_line1: data.addressLine1 || null,
    address_line2: data.addressLine2 || null,
    city: data.city || null,
    state_code: data.stateCode || null,
    zip_code: data.zipCode || null,
    gross_rental_income_cents: data.grossRentalIncomeCents || 0,
    mortgage_interest_cents: data.mortgageInterestCents || 0,
    property_tax_cents: data.propertyTaxCents || 0,
    insurance_cents: data.insuranceCents || 0,
    repairs_maintenance_cents: data.repairsMaintenanceCents || 0,
    hoa_fees_cents: data.hoaFeesCents || 0,
    management_fees_cents: data.managementFeesCents || 0,
    utilities_cents: data.utilitiesCents || 0,
    other_expenses_cents: data.otherExpensesCents || 0,
    acquisition_date: data.acquisitionDate || null,
    acquisition_cost_cents: data.acquisitionCostCents || null,
    land_value_cents: data.landValueCents || null,
    depreciation_start_date: data.depreciationStartDate || null,
    accumulated_depreciation_cents: data.accumulatedDepreciationCents || 0,
    personal_use_days: data.personalUseDays || 0,
    rental_days: data.rentalDays || 0,
    is_active: data.isActive !== false,
    sort_order: data.sortOrder || 0,
    metadata: toJson(data.metadata || {}),
  };
}

function mapResidencyDbToTs(row: StateResidencyPeriodRow): StateResidencyPeriod {
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    stateCode: row.state_code,
    locality: row.locality,
    residencyType: row.residency_type,
    startDate: row.start_date,
    endDate: row.end_date,
    isDomicile: row.is_domicile,
    isPrimary: row.is_primary,
    workedInState: row.worked_in_state,
    incomeEarnedInStateCents: row.income_earned_in_state_cents ? Number(row.income_earned_in_state_cents) : null,
    hasLocalIncomeTax: row.has_local_income_tax,
    localTaxJurisdiction: row.local_tax_jurisdiction,
    hasReciprocityAgreement: row.has_reciprocity_agreement,
    reciprocityWithState: row.reciprocity_with_state,
    allocationPercent: Number(row.allocation_percent),
    sortOrder: row.sort_order,
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapResidencyTsToDb(data: Partial<StateResidencyPeriod>): DbPayload {
  return {
    state_code: data.stateCode,
    locality: data.locality || null,
    residency_type: data.residencyType,
    start_date: data.startDate,
    end_date: data.endDate || null,
    is_domicile: !!data.isDomicile,
    is_primary: !!data.isPrimary,
    worked_in_state: !!data.workedInState,
    income_earned_in_state_cents: data.incomeEarnedInStateCents || null,
    has_local_income_tax: !!data.hasLocalIncomeTax,
    local_tax_jurisdiction: data.localTaxJurisdiction || null,
    has_reciprocity_agreement: !!data.hasReciprocityAgreement,
    reciprocity_with_state: data.reciprocityWithState || null,
    allocation_percent: data.allocationPercent || 1.0,
    sort_order: data.sortOrder || 0,
    metadata: toJson(data.metadata || {}),
  };
}

function mapDeductionsDbToTs(row: DeductionPreferencesRow): DeductionPreferences {
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    deductionMethodPreference: row.deduction_method_preference,
    mortgageInterestCents: Number(row.mortgage_interest_cents),
    stateLocalTaxesCents: Number(row.state_local_taxes_cents),
    propertyTaxesCents: Number(row.property_taxes_cents),
    charitableCashCents: Number(row.charitable_cash_cents),
    charitableNoncashCents: Number(row.charitable_noncash_cents),
    medicalExpensesCents: Number(row.medical_expenses_cents),
    studentLoanInterestCents: Number(row.student_loan_interest_cents),
    educatorExpensesCents: Number(row.educator_expenses_cents),
    homeOfficeDeductionCents: Number(row.home_office_deduction_cents),
    vehicleDeductionCents: Number(row.vehicle_deduction_cents),
    travelDeductionCents: Number(row.travel_deduction_cents),
    equipmentDeductionCents: Number(row.equipment_deduction_cents),
    otherBusinessDeductionCents: Number(row.other_business_deduction_cents),
    expenseCategories: row.expense_categories || [],
    hasHsa: row.has_hsa,
    hsaContributionCents: Number(row.hsa_contribution_cents),
    hasFsa: row.has_fsa,
    fsaContributionCents: Number(row.fsa_contribution_cents),
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDeductionsTsToDb(data: Partial<DeductionPreferences>): DbPayload {
  return {
    deduction_method_preference: data.deductionMethodPreference || 'undecided',
    mortgage_interest_cents: data.mortgageInterestCents || 0,
    state_local_taxes_cents: data.stateLocalTaxesCents || 0,
    property_taxes_cents: data.propertyTaxesCents || 0,
    charitable_cash_cents: data.charitableCashCents || 0,
    charitable_noncash_cents: data.charitableNoncashCents || 0,
    medical_expenses_cents: data.medicalExpensesCents || 0,
    student_loan_interest_cents: data.studentLoanInterestCents || 0,
    educator_expenses_cents: data.educatorExpensesCents || 0,
    home_office_deduction_cents: data.homeOfficeDeductionCents || 0,
    vehicle_deduction_cents: data.vehicleDeductionCents || 0,
    travel_deduction_cents: data.travelDeductionCents || 0,
    equipment_deduction_cents: data.equipmentDeductionCents || 0,
    other_business_deduction_cents: data.otherBusinessDeductionCents || 0,
    expense_categories: data.expenseCategories || [],
    has_hsa: !!data.hasHsa,
    hsa_contribution_cents: data.hsaContributionCents || 0,
    has_fsa: !!data.hasFsa,
    fsa_contribution_cents: data.fsaContributionCents || 0,
    metadata: toJson(data.metadata || {}),
  };
}

function mapSpecialSituationsDbToTs(row: SpecialTaxSituationRow): SpecialTaxSituation {
  return {
    id: row.id,
    taxProfileId: row.tax_profile_id,
    hasForeignAccounts: row.has_foreign_accounts,
    foreignAccountMaxValueCents: row.foreign_account_max_value_cents ? Number(row.foreign_account_max_value_cents) : null,
    hasFbarRequirement: row.has_fbar_requirement,
    hasFatcaRequirement: row.has_fatca_requirement,
    foreignCountryCodes: row.foreign_country_codes || [],
    isClergy: row.is_clergy,
    isMilitary: row.is_military,
    isActiveDuty: row.is_active_duty,
    militaryCombatZone: row.military_combat_zone,
    isEducator: row.is_educator,
    isFirstResponder: row.is_first_responder,
    hadHealthCoverageGap: row.had_health_coverage_gap,
    receivedAdvancePtc: row.received_advance_ptc,
    hadStudentLoans: row.had_student_loans,
    hadEducationExpenses: row.had_education_expenses,
    adoptedChild: row.adopted_child,
    receivedEip: row.received_eip,
    isAmtLikely: row.is_amt_likely,
    exercisedIso: row.exercised_iso,
    hasNetOperatingLoss: row.has_net_operating_loss,
    nolCarryforwardCents: row.nol_carryforward_cents ? Number(row.nol_carryforward_cents) : null,
    hasEstimatedTaxPenaltyRisk: row.has_estimated_tax_penalty_risk,
    hasHobbyIncome: row.has_hobby_income,
    hasGamblingIncome: row.has_gambling_income,
    hasAlimony: row.has_alimony,
    alimonyPaidCents: Number(row.alimony_paid_cents),
    alimonyReceivedCents: Number(row.alimony_received_cents),
    divorceDateBefore2019: row.divorce_date_before_2019,
    metadata: toMetadata(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSpecialSituationsTsToDb(data: Partial<SpecialTaxSituation>): DbPayload {
  return {
    has_foreign_accounts: !!data.hasForeignAccounts,
    foreign_account_max_value_cents: data.foreignAccountMaxValueCents || null,
    has_fbar_requirement: !!data.hasFbarRequirement,
    has_fatca_requirement: !!data.hasFatcaRequirement,
    foreign_country_codes: data.foreignCountryCodes || [],
    is_clergy: !!data.isClergy,
    is_military: !!data.isMilitary,
    is_active_duty: !!data.isActiveDuty,
    military_combat_zone: !!data.militaryCombatZone,
    is_educator: !!data.isEducator,
    is_first_responder: !!data.isFirstResponder,
    had_health_coverage_gap: !!data.hadHealthCoverageGap,
    received_advance_ptc: !!data.receivedAdvancePtc,
    had_student_loans: !!data.hadStudentLoans,
    had_education_expenses: !!data.hadEducationExpenses,
    adopted_child: !!data.adoptedChild,
    received_eip: !!data.receivedEip,
    is_amt_likely: !!data.isAmtLikely,
    exercised_iso: !!data.exercisedIso,
    has_net_operating_loss: !!data.hasNetOperatingLoss,
    nol_carryforward_cents: data.nolCarryforwardCents || null,
    has_estimated_tax_penalty_risk: !!data.hasEstimatedTaxPenaltyRisk,
    has_hobby_income: !!data.hasHobbyIncome,
    has_gambling_income: !!data.hasGamblingIncome,
    has_alimony: !!data.hasAlimony,
    alimony_paid_cents: data.alimonyPaidCents || 0,
    alimony_received_cents: data.alimonyReceivedCents || 0,
    divorce_date_before_2019: !!data.divorceDateBefore2019,
    metadata: toJson(data.metadata || {}),
  };
}

// ─── COLLECTION UPSERT DIF HELPER ───────────────────────────

async function upsertCollection<TItem extends CollectionItem>(
  supabase: SupabaseClient<Database>,
  tableName: CollectionTableName,
  taxProfileId: string,
  items: TItem[],
  dbMapFn: (item: TItem) => DbPayload
): Promise<void> {
  const { data: dbItems, error: fetchError } = await supabase
    .from(tableName)
    .select('id')
    .eq('tax_profile_id', taxProfileId);

  if (fetchError) throw new Error(`Fetch collection error in ${tableName}: ${fetchError.message}`);

  const dbIds = new Set((dbItems || []).map((item) => item.id));
  const incomingIds = new Set(items.filter((item) => !!item.id).map((item) => item.id));

  // 1. Identify items to delete
  const idsToDelete = Array.from(dbIds).filter((id) => !incomingIds.has(id));
  if (idsToDelete.length > 0) {
    const { error: deleteError } = await supabase
      .from(tableName)
      .delete()
      .in('id', idsToDelete);
    if (deleteError) throw new Error(`Delete collection error in ${tableName}: ${deleteError.message}`);
  }

  // 2. Prepare upsert payload
  const itemsToUpsert = items.map((item) => {
    const mapped = dbMapFn(item);
    return {
      ...mapped,
      tax_profile_id: taxProfileId,
      ...(item.id ? { id: item.id } : {}),
    };
  });

  if (itemsToUpsert.length > 0) {
    const { error: upsertError } = await supabase
      .from(tableName)
      .upsert(itemsToUpsert);
    if (upsertError) throw new Error(`Upsert collection error in ${tableName}: ${upsertError.message}`);
  }
}

// ─── CORE PROFILE SERVICES ──────────────────────────────────

/**
 * Loads the full profile (all 11 modules + scores) for a user and tax year.
 * Creates defaults for missing singular profile records.
 */
export async function loadFullProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
  taxYear: number
): Promise<TaxIntelligenceProfile> {
  // 1. Find or create tax_profiles baseline record
  const { data: loadedTaxProfile, error: profileError } = await supabase
    .from('tax_profiles')
    .select('*')
    .eq('user_id', userId)
    .eq('tax_year', taxYear)
    .neq('status', 'archived')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Failed to load tax profile: ${profileError.message}`);
  }

  let taxProfile: TaxProfileRow | null = loadedTaxProfile;
  if (!taxProfile) {
    // Create new tax profile
    const { data: newProfile, error: createError } = await supabase
      .from('tax_profiles')
      .insert({
        user_id: userId,
        tax_year: taxYear,
        filing_status: 'single',
        primary_state_code: 'US', // default placeholder
        status: 'draft',
        currency: 'USD',
      })
      .select()
      .single();

    if (createError) {
      throw new Error(`Failed to initialize tax profile: ${createError.message}`);
    }
    taxProfile = newProfile;
  }

  const taxProfileId = taxProfile.id;

  // 2. Load all 11 modules in parallel
  const [
    personalResult,
    filingResult,
    householdResult,
    incomeResult,
    businessResult,
    assetResult,
    investmentResult,
    rentalResult,
    residencyResult,
    deductionsResult,
    specialResult,
  ] = await Promise.all([
    supabase.from('personal_profiles').select('*').eq('tax_profile_id', taxProfileId).maybeSingle(),
    supabase.from('filing_profiles').select('*').eq('tax_profile_id', taxProfileId).maybeSingle(),
    supabase.from('household_members').select('*').eq('tax_profile_id', taxProfileId).order('sort_order', { ascending: true }),
    supabase.from('income_sources').select('*').eq('tax_profile_id', taxProfileId).order('sort_order', { ascending: true }),
    supabase.from('business_profiles').select('*').eq('tax_profile_id', taxProfileId).order('sort_order', { ascending: true }),
    supabase.from('asset_records').select('*').eq('tax_profile_id', taxProfileId).order('sort_order', { ascending: true }),
    supabase.from('investment_accounts').select('*').eq('tax_profile_id', taxProfileId).order('sort_order', { ascending: true }),
    supabase.from('rental_properties').select('*').eq('tax_profile_id', taxProfileId).order('sort_order', { ascending: true }),
    supabase.from('state_residency_periods').select('*').eq('tax_profile_id', taxProfileId).order('sort_order', { ascending: true }),
    supabase.from('deduction_preferences').select('*').eq('tax_profile_id', taxProfileId).maybeSingle(),
    supabase.from('special_tax_situations').select('*').eq('tax_profile_id', taxProfileId).maybeSingle(),
  ]);

  // Handle errors
  if (personalResult.error) throw personalResult.error;
  if (filingResult.error) throw filingResult.error;
  if (householdResult.error) throw householdResult.error;
  if (incomeResult.error) throw incomeResult.error;
  if (businessResult.error) throw businessResult.error;
  if (assetResult.error) throw assetResult.error;
  if (investmentResult.error) throw investmentResult.error;
  if (rentalResult.error) throw rentalResult.error;
  if (residencyResult.error) throw residencyResult.error;
  if (deductionsResult.error) throw deductionsResult.error;
  if (specialResult.error) throw specialResult.error;

  // 3. Initialize missing singular records with defaults
  const personal = personalResult.data ? mapPersonalDbToTs(personalResult.data) : null;
  const filing = filingResult.data ? mapFilingDbToTs(filingResult.data) : null;
  const deductions: import('@/types/profile.types').DeductionProfile | null = deductionsResult.data
    ? { preferences: mapDeductionsDbToTs(deductionsResult.data) }
    : null;
  const specialSituations = specialResult.data ? { situation: mapSpecialSituationsDbToTs(specialResult.data) } : null;

  // 4. Construct lists
  const household = {
    members: (householdResult.data || []).map(mapHouseholdMemberDbToTs),
  };
  const income = {
    sources: (incomeResult.data || []).map(mapIncomeSourceDbToTs),
  };
  const business = {
    businesses: (businessResult.data || []).map(mapBusinessDbToTs),
  };
  const assets = {
    assets: (assetResult.data || []).map(mapAssetDbToTs),
  };
  const investments = {
    accounts: (investmentResult.data || []).map(mapInvestmentDbToTs),
  };
  const rentals = {
    properties: (rentalResult.data || []).map(mapRentalDbToTs),
  };
  const stateResidency = {
    periods: (residencyResult.data || []).map(mapResidencyDbToTs),
  };

  // 5. Build full composite object
  const profileObjectStub: Omit<TaxIntelligenceProfile, 'completeness' | 'confidence' | 'readiness'> = {
    taxProfileId,
    userId,
    taxYear,
    profileStatus: taxProfile.profile_status,
    personal,
    filing,
    household,
    income,
    business,
    assets,
    investments,
    rentals,
    stateResidency,
    deductions,
    specialSituations,
    createdAt: taxProfile.created_at,
    updatedAt: taxProfile.updated_at,
  };

  // Temporary calculate scores to update db
  const stubProfile = profileObjectStub as TaxIntelligenceProfile;
  const completeness = calculateCompleteness(stubProfile);
  const confidence = calculateConfidence(stubProfile);
  const readiness = calculateReadiness(stubProfile);

  // 6. Persist calculated scores in db
  const { error: updateScoresError } = await supabase
    .from('tax_profiles')
    .update({
      completeness_score: completeness.overallScore,
      confidence_score: confidence.overallScore,
      readiness_score: readiness.overallScore,
    })
    .eq('id', taxProfileId);

  if (updateScoresError) {
    console.error('Failed to update tax profile intelligence scores:', updateScoresError.message);
  }

  return {
    ...stubProfile,
    completeness,
    confidence,
    readiness,
  };
}

/**
 * Saves/updates a single profile module. Validates with Zod, tracks audit changes,
 * recalculates completeness/confidence/readiness, and updates the db scores.
 */
export async function saveModule(
  supabase: SupabaseClient<Database>,
  userId: string,
  taxYear: number,
  moduleName: ProfileModuleName,
  data: unknown,
  isDraft = true
): Promise<{ success: boolean; scores: { completeness: number; confidence: number; readiness: number } }> {
  // 1. Get the current taxProfileId
  const { data: taxProfile, error: profileError } = await supabase
    .from('tax_profiles')
    .select('id, profile_status')
    .eq('user_id', userId)
    .eq('tax_year', taxYear)
    .neq('status', 'archived')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Failed to load tax profile: ${profileError.message}`);
  }

  const resolvedTaxProfile = taxProfile ?? await (async () => {
    const initializedProfile = await loadFullProfile(supabase, userId, taxYear);
    return {
      id: initializedProfile.taxProfileId,
      profile_status: initializedProfile.profileStatus,
    };
  })();

  if (!resolvedTaxProfile) {
    throw new Error('Failed to initialize tax profile');
  }

  const taxProfileId = resolvedTaxProfile.id;

  // 2. Validate using the appropriate Zod Schema
  let validatedData: unknown;
  if (moduleName === 'personal') {
    const schema = isDraft ? personalProfileDraftSchema : personalProfileSchema;
    validatedData = schema.parse(data);
  } else if (moduleName === 'filing') {
    const schema = isDraft ? filingProfileDraftSchema : filingProfileSchema;
    validatedData = schema.parse(data);
  } else if (moduleName === 'household') {
    const schema = isDraft ? householdProfileDraftSchema : householdProfileSchema;
    validatedData = schema.parse(data).members;
  } else if (moduleName === 'income') {
    const schema = isDraft ? incomeProfileDraftSchema : incomeProfileSchema;
    validatedData = schema.parse(data).sources;
  } else if (moduleName === 'business') {
    const schema = isDraft ? businessProfileDraftSchema : businessProfileSchema;
    validatedData = schema.parse(data).businesses;
  } else if (moduleName === 'assets') {
    const schema = isDraft ? assetProfileDraftSchema : assetProfileSchema;
    validatedData = schema.parse(data).assets;
  } else if (moduleName === 'investments') {
    const schema = isDraft ? investmentProfileDraftSchema : investmentProfileSchema;
    validatedData = schema.parse(data).accounts;
  } else if (moduleName === 'rentals') {
    const schema = isDraft ? rentalProfileDraftSchema : rentalProfileSchema;
    validatedData = schema.parse(data).properties;
  } else if (moduleName === 'state_residency') {
    const schema = isDraft ? stateResidencyProfileDraftSchema : stateResidencyProfileSchema;
    validatedData = schema.parse(data).periods;
  } else if (moduleName === 'deductions') {
    const schema = isDraft ? deductionProfileDraftSchema : deductionProfileSchema;
    validatedData = schema.parse(data).preferences;
  } else if (moduleName === 'special_situations') {
    const schema = isDraft ? specialTaxSituationProfileDraftSchema : specialTaxSituationProfileSchema;
    validatedData = schema.parse(data).situation;
  }

  // 3. Load old data for audit trail before saving
  let oldData: unknown = {};
  if (moduleName === 'personal') {
    const { data: row } = await supabase.from('personal_profiles').select('*').eq('tax_profile_id', taxProfileId).maybeSingle();
    oldData = row ? mapPersonalDbToTs(row) : {};
  } else if (moduleName === 'filing') {
    const { data: row } = await supabase.from('filing_profiles').select('*').eq('tax_profile_id', taxProfileId).maybeSingle();
    oldData = row ? mapFilingDbToTs(row) : {};
  } else if (moduleName === 'deductions') {
    const { data: row } = await supabase.from('deduction_preferences').select('*').eq('tax_profile_id', taxProfileId).maybeSingle();
    oldData = row ? mapDeductionsDbToTs(row) : {};
  } else if (moduleName === 'special_situations') {
    const { data: row } = await supabase.from('special_tax_situations').select('*').eq('tax_profile_id', taxProfileId).maybeSingle();
    oldData = row ? mapSpecialSituationsDbToTs(row) : {};
  }

  // 4. Save to Database
  if (moduleName === 'personal') {
    const dbPayload = mapPersonalTsToDb(validatedData as Partial<PersonalProfile>);
    const { error } = await supabase
      .from('personal_profiles')
      .upsert({
        tax_profile_id: taxProfileId,
        ...dbPayload,
      } as PersonalProfileInsert, { onConflict: 'tax_profile_id' });
    if (error) throw error;
  } else if (moduleName === 'filing') {
    const dbPayload = mapFilingTsToDb(validatedData as Partial<FilingProfile>);
    const { error } = await supabase
      .from('filing_profiles')
      .upsert({
        tax_profile_id: taxProfileId,
        ...dbPayload,
      } as FilingProfileInsert, { onConflict: 'tax_profile_id' });
    if (error) throw error;

    // Also sync the core tax_profiles table's filing status if it changed
    const filingData = validatedData as Partial<FilingProfile>;
    if (filingData.filingStatus) {
      await supabase
        .from('tax_profiles')
        .update({ filing_status: filingData.filingStatus })
        .eq('id', taxProfileId);
    }
  } else if (moduleName === 'deductions') {
    const dbPayload = mapDeductionsTsToDb(validatedData as Partial<DeductionPreferences>);
    const { error } = await supabase
      .from('deduction_preferences')
      .upsert({
        tax_profile_id: taxProfileId,
        ...dbPayload,
      } as DeductionPreferencesInsert, { onConflict: 'tax_profile_id' });
    if (error) throw error;
  } else if (moduleName === 'special_situations') {
    const dbPayload = mapSpecialSituationsTsToDb(validatedData as Partial<SpecialTaxSituation>);
    const { error } = await supabase
      .from('special_tax_situations')
      .upsert({
        tax_profile_id: taxProfileId,
        ...dbPayload,
      } as SpecialTaxSituationInsert, { onConflict: 'tax_profile_id' });
    if (error) throw error;
  } else if (moduleName === 'household') {
    await upsertCollection(supabase, 'household_members', taxProfileId, validatedData as Partial<HouseholdMember>[], mapHouseholdMemberTsToDb);
  } else if (moduleName === 'income') {
    await upsertCollection(supabase, 'income_sources', taxProfileId, validatedData as Partial<IncomeSource>[], mapIncomeSourceTsToDb);
  } else if (moduleName === 'business') {
    await upsertCollection(supabase, 'business_profiles', taxProfileId, validatedData as Partial<BusinessProfileEntry>[], mapBusinessTsToDb);
  } else if (moduleName === 'assets') {
    await upsertCollection(supabase, 'asset_records', taxProfileId, validatedData as Partial<AssetRecord>[], mapAssetTsToDb);
  } else if (moduleName === 'investments') {
    await upsertCollection(supabase, 'investment_accounts', taxProfileId, validatedData as Partial<InvestmentAccount>[], mapInvestmentTsToDb);
  } else if (moduleName === 'rentals') {
    await upsertCollection(supabase, 'rental_properties', taxProfileId, validatedData as Partial<RentalProperty>[], mapRentalTsToDb);
  } else if (moduleName === 'state_residency') {
    const residencyData = validatedData as Partial<StateResidencyPeriod>[];
    await upsertCollection(supabase, 'state_residency_periods', taxProfileId, residencyData, mapResidencyTsToDb);

    // Also sync the core tax_profiles table's primary state code if it changed
    const primaryPeriod = residencyData.find((p) => p.isPrimary);
    if (primaryPeriod && primaryPeriod.stateCode) {
      await supabase
        .from('tax_profiles')
        .update({ primary_state_code: primaryPeriod.stateCode })
        .eq('id', taxProfileId);
    }
  }

  // 5. Write audit log
  await logProfileChange(supabase, {
    userId,
    taxProfileId,
    module: moduleName,
    action: `update_${moduleName}_module`,
    entityId: taxProfileId,
    oldData: toJson(oldData),
    newData: toJson(validatedData),
  });

  // 6. Reload full profile to compute updated scores
  const updatedProfile = await loadFullProfile(supabase, userId, taxYear);

  return {
    success: true,
    scores: {
      completeness: updatedProfile.completeness.overallScore,
      confidence: updatedProfile.confidence.overallScore,
      readiness: updatedProfile.readiness.overallScore,
    },
  };
}

/**
 * Creates a new version snapshot of the full profile state.
 */
export async function createProfileSnapshot(
  supabase: SupabaseClient<Database>,
  userId: string,
  taxYear: number,
  changeSummary: string | null = null
): Promise<number> {
  const profile = await loadFullProfile(supabase, userId, taxYear);
  return createSnapshot(supabase, profile.taxProfileId, userId, profile, changeSummary);
}
