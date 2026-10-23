import { describe, expect, it } from 'vitest';
import {
  householdMemberSchema,
  filingProfileSchema,
  qualifyingChildSection152eFactsSchema,
  qualifyingChildKidnappingFactsSchema,
  qualifyingChildTemporaryAbsencePeriodsSchema,
} from '../src/schemas/profile.schemas';
import {
  mapHouseholdMemberDbToTs,
  mapHouseholdMemberTsToDb,
} from '../src/services/profile/profile.service';
import { adaptTaxIntelligenceProfileToFederalFamilyFacts } from '../src/engines/tax';
import type { TaxIntelligenceProfile } from '../src/types/profile.types';

describe('Phase 1 durable taxpayer-fact contract', () => {
  it('preserves explicit zero income and household facts instead of turning them into unresolved nulls', () => {
    const parsed = householdMemberSchema.parse({
      relationship: 'parent',
      firstName: 'Pat',
      lastName: 'Parent',
      grossIncomeCents: 0,
      monthsLivedInHome: 0,
      totalSupportCents: 100,
      supportProvidedByTaxpayerCents: 0,
      supportProvidedByMemberCents: 0,
      dateOfDeath: '2025-07-02',
      wasAliveAtTaxYearEnd: false,
    });
    const persistence = mapHouseholdMemberTsToDb({
      grossIncomeCents: parsed.grossIncomeCents,
      monthsLivedInHome: parsed.monthsLivedInHome,
      dateOfDeath: parsed.dateOfDeath,
      wasAliveAtTaxYearEnd: parsed.wasAliveAtTaxYearEnd,
    });

    expect(persistence.gross_income_cents).toBe(0);
    expect(persistence.months_lived_in_home).toBe(0);
    expect(persistence.date_of_death).toBe('2025-07-02');
    expect(persistence.was_alive_at_tax_year_end).toBe(false);
  });

  it('preserves adopted-or-foster placement facts through the household schema and database mapper', () => {
    const parsed = householdMemberSchema.parse({
      relationship: 'son',
      firstName: 'Alex',
      lastName: 'Child',
      dateOfBirth: '2015-07-02',
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'lawful_adoption',
      qualifyingChildPlacementDate: '2025-03-15',
      residencyNightsWithTaxpayer: 200,
      residencyNightsWithTaxpayerSincePlacement: 200,
    });
    const persistence = mapHouseholdMemberTsToDb({
      relationship: parsed.relationship,
      dateOfBirth: parsed.dateOfBirth,
      wasAliveAtTaxYearEnd: parsed.wasAliveAtTaxYearEnd,
      qualifyingChildResidencyException: parsed.qualifyingChildResidencyException,
      qualifyingChildPlacementType: parsed.qualifyingChildPlacementType,
      qualifyingChildPlacementDate: parsed.qualifyingChildPlacementDate,
      residencyNightsWithTaxpayer: parsed.residencyNightsWithTaxpayer,
      residencyNightsWithTaxpayerSincePlacement: parsed.residencyNightsWithTaxpayerSincePlacement,
    });

    expect(persistence.qualifying_child_residency_exception).toBe('adoption_or_foster_placement');
    expect(persistence.qualifying_child_placement_type).toBe('lawful_adoption');
    expect(persistence.qualifying_child_placement_date).toBe('2025-03-15');
    expect(persistence.residency_nights_since_placement).toBe(200);
  });

  it('persists the facts needed to review a required hospital stay following birth', () => {
    const parsed = householdMemberSchema.parse({
      relationship: 'daughter',
      firstName: 'Casey',
      lastName: 'Child',
      dateOfBirth: '2025-07-02',
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'required_birth_hospital_stay',
      qualifyingChildRequiredHospitalStay: true,
      qualifyingChildHospitalFirstNight: '2025-07-02',
      qualifyingChildFirstNightHomeAfterHospital: '2025-07-12',
      qualifyingChildHospitalNightsWithTaxpayer: 2,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
      residencyNightsWithTaxpayer: 175,
    });
    const persistence = mapHouseholdMemberTsToDb({
      qualifyingChildResidencyException: parsed.qualifyingChildResidencyException,
      qualifyingChildRequiredHospitalStay: parsed.qualifyingChildRequiredHospitalStay,
      qualifyingChildHospitalFirstNight: parsed.qualifyingChildHospitalFirstNight,
      qualifyingChildFirstNightHomeAfterHospital: parsed.qualifyingChildFirstNightHomeAfterHospital,
      qualifyingChildHospitalNightsWithTaxpayer: parsed.qualifyingChildHospitalNightsWithTaxpayer,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: parsed.qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization,
    });

    expect(persistence.qualifying_child_residency_exception).toBe('required_birth_hospital_stay');
    expect(persistence.qualifying_child_required_hospital_stay).toBe(true);
    expect(persistence.qualifying_child_hospital_first_night).toBe('2025-07-02');
    expect(persistence.qualifying_child_first_night_home_after_hospital).toBe('2025-07-12');
    expect(persistence.qualifying_child_hospital_nights_with_taxpayer).toBe(2);
    expect(persistence.qualifying_child_would_have_resided_but_for_hospitalization).toBe(true);
  });

  it('round-trips bounded temporary-absence claims without creating a review decision', () => {
    const periods = [{
      firstNight: '2025-06-01',
      lastNight: '2025-06-20',
      absentPerson: 'dependent' as const,
      reason: 'education' as const,
      returnExpected: true,
      homeMaintained: true,
    }];
    const parsed = householdMemberSchema.parse({
      relationship: 'son',
      firstName: 'Jordan',
      lastName: 'Child',
      dateOfBirth: '2012-04-10',
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 170,
      qualifyingChildTemporaryAbsencePeriods: periods,
    });
    const persisted = mapHouseholdMemberTsToDb({
      qualifyingChildResidencyException: parsed.qualifyingChildResidencyException,
      residencyNightsWithTaxpayer: parsed.residencyNightsWithTaxpayer,
      qualifyingChildTemporaryAbsencePeriods: parsed.qualifyingChildTemporaryAbsencePeriods,
    });
    expect(persisted.qualifying_child_temporary_absence_periods).toEqual(periods);

    const profile = {
      taxYear: 2025,
      personal: null,
      filing: null,
      household: { members: [{
        id: 'temporary-absence-child',
        relationship: 'son',
        dateOfBirth: '2012-04-10',
        wasAliveAtTaxYearEnd: true,
        qualifyingChildResidencyException: parsed.qualifyingChildResidencyException,
        residencyNightsWithTaxpayer: parsed.residencyNightsWithTaxpayer,
        qualifyingChildTemporaryAbsencePeriods: parsed.qualifyingChildTemporaryAbsencePeriods,
        citizenship: 'us_citizen',
        taxCitizenshipStatus: 'us_citizen',
        taxIsBlind: false,
        isStudent: false,
        isPermanentlyAndTotallyDisabled: false,
        totalSupportCents: 100_000,
        supportProvidedByTaxpayerCents: 90_000,
        supportProvidedByMemberCents: 0,
        grossIncomeCents: 0,
        filedJointReturn: false,
        jointReturnOnlyForRefund: false,
        hasValidTaxpayerIdentification: true,
        relationshipValidUnderLocalLaw: true,
        isQualifyingChildOfAnotherTaxpayer: false,
        isDesignatedClaimantUnderMultipleSupportAgreement: false,
      }] },
    } as unknown as TaxIntelligenceProfile;
    const facts = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile);
    expect(facts.dependents[0]?.qualifyingChildTemporaryAbsencePeriods).toEqual([{
      ...periods[0],
    }]);
    expect(facts.dependents[0]?.qualifyingChildTemporaryAbsenceEvidenceReviewed).toBeNull();

    const malformedMember = mapHouseholdMemberDbToTs({
      id: 'malformed-absence-child',
      tax_profile_id: 'profile-1',
      relationship: 'son',
      first_name: 'Jordan',
      last_name: 'Child',
      qualifying_child_residency_exception: 'temporary_absence',
      qualifying_child_temporary_absence_periods: [{
        firstNight: '2025-06-01',
        lastNight: '2025-06-20',
        absentPerson: 'dependent',
        reason: 'education',
        review: { approved: true },
      }],
    } as unknown as Parameters<typeof mapHouseholdMemberDbToTs>[0]);
    expect(malformedMember.qualifyingChildTemporaryAbsencePeriods).toEqual([]);
  });

  it('rejects malformed dates, overlapping periods, oversized lists, and injected temporary-absence review fields', () => {
    const period = {
      firstNight: '2025-06-01',
      lastNight: '2025-06-03',
      absentPerson: 'dependent',
      reason: 'education',
    };
    expect(qualifyingChildTemporaryAbsencePeriodsSchema.safeParse([period]).success).toBe(true);
    expect(qualifyingChildTemporaryAbsencePeriodsSchema.safeParse([{
      ...period,
      firstNight: '2025-02-30',
    }]).success).toBe(false);
    expect(qualifyingChildTemporaryAbsencePeriodsSchema.safeParse([
      period,
      { ...period, firstNight: '2025-06-03', lastNight: '2025-06-04' },
    ]).success).toBe(false);
    expect(qualifyingChildTemporaryAbsencePeriodsSchema.safeParse([
      { ...period, review: true },
    ]).success).toBe(false);
    expect(qualifyingChildTemporaryAbsencePeriodsSchema.safeParse(
      Array.from({ length: 33 }, (_, index) => ({
        ...period,
        firstNight: `2025-01-${String(index + 1).padStart(2, '0')}`,
        lastNight: `2025-01-${String(index + 1).padStart(2, '0')}`,
      })),
    ).success).toBe(false);
  });

  it('round-trips bounded kidnapped-child claims without creating an evidence-review decision', () => {
    const kidnappingFacts = {
      kidnappingDate: '2025-07-01',
      returnDate: null,
      deathDeterminationDate: '2025-10-15',
      lawEnforcementPresumesNonFamilyKidnapping: true,
      nightsWithTaxpayerBeforeKidnapping: 91,
      nightsWithTaxpayerAfterReturn: null,
    };
    const parsed = householdMemberSchema.parse({
      relationship: 'daughter',
      firstName: 'Morgan',
      lastName: 'Child',
      dateOfBirth: '2012-04-10',
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 91,
      qualifyingChildKidnappingFacts: kidnappingFacts,
    });
    const persisted = mapHouseholdMemberTsToDb({
      qualifyingChildResidencyException: parsed.qualifyingChildResidencyException,
      qualifyingChildKidnappingFacts: parsed.qualifyingChildKidnappingFacts,
    });
    expect(persisted.qualifying_child_kidnapping_facts).toEqual(kidnappingFacts);

    const profile = {
      taxYear: 2025,
      personal: null,
      filing: null,
      household: { members: [{
        id: 'kidnapped-child',
        relationship: 'daughter',
        dateOfBirth: '2012-04-10',
        wasAliveAtTaxYearEnd: true,
        qualifyingChildResidencyException: 'kidnapping',
        residencyNightsWithTaxpayer: 91,
        qualifyingChildKidnappingFacts: parsed.qualifyingChildKidnappingFacts,
        qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed: true,
        qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed: true,
        citizenship: 'us_citizen',
        taxCitizenshipStatus: 'us_citizen',
        taxIsBlind: false,
        isStudent: false,
        isPermanentlyAndTotallyDisabled: false,
        totalSupportCents: 100_000,
        supportProvidedByTaxpayerCents: 90_000,
        supportProvidedByMemberCents: 0,
        grossIncomeCents: 0,
        filedJointReturn: false,
        jointReturnOnlyForRefund: false,
        hasValidTaxpayerIdentification: true,
        relationshipValidUnderLocalLaw: true,
        isQualifyingChildOfAnotherTaxpayer: false,
        isDesignatedClaimantUnderMultipleSupportAgreement: false,
      }] },
    } as unknown as TaxIntelligenceProfile;
    const facts = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile);
    expect(facts.dependents[0]?.qualifyingChildKidnappingFacts).toMatchObject(kidnappingFacts);
    expect(facts.dependents[0]?.qualifyingChildKidnappingEvidenceReviewed).toBeNull();
    expect(facts.dependents[0]?.qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed).toBeUndefined();
    expect(facts.dependents[0]?.qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed).toBeUndefined();
    expect(facts.dependents[0]?.qualifyingRelativeKidnappingPrePeriodReviewed).toBeUndefined();
    expect(facts.dependents[0]?.qualifyingRelativeKidnappingReturnPeriodReviewed).toBeUndefined();

    const reviewerFacts = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile, null, new Map([['kidnapped-child', {
      kidnappingEvidenceReviewed: false,
      headOfHouseholdEligibilityReviewed: true,
      survivingSpouseEligibilityReviewed: null,
    }]]));
    expect(reviewerFacts.dependents[0]?.qualifyingChildKidnappingEvidenceReviewed).toBe(false);
    expect(reviewerFacts.dependents[0]?.qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed).toBe(true);
    expect(reviewerFacts.dependents[0]?.qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed).toBeNull();

    const malformedMember = mapHouseholdMemberDbToTs({
      id: 'malformed-kidnapped-child',
      tax_profile_id: 'profile-1',
      relationship: 'daughter',
      first_name: 'Morgan',
      last_name: 'Child',
      qualifying_child_residency_exception: 'kidnapping',
      qualifying_child_kidnapping_facts: {
        kidnappingDate: '2025-07-01',
        lawEnforcementPresumesNonFamilyKidnapping: true,
        reviewerApproved: true,
      },
    } as unknown as Parameters<typeof mapHouseholdMemberDbToTs>[0]);
    expect(malformedMember.qualifyingChildKidnappingFacts).toEqual({});
  });

  it('rejects invalid kidnapping dates, periods, and reviewer fields', () => {
    expect(qualifyingChildKidnappingFactsSchema.safeParse({
      kidnappingDate: '2025-07-01',
      returnDate: '2025-07-01',
      lawEnforcementPresumesNonFamilyKidnapping: true,
      nightsWithTaxpayerBeforeKidnapping: 91,
      nightsWithTaxpayerAfterReturn: 92,
    }).success).toBe(true);
    expect(qualifyingChildKidnappingFactsSchema.safeParse({ kidnappingDate: '2025-02-30' }).success).toBe(false);
    expect(qualifyingChildKidnappingFactsSchema.safeParse({
      kidnappingDate: '2025-07-01',
      returnDate: '2025-06-30',
    }).success).toBe(false);
    expect(qualifyingChildKidnappingFactsSchema.safeParse({
      kidnappingDate: '2025-07-01',
      deathDeterminationDate: '2025-06-30',
    }).success).toBe(false);
    expect(qualifyingChildKidnappingFactsSchema.safeParse({ deathDeterminationDate: '2025-02-30' }).success).toBe(false);
    expect(qualifyingChildKidnappingFactsSchema.safeParse({ nightsWithTaxpayerBeforeKidnapping: 91.5 }).success).toBe(false);
    expect(qualifyingChildKidnappingFactsSchema.safeParse({ nightsWithTaxpayerAfterReturn: 367 }).success).toBe(false);
    expect(qualifyingChildKidnappingFactsSchema.safeParse({ reviewerApproved: true }).success).toBe(false);
  });

  it('round-trips the complete other-claimant facts without storing names or taxpayer IDs', () => {
    const parsed = householdMemberSchema.parse({
      relationship: 'grandchild',
      firstName: 'Riley',
      lastName: 'Child',
      dateOfBirth: '2017-04-10',
      isQualifyingChildOfAnotherTaxpayer: true,
      isTaxpayerBiologicalOrAdoptiveParent: false,
      isSpouseBiologicalOrAdoptiveParent: false,
      qualifyingChildTiebreakerNightsWithTaxpayer: 365,
      qualifyingChildOtherClaimantsInventoryComplete: true,
      qualifyingChildOtherClaimants: [{
        claimantId: 'parent-return-1',
        qualifiesAsQualifyingChild: true,
        biologicalOrAdoptiveParentCount: 1,
        jointReturnOfBothParents: false,
        claimsChild: false,
        adjustedGrossIncomeDollars: 15_000,
        nightsWithChild: 120,
      }],
    });
    const persistence = mapHouseholdMemberTsToDb({
      qualifyingChildTiebreakerNightsWithTaxpayer: parsed.qualifyingChildTiebreakerNightsWithTaxpayer,
      qualifyingChildOtherClaimantsInventoryComplete: parsed.qualifyingChildOtherClaimantsInventoryComplete,
      qualifyingChildOtherClaimants: parsed.qualifyingChildOtherClaimants,
      isTaxpayerBiologicalOrAdoptiveParent: parsed.isTaxpayerBiologicalOrAdoptiveParent,
      isSpouseBiologicalOrAdoptiveParent: parsed.isSpouseBiologicalOrAdoptiveParent,
    });

    expect(persistence.qualifying_child_tiebreaker_nights_with_taxpayer).toBe(365);
    expect(persistence.qualifying_child_other_claimants_inventory_complete).toBe(true);
    expect(persistence.qualifying_child_other_claimants).toEqual([{
      claimantId: 'parent-return-1',
      qualifiesAsQualifyingChild: true,
      biologicalOrAdoptiveParentCount: 1,
      jointReturnOfBothParents: false,
      claimsChild: false,
      adjustedGrossIncomeDollars: 15_000,
      nightsWithChild: 120,
    }]);
    expect(persistence.is_taxpayer_biological_or_adoptive_parent).toBe(false);
    expect(persistence.is_spouse_biological_or_adoptive_parent).toBe(false);
  });

  it('persists reported §152(e) facts while keeping every evidence-review gate unset', () => {
    const reportedFacts = {
      separationBasis: 'lived_apart_last_six_months',
      parent1: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 45_000 },
      parent2: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 32_000 },
      currentTaxpayerParent: 'parent_2',
      totalChildSupportCents: 1_200_000,
      supportProvidedByOneOrBothParentsCents: 800_000,
      custody: { nightsWithParent1: 210, nightsWithParent2: 155, nightsInCustodyOfEitherParent: 365 },
      release: {
        method: 'form_8332_or_similar_statement',
        releaseTaxYears: [2025],
        releaseIdentifiesThisChild: true,
      },
    } as const;
    const parsed = householdMemberSchema.parse({
      relationship: 'daughter',
      firstName: 'Casey',
      lastName: 'Child',
      qualifyingChildResidencyException: 'divorced_or_separated_parents',
      qualifyingChildSection152eFacts: reportedFacts,
    });
    const persisted = mapHouseholdMemberTsToDb({
      qualifyingChildResidencyException: parsed.qualifyingChildResidencyException,
      qualifyingChildSection152eFacts: parsed.qualifyingChildSection152eFacts,
    });
    expect(persisted.qualifying_child_section152e_facts).toEqual(reportedFacts);

    const familyFacts = adaptTaxIntelligenceProfileToFederalFamilyFacts({
      taxYear: 2025,
      personal: null,
      filing: null,
      household: { members: [{
        id: 'child-1',
        relationship: 'daughter',
        dateOfBirth: '2014-05-10',
        qualifyingChildResidencyException: 'divorced_or_separated_parents',
        qualifyingChildSection152eFacts: parsed.qualifyingChildSection152eFacts,
      }] },
    } as unknown as TaxIntelligenceProfile);
    expect(familyFacts.dependents[0]?.qualifyingChildSection152eFacts?.review).toEqual({
      separationStatusVerified: null,
      parentIdentityVerified: null,
      supportAmountsVerified: null,
      custodyRecordVerified: null,
      releaseAndRevocationEvidenceVerified: null,
    });
  });

  it('rejects reviewer decisions, identity data, duplicate years, unsafe cents, and out-of-range nights in §152(e) profile facts', () => {
    const base = {
      release: { method: 'form_8332_or_similar_statement' },
    };
    expect(qualifyingChildSection152eFactsSchema.safeParse({ ...base, review: { separationStatusVerified: true } }).success).toBe(false);
    expect(qualifyingChildSection152eFactsSchema.safeParse({ ...base, ssn: '123456789' }).success).toBe(false);
    expect(qualifyingChildSection152eFactsSchema.safeParse({
      release: { method: 'form_8332_or_similar_statement', releaseTaxYears: [2025, 2025] },
    }).success).toBe(false);
    expect(qualifyingChildSection152eFactsSchema.safeParse({
      release: { method: 'form_8332_or_similar_statement', revocationTaxYears: Array.from({ length: 101 }, (_, index) => 1900 + index) },
    }).success).toBe(false);
    expect(qualifyingChildSection152eFactsSchema.safeParse({ totalChildSupportCents: Number.MAX_SAFE_INTEGER + 1 }).success).toBe(false);
    expect(qualifyingChildSection152eFactsSchema.safeParse({ custody: { nightsWithParent1: 367 } }).success).toBe(false);
  });

  it('turns malformed stored §152(e) JSON into an unresolved profile record, never reviewer authorization', () => {
    const member = mapHouseholdMemberDbToTs({
      id: 'member-1',
      tax_profile_id: 'profile-1',
      relationship: 'daughter',
      first_name: 'Casey',
      last_name: 'Child',
      qualifying_child_residency_exception: 'divorced_or_separated_parents',
      qualifying_child_section152e_facts: {
        review: {
          separationStatusVerified: true,
          parentIdentityVerified: true,
          supportAmountsVerified: true,
          custodyRecordVerified: true,
          releaseAndRevocationEvidenceVerified: true,
        },
      },
    } as unknown as Parameters<typeof mapHouseholdMemberDbToTs>[0]);
    expect(member.qualifyingChildSection152eFacts).toEqual({});

    const familyFacts = adaptTaxIntelligenceProfileToFederalFamilyFacts({
      taxYear: 2025,
      personal: null,
      filing: null,
      household: { members: [member] },
    } as unknown as TaxIntelligenceProfile);
    expect(familyFacts.dependents[0]?.qualifyingChildSection152eFacts?.review).toMatchObject({
      separationStatusVerified: null,
      parentIdentityVerified: null,
      supportAmountsVerified: null,
      custodyRecordVerified: null,
      releaseAndRevocationEvidenceVerified: null,
    });
  });

  it('rejects duplicate competing claimant IDs and oversized claimant lists', () => {
    const base = {
      relationship: 'grandchild',
      firstName: 'Riley',
      lastName: 'Child',
      isQualifyingChildOfAnotherTaxpayer: true,
      qualifyingChildOtherClaimants: [{
        claimantId: 'parent-return-1',
        qualifiesAsQualifyingChild: true,
        biologicalOrAdoptiveParentCount: 1,
        jointReturnOfBothParents: false,
        claimsChild: false,
        adjustedGrossIncomeDollars: 15_000,
        nightsWithChild: 120,
      }, {
        claimantId: 'parent-return-1',
        qualifiesAsQualifyingChild: true,
        biologicalOrAdoptiveParentCount: 1,
        jointReturnOfBothParents: false,
        claimsChild: false,
        adjustedGrossIncomeDollars: 15_000,
        nightsWithChild: 120,
      }],
    };
    expect(householdMemberSchema.safeParse(base).success).toBe(false);
    expect(householdMemberSchema.safeParse({
      ...base,
      qualifyingChildOtherClaimants: Array.from({ length: 17 }, (_, index) => ({
        ...base.qualifyingChildOtherClaimants[0],
        claimantId: `return-${index}`,
      })),
    }).success).toBe(false);
  });

  it('enforces JavaScript-safe cents while retaining the database household-share contract', () => {
    expect(filingProfileSchema.safeParse({
      filingStatus: 'single',
      taxpayerPaidHomeCostsCents: Number.MAX_SAFE_INTEGER,
      totalHomeCostsCents: Number.MAX_SAFE_INTEGER,
    }).success).toBe(true);
    expect(filingProfileSchema.safeParse({
      filingStatus: 'single',
      taxpayerPaidHomeCostsCents: Number.MAX_SAFE_INTEGER + 1,
      totalHomeCostsCents: Number.MAX_SAFE_INTEGER + 1,
    }).success).toBe(false);
  });

  it('does not accept taxpayer-entered identity flags as reviewer verification', () => {
    const profile = {
      taxYear: 2026,
      personal: {
        dateOfBirth: '1960-12-31',
        isBlind: false,
        isUsCitizen: true,
        isResidentAlien: false,
        taxCitizenshipStatus: 'us_citizen',
        taxIsBlind: false,
        canBeClaimedAsDependent: false,
        hasValidTaxpayerIdentification: true,
        hasValidSocialSecurityNumber: undefined,
      },
      filing: null,
      household: { members: [{
        id: 'dependent-born-this-year',
        relationship: 'son',
        dateOfBirth: '2025-07-02',
        dateOfDeath: null,
        wasAliveAtTaxYearEnd: true,
        qualifyingChildResidencyException: 'required_birth_hospital_stay',
        qualifyingChildRequiredHospitalStay: true,
        qualifyingChildHospitalFirstNight: '2025-07-02',
        qualifyingChildFirstNightHomeAfterHospital: '2025-07-12',
        qualifyingChildHospitalNightsWithTaxpayer: 2,
        qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
        citizenship: 'us_citizen',
        isBlind: false,
        taxCitizenshipStatus: 'us_citizen',
        taxIsBlind: false,
        isStudent: false,
        isPermanentlyAndTotallyDisabled: false,
        isQualifyingChildOfAnotherTaxpayer: false,
        isDesignatedClaimantUnderMultipleSupportAgreement: false,
        residencyNightsWithTaxpayer: 92,
        totalSupportCents: 100_000,
        supportProvidedByTaxpayerCents: 90_000,
        supportProvidedByMemberCents: 0,
        grossIncomeCents: 0,
        filedJointReturn: false,
        jointReturnOnlyForRefund: false,
        hasValidTaxpayerIdentification: true,
        relationshipValidUnderLocalLaw: true,
      }] },
    } as unknown as TaxIntelligenceProfile;

    const facts = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile);
    expect(facts.taxpayer.hasValidTaxpayerIdentification).toBeNull();
    expect(facts.taxpayer.hasValidSocialSecurityNumber).toBeNull();
    expect(facts.dependents[0]?.wasAliveAtTaxYearEnd).toBe(true);
    expect(facts.dependents[0]?.dateOfDeath).toBeNull();
    expect(facts.dependents[0]?.qualifyingChildResidencyException).toBe('required_birth_hospital_stay');
    expect(facts.dependents[0]?.qualifyingChildHospitalNightsWithTaxpayer).toBe(2);
  });
});
