import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/types/database';
import type { Phase1TaxFactIntakeRequest } from '@/schemas/phase1-tax-facts.schemas';
import { loadFullProfile, mapHouseholdMemberTsToDb } from './profile.service';
import { logProfileChange } from './profile-audit.service';

type TaxFactsTables = Database['public']['Tables'];

const PERSONAL_COLUMNS: Readonly<Record<string, string>> = {
  firstName: 'first_name',
  middleName: 'middle_name',
  lastName: 'last_name',
  suffix: 'suffix',
  dateOfBirth: 'date_of_birth',
  ssnLast4: 'ssn_last4',
  itinLast4: 'itin_last4',
  taxCitizenshipStatus: 'tax_citizenship_status',
  taxIsBlind: 'tax_is_blind',
  canBeClaimedAsDependent: 'can_be_claimed_as_dependent',
};

const FILING_COLUMNS: Readonly<Record<string, string>> = {
  maritalStatusAtYearEnd: 'marital_status_at_year_end',
  spouseDeathDate: 'spouse_death_date',
  remarriageDate: 'remarriage_date',
  filesJointReturn: 'files_joint_return',
  livedApartFromSpouseLastSixMonths: 'lived_apart_from_spouse_last_six_months',
  spouseWasNonresidentAlien: 'spouse_was_nonresident_alien',
  electedToTreatNonresidentSpouseAsResident: 'elected_to_treat_nonresident_spouse_as_resident',
  spouseItemizesDeductions: 'spouse_itemizes_deductions',
  eligibleToFileJointInYearOfSpouseDeath: 'eligible_to_file_joint_in_year_of_spouse_death',
  taxpayerPaidHomeCostsCents: 'taxpayer_paid_home_costs_cents',
  totalHomeCostsCents: 'total_home_costs_cents',
};

const HOUSEHOLD_COLUMNS: Readonly<Record<string, string>> = {
  relationship: 'relationship',
  firstName: 'first_name',
  middleName: 'middle_name',
  lastName: 'last_name',
  suffix: 'suffix',
  dateOfBirth: 'date_of_birth',
  dateOfDeath: 'date_of_death',
  taxCitizenshipStatus: 'tax_citizenship_status',
  taxIsBlind: 'tax_is_blind',
  wasAliveAtTaxYearEnd: 'was_alive_at_tax_year_end',
  qualifyingChildResidencyException: 'qualifying_child_residency_exception',
  qualifyingChildPlacementType: 'qualifying_child_placement_type',
  qualifyingChildPlacementDate: 'qualifying_child_placement_date',
  residencyNightsWithTaxpayerSincePlacement: 'residency_nights_since_placement',
  qualifyingChildRequiredHospitalStay: 'qualifying_child_required_hospital_stay',
  qualifyingChildHospitalFirstNight: 'qualifying_child_hospital_first_night',
  qualifyingChildFirstNightHomeAfterHospital: 'qualifying_child_first_night_home_after_hospital',
  qualifyingChildHospitalNightsWithTaxpayer: 'qualifying_child_hospital_nights_with_taxpayer',
  qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: 'qualifying_child_would_have_resided_but_for_hospitalization',
  qualifyingChildTemporaryAbsencePeriods: 'qualifying_child_temporary_absence_periods',
  qualifyingChildKidnappingFacts: 'qualifying_child_kidnapping_facts',
  qualifyingChildTiebreakerNightsWithTaxpayer: 'qualifying_child_tiebreaker_nights_with_taxpayer',
  qualifyingChildOtherClaimantsInventoryComplete: 'qualifying_child_other_claimants_inventory_complete',
  qualifyingChildOtherClaimants: 'qualifying_child_other_claimants',
  qualifyingChildSection152eFacts: 'qualifying_child_section152e_facts',
  isTaxpayerBiologicalOrAdoptiveParent: 'is_taxpayer_biological_or_adoptive_parent',
  isSpouseBiologicalOrAdoptiveParent: 'is_spouse_biological_or_adoptive_parent',
  ssnLast4: 'ssn_last4',
  monthsLivedInHome: 'months_lived_in_home',
  grossIncomeCents: 'gross_income_cents',
  residencyNightsWithTaxpayer: 'residency_nights_with_taxpayer',
  fullTimeStudentMonths: 'full_time_student_months',
  isPermanentlyAndTotallyDisabled: 'is_permanently_and_totally_disabled',
  totalSupportCents: 'total_support_cents',
  supportProvidedByTaxpayerCents: 'support_provided_by_taxpayer_cents',
  supportProvidedByMemberCents: 'support_provided_by_member_cents',
  filedJointReturn: 'filed_joint_return',
  jointReturnOnlyForRefund: 'joint_return_only_for_refund',
  isQualifyingChildOfAnotherTaxpayer: 'is_qualifying_child_of_another_taxpayer',
  isDesignatedClaimantUnderMultipleSupportAgreement: 'is_designated_claimant_under_multiple_support_agreement',
  relationshipValidUnderLocalLaw: 'relationship_valid_under_local_law',
};

const HOUSEHOLD_JSON_COLUMNS = new Set([
  'qualifyingChildTemporaryAbsencePeriods',
  'qualifyingChildKidnappingFacts',
  'qualifyingChildOtherClaimants',
  'qualifyingChildSection152eFacts',
]);

export class Phase1TaxFactIntakeError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
    this.name = 'Phase1TaxFactIntakeError';
  }
}

function mapPresentFields(
  data: Record<string, unknown>,
  columns: Readonly<Record<string, string>>,
  jsonFields: ReadonlySet<string> = new Set(),
): Record<string, unknown> {
  const mapped: Record<string, unknown> = {};
  for (const [field, column] of Object.entries(columns)) {
    if (!Object.prototype.hasOwnProperty.call(data, field)) continue;
    const value = data[field];
    mapped[column] = jsonFields.has(field) && value !== undefined ? value as Json : value;
  }
  return mapped;
}

async function getOwnerTaxProfileId(
  supabase: SupabaseClient<Database>,
  userId: string,
  taxYear: number,
): Promise<string> {
  const { data, error } = await supabase
    .from('tax_profiles')
    .select('id')
    .eq('user_id', userId)
    .eq('tax_year', taxYear)
    .neq('status', 'archived')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`Unable to load the selected tax profile: ${error.message}`);
  if (data) return data.id;

  // The loader initializes the baseline only for this authenticated owner/year.
  return (await loadFullProfile(supabase, userId, taxYear)).taxProfileId;
}

function assertRequiredPersonalName(data: Record<string, unknown>): void {
  if (typeof data.firstName !== 'string' || data.firstName.trim().length === 0
    || typeof data.lastName !== 'string' || data.lastName.trim().length === 0) {
    throw new Phase1TaxFactIntakeError('Add the taxpayer first and last name before saving identity facts.', 400);
  }
}

async function savePersonalFacts(
  supabase: SupabaseClient<Database>,
  userId: string,
  taxProfileId: string,
  data: Record<string, unknown>,
): Promise<void> {
  const fields = mapPresentFields(data, PERSONAL_COLUMNS);
  const { data: existing, error: readError } = await supabase
    .from('personal_profiles')
    .select('id')
    .eq('tax_profile_id', taxProfileId)
    .maybeSingle();
  if (readError) throw new Error(`Unable to read taxpayer facts: ${readError.message}`);

  if (existing) {
    const { error } = await supabase
      .from('personal_profiles')
      .update(fields as TaxFactsTables['personal_profiles']['Update'])
      .eq('tax_profile_id', taxProfileId);
    if (error) throw new Error(`Unable to save taxpayer facts: ${error.message}`);
  } else {
    assertRequiredPersonalName(data);
    const { error } = await supabase
      .from('personal_profiles')
      .insert({
        tax_profile_id: taxProfileId,
        first_name: data.firstName as string,
        last_name: data.lastName as string,
        is_blind: false,
        is_disabled: false,
        is_us_citizen: false,
        is_resident_alien: false,
        has_itin: false,
        ...fields,
      } as TaxFactsTables['personal_profiles']['Insert']);
    if (error) throw new Error(`Unable to save taxpayer facts: ${error.message}`);
  }

  await logProfileChange(supabase, {
    userId,
    taxProfileId,
    module: 'personal',
    action: 'report_personal_tax_facts',
    entityId: taxProfileId,
    oldData: { changedFields: Object.keys(fields) } as Json,
    newData: { changedFields: Object.keys(fields), status: 'reported_needs_review' } as Json,
  });
}

async function saveFilingFacts(
  supabase: SupabaseClient<Database>,
  userId: string,
  taxProfileId: string,
  data: Record<string, unknown>,
): Promise<void> {
  const fields = mapPresentFields(data, FILING_COLUMNS);
  const { data: existing, error: readError } = await supabase
    .from('filing_profiles')
    .select('id, taxpayer_paid_home_costs_cents, total_home_costs_cents')
    .eq('tax_profile_id', taxProfileId)
    .maybeSingle();
  if (readError) throw new Error(`Unable to read marital and household facts: ${readError.message}`);

  const taxpayerCosts = Object.prototype.hasOwnProperty.call(fields, 'taxpayer_paid_home_costs_cents')
    ? fields.taxpayer_paid_home_costs_cents
    : existing?.taxpayer_paid_home_costs_cents;
  const totalCosts = Object.prototype.hasOwnProperty.call(fields, 'total_home_costs_cents')
    ? fields.total_home_costs_cents
    : existing?.total_home_costs_cents;
  if (typeof taxpayerCosts === 'number' && typeof totalCosts === 'number' && taxpayerCosts > totalCosts) {
    throw new Phase1TaxFactIntakeError('Household costs paid by the taxpayer cannot exceed total household costs.', 400);
  }

  if (existing) {
    const { error } = await supabase
      .from('filing_profiles')
      .update(fields as TaxFactsTables['filing_profiles']['Update'])
      .eq('tax_profile_id', taxProfileId);
    if (error) throw new Error(`Unable to save marital and household facts: ${error.message}`);
  } else {
    const { error } = await supabase
      .from('filing_profiles')
      .insert({
        tax_profile_id: taxProfileId,
        filing_status: null,
        efile_consent: false,
        ...fields,
      } as TaxFactsTables['filing_profiles']['Insert']);
    if (error) throw new Error(`Unable to save marital and household facts: ${error.message}`);
  }

  await logProfileChange(supabase, {
    userId,
    taxProfileId,
    module: 'filing',
    action: 'report_filing_tax_facts',
    entityId: taxProfileId,
    oldData: { changedFields: Object.keys(fields) } as Json,
    newData: { changedFields: Object.keys(fields), status: 'reported_needs_review' } as Json,
  });
}

async function assertNoOtherSpouse(
  supabase: SupabaseClient<Database>,
  taxProfileId: string,
  memberId: string | undefined,
  relationship: unknown,
): Promise<void> {
  if (relationship !== 'spouse') return;
  let query = supabase
    .from('household_members')
    .select('id')
    .eq('tax_profile_id', taxProfileId)
    .eq('relationship', 'spouse');
  if (memberId) query = query.neq('id', memberId);
  const { data, error } = await query;
  if (error) throw new Error(`Unable to verify the spouse record: ${error.message}`);
  if (data && data.length > 0) {
    throw new Phase1TaxFactIntakeError('This tax profile already has a spouse record. Edit that record instead of adding another.', 409);
  }
}

async function saveHouseholdMember(
  supabase: SupabaseClient<Database>,
  userId: string,
  taxProfileId: string,
  memberId: string | undefined,
  data: Record<string, unknown>,
): Promise<string> {
  const fields = mapPresentFields(data, HOUSEHOLD_COLUMNS, HOUSEHOLD_JSON_COLUMNS);
  await assertNoOtherSpouse(supabase, taxProfileId, memberId, data.relationship);

  if (memberId) {
    const { data: existing, error: readError } = await supabase
      .from('household_members')
      .select('id, total_support_cents, support_provided_by_taxpayer_cents, support_provided_by_member_cents')
      .eq('id', memberId)
      .eq('tax_profile_id', taxProfileId)
      .maybeSingle();
    if (readError) throw new Error(`Unable to read the household member: ${readError.message}`);
    if (!existing) throw new Phase1TaxFactIntakeError('Household member was not found in this tax profile.', 404);

    const totalSupport = Object.prototype.hasOwnProperty.call(fields, 'total_support_cents')
      ? fields.total_support_cents
      : existing.total_support_cents;
    const taxpayerSupport = Object.prototype.hasOwnProperty.call(fields, 'support_provided_by_taxpayer_cents')
      ? fields.support_provided_by_taxpayer_cents
      : existing.support_provided_by_taxpayer_cents;
    const memberSupport = Object.prototype.hasOwnProperty.call(fields, 'support_provided_by_member_cents')
      ? fields.support_provided_by_member_cents
      : existing.support_provided_by_member_cents;
    if (typeof totalSupport === 'number'
      && ((typeof taxpayerSupport === 'number' && taxpayerSupport > totalSupport)
        || (typeof memberSupport === 'number' && memberSupport > totalSupport)
        || (typeof taxpayerSupport === 'number' && typeof memberSupport === 'number' && taxpayerSupport + memberSupport > totalSupport))) {
      throw new Phase1TaxFactIntakeError('Reported taxpayer and member support cannot exceed the reported total support.', 400);
    }

    const { error } = await supabase
      .from('household_members')
      .update(fields as TaxFactsTables['household_members']['Update'])
      .eq('id', memberId)
      .eq('tax_profile_id', taxProfileId);
    if (error) throw new Error(`Unable to save household facts: ${error.message}`);

    await logProfileChange(supabase, {
      userId,
      taxProfileId,
      module: 'household',
      action: 'report_household_member_tax_facts',
      entityId: memberId,
      oldData: { changedFields: Object.keys(fields) } as Json,
      newData: { changedFields: Object.keys(fields), status: 'reported_needs_review' } as Json,
    });
    return memberId;
  }

  if (typeof data.relationship !== 'string' || typeof data.firstName !== 'string'
    || !data.firstName.trim() || typeof data.lastName !== 'string' || !data.lastName.trim()) {
    throw new Phase1TaxFactIntakeError('A new household member needs a relationship, first name, and last name.', 400);
  }

  const newMember = {
    ...data,
    isDependent: false,
    isQualifyingChild: false,
    isQualifyingRelative: false,
    isDisabled: false,
    isBlind: false,
    isStudent: false,
    livesWithTaxpayer: false,
    citizenship: 'us_citizen' as const,
    sortOrder: 0,
    metadata: {},
  };
  const insertFields = mapHouseholdMemberTsToDb(newMember);
  const { data: inserted, error } = await supabase
    .from('household_members')
    .insert({ tax_profile_id: taxProfileId, ...insertFields } as TaxFactsTables['household_members']['Insert'])
    .select('id')
    .single();
  if (error) throw new Error(`Unable to add household member: ${error.message}`);

  await logProfileChange(supabase, {
    userId,
    taxProfileId,
    module: 'household',
    action: 'report_household_member_tax_facts',
    entityId: inserted.id,
    oldData: { changedFields: [] } as Json,
    newData: { changedFields: Object.keys(fields), status: 'reported_needs_review' } as Json,
  });
  return inserted.id;
}

async function deleteHouseholdMember(
  supabase: SupabaseClient<Database>,
  userId: string,
  taxProfileId: string,
  memberId: string,
): Promise<void> {
  const { data: existing, error: readError } = await supabase
    .from('household_members')
    .select('id')
    .eq('id', memberId)
    .eq('tax_profile_id', taxProfileId)
    .maybeSingle();
  if (readError) throw new Error(`Unable to read the household member: ${readError.message}`);
  if (!existing) throw new Phase1TaxFactIntakeError('Household member was not found in this tax profile.', 404);

  const { error } = await supabase
    .from('household_members')
    .delete()
    .eq('id', memberId)
    .eq('tax_profile_id', taxProfileId);
  if (error) throw new Error(`Unable to remove household member: ${error.message}`);

  await logProfileChange(supabase, {
    userId,
    taxProfileId,
    module: 'household',
    action: 'delete_reported_household_member',
    entityId: memberId,
    oldData: { changedFields: ['householdMember'] } as Json,
    newData: { removed: true, status: 'reported_needs_review' } as Json,
  });
}

export async function savePhase1TaxFactIntake(
  supabase: SupabaseClient<Database>,
  userId: string,
  request: Phase1TaxFactIntakeRequest,
): Promise<{
  success: true;
  taxYear: number;
  status: 'reported_needs_review';
  verifiedFactCount: 0;
  memberId?: string;
}> {
  const taxProfileId = await getOwnerTaxProfileId(supabase, userId, request.taxYear);
  let memberId: string | undefined;

  if (request.section === 'personal') {
    await savePersonalFacts(supabase, userId, taxProfileId, request.data as Record<string, unknown>);
  } else if (request.section === 'filing') {
    await saveFilingFacts(supabase, userId, taxProfileId, request.data as Record<string, unknown>);
  } else if (request.action === 'delete') {
    await deleteHouseholdMember(supabase, userId, taxProfileId, request.memberId);
  } else {
    memberId = await saveHouseholdMember(supabase, userId, taxProfileId, request.memberId, request.data as Record<string, unknown>);
  }

  // Refresh profile confidence/readiness scores after every committed mutation.
  await loadFullProfile(supabase, userId, request.taxYear);

  return {
    success: true,
    taxYear: request.taxYear,
    status: 'reported_needs_review',
    verifiedFactCount: 0,
    ...(memberId ? { memberId } : {}),
  };
}
