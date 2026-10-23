import { describe, expect, it } from 'vitest';
import {
  buildPhase1HouseholdSpecialFactsPayload,
  createPhase1HouseholdSpecialFactsDraft,
} from '@/features/settings/services/phase1-household-special-facts-adapter';
import type { HouseholdMember } from '@/types/profile.types';

describe('Phase 1 household special-facts intake adapter', () => {
  it('round-trips temporary absences, kidnapping, anonymous claimants, and the complete § 152(e) schedule', () => {
    const draft = createPhase1HouseholdSpecialFactsDraft();
    draft.temporaryAbsencePeriods = [{
      firstNight: '2025-01-10',
      lastNight: '2025-03-10',
      absentPerson: 'dependent',
      reason: 'education',
      returnExpected: 'yes',
      homeMaintained: 'yes',
    }];
    draft.kidnappingDate = '2025-04-02';
    draft.kidnappingReturnDate = '2025-09-03';
    draft.deathDeterminationDate = '2025-11-05';
    draft.lawEnforcementPresumesNonFamilyKidnapping = 'yes';
    draft.nightsWithTaxpayerBeforeKidnapping = '91';
    draft.nightsWithTaxpayerAfterReturn = '61';
    draft.otherClaimants = [{
      claimantId: 'claimant-opaque-1',
      qualifiesAsQualifyingChild: 'yes',
      biologicalOrAdoptiveParentCount: '2',
      jointReturnOfBothParents: 'no',
      claimsChild: 'yes',
      adjustedGrossIncomeDollars: '82000',
      nightsWithChild: '180',
    }];

    for (const field of Object.keys(draft.section152e) as Array<keyof typeof draft.section152e>) {
      if (field.startsWith('custody.') && field.endsWith('Nights')) draft.section152e[field] = '180';
      else if (field.endsWith('AGI') || field.includes('SupportDollars')) draft.section152e[field] = '50000';
      else if (field.endsWith('TaxYears')) draft.section152e[field] = '2024, 2025';
      else if (field === 'release.releaseSignedYear' || field === 'release.decreeEffectiveYear' || field === 'release.revocationNoticeYear') draft.section152e[field] = '2024';
      else if (field === 'separationBasis') draft.section152e[field] = 'lived_apart_last_six_months';
      else if (field === 'currentTaxpayerParent') draft.section152e[field] = 'parent_1';
      else if (field === 'release.method') draft.section152e[field] = 'form_8332_or_similar_statement';
      else if (field === 'parent1.adjustedGrossIncomeDollars' || field === 'parent2.adjustedGrossIncomeDollars') draft.section152e[field] = '85000';
      else draft.section152e[field] = 'yes';
    }
    draft.section152e['totalChildSupportDollars'] = '20000.50';
    draft.section152e['supportProvidedByOneOrBothParentsDollars'] = '14000.25';
    draft.section152e['release.noncustodialParentSupportDollars'] = '600.00';
    draft.section152e['custody.nightsWithParent1'] = '200';
    draft.section152e['custody.nightsWithParent2'] = '165';
    draft.section152e['custody.nightsInCustodyOfEitherParent'] = '365';
    draft.section152e['custody.postSeparationPeriodNights'] = '180';
    draft.section152e['custody.postSeparationNightsWithParent1'] = '100';
    draft.section152e['custody.postSeparationNightsWithParent2'] = '80';

    const result = buildPhase1HouseholdSpecialFactsPayload(draft);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.qualifyingChildTemporaryAbsencePeriods).toEqual([{
      firstNight: '2025-01-10', lastNight: '2025-03-10', absentPerson: 'dependent', reason: 'education',
      returnExpected: true, homeMaintained: true,
    }]);
    expect(result.data.qualifyingChildKidnappingFacts).toEqual({
      kidnappingDate: '2025-04-02', returnDate: '2025-09-03',
      deathDeterminationDate: '2025-11-05',
      lawEnforcementPresumesNonFamilyKidnapping: true,
      nightsWithTaxpayerBeforeKidnapping: 91, nightsWithTaxpayerAfterReturn: 61,
    });
    expect(result.data.qualifyingChildOtherClaimants).toEqual([{
      claimantId: 'claimant-opaque-1', qualifiesAsQualifyingChild: true,
      biologicalOrAdoptiveParentCount: 2, jointReturnOfBothParents: false, claimsChild: true,
      adjustedGrossIncomeDollars: 82000, nightsWithChild: 180,
    }]);
    expect(result.data.qualifyingChildSection152eFacts).toMatchObject({
      separationBasis: 'lived_apart_last_six_months',
      parent1: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 85000 },
      parent2: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 85000 },
      currentTaxpayerParent: 'parent_1',
      currentReturnIncludesBothParents: true,
      totalChildSupportCents: 2_000_050,
      supportProvidedByOneOrBothParentsCents: 1_400_025,
      custody: {
        nightsWithParent1: 200, nightsWithParent2: 165, nightsInCustodyOfEitherParent: 365,
        separationOccurredDuringTaxYear: true, childLivedWithBothParentsBeforeSeparation: true,
        postSeparationPeriodNights: 180, postSeparationNightsWithParent1: 100, postSeparationNightsWithParent2: 80,
        temporaryAbsencesAllocated: true, nightWorkScheduleAffectsCustodialParent: true,
        childEmancipatedDuringTaxYear: true, nightsExcludeTimeAfterEmancipation: true,
      },
      release: {
        method: 'form_8332_or_similar_statement', releaseTaxYears: [2024, 2025], releaseAllFutureYears: true,
        releaseSignedYear: 2024, releaseIdentifiesThisChild: true, releaseContainsRequiredFormInformation: true,
        releaseOnlyPurposeIsClaimRelease: true, signedByCustodialParent: true, releaseIsUnconditional: true,
        attachedToCurrentReturn: true, decreeEffectiveYear: 2024, decreeStatesNoncustodialParentMayClaim: true,
        decreeStatesCustodialParentWillNotClaim: true, decreePagesAndSignatureAttached: true,
        decreeChangedAfter1984ToDisallowClaim: true, noncustodialParentSupportCents: 60_000,
        revocationStatusReviewed: true, revocationPresent: true, revocationTaxYears: [2024, 2025],
        revocationNoticeYear: 2024, revocationNoticeProvidedOrReasonablyAttempted: true,
      },
    });

    const member = {
      ...result.data,
      taxIsBlind: null,
    } as unknown as HouseholdMember;
    const reloaded = createPhase1HouseholdSpecialFactsDraft(member);
    expect(buildPhase1HouseholdSpecialFactsPayload(reloaded)).toEqual(result);
  });

  it('keeps unanswered schedules null rather than turning blank controls into evidence', () => {
    expect(buildPhase1HouseholdSpecialFactsPayload(createPhase1HouseholdSpecialFactsDraft())).toEqual({
      ok: true,
      data: {
        qualifyingChildTemporaryAbsencePeriods: null,
        qualifyingChildKidnappingFacts: null,
        qualifyingChildOtherClaimants: null,
        qualifyingChildSection152eFacts: null,
      },
    });
  });

  it('rejects incomplete, overlapping, and out-of-order absence schedules', () => {
    const incomplete = createPhase1HouseholdSpecialFactsDraft();
    incomplete.temporaryAbsencePeriods = [{
      firstNight: '', lastNight: '2025-03-10', absentPerson: 'dependent', reason: 'education', returnExpected: '', homeMaintained: '',
    }];
    expect(buildPhase1HouseholdSpecialFactsPayload(incomplete).ok).toBe(false);

    const overlapping = createPhase1HouseholdSpecialFactsDraft();
    overlapping.temporaryAbsencePeriods = [
      { firstNight: '2025-01-01', lastNight: '2025-01-10', absentPerson: 'dependent', reason: 'education', returnExpected: '', homeMaintained: '' },
      { firstNight: '2025-01-10', lastNight: '2025-01-20', absentPerson: 'dependent', reason: 'education', returnExpected: '', homeMaintained: '' },
    ];
    expect(buildPhase1HouseholdSpecialFactsPayload(overlapping).ok).toBe(false);

    const outOfOrder = createPhase1HouseholdSpecialFactsDraft();
    outOfOrder.temporaryAbsencePeriods = [
      { firstNight: '2025-02-01', lastNight: '2025-02-10', absentPerson: 'dependent', reason: 'education', returnExpected: '', homeMaintained: '' },
      { firstNight: '2025-01-01', lastNight: '2025-01-10', absentPerson: 'dependent', reason: 'education', returnExpected: '', homeMaintained: '' },
    ];
    expect(buildPhase1HouseholdSpecialFactsPayload(outOfOrder).ok).toBe(false);
  });

  it('rejects malformed kidnapping dates, fractional AGI, and repeated release years', () => {
    const badKidnapping = createPhase1HouseholdSpecialFactsDraft();
    badKidnapping.kidnappingDate = '2025-02-30';
    expect(buildPhase1HouseholdSpecialFactsPayload(badKidnapping).ok).toBe(false);

    const deathDeterminationBeforeKidnapping = createPhase1HouseholdSpecialFactsDraft();
    deathDeterminationBeforeKidnapping.kidnappingDate = '2025-04-02';
    deathDeterminationBeforeKidnapping.deathDeterminationDate = '2025-04-01';
    expect(buildPhase1HouseholdSpecialFactsPayload(deathDeterminationBeforeKidnapping).ok).toBe(false);

    const decimalAgi = createPhase1HouseholdSpecialFactsDraft();
    decimalAgi.otherClaimants = [{
      claimantId: 'claimant-1', qualifiesAsQualifyingChild: '', biologicalOrAdoptiveParentCount: '',
      jointReturnOfBothParents: '', claimsChild: '', adjustedGrossIncomeDollars: '125.50', nightsWithChild: '',
    }];
    expect(buildPhase1HouseholdSpecialFactsPayload(decimalAgi).ok).toBe(false);

    const duplicateYears = createPhase1HouseholdSpecialFactsDraft();
    duplicateYears.section152e['release.releaseTaxYears'] = '2025, 2025';
    expect(buildPhase1HouseholdSpecialFactsPayload(duplicateYears).ok).toBe(false);
  });
});
