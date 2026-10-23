import type {
  HouseholdMember,
  PersonalProfile,
  QualifyingChildSection152eProfileFacts,
  TaxIntelligenceProfile,
  TaxCitizenshipStatus,
} from '@/types/profile.types';
import {
  propagateFederalFamilyStatus,
  resolveFederalFamilyStatus,
  type FamilyCitizenshipStatus,
  type FamilyDependentFacts,
  type FamilySpouseFacts,
  type FederalFamilyFacts,
} from './family-status';
import type { QualifyingChildSection152eFacts } from './qualifying-child-section152e';
import type { Phase1KidnappingStatusReviewFlags } from './phase1-kidnapping-status-review-contract';

function taxpayerCitizenship(personal: PersonalProfile | null): FamilyCitizenshipStatus | null {
  if (!personal) return null;
  return householdCitizenship(personal.taxCitizenshipStatus);
}

function householdCitizenship(citizenship: TaxCitizenshipStatus | null | undefined): FamilyCitizenshipStatus | null {
  return !citizenship || citizenship === 'unknown' ? null : citizenship;
}

function toSection152eFacts(
  facts: QualifyingChildSection152eProfileFacts | null | undefined,
): QualifyingChildSection152eFacts | null {
  if (facts == null) return null;
  return {
    separationBasis: facts.separationBasis ?? null,
    parent1: {
      isBiologicalOrAdoptiveParent: facts.parent1?.isBiologicalOrAdoptiveParent ?? null,
      adjustedGrossIncomeDollars: facts.parent1?.adjustedGrossIncomeDollars ?? null,
    },
    parent2: {
      isBiologicalOrAdoptiveParent: facts.parent2?.isBiologicalOrAdoptiveParent ?? null,
      adjustedGrossIncomeDollars: facts.parent2?.adjustedGrossIncomeDollars ?? null,
    },
    currentTaxpayerParent: facts.currentTaxpayerParent ?? null,
    currentReturnIncludesBothParents: facts.currentReturnIncludesBothParents ?? null,
    totalChildSupportCents: facts.totalChildSupportCents ?? null,
    supportProvidedByOneOrBothParentsCents: facts.supportProvidedByOneOrBothParentsCents ?? null,
    multipleSupportAgreementApplies: facts.multipleSupportAgreementApplies ?? null,
    custody: {
      nightsWithParent1: facts.custody?.nightsWithParent1 ?? null,
      nightsWithParent2: facts.custody?.nightsWithParent2 ?? null,
      nightsInCustodyOfEitherParent: facts.custody?.nightsInCustodyOfEitherParent ?? null,
      separationOccurredDuringTaxYear: facts.custody?.separationOccurredDuringTaxYear ?? null,
      childLivedWithBothParentsBeforeSeparation: facts.custody?.childLivedWithBothParentsBeforeSeparation ?? null,
      postSeparationPeriodNights: facts.custody?.postSeparationPeriodNights ?? null,
      postSeparationNightsWithParent1: facts.custody?.postSeparationNightsWithParent1 ?? null,
      postSeparationNightsWithParent2: facts.custody?.postSeparationNightsWithParent2 ?? null,
      temporaryAbsencesAllocated: facts.custody?.temporaryAbsencesAllocated ?? null,
      nightWorkScheduleAffectsCustodialParent: facts.custody?.nightWorkScheduleAffectsCustodialParent ?? null,
      childEmancipatedDuringTaxYear: facts.custody?.childEmancipatedDuringTaxYear ?? null,
      nightsExcludeTimeAfterEmancipation: facts.custody?.nightsExcludeTimeAfterEmancipation ?? null,
    },
    release: {
      method: facts.release?.method ?? null,
      releaseTaxYears: facts.release?.releaseTaxYears ?? null,
      releaseAllFutureYears: facts.release?.releaseAllFutureYears ?? null,
      releaseSignedYear: facts.release?.releaseSignedYear ?? null,
      releaseIdentifiesThisChild: facts.release?.releaseIdentifiesThisChild ?? null,
      releaseContainsRequiredFormInformation: facts.release?.releaseContainsRequiredFormInformation ?? null,
      releaseOnlyPurposeIsClaimRelease: facts.release?.releaseOnlyPurposeIsClaimRelease ?? null,
      signedByCustodialParent: facts.release?.signedByCustodialParent ?? null,
      releaseIsUnconditional: facts.release?.releaseIsUnconditional ?? null,
      attachedToCurrentReturn: facts.release?.attachedToCurrentReturn ?? null,
      decreeEffectiveYear: facts.release?.decreeEffectiveYear ?? null,
      decreeStatesNoncustodialParentMayClaim: facts.release?.decreeStatesNoncustodialParentMayClaim ?? null,
      decreeStatesCustodialParentWillNotClaim: facts.release?.decreeStatesCustodialParentWillNotClaim ?? null,
      decreePagesAndSignatureAttached: facts.release?.decreePagesAndSignatureAttached ?? null,
      decreeChangedAfter1984ToDisallowClaim: facts.release?.decreeChangedAfter1984ToDisallowClaim ?? null,
      noncustodialParentSupportCents: facts.release?.noncustodialParentSupportCents ?? null,
      revocationStatusReviewed: facts.release?.revocationStatusReviewed ?? null,
      revocationPresent: facts.release?.revocationPresent ?? null,
      revocationTaxYears: facts.release?.revocationTaxYears ?? null,
      revocationNoticeYear: facts.release?.revocationNoticeYear ?? null,
      revocationNoticeProvidedOrReasonablyAttempted: facts.release?.revocationNoticeProvidedOrReasonablyAttempted ?? null,
    },
    // The household profile is a taxpayer-reporting channel. It has no path
    // for asserting evidence-review decisions, so every reviewer gate remains open.
    review: {
      separationStatusVerified: null,
      parentIdentityVerified: null,
      supportAmountsVerified: null,
      custodyRecordVerified: null,
      releaseAndRevocationEvidenceVerified: null,
    },
  };
}

function toDependentFacts(
  member: HouseholdMember,
  kidnappingStatusReview?: Phase1KidnappingStatusReviewFlags,
): FamilyDependentFacts {
  return {
    id: member.id,
    relationship: member.relationship,
    dateOfBirth: member.dateOfBirth,
    dateOfDeath: member.dateOfDeath ?? null,
    wasAliveAtTaxYearEnd: member.wasAliveAtTaxYearEnd ?? null,
    qualifyingChildResidencyException: member.qualifyingChildResidencyException ?? null,
    qualifyingChildPlacementType: member.qualifyingChildPlacementType ?? null,
    qualifyingChildPlacementDate: member.qualifyingChildPlacementDate ?? null,
    residencyNightsWithTaxpayerSincePlacement: member.residencyNightsWithTaxpayerSincePlacement ?? null,
    qualifyingChildRequiredHospitalStay: member.qualifyingChildRequiredHospitalStay ?? null,
    qualifyingChildHospitalFirstNight: member.qualifyingChildHospitalFirstNight ?? null,
    qualifyingChildFirstNightHomeAfterHospital: member.qualifyingChildFirstNightHomeAfterHospital ?? null,
    qualifyingChildHospitalNightsWithTaxpayer: member.qualifyingChildHospitalNightsWithTaxpayer ?? null,
    qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: member.qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization ?? null,
    qualifyingChildTemporaryAbsencePeriods: member.qualifyingChildTemporaryAbsencePeriods?.map((period) => ({
      firstNight: period.firstNight,
      lastNight: period.lastNight,
      absentPerson: period.absentPerson,
      reason: period.reason,
      returnExpected: period.returnExpected ?? null,
      homeMaintained: period.homeMaintained ?? null,
    })) ?? null,
    qualifyingChildTemporaryAbsenceEvidenceReviewed: null,
    qualifyingChildKidnappingFacts: member.qualifyingChildKidnappingFacts == null
      ? null
      : {
        kidnappingDate: member.qualifyingChildKidnappingFacts.kidnappingDate ?? null,
        returnDate: member.qualifyingChildKidnappingFacts.returnDate ?? null,
        deathDeterminationDate: member.qualifyingChildKidnappingFacts.deathDeterminationDate ?? null,
        lawEnforcementPresumesNonFamilyKidnapping: member.qualifyingChildKidnappingFacts.lawEnforcementPresumesNonFamilyKidnapping ?? null,
        nightsWithTaxpayerBeforeKidnapping: member.qualifyingChildKidnappingFacts.nightsWithTaxpayerBeforeKidnapping ?? null,
        nightsWithTaxpayerAfterReturn: member.qualifyingChildKidnappingFacts.nightsWithTaxpayerAfterReturn ?? null,
      },
    qualifyingChildKidnappingEvidenceReviewed: kidnappingStatusReview?.kidnappingEvidenceReviewed ?? null,
    qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed: kidnappingStatusReview?.headOfHouseholdEligibilityReviewed,
    qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed: kidnappingStatusReview?.survivingSpouseEligibilityReviewed,
    qualifyingChildTiebreakerNightsWithTaxpayer: member.qualifyingChildTiebreakerNightsWithTaxpayer ?? null,
    qualifyingChildOtherClaimantsInventoryComplete: member.qualifyingChildOtherClaimantsInventoryComplete ?? null,
    qualifyingChildOtherClaimants: member.qualifyingChildOtherClaimants?.map((claimant) => ({
      id: claimant.claimantId,
      qualifiesAsQualifyingChild: claimant.qualifiesAsQualifyingChild ?? null,
      parentCount: claimant.biologicalOrAdoptiveParentCount ?? null,
      jointReturnOfBothParents: claimant.jointReturnOfBothParents ?? null,
      claimsChild: claimant.claimsChild ?? null,
      adjustedGrossIncomeDollars: claimant.adjustedGrossIncomeDollars ?? null,
      nightsWithChild: claimant.nightsWithChild ?? null,
    })) ?? null,
    isTaxpayerBiologicalOrAdoptiveParent: member.isTaxpayerBiologicalOrAdoptiveParent ?? null,
    isSpouseBiologicalOrAdoptiveParent: member.isSpouseBiologicalOrAdoptiveParent ?? null,
    qualifyingChildSection152eFacts: toSection152eFacts(member.qualifyingChildSection152eFacts),
    citizenship: householdCitizenship(member.taxCitizenshipStatus),
    residencyNightsWithTaxpayer: member.residencyNightsWithTaxpayer ?? null,
    // A generic “student” checkbox is not proof of five full-time calendar months.
    isFullTimeStudent: member.fullTimeStudentMonths !== null && member.fullTimeStudentMonths !== undefined
      ? member.fullTimeStudentMonths >= 5
      : null,
    fullTimeStudentMonths: member.fullTimeStudentMonths ?? null,
    isPermanentlyAndTotallyDisabled: member.isPermanentlyAndTotallyDisabled ?? null,
    totalSupportCents: member.totalSupportCents ?? null,
    supportProvidedByTaxpayerCents: member.supportProvidedByTaxpayerCents ?? null,
    supportProvidedByMemberCents: member.supportProvidedByMemberCents ?? null,
    grossIncomeCents: member.grossIncomeCents,
    filedJointReturn: member.filedJointReturn ?? null,
    jointReturnOnlyForRefund: member.jointReturnOnlyForRefund ?? null,
    // Identity validity is a reviewer decision, not a taxpayer-entered profile fact.
    hasValidTaxpayerIdentification: null,
    relationshipValidUnderLocalLaw: member.relationshipValidUnderLocalLaw ?? null,
    isQualifyingChildOfAnotherTaxpayer: member.isQualifyingChildOfAnotherTaxpayer ?? null,
    isDesignatedClaimantUnderMultipleSupportAgreement: member.isDesignatedClaimantUnderMultipleSupportAgreement ?? null,
  };
}

function toSpouseFacts(member: HouseholdMember | undefined): FamilySpouseFacts | null {
  if (!member) return null;
  return {
    dateOfBirth: member.dateOfBirth,
    isBlind: member.taxIsBlind ?? null,
    citizenship: householdCitizenship(member.taxCitizenshipStatus),
    hasValidTaxpayerIdentification: null,
    hasValidSocialSecurityNumber: null,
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
  currentReturnAdjustedGrossIncomeDollars: number | null = null,
  kidnappingStatusReviews: ReadonlyMap<string, Phase1KidnappingStatusReviewFlags> = new Map(),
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
      isBlind: personal?.taxIsBlind ?? null,
      citizenship: taxpayerCitizenship(personal),
      canBeClaimedAsDependent: personal?.canBeClaimedAsDependent ?? null,
      hasValidTaxpayerIdentification: null,
      hasValidSocialSecurityNumber: null,
      adjustedGrossIncomeDollars: currentReturnAdjustedGrossIncomeDollars,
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
      .map((member) => toDependentFacts(member, kidnappingStatusReviews.get(member.id))),
    requestedFilingStatus: filing?.filingStatus ?? undefined,
  };
}

/** A production-facing, no-silent-fallback entrypoint for the canonical profile. */
export function resolveFederalFamilyStatusFromProfile(
  profile: TaxIntelligenceProfile,
  currentReturnAdjustedGrossIncomeDollars: number | null = null,
  kidnappingStatusReviews: ReadonlyMap<string, Phase1KidnappingStatusReviewFlags> = new Map(),
) {
  const facts = adaptTaxIntelligenceProfileToFederalFamilyFacts(
    profile,
    currentReturnAdjustedGrossIncomeDollars,
    kidnappingStatusReviews,
  );
  const resolution = resolveFederalFamilyStatus(facts);
  return {
    facts,
    resolution,
    propagation: propagateFederalFamilyStatus(facts, resolution),
  };
}
