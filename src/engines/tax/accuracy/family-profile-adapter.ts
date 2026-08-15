import type {
  CitizenshipStatus,
  HouseholdMember,
  PersonalProfile,
  TaxIntelligenceProfile,
} from '@/types/profile.types';
import {
  propagateFederalFamilyStatus,
  resolveFederalFamilyStatus,
  type FamilyCitizenshipStatus,
  type FamilyDependentFacts,
  type FamilySpouseFacts,
  type FederalFamilyFacts,
} from './family-status';

function taxpayerCitizenship(personal: PersonalProfile | null): FamilyCitizenshipStatus | null {
  if (!personal) return null;
  if (personal.isUsCitizen) return 'us_citizen';
  if (personal.isResidentAlien) return 'resident_alien';
  // Never assume a nonresident classification solely because prior fields are false.
  return null;
}

function householdCitizenship(citizenship: CitizenshipStatus): FamilyCitizenshipStatus {
  return citizenship;
}

function toDependentFacts(member: HouseholdMember): FamilyDependentFacts {
  return {
    id: member.id,
    relationship: member.relationship,
    dateOfBirth: member.dateOfBirth,
    citizenship: householdCitizenship(member.citizenship),
    residencyNightsWithTaxpayer: member.residencyNightsWithTaxpayer ?? null,
    // A generic “student” checkbox is not proof of five full-time calendar months.
    isFullTimeStudent: member.fullTimeStudentMonths !== null && member.fullTimeStudentMonths !== undefined
      ? member.fullTimeStudentMonths >= 5
      : member.isStudent ? null : false,
    fullTimeStudentMonths: member.fullTimeStudentMonths ?? null,
    isPermanentlyAndTotallyDisabled: member.isPermanentlyAndTotallyDisabled ?? null,
    totalSupportCents: member.totalSupportCents ?? null,
    supportProvidedByTaxpayerCents: member.supportProvidedByTaxpayerCents ?? null,
    supportProvidedByMemberCents: member.supportProvidedByMemberCents ?? null,
    grossIncomeCents: member.grossIncomeCents,
    filedJointReturn: member.filedJointReturn ?? null,
    jointReturnOnlyForRefund: member.jointReturnOnlyForRefund ?? null,
    hasValidTaxpayerIdentification: member.hasValidTaxpayerIdentification ?? null,
    relationshipValidUnderLocalLaw: member.relationshipValidUnderLocalLaw ?? null,
    isQualifyingChildOfAnotherTaxpayer: member.isQualifyingChildOfAnotherTaxpayer ?? null,
    isDesignatedClaimantUnderMultipleSupportAgreement: member.isDesignatedClaimantUnderMultipleSupportAgreement ?? null,
  };
}

function toSpouseFacts(member: HouseholdMember | undefined): FamilySpouseFacts | null {
  if (!member) return null;
  return {
    dateOfBirth: member.dateOfBirth,
    isBlind: member.isBlind,
    citizenship: householdCitizenship(member.citizenship),
    hasValidTaxpayerIdentification: member.hasValidTaxpayerIdentification ?? null,
    hasValidSocialSecurityNumber: member.hasValidSocialSecurityNumber ?? null,
  };
}

/**
 * Converts the canonical, normalized profile modules into the exact facts that
 * the tax resolver accepts.  It intentionally ignores user-entered historical
 * `isQualifyingChild` / `isQualifyingRelative` flags: those are outcomes that
 * must be recomputed from support, residency, age, and relationship evidence.
 */
export function adaptTaxIntelligenceProfileToFederalFamilyFacts(
  profile: TaxIntelligenceProfile,
): FederalFamilyFacts {
  const personal = profile.personal;
  const filing = profile.filing;
  const spouseMembers = profile.household.members.filter((member) => member.relationship === 'spouse');
  const spouse = spouseMembers.length === 1 ? spouseMembers[0] : undefined;

  return {
    taxYear: profile.taxYear,
    jurisdiction: { country: 'US' },
    taxpayer: {
      dateOfBirth: personal?.dateOfBirth ?? null,
      isBlind: personal?.isBlind ?? null,
      citizenship: taxpayerCitizenship(personal),
      canBeClaimedAsDependent: personal?.canBeClaimedAsDependent ?? null,
      hasValidTaxpayerIdentification: personal?.hasValidTaxpayerIdentification ?? null,
      hasValidSocialSecurityNumber: personal?.hasValidSocialSecurityNumber ?? null,
    },
    spouse: toSpouseFacts(spouse),
    marital: {
      maritalStatusAtYearEnd: filing?.maritalStatusAtYearEnd ?? 'unknown',
      spouseDeathDate: filing?.spouseDeathDate ?? null,
      remarriageDate: filing?.remarriageDate ?? null,
      filesJointReturn: filing?.filesJointReturn ?? null,
      livedApartFromSpouseLastSixMonths: filing?.livedApartFromSpouseLastSixMonths ?? null,
      spouseWasNonresidentAlien: filing?.spouseWasNonresidentAlien ?? null,
      electedToTreatNonresidentSpouseAsResident: filing?.electedToTreatNonresidentSpouseAsResident ?? null,
      spouseItemizesDeductions: filing?.spouseItemizesDeductions ?? null,
      eligibleToFileJointInYearOfSpouseDeath: filing?.eligibleToFileJointInYearOfSpouseDeath ?? null,
    },
    household: {
      taxpayerPaidHomeCostsCents: filing?.taxpayerPaidHomeCostsCents ?? null,
      totalHomeCostsCents: filing?.totalHomeCostsCents ?? null,
    },
    dependents: profile.household.members
      .filter((member) => member.relationship !== 'spouse')
      .map(toDependentFacts),
    requestedFilingStatus: filing?.filingStatus,
  };
}

/** A production-facing, no-silent-fallback entrypoint for the canonical profile. */
export function resolveFederalFamilyStatusFromProfile(profile: TaxIntelligenceProfile) {
  const facts = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile);
  const resolution = resolveFederalFamilyStatus(facts);
  return {
    facts,
    resolution,
    propagation: propagateFederalFamilyStatus(facts, resolution),
  };
}
