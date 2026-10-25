import { describe, expect, it } from 'vitest';
import { getFederalTaxRules } from '../src/data/tax';
import {
  FEDERAL_FAMILY_GOLDEN_SCENARIOS,
  calculateFederalEnhancedSeniorDeduction,
  determineAgeForTaxYear,
  runFederalFamilyGoldenScenario,
  runFederalFamilyGoldenSuite,
  getFederalFamilyRuleIds,
  validateFederalFamilyGoldenScenarios,
} from '../src/engines/tax';
import {
  propagateFederalFamilyStatus,
  resolveFederalFamilyStatus,
  getKidnappedChildTreatmentLastTaxYear,
  type FamilyDependentFacts,
} from '../src/engines/tax/accuracy/family-status';
import { createDeterministicFingerprint } from '../src/engines/tax/accuracy/integrity';
import {
  TAX_ACCURACY_AUTHORITIES,
  getTaxAccuracyRule,
} from '../src/engines/tax/accuracy/rule-registry';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';
import { PHASE1_KIDNAPPING_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-kidnapping-residency-independent-golden-locks';
import { PHASE1_2026_KIDNAPPING_CARRYOVER_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-2026-kidnapping-carryover-independent-golden-locks';
import { PHASE1_2026_KIDNAPPED_FILING_STATUS_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-2026-kidnapped-filing-status-independent-golden-locks';
import { PHASE1_UNRESOLVED_RESIDENCY_INTERACTION_LOCKS } from './fixtures/phase1-unresolved-residency-interaction-locks';
import { PHASE1_2026_DEATH_YEAR_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-2026-death-year-residency-independent-golden-locks';
import { PHASE1_2026_PLACEMENT_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-2026-placement-residency-independent-golden-locks';
import { PHASE1_2026_TEMPORARY_ABSENCE_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-2026-temporary-absence-residency-independent-golden-locks';
import { PHASE1_PARTIAL_LIFE_TEMPORARY_ABSENCE_LOCKS } from './fixtures/phase1-partial-life-temporary-absence-independent-golden-locks';
import { PHASE1_HOSPITAL_TEMPORARY_ABSENCE_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-hospital-temporary-absence-independent-golden-locks';
import { PHASE1_HOSPITAL_DEATH_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-hospital-death-independent-golden-locks';
import { PHASE1_PLACEMENT_TEMPORARY_ABSENCE_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-placement-temporary-absence-independent-golden-locks';
import { PHASE1_DEATH_YEAR_PLACEMENT_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-death-year-placement-independent-golden-locks';
import { PHASE1_ALL_QUALIFYING_CHILD_AGE_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-2024-2026-qualifying-child-age-independent-golden-locks';
import { adaptPersistedFederalInputFacts } from '../src/services/tax-engine/persisted-federal-input-adapter';
import type { TaxIntelligenceProfile } from '../src/types/profile.types';
import {
  phase1KidnappingStatusReviewFactsDigest,
  phase1KidnappingStatusReviewFlags,
} from '../src/engines/tax/accuracy/phase1-kidnapping-status-review-contract';

function scenario(id: string) {
  const value = FEDERAL_FAMILY_GOLDEN_SCENARIOS.find((entry) => entry.id === id);
  if (!value) throw new Error(`Missing scenario ${id}`);
  return value;
}

describe('Phase 1 taxpayer identity, filing status, and household accuracy', () => {
  it('binds separate kidnapped-child status findings to the complete current family facts', () => {
    const baseFacts = scenario('FED-FAM-031').facts;
    const digest = phase1KidnappingStatusReviewFactsDigest(baseFacts);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(phase1KidnappingStatusReviewFactsDigest({ ...baseFacts, taxpayer: { ...baseFacts.taxpayer } })).toBe(digest);
    expect(phase1KidnappingStatusReviewFactsDigest({
      ...baseFacts,
      household: { ...baseFacts.household, taxpayerPaidHomeCostsCents: (baseFacts.household.taxpayerPaidHomeCostsCents ?? 0) + 1 },
    })).not.toBe(digest);
    const reviewedChild = baseFacts.dependents[0]!;
    expect(phase1KidnappingStatusReviewFactsDigest({
      ...baseFacts,
      dependents: [{
        ...reviewedChild,
        qualifyingChildKidnappingEvidenceReviewed: false,
        qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed: true,
        qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed: false,
      }, ...baseFacts.dependents.slice(1)],
    })).toBe(digest);

    const flags = phase1KidnappingStatusReviewFlags([
      { householdMemberId: 'child-1', statusKind: 'head_of_household', finding: 'would_have_qualified', kidnappingEvidenceReviewed: true, reviewSequence: 1n },
      { householdMemberId: 'child-1', statusKind: 'qualifying_surviving_spouse', finding: 'would_not_have_qualified', kidnappingEvidenceReviewed: false, reviewSequence: 2n },
      { householdMemberId: 'child-2', statusKind: 'head_of_household', finding: 'unable_to_determine', kidnappingEvidenceReviewed: true, reviewSequence: 3n },
    ]);
    expect(flags.get('child-1')).toEqual({
      kidnappingEvidenceReviewed: false,
      headOfHouseholdEligibilityReviewed: true,
      survivingSpouseEligibilityReviewed: false,
    });
    expect(flags.get('child-2')).toEqual({
      kidnappingEvidenceReviewed: true,
      headOfHouseholdEligibilityReviewed: null,
      survivingSpouseEligibilityReviewed: null,
    });
  });

  it.each(PHASE1_2026_KIDNAPPED_FILING_STATUS_INDEPENDENT_GOLDEN_LOCKS)(
    'replays independent 2026 kidnapped-child filing-status lock $id',
    (lock) => {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.authorities)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      for (const source of lock.authorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === source.id);
        expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
        expect(authority?.immutableSnapshotRef).toBe(source.immutableSnapshotRef);
        expectRetainedTaxAuthorityMatchesSnapshot({
          id: source.id,
          sourceEvidenceStatus: 'verified_snapshot',
          contentSha256: source.snapshotSha256,
          immutableSnapshotRef: source.immutableSnapshotRef,
        });
      }

      const baseFacts = scenario(lock.baseScenarioId).facts;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        taxpayer: {
          ...baseFacts.taxpayer,
          ...(lock.taxpayerCanBeClaimedAsDependent === undefined
            ? {}
            : { canBeClaimedAsDependent: lock.taxpayerCanBeClaimedAsDependent }),
        },
        marital: { ...baseFacts.marital, ...lock.maritalFacts },
        dependents: [{ ...baseFacts.dependents[0]!, ...lock.dependentFacts }],
      });
      expect(result.dependents[0]).toMatchObject({
        classification: lock.expected.dependentClassification,
        isQualifyingPersonForHeadOfHousehold: lock.expected.isQualifyingPersonForHeadOfHousehold,
        isQualifyingChildForSurvivingSpouse: lock.expected.isQualifyingChildForSurvivingSpouse,
      });
      expect(result.status).toBe(lock.expected.resolutionStatus);
      if (lock.expected.filingStatus !== undefined) {
        expect(result.filingStatus).toBe(lock.expected.filingStatus);
      }
      const rule = getTaxAccuracyRule(`federal.2026.filing.${lock.filingStatus.replaceAll('_', '-')}`);
      expect(rule?.authorityIds).toContain('usc.26.2.filing-status-special-rules');
      expect(rule?.authorityIds).toContain('usc.26.152.dependents');
      expect(rule?.authorityIds).toContain('usc.26.7703.marital-status');
      expect(rule?.authorityIds).toContain('irs.reg-137604-07.proposed-qualifying-child-rules');
    },
  );

  it('provides all 60 immutable base scenarios plus boundary and cross-year expansions', () => {
    expect(validateFederalFamilyGoldenScenarios()).toEqual([]);
    const baseScenarios = FEDERAL_FAMILY_GOLDEN_SCENARIOS.filter((entry) => /^FED-FAM-\d{3}$/.test(entry.id));
    const expandedScenarios = FEDERAL_FAMILY_GOLDEN_SCENARIOS.filter((entry) => !/^FED-FAM-\d{3}$/.test(entry.id));

    expect(baseScenarios).toHaveLength(60);
    expect(expandedScenarios.length).toBeGreaterThanOrEqual(60);
    expect(Object.isFrozen(FEDERAL_FAMILY_GOLDEN_SCENARIOS)).toBe(true);
    expect(Object.isFrozen(baseScenarios[0])).toBe(true);
    expect(Object.isFrozen(baseScenarios[0].facts)).toBe(true);
    expect(new Set(FEDERAL_FAMILY_GOLDEN_SCENARIOS.map((entry) => entry.taxYear))).toEqual(
      new Set([2024, 2025, 2026]),
    );
  });

  it('executes the entire authoritative family golden suite with traces and no unresolved differences', () => {
    const results = runFederalFamilyGoldenSuite();
    const failed = results.filter((result) => !result.passed);

    expect(failed.map((result) => ({ id: result.scenarioId, differences: result.differences }))).toEqual([]);
    expect(results).toHaveLength(FEDERAL_FAMILY_GOLDEN_SCENARIOS.length);
    expect(results.every((result) => {
      const trace = result.resolution.trace;
      if (!trace) return false;
      return trace.evaluatedRules.length === getFederalFamilyRuleIds(trace.taxYear).length;
    })).toBe(true);
  });

  it('implements the statutory day-before-birthday age rule instead of inferring age from income', () => {
    const below = determineAgeForTaxYear('1962-01-02', 2026);
    const exact = determineAgeForTaxYear('1962-01-01', 2026);
    const above = determineAgeForTaxYear('1961-12-31', 2026);

    expect(below.isAge65OrOlderForTaxYear).toBe(false);
    expect(exact.age65Date).toBe('2026-12-31');
    expect(exact.isAge65OrOlderForTaxYear).toBe(true);
    expect(above.isAge65OrOlderForTaxYear).toBe(true);
    expect(determineAgeForTaxYear('2027-01-01', 2026).status).toBe('needs_review');
    expect(determineAgeForTaxYear('1960-02-29', 2026).status).toBe('needs_review');
  });

  it('applies the IRS January 1 birthday age convention to dependent cutoffs and persisted review facts', () => {
    const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === 'irs.pub-501.2025.filing-status-age-blind');
    expect(authority).toBeDefined();
    expect(authority?.locator).toContain('January 1 birthday examples for ages 19 and 24');
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: authority!.id,
      sourceEvidenceStatus: 'verified_snapshot',
      contentSha256: authority!.sourceSnapshotSha256,
      immutableSnapshotRef: authority!.immutableSnapshotRef,
    });

    expect(determineAgeForTaxYear('2007-01-01', 2025)).toMatchObject({
      status: 'known',
      calendarAgeAtYearEnd: 18,
      taxAgeAtYearEnd: 19,
    });
    expect(determineAgeForTaxYear('2007-01-02', 2025).taxAgeAtYearEnd).toBe(18);
    expect(determineAgeForTaxYear('2002-01-01', 2025).taxAgeAtYearEnd).toBe(24);
    expect(determineAgeForTaxYear('2002-01-02', 2025).taxAgeAtYearEnd).toBe(23);

    const baseFacts = scenario('FED-FAM-031').facts;
    const baseChild = baseFacts.dependents[0]!;
    const qualifyChildAge = (dateOfBirth: string) => resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear: 2025,
      dependents: [{
        ...baseChild,
        dateOfBirth,
        isFullTimeStudent: dateOfBirth.startsWith('2002-'),
        fullTimeStudentMonths: dateOfBirth.startsWith('2002-') ? 5 : 0,
        totalSupportCents: 1_000_000,
        supportProvidedByTaxpayerCents: 400_000,
        supportProvidedByMemberCents: 100_000,
      }],
    }).dependents[0]?.classification;

    expect(qualifyChildAge('2007-01-01')).toBe('not_qualified');
    expect(qualifyChildAge('2007-01-02')).toBe('qualifying_child');
    expect(qualifyChildAge('2002-01-01')).toBe('not_qualified');
    expect(qualifyChildAge('2002-01-02')).toBe('qualifying_child');

    const persistedReview = adaptPersistedFederalInputFacts({
      taxYear: 2025,
      profileStatus: 'draft',
      personal: { id: 'personal-jan-1', dateOfBirth: '2007-01-01' },
      filing: null,
      household: { members: [{
        id: 'dependent-born-this-year',
        relationship: 'son',
        dateOfBirth: '2025-07-02',
        wasAliveAtTaxYearEnd: true,
        citizenship: 'us_citizen',
        isStudent: false,
        isPermanentlyAndTotallyDisabled: false,
        residencyNightsWithTaxpayer: 92,
        grossIncomeCents: 0,
        totalSupportCents: 100_000,
        supportProvidedByTaxpayerCents: 90_000,
        supportProvidedByMemberCents: 0,
        filedJointReturn: false,
        jointReturnOnlyForRefund: false,
        hasValidTaxpayerIdentification: true,
        relationshipValidUnderLocalLaw: true,
        isQualifyingChildOfAnotherTaxpayer: false,
        isDesignatedClaimantUnderMultipleSupportAgreement: false,
      }] },
      income: { sources: [] },
      business: { businesses: [] },
      assets: { assets: [] },
      investments: { accounts: [] },
      rentals: { properties: [] },
      stateResidency: { periods: [] },
      deductions: null,
      specialSituations: null,
    } as unknown as TaxIntelligenceProfile);
    expect(persistedReview.facts.personal?.ageAtTaxYearEnd).toBe(19);
    expect(persistedReview.facts.household[0]?.wasAliveAtTaxYearEnd).toBe(true);
    expect(persistedReview.facts.household[0]?.dateOfDeath).toBeNull();
    expect(persistedReview.facts.household[0]?.qualifyingChildResidencyException).toBeNull();
  });

  it.each(PHASE1_ALL_QUALIFYING_CHILD_AGE_INDEPENDENT_GOLDEN_LOCKS)(
    'replays independent $taxYear qualifying-child age lock $id',
    (lock) => {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.sourceAuthorities)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === source.id);
        expect(authority?.locator).toContain(source.locatorIncludes);
        expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
        expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
        expect(getTaxAccuracyRule(`federal.${lock.taxYear}.dependents.qualifying-child`)?.authorityIds)
          .toContain(source.id);
        expect(getTaxAccuracyRule(`federal.${lock.taxYear}.dependents.qualifying-relative`)?.authorityIds)
          .toContain(source.id);
        expectRetainedTaxAuthorityMatchesSnapshot({
          id: source.id,
          sourceEvidenceStatus: 'verified_snapshot',
          contentSha256: source.snapshotSha256,
          immutableSnapshotRef: source.snapshotRef,
        });
      }

      const baseFacts = scenario('FED-FAM-031').facts;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{ ...baseFacts.dependents[0]!, ...lock.dependentFacts }],
      });
      const dependent = result.dependents[0];
      expect(dependent?.classification).toBe(lock.expected.classification);
      if (lock.expected.reasonIncludes) {
        expect(dependent?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
      }
    },
  );

  it('uses a born-during-year child’s alive period for qualifying-child residency, with unresolved death facts blocked', () => {
    const baseFacts = scenario('FED-FAM-031').facts;
    const checkResidency = (
      taxYear: 2024 | 2025,
      dateOfBirth: string,
      residencyNightsWithTaxpayer: number,
      wasAliveAtTaxYearEnd: boolean | null,
    ) => resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear,
      dependents: [{
        ...baseFacts.dependents[0]!,
        dateOfBirth,
        residencyNightsWithTaxpayer,
        wasAliveAtTaxYearEnd,
      }],
    }).dependents[0]?.classification;

    for (const [taxYear, authorityId] of [
      [2024, 'irs.pub-501.2024.qualifying-child-residency'],
      [2025, 'irs.pub-501.2025.qualifying-child-residency'],
    ] as const) {
      const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === authorityId);
      expect(authority).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authority!.id,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: authority!.sourceSnapshotSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
      const childRule = getTaxAccuracyRule(`federal.${taxYear}.dependents.qualifying-child`);
      expect(childRule?.authorityIds).toContain(authorityId);

      // A July 2 birth leaves 183 calendar days through December 31 in both
      // 2024 and 2025. 92 residence nights are more than half; 91 are not.
      const dateOfBirth = `${taxYear}-07-02`;
      expect(checkResidency(taxYear, dateOfBirth, 92, true)).toBe('qualifying_child');
      expect(checkResidency(taxYear, dateOfBirth, 91, true)).not.toBe('qualifying_child');
      expect(checkResidency(taxYear, dateOfBirth, 92, null)).toBe('needs_review');
      expect(checkResidency(taxYear, dateOfBirth, 92, false)).toBe('needs_review');
      expect(checkResidency(taxYear, dateOfBirth, 184, true)).toBe('needs_review');
    }

    const fullLifePeriod = resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear: 2025,
      dependents: [{
        ...baseFacts.dependents[0]!,
        dateOfBirth: '2025-07-02',
        wasAliveAtTaxYearEnd: true,
        residencyNightsWithTaxpayer: 183,
      }],
    }).dependents[0];
    expect(fullLifePeriod?.classification).toBe('qualifying_child');
    expect(fullLifePeriod?.isQualifyingPersonForHeadOfHousehold).toBe(true);
    expect(fullLifePeriod?.isQualifyingChildForSurvivingSpouse).toBe(true);
  });

  it('uses the verified death-year alive period for qualifying-child residency and leaves unsupported years unresolved', () => {
    const baseFacts = scenario('FED-FAM-031').facts;
    const checkResidency = (
      taxYear: 2024 | 2025 | 2026,
      dateOfDeath: string | null,
      residencyNightsWithTaxpayer: number,
      wasAliveAtTaxYearEnd: boolean | null,
    ) => resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear,
      dependents: [{
        ...baseFacts.dependents[0]!,
        dateOfBirth: '2015-03-10',
        dateOfDeath,
        residencyNightsWithTaxpayer,
        wasAliveAtTaxYearEnd,
      }],
    }).dependents[0]?.classification;

    for (const [taxYear, authorityId, qualifiesAt, failsAt] of [
      [2024, 'irs.pub-501.2024.qualifying-child-residency', 93, 92],
      [2025, 'irs.pub-501.2025.qualifying-child-residency', 92, 91],
    ] as const) {
      const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === authorityId);
      expect(authority?.locator).toContain('died during the year');
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authority!.id,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: authority!.sourceSnapshotSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
      expect(getTaxAccuracyRule(`federal.${taxYear}.dependents.qualifying-child`)?.authorityIds).toContain(authorityId);

      // January 1 through July 2 is 184 days in leap-year 2024 and 183 days
      // in 2025. The threshold is strictly more than half of the alive period.
      expect(checkResidency(taxYear, `${taxYear}-07-02`, qualifiesAt, false)).toBe('qualifying_child');
      expect(checkResidency(taxYear, `${taxYear}-07-02`, failsAt, false)).not.toBe('qualifying_child');
      expect(checkResidency(taxYear, `${taxYear}-07-02`, qualifiesAt, true)).toBe('needs_review');
    }

    expect(checkResidency(2025, null, 92, false)).toBe('needs_review');
    expect(checkResidency(2025, '2025-03-09', 92, false)).toBe('needs_review');
    expect(checkResidency(2025, '2024-12-31', 92, false)).toBe('needs_review');
    expect(checkResidency(2025, 'not-a-date', 92, false)).toBe('needs_review');
    expect(checkResidency(2026, '2026-07-02', 92, false)).toBe('qualifying_child');
    expect(checkResidency(2026, '2026-07-02', 91, false)).not.toBe('qualifying_child');
    expect(checkResidency(2026, '2026-07-02', 92, true)).toBe('needs_review');

    const regulation = TAX_ACCURACY_AUTHORITIES.find((item) =>
      item.id === 'irs.reg-137604-07.proposed-qualifying-child-rules');
    expect(regulation?.locator).toContain('birth/death');
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: regulation!.id,
      sourceEvidenceStatus: 'verified_snapshot',
      contentSha256: regulation!.sourceSnapshotSha256,
      immutableSnapshotRef: regulation!.immutableSnapshotRef,
    });
    expect(getTaxAccuracyRule('federal.2026.dependents.qualifying-child')?.authorityIds)
      .toContain('irs.reg-137604-07.proposed-qualifying-child-rules');

    const childDiedBeforeNineteenthBirthdayButFailsYearEndAge = resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear: 2025,
      dependents: [{
        ...baseFacts.dependents[0]!,
        dateOfBirth: '2006-12-15',
        dateOfDeath: '2025-11-30',
        wasAliveAtTaxYearEnd: false,
        residencyNightsWithTaxpayer: 334,
        grossIncomeCents: 520_100,
      }],
    }).dependents[0];
    expect(childDiedBeforeNineteenthBirthdayButFailsYearEndAge?.classification).toBe('not_qualified');
    expect(childDiedBeforeNineteenthBirthdayButFailsYearEndAge?.reasons.join(' ')).toContain('age or student test');

    const fullAlivePeriod = resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear: 2025,
      dependents: [{
        ...baseFacts.dependents[0]!,
        dateOfBirth: '2015-03-10',
        dateOfDeath: '2025-07-02',
        wasAliveAtTaxYearEnd: false,
        residencyNightsWithTaxpayer: 183,
      }],
    }).dependents[0];
    expect(fullAlivePeriod?.classification).toBe('qualifying_child');
    expect(fullAlivePeriod?.isQualifyingPersonForHeadOfHousehold).toBe(true);
    expect(fullAlivePeriod?.isQualifyingChildForSurvivingSpouse).toBe(true);
  });

  it('applies the adopted-or-foster placement residency window and leaves other unmodeled exceptions unresolved', () => {
    const baseFacts = scenario('FED-FAM-031').facts;
    for (const [taxYear, authorityId] of [
      [2024, 'irs.pub-501.2024.qualifying-child-placement-residency'],
      [2025, 'irs.pub-501.2025.qualifying-child-placement-residency'],
    ] as const) {
      const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === authorityId);
      expect(authority?.locator).toContain('eligible foster placement during the year');
      expect(authority?.locator).toContain('separately measured from birth or required post-birth hospital period');
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authority!.id,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: authority!.sourceSnapshotSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
      expect(getTaxAccuracyRule(`federal.${taxYear}.dependents.qualifying-child`)?.authorityIds).toContain(authorityId);

      for (const [placementType, relationship] of [
        ['lawful_adoption', 'son'],
        ['eligible_foster', 'foster_child'],
      ] as const) {
        const checkPlacement = (residencyNightsSincePlacement: number) => resolveFederalFamilyStatus({
          ...baseFacts,
          taxYear,
          dependents: [{
            ...baseFacts.dependents[0]!,
            relationship,
            dateOfBirth: '2015-03-10',
            dateOfDeath: null,
            wasAliveAtTaxYearEnd: true,
            qualifyingChildResidencyException: 'adoption_or_foster_placement',
            qualifyingChildPlacementType: placementType,
            qualifyingChildPlacementDate: `${taxYear}-07-02`,
            residencyNightsWithTaxpayer: residencyNightsSincePlacement,
            residencyNightsWithTaxpayerSincePlacement: residencyNightsSincePlacement,
          }],
        }).dependents[0];

        // July 2 through year end is 183 days in both years; the test is
        // strictly more than half, and also qualifies the HOH home test.
        expect(checkPlacement(92)?.classification).toBe('qualifying_child');
        expect(checkPlacement(92)?.isQualifyingPersonForHeadOfHousehold).toBe(true);
        expect(checkPlacement(91)?.classification).not.toBe('qualifying_child');
      }

    for (const taxYear of [2024, 2025] as const) {
      const resolveNewbornPlacement = (placementNights: number, hospitalNightsWithTaxpayer = 2) => {
        const totalNights = placementNights + hospitalNightsWithTaxpayer;
        return resolveFederalFamilyStatus({
          ...baseFacts,
          taxYear,
          dependents: [{
            ...baseFacts.dependents[0]!,
            relationship: 'son',
            dateOfBirth: `${taxYear}-01-01`,
            dateOfDeath: null,
            wasAliveAtTaxYearEnd: true,
            qualifyingChildResidencyException: 'adoption_or_foster_placement',
            qualifyingChildPlacementType: 'lawful_adoption',
            qualifyingChildPlacementDate: `${taxYear}-12-01`,
            residencyNightsWithTaxpayer: totalNights,
            residencyNightsWithTaxpayerSincePlacement: placementNights,
            qualifyingChildRequiredHospitalStay: true,
            qualifyingChildHospitalFirstNight: `${taxYear}-01-01`,
            qualifyingChildFirstNightHomeAfterHospital: `${taxYear}-01-04`,
            qualifyingChildHospitalNightsWithTaxpayer: hospitalNightsWithTaxpayer,
            qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
          }],
        }).dependents[0];
      };

      const fullPlacementPeriod = resolveNewbornPlacement(31);
      expect(fullPlacementPeriod?.classification).toBe('qualifying_child');
      expect(fullPlacementPeriod?.isQualifyingPersonForHeadOfHousehold).toBe(true);
      expect(fullPlacementPeriod?.isQualifyingChildForSurvivingSpouse).toBe(true);

      const moreThanHalfSincePlacement = resolveNewbornPlacement(16);
      expect(moreThanHalfSincePlacement?.classification).toBe('qualifying_child');
      expect(moreThanHalfSincePlacement?.isQualifyingPersonForHeadOfHousehold).toBe(true);
      expect(moreThanHalfSincePlacement?.isQualifyingChildForSurvivingSpouse).toBe(false);

      expect(resolveNewbornPlacement(15)?.classification).not.toBe('qualifying_child');
      expect(resolveNewbornPlacement(31, 4)?.classification).toBe('needs_review');
    }
    }

    const fullPeriodSincePlacement = resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear: 2025,
      dependents: [{
        ...baseFacts.dependents[0]!,
        relationship: 'son',
        dateOfBirth: '2015-03-10',
        dateOfDeath: null,
        wasAliveAtTaxYearEnd: true,
        qualifyingChildResidencyException: 'adoption_or_foster_placement',
        qualifyingChildPlacementType: 'lawful_adoption',
        qualifyingChildPlacementDate: '2025-07-02',
        residencyNightsWithTaxpayer: 183,
        residencyNightsWithTaxpayerSincePlacement: 183,
      }],
    }).dependents[0];
    expect(fullPeriodSincePlacement?.classification).toBe('qualifying_child');
    expect(fullPeriodSincePlacement?.isQualifyingChildForSurvivingSpouse).toBe(true);

    const unresolvedException = resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear: 2025,
      dependents: [{
        ...baseFacts.dependents[0]!,
        residencyNightsWithTaxpayer: 90,
        qualifyingChildResidencyException: null,
      }],
    }).dependents[0];
    expect(unresolvedException?.classification).toBe('needs_review');

    for (const exception of ['temporary_absence', 'kidnapping', 'divorced_or_separated_parents'] as const) {
      const unresolvedSpecialCase = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: 2025,
        dependents: [{
          ...baseFacts.dependents[0]!,
          residencyNightsWithTaxpayer: 90,
          qualifyingChildResidencyException: exception,
        }],
      }).dependents[0];
      expect(unresolvedSpecialCase?.classification).toBe('needs_review');
    }

    const placementWithFinalRegulationAuthority = resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear: 2026,
      dependents: [{
        ...baseFacts.dependents[0]!,
        qualifyingChildResidencyException: 'adoption_or_foster_placement',
        qualifyingChildPlacementType: 'lawful_adoption',
        qualifyingChildPlacementDate: '2026-07-02',
        residencyNightsWithTaxpayer: 92,
        residencyNightsWithTaxpayerSincePlacement: 92,
      }],
    }).dependents[0];
    expect(placementWithFinalRegulationAuthority?.classification).toBe('qualifying_child');
  });

  it('counts only reviewed temporary-absence nights for qualifying-child residency and applies separate HOH home tests', () => {
    const baseFacts = scenario('FED-FAM-031').facts;
    const baseChild = baseFacts.dependents[0]!;
    const absence = {
      firstNight: '2025-06-01',
      lastNight: '2025-06-20',
      absentPerson: 'dependent' as const,
      reason: 'education' as const,
      returnExpected: true,
      homeMaintained: true,
    };
    const resolve = (
      overrides: Partial<FamilyDependentFacts> = {},
      taxYear: 2024 | 2025 | 2026 = 2025,
    ) => resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear,
      dependents: [{
        ...baseChild,
        dateOfDeath: null,
        wasAliveAtTaxYearEnd: true,
        qualifyingChildResidencyException: 'temporary_absence',
        residencyNightsWithTaxpayer: 170,
        qualifyingChildTemporaryAbsencePeriods: [absence],
        qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
        ...overrides,
      }],
    }).dependents[0];

    const supported = resolve();
    expect(supported?.classification).toBe('qualifying_child');
    expect(supported?.isQualifyingPersonForHeadOfHousehold).toBe(true);
    expect(supported?.isQualifyingChildForSurvivingSpouse).toBe(false);

    const unreconciledCompetingReturn = resolve({ isQualifyingChildOfAnotherTaxpayer: true });
    expect(unreconciledCompetingReturn?.classification).toBe('needs_review');
    expect(unreconciledCompetingReturn?.qualifyingChildTiebreaker).toMatchObject({
      status: 'needs_review',
      reason: expect.stringContaining('not yet reconciled'),
    });

    const qualifyingChildButNotHoh = resolve({
      qualifyingChildTemporaryAbsencePeriods: [{ ...absence, homeMaintained: false }],
    });
    expect(qualifyingChildButNotHoh?.classification).toBe('qualifying_child');
    expect(qualifyingChildButNotHoh?.isQualifyingPersonForHeadOfHousehold).toBe(false);

    const missingHohEvidence = resolve({
      qualifyingChildTemporaryAbsencePeriods: [{ ...absence, homeMaintained: null }],
    });
    expect(missingHohEvidence?.classification).toBe('qualifying_child');
    expect(missingHohEvidence?.isQualifyingPersonForHeadOfHousehold).toBeNull();

    const returnNotExpected = resolve({
      qualifyingChildTemporaryAbsencePeriods: [{ ...absence, returnExpected: false }],
    });
    expect(returnNotExpected?.classification).toBe('qualifying_relative');
    expect(returnNotExpected?.isQualifyingPersonForHeadOfHousehold).toBe(false);

    const nonreturnWithMissingMaintenance = resolve({
      qualifyingChildTemporaryAbsencePeriods: [{ ...absence, returnExpected: false, homeMaintained: null }],
    });
    expect(nonreturnWithMissingMaintenance?.classification).toBe('qualifying_relative');
    expect(nonreturnWithMissingMaintenance?.isQualifyingPersonForHeadOfHousehold).toBe(false);

    const returnExpectationUnresolved = resolve({
      qualifyingChildTemporaryAbsencePeriods: [{ ...absence, returnExpected: null }],
    });
    expect(returnExpectationUnresolved?.classification).toBe('needs_review');
    expect(returnExpectationUnresolved?.reasons.join(' ')).toContain('return-to-home expectation');

    const unresolvedReturnWithMaintenanceFailure = resolve({
      qualifyingChildTemporaryAbsencePeriods: [{ ...absence, returnExpected: null, homeMaintained: false }],
    });
    expect(unresolvedReturnWithMaintenanceFailure?.classification).toBe('needs_review');
    expect(unresolvedReturnWithMaintenanceFailure?.isQualifyingPersonForHeadOfHousehold).toBeNull();

    expect(resolve({ qualifyingChildTemporaryAbsenceEvidenceReviewed: null })?.classification).toBe('needs_review');
    expect(resolve({
      residencyNightsWithTaxpayer: 170,
      qualifyingChildTemporaryAbsencePeriods: [{ ...absence, lastNight: '2025-06-12' }],
    })?.isQualifyingPersonForHeadOfHousehold).toBe(false); // 182/365 is not more than half.
    expect(resolve({ qualifyingChildTemporaryAbsencePeriods: [
      absence,
      { ...absence, firstNight: '2025-06-20', lastNight: '2025-06-30' },
    ] })?.classification).toBe('needs_review');
    expect(resolve({}, 2026)?.classification).toBe('needs_review'); // The reused period has 2025 dates.
  });

  it('requires the reviewed kidnapping-year threshold before applying missing- and return-year rules', () => {
    const baseFacts = scenario('FED-FAM-031').facts;
    const baseChild = baseFacts.dependents[0]!;
    const resolveKidnapping = (input: {
      taxYear: 2024 | 2025 | 2026;
      kidnappingDate: string;
      returnDate?: string | null;
      nightsBefore?: number | null;
      nightsAfterReturn?: number | null;
      residencyNights?: number;
      evidenceReviewed?: boolean | null;
      lawEnforcement?: boolean | null;
      dateOfBirth?: string;
      dateOfDeath?: string | null;
    }) => resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear: input.taxYear,
      dependents: [{
        ...baseChild,
        dateOfBirth: input.dateOfBirth ?? '2012-04-10',
        dateOfDeath: input.dateOfDeath ?? null,
        wasAliveAtTaxYearEnd: true,
        qualifyingChildResidencyException: 'kidnapping',
        residencyNightsWithTaxpayer: input.residencyNights ?? 0,
        qualifyingChildKidnappingEvidenceReviewed: input.evidenceReviewed ?? true,
        qualifyingChildKidnappingFacts: {
          kidnappingDate: input.kidnappingDate,
          returnDate: input.returnDate ?? null,
          lawEnforcementPresumesNonFamilyKidnapping: input.lawEnforcement === undefined ? true : input.lawEnforcement,
          nightsWithTaxpayerBeforeKidnapping: input.nightsBefore ?? null,
          nightsWithTaxpayerAfterReturn: input.nightsAfterReturn ?? null,
        },
      }],
    }).dependents[0];

    // 2025-01-01 through 2025-06-30 contains 181 days; 91 nights is more
    // than half, while exactly 90 is not.
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2025-07-01',
      nightsBefore: 91,
      residencyNights: 91,
    })?.classification).toBe('qualifying_child');
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2025-07-01',
      nightsBefore: 90,
      residencyNights: 90,
    })?.classification).not.toBe('qualifying_child');

    // The event-year predicate is required even when evaluating a later
    // missing year. The leap-year pre-kidnapping period has 183 days.
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2024-07-02',
      returnDate: '2026-12-01',
      nightsBefore: 92,
    })?.classification).toBe('qualifying_child');
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2024-07-02',
      returnDate: '2026-12-01',
      nightsBefore: 91,
    })?.classification).not.toBe('qualifying_child');

    // The return-year window starts the day after return: July 2 through
    // December 31, 2025 is 183 days, so 92 nights qualifies and 91 does not.
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2024-07-02',
      returnDate: '2025-07-01',
      nightsBefore: 92,
      nightsAfterReturn: 92,
      residencyNights: 92,
    })?.classification).toBe('qualifying_child');
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2024-07-02',
      returnDate: '2025-07-01',
      nightsBefore: 92,
      nightsAfterReturn: 91,
      residencyNights: 91,
    })?.classification).not.toBe('qualifying_child');
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2024-07-02',
      returnDate: '2025-07-01',
      nightsBefore: 91,
      nightsAfterReturn: 92,
      residencyNights: 92,
    })?.classification).not.toBe('qualifying_child');

    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2025-07-01',
      nightsBefore: 91,
      evidenceReviewed: null,
    })?.classification).toBe('needs_review');
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2025-07-01',
      nightsBefore: 91,
      lawEnforcement: false,
    })?.classification).not.toBe('qualifying_child');
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2023-07-01',
      nightsBefore: 91,
    })?.classification).toBe('needs_review');
    expect(resolveKidnapping({
      taxYear: 2026,
      kidnappingDate: '2025-07-01',
      nightsBefore: 91,
    })?.classification).toBe('qualifying_child');
    expect(resolveKidnapping({
      taxYear: 2026,
      kidnappingDate: '2025-07-01',
      nightsBefore: 91,
      returnDate: '2026-07-01',
      nightsAfterReturn: 92,
      residencyNights: 92,
    })?.classification).toBe('qualifying_child');
    expect(resolveKidnapping({
      taxYear: 2026,
      kidnappingDate: '2025-07-01',
      nightsBefore: 91,
      returnDate: '2026-07-01',
      nightsAfterReturn: 91,
      residencyNights: 91,
    })?.classification).not.toBe('qualifying_child');
    expect(resolveKidnapping({
      taxYear: 2026,
      kidnappingDate: '2025-07-01',
      nightsBefore: 91,
      returnDate: '2026-07-01',
      residencyNights: 92,
    })?.classification).toBe('needs_review');
    expect(resolveKidnapping({
      taxYear: 2026,
      kidnappingDate: '2026-07-01',
      nightsBefore: 91,
    })?.classification).toBe('needs_review');
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2025-02-30',
      nightsBefore: 91,
    })?.classification).toBe('needs_review');
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2025-07-01',
      returnDate: '2025-06-30',
      nightsBefore: 91,
    })?.classification).toBe('needs_review');
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2025-07-01',
      nightsBefore: 91,
      dateOfDeath: '2025-10-01',
    })?.classification).toBe('needs_review');
    expect(resolveKidnapping({
      taxYear: 2025,
      kidnappingDate: '2025-07-01',
      nightsBefore: 91,
      dateOfBirth: '2025-06-01',
      residencyNights: 91,
    })?.classification).toBe('needs_review');
  });

  it('replays source-backed kidnapped-child residency locks without granting unreviewed HOH or QSS status', () => {
    expect(PHASE1_KIDNAPPING_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(4);
    for (const lock of PHASE1_KIDNAPPING_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      const baseFacts = scenario(lock.baseScenarioId).facts;
      const baseChild = baseFacts.dependents[0]!;
      const dependent = { ...baseChild, ...lock.dependentFacts };
      const resolution = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [dependent],
      });
      const determination = resolution.dependents[0]!;
      expect(determination).toMatchObject({
        classification: lock.expected.classification,
        isQualifyingPersonForHeadOfHousehold: lock.expected.isQualifyingPersonForHeadOfHousehold,
        isQualifyingChildForSurvivingSpouse: lock.expected.isQualifyingChildForSurvivingSpouse,
      });
      expect(resolution.status).toBe(lock.expected.resolutionStatus);
      if (lock.expected.filingStatus) expect(resolution.filingStatus).toBe(lock.expected.filingStatus);

      const blockedByMissingEvidenceAttestation = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{
          ...dependent,
          qualifyingChildKidnappingEvidenceReviewed: false,
        }],
      });
      expect(blockedByMissingEvidenceAttestation.dependents[0]?.isQualifyingPersonForHeadOfHousehold).not.toBe(true);
      expect(blockedByMissingEvidenceAttestation.dependents[0]?.isQualifyingChildForSurvivingSpouse).not.toBe(true);

      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority, `missing retained authority ${source.id}`).toBeDefined();
        expect(authority?.sourceSnapshotSha256).toBe(source.sourceSnapshotSha256);
        expect(authority?.immutableSnapshotRef).toBe(source.immutableSnapshotRef);
        expectRetainedTaxAuthorityMatchesSnapshot({
          id: source.id,
          sourceEvidenceStatus: 'verified_snapshot',
          contentSha256: source.sourceSnapshotSha256,
          immutableSnapshotRef: source.immutableSnapshotRef,
        });
      }

      const rule = getTaxAccuracyRule(`federal.${lock.kidnappingYear}.dependents.qualifying-child-tests`);
      const childResidencyAuthority = lock.sourceAuthorities.find((source) => source.id.endsWith('.qualifying-child-residency'));
      const regulationAuthority = lock.sourceAuthorities.find((source) => source.id === 'irs.reg-137604-07.proposed-qualifying-child-rules');
      expect(childResidencyAuthority).toBeDefined();
      expect(regulationAuthority).toBeDefined();
      expect(rule?.authorityIds).toContain(childResidencyAuthority!.id);
      expect(rule?.authorityIds).toContain(regulationAuthority!.id);
      const returnYearRule = getTaxAccuracyRule(`federal.${lock.taxYear}.dependents.qualifying-child-tests`);
      expect(returnYearRule?.authorityIds).toContain(`irs.pub-501.${lock.taxYear}.qualifying-child-residency`);
      expect(returnYearRule?.authorityIds).toContain(regulationAuthority!.id);
      const qualifyingRelativeAuthority = lock.sourceAuthorities.find((source) => source.id.includes('qualifying-relative-kidnapping'));
      if (qualifyingRelativeAuthority) {
        expect(getTaxAccuracyRule(`federal.${lock.kidnappingYear}.dependents.qualifying-relative`)?.authorityIds)
          .toContain(qualifyingRelativeAuthority.id);
      }
    }
  });

  it('replays source-backed 2026 kidnapped-child carryover and return-year locks', () => {
    expect(PHASE1_2026_KIDNAPPING_CARRYOVER_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(16);
    const childRule = getTaxAccuracyRule('federal.2026.dependents.qualifying-child-tests');
    const relativeRule = getTaxAccuracyRule('federal.2026.dependents.qualifying-relative');
    expect(childRule?.authorityIds).toContain('usc.26.152.dependents');
    expect(childRule?.authorityIds).toContain('irs.reg-137604-07.proposed-qualifying-child-rules');
    expect(childRule?.authorityIds).toContain('irs.pub-501.2024.qualifying-child-residency');
    expect(childRule?.authorityIds).toContain('irs.pub-501.2025.qualifying-child-residency');
    expect(relativeRule?.authorityIds).toContain('irs.pub-501.2024.qualifying-relative-kidnapping');
    expect(relativeRule?.authorityIds).toContain('irs.pub-501.2025.qualifying-relative-kidnapping');
    expect(relativeRule?.authorityIds).toContain('irs.reg-137604-07.proposed-qualifying-child-rules');
    expect(TAX_ACCURACY_AUTHORITIES.some((authority) => authority.id.startsWith('irs.pub-501.2026.'))).toBe(false);

    for (const lock of PHASE1_2026_KIDNAPPING_CARRYOVER_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.sourceAuthorities)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority, `missing retained authority ${source.id}`).toBeDefined();
        expect(authority?.locator).toContain(source.locatorIncludes);
        if ('snapshotSha256' in source) {
          expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
          expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
          expectRetainedTaxAuthorityMatchesSnapshot({
            id: source.id,
            sourceEvidenceStatus: 'verified_snapshot',
            contentSha256: source.snapshotSha256,
            immutableSnapshotRef: source.snapshotRef,
          });
        } else {
          expect(authority?.sourceSnapshotSha256).toBe(source.sourceSnapshotSha256);
          expect(authority?.immutableSnapshotRef).toBe(source.immutableSnapshotRef);
          expectRetainedTaxAuthorityMatchesSnapshot({
            id: source.id,
            sourceEvidenceStatus: 'verified_snapshot',
            contentSha256: source.sourceSnapshotSha256,
            immutableSnapshotRef: source.immutableSnapshotRef,
          });
        }
      }

      const baseFacts = scenario(lock.baseScenarioId).facts;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{ ...baseFacts.dependents[0]!, ...lock.dependentFacts }],
      });
      const dependent = result.dependents[0];
      expect(dependent).toMatchObject({
        classification: lock.expected.classification,
        isQualifyingPersonForHeadOfHousehold: lock.expected.isQualifyingPersonForHeadOfHousehold,
        isQualifyingChildForSurvivingSpouse: lock.expected.isQualifyingChildForSurvivingSpouse,
      });
      expect(result.status).toBe(lock.expected.resolutionStatus);
      if (lock.expected.reasonIncludes) {
        expect(dependent?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
      }

      const eventYearChildSource = lock.sourceAuthorities.find((source) => source.id.endsWith('.qualifying-child-residency'));
      if (eventYearChildSource) {
        expect(getTaxAccuracyRule(`federal.${lock.kidnappingYear}.dependents.qualifying-child-tests`)
          ?.authorityIds).toContain(eventYearChildSource.id);
      }
      if (lock.kidnappingYear === 2026) {
        expect(lock.sourceAuthorities.map((source) => source.id)).toContain('usc.26.152.dependents');
        expect(lock.sourceAuthorities.map((source) => source.id))
          .toContain('irs.reg-137604-07.proposed-qualifying-child-rules');
        const eventYearRule = getTaxAccuracyRule('federal.2026.dependents.qualifying-child-tests');
        expect(eventYearRule?.authorityIds).toContain('usc.26.152.dependents');
        expect(eventYearRule?.authorityIds)
          .toContain('irs.reg-137604-07.proposed-qualifying-child-rules');
        if (lock.expected.classification === 'qualifying_relative') {
          expect(relativeRule?.authorityIds).toContain('usc.26.152.dependents');
          expect(relativeRule?.authorityIds)
            .toContain('irs.reg-137604-07.proposed-qualifying-child-rules');
        }
      }
      const eventYearRelativeSource = lock.sourceAuthorities.find((source) => source.id.includes('qualifying-relative-kidnapping'));
      if (eventYearRelativeSource) {
        expect(relativeRule?.authorityIds).toContain(eventYearRelativeSource.id);
      }
    }
  });

  it('applies the separate kidnapped-child qualifying-relative rule only after period-specific review', () => {
    const baseFacts = scenario('FED-FAM-031').facts;
    const baseChild = baseFacts.dependents[0]!;
    const resolveKidnappedRelative = (input: {
      taxYear: 2024 | 2025 | 2026;
      kidnappingDate?: string;
      returnDate?: string | null;
      deathDeterminationDate?: string | null;
      lawEnforcement?: boolean | null;
      prePeriodReviewed?: boolean | null;
      returnPeriodReviewed?: boolean | null;
      childOfOtherTaxpayer?: boolean | null;
      grossIncomeCents?: number | null;
      totalSupportCents?: number | null;
      taxpayerSupportCents?: number | null;
      relationship?: FamilyDependentFacts['relationship'];
    }) => resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear: input.taxYear,
      dependents: [{
        ...baseChild,
        relationship: input.relationship ?? 'son',
        dateOfBirth: '2010-04-10',
        dateOfDeath: null,
        wasAliveAtTaxYearEnd: input.deathDeterminationDate != null
          && Number(input.deathDeterminationDate.slice(0, 4)) <= input.taxYear
          && input.returnDate === null
          ? false
          : true,
        qualifyingChildResidencyException: 'kidnapping',
        residencyNightsWithTaxpayer: 0,
        qualifyingChildKidnappingFacts: {
          kidnappingDate: input.kidnappingDate ?? '2024-07-01',
          returnDate: input.returnDate === undefined ? '2026-12-01' : input.returnDate,
          deathDeterminationDate: input.deathDeterminationDate ?? null,
          lawEnforcementPresumesNonFamilyKidnapping: input.lawEnforcement ?? true,
          nightsWithTaxpayerBeforeKidnapping: 100,
          nightsWithTaxpayerAfterReturn: 0,
        },
        qualifyingChildKidnappingEvidenceReviewed: true,
        qualifyingRelativeKidnappingPrePeriodReviewed: input.prePeriodReviewed === undefined ? true : input.prePeriodReviewed,
        qualifyingRelativeKidnappingReturnPeriodReviewed: input.returnPeriodReviewed === undefined ? true : input.returnPeriodReviewed,
        citizenship: 'us_citizen',
        grossIncomeCents: input.grossIncomeCents ?? 900_000,
        totalSupportCents: input.totalSupportCents ?? 1_000_000,
        supportProvidedByTaxpayerCents: input.taxpayerSupportCents ?? 250_000,
        supportProvidedByMemberCents: 600_000,
        filedJointReturn: false,
        jointReturnOnlyForRefund: false,
        hasValidTaxpayerIdentification: true,
        relationshipValidUnderLocalLaw: true,
        isQualifyingChildOfAnotherTaxpayer: input.childOfOtherTaxpayer === undefined ? false : input.childOfOtherTaxpayer,
        isDesignatedClaimantUnderMultipleSupportAgreement: false,
      }],
    }).dependents[0];

    // The original qualifying-relative status is evidence-reviewed for the
    // kidnapping-year portion. During a missing year, the regulation carries
    // that status even though the child has no taxpayer support and exceeds
    // the normal full-year gross-income limit.
    const missingYear = resolveKidnappedRelative({ taxYear: 2025 });
    expect(missingYear?.classification).toBe('qualifying_relative');
    expect(missingYear?.reasons.join(' ')).toContain('missing period');
    expect(missingYear?.isQualifyingPersonForHeadOfHousehold).toBeNull();
    expect(missingYear?.isQualifyingChildForSurvivingSpouse).toBeNull();

    const returnYear = resolveKidnappedRelative({
      taxYear: 2025,
      returnDate: '2025-07-01',
      returnPeriodReviewed: true,
    });
    expect(returnYear?.classification).toBe('qualifying_relative');
    expect(returnYear?.reasons.join(' ')).toContain('post-return portion');

    expect(resolveKidnappedRelative({ taxYear: 2025, prePeriodReviewed: null })?.classification)
      .toBe('needs_review');
    expect(resolveKidnappedRelative({
      taxYear: 2025,
      returnDate: '2025-07-01',
      returnPeriodReviewed: null,
    })?.classification).toBe('needs_review');
    expect(resolveKidnappedRelative({ taxYear: 2025, childOfOtherTaxpayer: true })?.classification)
      .toBe('not_qualified');
    expect(resolveKidnappedRelative({ taxYear: 2025, lawEnforcement: false })?.classification)
      .not.toBe('qualifying_relative');
    expect(getKidnappedChildTreatmentLastTaxYear('2010-04-10', null)).toBe(2028);
    expect(getKidnappedChildTreatmentLastTaxYear('2010-04-10', '2025-08-01')).toBe(2025);
    expect(getKidnappedChildTreatmentLastTaxYear('2007-04-10', '2026-08-01')).toBe(2025);
    expect(getKidnappedChildTreatmentLastTaxYear('2010-04-10', '2025-02-30')).toBeNull();
    const afterDeathDetermination = resolveKidnappedRelative({
      taxYear: 2026,
      returnDate: null,
      deathDeterminationDate: '2025-08-01',
      grossIncomeCents: 20_000_000,
    });
    expect(afterDeathDetermination?.classification).toBe('not_qualified');
    expect(afterDeathDetermination?.reasons.join(' ')).toContain('does not carry into a later tax year');
    const returnedAndDeterminedDead = resolveKidnappedRelative({
      taxYear: 2026,
      returnDate: '2025-07-01',
      deathDeterminationDate: '2025-08-01',
      grossIncomeCents: 20_000_000,
    });
    expect(returnedAndDeterminedDead?.classification).toBe('needs_review');
    expect(returnedAndDeterminedDead?.reasons.join(' '))
      .toContain('dedicated chronology review is required');
    expect(resolveKidnappedRelative({
      taxYear: 2025,
      returnDate: null,
      deathDeterminationDate: '2025-08-01',
      grossIncomeCents: 20_000_000,
    })?.classification).toBe('needs_review');
    expect(resolveKidnappedRelative({ taxYear: 2026, returnDate: null })?.classification)
      .toBe('qualifying_relative');
    expect(resolveKidnappedRelative({
      taxYear: 2026,
      returnDate: '2026-07-01',
      returnPeriodReviewed: true,
    })?.classification).toBe('qualifying_relative');
    expect(resolveKidnappedRelative({ taxYear: 2026, kidnappingDate: '2026-07-01' })?.classification)
      .toBe('qualifying_relative');
    expect(resolveKidnappedRelative({
      taxYear: 2025,
      kidnappingDate: '2023-07-01',
    })?.classification).toBe('needs_review');
    expect(resolveKidnappedRelative({
      taxYear: 2025,
      returnDate: '2025-07-01',
      relationship: 'grandchild',
      grossIncomeCents: 0,
      totalSupportCents: 1_000_000,
      taxpayerSupportCents: 750_000,
    })?.classification).toBe('qualifying_relative'); // ordinary QR route, not the kidnapped-child route.
    for (const taxYear of [2024, 2025, 2026] as const) {
      const noPreEventPeriod = resolveKidnappedRelative({
        taxYear,
        kidnappingDate: `${taxYear}-01-01`,
      });
      expect(noPreEventPeriod?.classification).toBe('not_qualified');
      expect(noPreEventPeriod?.reasons.join(' ')).toContain('no pre-kidnapping portion of the tax year');
    }

    for (const [taxYear, authorityId] of [
      [2024, 'irs.pub-501.2024.qualifying-relative-kidnapping'],
      [2025, 'irs.pub-501.2025.qualifying-relative-kidnapping'],
    ] as const) {
      const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === authorityId);
      expect(authority?.locator).toContain('qualifying-relative tests before kidnapping and after return');
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authority!.id,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: authority!.sourceSnapshotSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
      const relativeRule = getTaxAccuracyRule(`federal.${taxYear}.dependents.qualifying-relative`);
      expect(relativeRule?.authorityIds).toContain(authorityId);
      expect(relativeRule?.authorityIds).toContain('irs.reg-137604-07.proposed-qualifying-child-rules');
      expect(relativeRule?.version).toBe(`${taxYear}.3.0`);
      expect(relativeRule?.implementation.formulaId)
        .toBe('qualifying-relative-tests-v3-reviewed-kidnapping-exception-death-determination-cutoff');
    }

    const rule2026Relative = getTaxAccuracyRule('federal.2026.dependents.qualifying-relative');
    expect(rule2026Relative?.authorityIds).toContain('irs.pub-501.2024.qualifying-relative-kidnapping');
    expect(rule2026Relative?.authorityIds).toContain('irs.pub-501.2025.qualifying-relative-kidnapping');
    expect(rule2026Relative?.authorityIds).toContain('irs.reg-137604-07.proposed-qualifying-child-rules');
    expect(rule2026Relative?.authorityIds).toContain('usc.26.152.dependents');
    expect(rule2026Relative?.implementation.formulaId)
      .toBe('qualifying-relative-tests-v5-reviewed-kidnapping-carryover-event-year-death-determination-cutoff');
    expect(rule2026Relative?.version).toBe('2026.5.0');
    const rule2026ChildTests = getTaxAccuracyRule('federal.2026.dependents.qualifying-child-tests');
    expect(rule2026ChildTests?.authorityIds).toContain('irs.pub-501.2024.qualifying-child-residency');
    expect(rule2026ChildTests?.authorityIds).toContain('irs.pub-501.2025.qualifying-child-residency');
    expect(rule2026ChildTests?.authorityIds).toContain('usc.26.152.dependents');
    expect(TAX_ACCURACY_AUTHORITIES.find((authority) => authority.id === 'usc.26.152.dependents')?.canonicalUrl)
      .toBe('https://uscode.house.gov/us/usc/119-121/t26/s152/');
  });

  it('requires separate kidnapped-child HOH and QSS reviews while retaining the return-unit filing tests', () => {
    const hohFacts = scenario('FED-FAM-031').facts;
    const hohChild = hohFacts.dependents[0]!;
    const hohKidnapFacts: FamilyDependentFacts = {
      ...hohChild,
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 91,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2025-07-01',
        returnDate: null,
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 91,
        nightsWithTaxpayerAfterReturn: null,
      },
      qualifyingChildKidnappingEvidenceReviewed: true,
    };
    const resolveHohKidnap = (
      review: boolean | null | undefined,
      overrides: Partial<FamilyDependentFacts> = {},
      household: Partial<typeof hohFacts.household> = {},
      taxYear: 2025 | 2026 = 2025,
    ) => {
      const dependent = {
        ...hohKidnapFacts,
        ...(review === undefined ? {} : { qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed: review }),
        ...overrides,
      };
      const resolution = resolveFederalFamilyStatus({
        ...hohFacts,
        taxYear,
        household: { ...hohFacts.household, ...household },
        dependents: [dependent],
      });
      return { resolution, dependent: resolution.dependents[0] };
    };

    const unreviewedHoh = resolveHohKidnap(undefined);
    expect(unreviewedHoh.dependent?.classification).toBe('qualifying_child');
    expect(unreviewedHoh.dependent?.isQualifyingPersonForHeadOfHousehold).toBeNull();
    expect(unreviewedHoh.resolution.status).toBe('needs_review');
    const approvedHoh = resolveHohKidnap(true);
    expect(approvedHoh.dependent?.isQualifyingPersonForHeadOfHousehold).toBe(true);
    expect(approvedHoh.resolution).toMatchObject({ status: 'resolved', filingStatus: 'head_of_household' });
    const rejectedHoh = resolveHohKidnap(false);
    expect(rejectedHoh.dependent?.isQualifyingPersonForHeadOfHousehold).toBe(false);
    expect(rejectedHoh.resolution.filingStatus).toBe('single');

    const belowEventThreshold = resolveHohKidnap(true, {
      residencyNightsWithTaxpayer: 90,
      qualifyingChildKidnappingFacts: {
        ...hohKidnapFacts.qualifyingChildKidnappingFacts!,
        nightsWithTaxpayerBeforeKidnapping: 90,
      },
    });
    expect(belowEventThreshold.dependent?.isQualifyingPersonForHeadOfHousehold).not.toBe(true);
    const missingHomeCostEvidence = resolveHohKidnap(true, {}, {
      taxpayerPaidHomeCostsCents: null,
      totalHomeCostsCents: null,
    });
    expect(missingHomeCostEvidence.resolution.status).toBe('needs_review');

    const eventYear2026KidnappingFacts = {
      kidnappingDate: '2026-07-01',
      returnDate: null,
      lawEnforcementPresumesNonFamilyKidnapping: true,
      nightsWithTaxpayerBeforeKidnapping: 91,
      nightsWithTaxpayerAfterReturn: null,
    } as const;
    const reviewed2026Hoh = resolveHohKidnap(true, {
      residencyNightsWithTaxpayer: 91,
      qualifyingChildKidnappingFacts: eventYear2026KidnappingFacts,
    }, {}, 2026);
    expect(reviewed2026Hoh.dependent?.classification).toBe('qualifying_child');
    expect(reviewed2026Hoh.dependent?.isQualifyingPersonForHeadOfHousehold).toBe(true);
    expect(reviewed2026Hoh.resolution).toMatchObject({ status: 'resolved', filingStatus: 'head_of_household' });
    const unreviewed2026Hoh = resolveHohKidnap(undefined, {
      residencyNightsWithTaxpayer: 91,
      qualifyingChildKidnappingFacts: eventYear2026KidnappingFacts,
    }, {}, 2026);
    expect(unreviewed2026Hoh.dependent?.isQualifyingPersonForHeadOfHousehold).toBeNull();
    expect(unreviewed2026Hoh.resolution.status).toBe('needs_review');
    const belowEventThreshold2026Hoh = resolveHohKidnap(true, {
      residencyNightsWithTaxpayer: 90,
      qualifyingChildKidnappingFacts: {
        ...eventYear2026KidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 90,
      },
    }, {}, 2026);
    expect(belowEventThreshold2026Hoh.dependent?.isQualifyingPersonForHeadOfHousehold).not.toBe(true);
    expect(belowEventThreshold2026Hoh.resolution.filingStatus).not.toBe('head_of_household');
    const returnYear2026Hoh = resolveHohKidnap(true, {
      residencyNightsWithTaxpayer: 92,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2025-07-01',
        returnDate: '2026-07-01',
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 91,
        nightsWithTaxpayerAfterReturn: 92,
      },
    }, {}, 2026);
    expect(returnYear2026Hoh.dependent?.classification).toBe('qualifying_child');
    expect(returnYear2026Hoh.resolution.filingStatus).toBe('head_of_household');

    const qssFacts = scenario('FED-FAM-041').facts;
    const qssChild = qssFacts.dependents[0]!;
    const qssKidnapChild: FamilyDependentFacts = {
      ...qssChild,
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 92,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: '2025-07-01',
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 92,
        nightsWithTaxpayerAfterReturn: 92,
      },
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingRelativeKidnappingPrePeriodReviewed: true,
      qualifyingRelativeKidnappingReturnPeriodReviewed: true,
    };
    const resolveQssKidnap = (
      review: boolean | null | undefined,
      overrides: Partial<FamilyDependentFacts> = {},
      household: Partial<typeof qssFacts.household> = {},
      taxpayerCanBeClaimed = false,
      taxYear: 2025 | 2026 = 2025,
    ) => {
      const dependent = {
        ...qssKidnapChild,
        ...(review === undefined ? {} : { qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed: review }),
        ...overrides,
      };
      const facts = {
        ...qssFacts,
        taxYear,
        taxpayer: { ...qssFacts.taxpayer, canBeClaimedAsDependent: taxpayerCanBeClaimed },
        marital: { ...qssFacts.marital, spouseDeathDate: '2024-06-15' },
        household: { ...qssFacts.household, ...household },
        dependents: [dependent],
      };
      const resolution = resolveFederalFamilyStatus(facts);
      return { resolution, dependent: resolution.dependents[0], propagation: propagateFederalFamilyStatus(facts, resolution) };
    };

    const unreviewedQss = resolveQssKidnap(undefined);
    expect(unreviewedQss.dependent?.classification).toBe('qualifying_child');
    expect(unreviewedQss.dependent?.isQualifyingChildForSurvivingSpouse).toBeNull();
    expect(unreviewedQss.resolution.status).toBe('needs_review');
    const approvedQss = resolveQssKidnap(true, {}, {}, true);
    expect(approvedQss.dependent?.isQualifyingChildForSurvivingSpouse).toBe(true);
    expect(approvedQss.resolution).toMatchObject({ status: 'resolved', filingStatus: 'qualifying_surviving_spouse' });
    expect(approvedQss.propagation.status).toBe('unsupported');
    expect(approvedQss.propagation.blockers).toContain('Dependent standard-deduction rules require their own fully traced adapter.');

    const qssDependentTestException = resolveQssKidnap(true, {
      filedJointReturn: true,
      jointReturnOnlyForRefund: false,
    });
    expect(qssDependentTestException.dependent?.classification).toBe('not_qualified');
    expect(qssDependentTestException.dependent?.isQualifyingChildForSurvivingSpouse).toBe(true);
    expect(qssDependentTestException.resolution.filingStatus).toBe('qualifying_surviving_spouse');

    const wrongQssRelationship = resolveQssKidnap(true, { relationship: 'foster_child' });
    expect(wrongQssRelationship.dependent?.isQualifyingChildForSurvivingSpouse).toBe(false);
    expect(wrongQssRelationship.resolution.filingStatus).not.toBe('qualifying_surviving_spouse');
    const insufficientHomeCost = resolveQssKidnap(true, {}, { taxpayerPaidHomeCostsCents: 500_000 });
    expect(insufficientHomeCost.dependent?.isQualifyingChildForSurvivingSpouse).toBe(true);
    expect(insufficientHomeCost.resolution.filingStatus).not.toBe('qualifying_surviving_spouse');

    const reviewed2026Qss = resolveQssKidnap(true, {
      residencyNightsWithTaxpayer: 91,
      qualifyingChildKidnappingFacts: eventYear2026KidnappingFacts,
    }, {}, true, 2026);
    expect(reviewed2026Qss.dependent?.classification).toBe('qualifying_child');
    expect(reviewed2026Qss.dependent?.isQualifyingChildForSurvivingSpouse).toBe(true);
    expect(reviewed2026Qss.resolution).toMatchObject({
      status: 'resolved',
      filingStatus: 'qualifying_surviving_spouse',
    });
    const unreviewed2026Qss = resolveQssKidnap(undefined, {
      residencyNightsWithTaxpayer: 91,
      qualifyingChildKidnappingFacts: eventYear2026KidnappingFacts,
    }, {}, true, 2026);
    expect(unreviewed2026Qss.dependent?.isQualifyingChildForSurvivingSpouse).toBeNull();
    expect(unreviewed2026Qss.resolution.status).toBe('needs_review');
    const returnYear2026Qss = resolveQssKidnap(true, {
      residencyNightsWithTaxpayer: 92,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2025-07-01',
        returnDate: '2026-07-01',
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 91,
        nightsWithTaxpayerAfterReturn: 92,
      },
    }, {}, true, 2026);
    expect(returnYear2026Qss.dependent?.classification).toBe('qualifying_child');
    expect(returnYear2026Qss.resolution.filingStatus).toBe('qualifying_surviving_spouse');

    for (const [taxYear, authorityId] of [
      [2024, 'irs.pub-501.2024.kidnapped-child-filing-status'],
      [2025, 'irs.pub-501.2025.kidnapped-child-filing-status'],
    ] as const) {
      const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === authorityId);
      expect(authority?.locator).toContain('event-year and return-year part-year residence tests');
      expect(authority?.locator).toContain('would-have-qualified filing-status test');
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authority!.id,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: authority!.sourceSnapshotSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
      for (const ruleLeaf of ['head-of-household', 'qualifying-surviving-spouse'] as const) {
        const rule = getTaxAccuracyRule(`federal.${taxYear}.filing.${ruleLeaf}`);
        expect(rule?.authorityIds).toContain(authorityId);
        expect(rule?.version).toBe(`${taxYear}.10.0`);
      }
    }

    for (const authorityId of [
      'usc.26.2.filing-status-special-rules-2026',
      'usc.26.7703.marital-status-2026',
    ] as const) {
      const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === authorityId);
      expect(authority?.sourceSnapshotSha256).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: authority!.sourceSnapshotSha256!,
        immutableSnapshotRef: authority!.immutableSnapshotRef!,
      });
    }
    for (const ruleLeaf of ['head-of-household', 'qualifying-surviving-spouse'] as const) {
      const rule = getTaxAccuracyRule(`federal.2026.filing.${ruleLeaf}`);
      expect(rule?.authorityIds).toContain('usc.26.2.filing-status-special-rules');
      expect(rule?.authorityIds).toContain('usc.26.2.filing-status-special-rules-2026');
      expect(rule?.authorityIds).toContain('usc.26.7703.marital-status');
      expect(rule?.authorityIds).toContain('usc.26.7703.marital-status-2026');
      expect(rule?.authorityIds).toContain('usc.26.152.dependents');
      expect(rule?.authorityIds).toContain('irs.reg-137604-07.proposed-qualifying-child-rules');
      expect(rule?.authorityIds).not.toContain('irs.pub-501.2026.kidnapped-child-filing-status');
      expect(rule?.version).toBe('2026.12.0');
    }
    for (const taxYear of [2024, 2025] as const) {
      for (const ruleLeaf of ['head-of-household', 'qualifying-surviving-spouse'] as const) {
        const rule = getTaxAccuracyRule(`federal.${taxYear}.filing.${ruleLeaf}`);
        expect(rule?.authorityIds).not.toContain('usc.26.2.filing-status-special-rules-2026');
        expect(rule?.authorityIds).not.toContain('usc.26.7703.marital-status-2026');
      }
    }
  });

  it('applies the required post-birth hospital-stay residency rule without double-counting nights', () => {
    const baseFacts = scenario('FED-FAM-031').facts;
    const residencyRegulationAuthority = TAX_ACCURACY_AUTHORITIES.find((item) => (
      item.id === 'irs.reg-137604-07.proposed-qualifying-child-rules'
    ));
    expect(residencyRegulationAuthority?.locator).toContain('1.152-4(c)(1)–(3)');
    expect(residencyRegulationAuthority?.locator).toContain('(d)(1)–(2)');
    expect(residencyRegulationAuthority?.kind).toBe('proposed_regulation');
    expect(residencyRegulationAuthority?.locator).toContain('not a final regulation');
    expect(residencyRegulationAuthority?.locator).toContain('any open taxable year');
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: residencyRegulationAuthority!.id,
      sourceEvidenceStatus: 'verified_snapshot',
      contentSha256: residencyRegulationAuthority!.sourceSnapshotSha256,
      immutableSnapshotRef: residencyRegulationAuthority!.immutableSnapshotRef,
    });
    for (const taxYear of [2024, 2025, 2026] as const) {
      expect(getTaxAccuracyRule(`federal.${taxYear}.dependents.qualifying-child`)?.authorityIds)
        .toContain(residencyRegulationAuthority?.id);
      expect(getTaxAccuracyRule(`federal.${taxYear}.filing.head-of-household`)?.authorityIds)
        .toContain(residencyRegulationAuthority?.id);
      expect(getTaxAccuracyRule(`federal.${taxYear}.filing.qualifying-surviving-spouse`)?.authorityIds)
        .toContain(residencyRegulationAuthority?.id);
    }
    const sourceCases = [
      [2024, 'irs.pub-501.2024.qualifying-child-residency'],
      [2025, 'irs.pub-501.2025.qualifying-child-residency'],
    ] as const;

    for (const [taxYear, authorityId] of sourceCases) {
      const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === authorityId);
      expect(authority?.locator).toContain('listed temporary absences');
      expect(authority?.locator).toContain('kidnapped children');
      expect(authority?.locator).toContain('required hospital stay after birth');
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authority!.id,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: authority!.sourceSnapshotSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
      const baseTestsRule = getTaxAccuracyRule(`federal.${taxYear}.dependents.qualifying-child-tests`);
      expect(baseTestsRule?.authorityIds).toContain(authorityId);
      expect(baseTestsRule?.implementation.formulaId)
        .toBe('qualifying-child-tests-v15-reviewed-partial-life-temporary-absence-placement-temporary-absence-hospital-temporary-absence-death-death-placement-intersection-kidnapping-death-determination-cutoff');
      expect(baseTestsRule?.version).toBe(`${taxYear}.10.0`);
      const finalEntitlementRule = getTaxAccuracyRule(`federal.${taxYear}.dependents.qualifying-child`);
      expect(finalEntitlementRule?.implementation.formulaId)
        .toBe('qualifying-child-entitlement-v15-reviewed-partial-life-temporary-absence-placement-temporary-absence-hospital-temporary-absence-death-death-placement-intersection-kidnapping-death-determination-cutoff');
      expect(finalEntitlementRule?.version).toBe(`${taxYear}.10.0`);
      expect(finalEntitlementRule?.dependencies).toContain(`federal.${taxYear}.dependents.qualifying-child-tests`);
      expect(finalEntitlementRule?.dependencies).toContain(`federal.${taxYear}.dependents.qualifying-child-tiebreaker`);
      expect(getTaxAccuracyRule(`federal.${taxYear}.filing.head-of-household`)).toMatchObject({
        version: `${taxYear}.10.0`,
        implementation: { formulaId: 'head-of-household-tests-v10-reviewed-partial-life-placement-temporary-absence-hospital-temporary-absence-death-kidnapping-death-determination-cutoff' },
      });
      expect(getTaxAccuracyRule(`federal.${taxYear}.filing.qualifying-surviving-spouse`)).toMatchObject({
        version: `${taxYear}.10.0`,
        implementation: { formulaId: 'qualifying-surviving-spouse-tests-v10-reviewed-partial-life-placement-temporary-absence-hospital-temporary-absence-death-kidnapping-death-determination-cutoff' },
      });

      const checkHospitalResidency = (
        residencyNightsWithTaxpayer: number,
        overrides: Partial<FamilyDependentFacts> = {},
      ) => resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear,
        dependents: [{
          ...baseFacts.dependents[0]!,
          relationship: 'daughter',
          dateOfBirth: `${taxYear}-07-02`,
          dateOfDeath: null,
          wasAliveAtTaxYearEnd: true,
          qualifyingChildResidencyException: 'required_birth_hospital_stay',
          qualifyingChildRequiredHospitalStay: true,
          qualifyingChildHospitalFirstNight: `${taxYear}-07-02`,
          qualifyingChildFirstNightHomeAfterHospital: `${taxYear}-07-12`,
          qualifyingChildHospitalNightsWithTaxpayer: 2,
          qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
          residencyNightsWithTaxpayer,
          ...overrides,
        }],
      }).dependents[0];

      // The ten-night required stay adds only eight nights because two nights
      // were already counted when the child slept in the taxpayer's company.
      const passesAfterHospitalNights = checkHospitalResidency(84);
      expect(passesAfterHospitalNights?.classification).toBe('qualifying_child');
      expect(passesAfterHospitalNights?.isQualifyingPersonForHeadOfHousehold).toBe(true);
      expect(passesAfterHospitalNights?.isQualifyingChildForSurvivingSpouse).toBe(false);
      expect(checkHospitalResidency(83)?.classification).not.toBe('qualifying_child');

      const fullAlivePeriodWithHospitalStay = checkHospitalResidency(175);
      expect(fullAlivePeriodWithHospitalStay?.classification).toBe('qualifying_child');
      expect(fullAlivePeriodWithHospitalStay?.isQualifyingChildForSurvivingSpouse).toBe(true);

      expect(checkHospitalResidency(84, { qualifyingChildRequiredHospitalStay: false })?.classification).toBe('needs_review');
      expect(checkHospitalResidency(84, { qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: null })?.classification).toBe('needs_review');
      expect(checkHospitalResidency(84, { qualifyingChildHospitalFirstNight: `${taxYear}-07-04` })?.classification).toBe('needs_review');
      expect(checkHospitalResidency(84, { qualifyingChildHospitalNightsWithTaxpayer: 11 })?.classification).toBe('needs_review');
      expect(checkHospitalResidency(84, { residencyNightsWithTaxpayer: 1 })?.classification).toBe('needs_review');
    }
    expect(getTaxAccuracyRule('federal.2026.dependents.qualifying-child-tests')).toMatchObject({
      version: '2026.13.0',
      implementation: { formulaId: 'qualifying-child-tests-v17-reviewed-partial-life-temporary-absence-kidnapping-carryover-placement-temporary-absence-hospital-temporary-absence-death-kidnapping-event-year-death-placement-intersection-death-determination-cutoff' },
    });
    expect(getTaxAccuracyRule('federal.2026.dependents.qualifying-child')).toMatchObject({
      version: '2026.13.0',
      implementation: { formulaId: 'qualifying-child-entitlement-v17-reviewed-partial-life-temporary-absence-kidnapping-carryover-placement-temporary-absence-hospital-temporary-absence-death-kidnapping-event-year-death-placement-intersection-death-determination-cutoff' },
    });
    expect(getTaxAccuracyRule('federal.2026.filing.head-of-household')).toMatchObject({
      version: '2026.12.0',
      implementation: { formulaId: 'head-of-household-tests-v12-reviewed-partial-life-placement-temporary-absence-hospital-temporary-absence-death-kidnapping-event-year-current-status-statutes-death-determination-cutoff' },
    });
    expect(getTaxAccuracyRule('federal.2026.filing.qualifying-surviving-spouse')).toMatchObject({
      version: '2026.12.0',
      implementation: { formulaId: 'qualifying-surviving-spouse-tests-v12-reviewed-partial-life-placement-temporary-absence-hospital-temporary-absence-death-kidnapping-event-year-current-status-statutes-death-determination-cutoff' },
    });

    const regulationYear = resolveFederalFamilyStatus({
      ...baseFacts,
      taxYear: 2026,
      dependents: [{
        ...baseFacts.dependents[0]!,
        dateOfBirth: '2026-07-02',
        dateOfDeath: null,
        wasAliveAtTaxYearEnd: true,
        qualifyingChildResidencyException: 'required_birth_hospital_stay',
        qualifyingChildRequiredHospitalStay: true,
        qualifyingChildHospitalFirstNight: '2026-07-02',
        qualifyingChildFirstNightHomeAfterHospital: '2026-07-12',
        qualifyingChildHospitalNightsWithTaxpayer: 2,
        qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
        residencyNightsWithTaxpayer: 84,
      }],
    }).dependents[0];
    expect(regulationYear?.classification).toBe('qualifying_child');
  });

  it('replays required-hospital and temporary-absence interaction locks for 2024 through 2026', () => {
    expect(PHASE1_HOSPITAL_TEMPORARY_ABSENCE_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(8);

    for (const lock of PHASE1_HOSPITAL_TEMPORARY_ABSENCE_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.sourceAuthorities)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      const qualifyingChildTestsRule = getTaxAccuracyRule(
        `federal.${lock.taxYear}.dependents.qualifying-child-tests`,
      );
      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority?.locator).toContain(source.locatorIncludes);
        expect(qualifyingChildTestsRule?.authorityIds).toContain(source.id);
        expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
        expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
        expectRetainedTaxAuthorityMatchesSnapshot({
          id: source.id,
          sourceEvidenceStatus: 'verified_snapshot',
          contentSha256: source.snapshotSha256,
          immutableSnapshotRef: source.snapshotRef,
        });
      }

      const baseFacts = scenario(lock.baseScenarioId).facts;
      const baseDependent = baseFacts.dependents[0]!;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{ ...baseDependent, ...lock.dependentFacts }],
      });
      const dependent = result.dependents[0];
      expect(dependent?.classification).toBe(lock.expected.classification);
      if (lock.expected.headOfHousehold !== undefined) {
        expect(dependent?.isQualifyingPersonForHeadOfHousehold).toBe(lock.expected.headOfHousehold);
      }
      if (lock.expected.reasonIncludes) {
        expect(dependent?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
      }
    }
  });

  it('replays source-locked birth-hospital and death-year residency intersections for 2024 through 2026', () => {
    expect(PHASE1_HOSPITAL_DEATH_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(5);

    for (const lock of PHASE1_HOSPITAL_DEATH_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.sourceAuthorities)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      const rule = getTaxAccuracyRule(`federal.${lock.taxYear}.dependents.qualifying-child-tests`);
      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority?.locator).toContain(source.locatorIncludes);
        expect(rule?.authorityIds).toContain(source.id);
        expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
        expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
        expectRetainedTaxAuthorityMatchesSnapshot({
          id: source.id,
          sourceEvidenceStatus: 'verified_snapshot',
          contentSha256: source.snapshotSha256,
          immutableSnapshotRef: source.snapshotRef,
        });
      }

      const baseFacts = scenario(lock.baseScenarioId).facts;
      const baseDependent = baseFacts.dependents[0]!;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{ ...baseDependent, ...lock.dependentFacts }],
      });
      const dependent = result.dependents[0];
      expect(dependent?.classification).toBe(lock.expected.classification);
      if (lock.expected.headOfHousehold !== undefined) {
        expect(dependent?.isQualifyingPersonForHeadOfHousehold).toBe(lock.expected.headOfHousehold);
      }
      if (lock.expected.reasonIncludes) {
        expect(dependent?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
      }
    }
  });

  it('rejects invalid status combinations instead of falling back to single or joint', () => {
    const invalidSurvivingSpouse = runFederalFamilyGoldenScenario(scenario('FED-FAM-047'));
    const invalidAge = runFederalFamilyGoldenScenario(scenario('FED-FAM-AGE-2026-INVALID'));
    const invalidResidency = runFederalFamilyGoldenScenario(scenario('FED-FAM-RESIDENCY-2026-INVALID'));

    expect(invalidSurvivingSpouse.resolution.status).toBe('needs_review');
    expect(invalidSurvivingSpouse.resolution.filingStatus).toBeUndefined();
    expect(invalidAge.resolution.status).toBe('needs_review');
    expect(invalidResidency.resolution.status).toBe('needs_review');
    expect(invalidAge.propagation.status).toBe('unsupported');
  });

  it('propagates resolved filing status to federal brackets, deductions, credits, AMT, gains, and Medicare thresholds', () => {
    const cases = [
      scenario('FED-FAM-001'),
      scenario('FED-FAM-007'),
      scenario('FED-FAM-021'),
      scenario('FED-FAM-031'),
      scenario('FED-FAM-041'),
    ];

    for (const familyScenario of cases) {
      const result = runFederalFamilyGoldenScenario(familyScenario);
      const propagation = result.propagation;
      expect(propagation.status).toBe('supported');
      const rules = getFederalTaxRules(familyScenario.taxYear);
      const status = propagation.engineFilingStatus!;
      const isQss = result.resolution.filingStatus === 'qualifying_surviving_spouse';

      expect(propagation.ordinaryIncomeFirstBracketLimitCents).toBe(
        (rules.ordinaryIncomeBrackets[status][0]?.limit ?? 0) * 100,
      );
      expect(propagation.capitalGainsZeroRateLimitCents).toBe(rules.capitalGains[status].zeroRateLimit * 100);
      expect(propagation.additionalMedicareThresholdCents).toBe(
        rules.payrollTax.additionalMedicareThresholds[isQss ? 'single' : status] * 100,
      );
      expect(propagation.netInvestmentIncomeTaxThresholdCents).toBe(rules.payrollTax.additionalMedicareThresholds[status] * 100);
      expect(propagation.childTaxCreditPhaseoutStartCents).toBe(rules.childTaxCredit.phaseoutStart[isQss ? 'single' : status] * 100);
      expect(propagation.amtExemptionCents).toBe(rules.amt.exemption[status] * 100);
      expect(propagation.saversCreditTopTierMaxAgiCents).toBe(rules.saversCredit.tiers[0].maxAgi[isQss ? 'single' : status] * 100);
    }

    const qualifyingSurvivingSpouse = runFederalFamilyGoldenScenario(scenario('FED-FAM-041')).propagation;
    expect(qualifyingSurvivingSpouse.engineFilingStatus).toBe('married_jointly');
    expect(qualifyingSurvivingSpouse.filingStatusMapping).toContain('maps explicitly');
    expect(qualifyingSurvivingSpouse.additionalMedicareThresholdCents).toBe(20_000_000);
    expect(qualifyingSurvivingSpouse.netInvestmentIncomeTaxThresholdCents).toBe(25_000_000);
    expect(qualifyingSurvivingSpouse.childTaxCreditPhaseoutStartCents).toBe(20_000_000);
    expect(qualifyingSurvivingSpouse.eitcNoChildrenPhaseoutEndCents).toBe(
      getFederalTaxRules(2026).earnedIncomeCredit.bandsByChildren[0].phaseoutEnd.other * 100,
    );
    expect(qualifyingSurvivingSpouse.saversCreditTopTierMaxAgiCents).toBe(
      getFederalTaxRules(2026).saversCredit.tiers[0].maxAgi.single * 100,
    );
  });

  it('supports age and blindness standard-deduction treatment for a QSS without inventing a deceased spouse allowance', () => {
    const base = scenario('FED-FAM-041');
    const facts = {
      ...base.facts,
      taxpayer: { ...base.facts.taxpayer, dateOfBirth: '1960-05-01', isBlind: true },
    };
    const resolution = resolveFederalFamilyStatus(facts);
    const propagation = propagateFederalFamilyStatus(facts, resolution);

    expect(resolution.status).toBe('resolved');
    expect(resolution.filingStatus).toBe('qualifying_surviving_spouse');
    expect(propagation.status).toBe('supported');
    expect(propagation.additionalStandardDeductionCents).toBe(330_000);
    expect(propagation.standardDeductionCents).toBe(3_550_000);
  });

  it('locks year-specific QSS treatment authority bytes into the filing-status rule trace', () => {
    const requiredAuthorityIdsByYear = {
      2024: [
        'irs.form-1040-instructions.2024', 'irs.pub-501.2024.filing-status-age-blind',
        'irs.form-8959-instructions.2024', 'irs.form-8960-instructions.2024',
        'irs.form-8880.2024', 'irs.form-6251-instructions.2024',
        'irs.schedule-8812-instructions.2024', 'irs.pub-596.2024.eitc',
      ],
      2025: [
        'irs.form-1040-instructions.2025', 'irs.pub-501.2025.filing-status-age-blind',
        'irs.form-8959-instructions.2025', 'irs.form-8960-instructions.2025',
        'irs.form-8880.2025', 'irs.form-6251-instructions.2025',
        'irs.schedule-8812-instructions.2025', 'irs.pub-596.2025.eitc',
      ],
    } as const;

    for (const [taxYearText, authorityIds] of Object.entries(requiredAuthorityIdsByYear)) {
      const taxYear = Number(taxYearText);
      const rule = getTaxAccuracyRule(`federal.${taxYear}.filing.status-propagation`);
      expect(rule?.authorityIds).toEqual(expect.arrayContaining([...authorityIds]));
      for (const authorityId of authorityIds) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((item) => item.id === authorityId);
        expect(authority, authorityId).toBeDefined();
        expectRetainedTaxAuthorityMatchesSnapshot({
          id: authorityId,
          sourceEvidenceStatus: 'verified_snapshot',
          contentSha256: authority?.sourceSnapshotSha256,
          immutableSnapshotRef: authority?.immutableSnapshotRef,
        });
      }
    }
  });

  it('classifies children and relatives from source facts rather than the legacy user-entered outcome flags', () => {
    const qualifyingChild = runFederalFamilyGoldenScenario(scenario('FED-FAM-031'));
    const qualifyingRelative = runFederalFamilyGoldenScenario(scenario('FED-FAM-032'));
    const grossIncomeFailure = runFederalFamilyGoldenScenario(scenario('FED-FAM-039'));

    expect(qualifyingChild.resolution.dependents[0]?.classification).toBe('qualifying_child');
    expect(qualifyingRelative.resolution.dependents[0]?.classification).toBe('qualifying_relative');
    expect(grossIncomeFailure.resolution.dependents[0]?.classification).toBe('not_qualified');
  });

  it('applies the Schedule 1-A enhanced senior deduction only from age, SSN, filing-status, and MAGI facts', () => {
    const oneSeniorJoint = scenario('FED-FAM-019');
    const exactThreshold = calculateFederalEnhancedSeniorDeduction(oneSeniorJoint.facts, {
      modifiedAdjustedGrossIncomeCents: 15_000_000,
    });
    const oneDollarAbove = calculateFederalEnhancedSeniorDeduction(oneSeniorJoint.facts, {
      modifiedAdjustedGrossIncomeCents: 15_000_100,
    });
    const fullyPhasedOut = calculateFederalEnhancedSeniorDeduction(oneSeniorJoint.facts, {
      modifiedAdjustedGrossIncomeCents: 25_000_000,
    });
    const bothSeniorJoint = calculateFederalEnhancedSeniorDeduction(scenario('FED-FAM-020').facts, {
      modifiedAdjustedGrossIncomeCents: 15_000_000,
    });
    const marriedSeparate = calculateFederalEnhancedSeniorDeduction(scenario('FED-FAM-029').facts, {
      modifiedAdjustedGrossIncomeCents: 7_500_000,
    });
    const unresolvedSsn = calculateFederalEnhancedSeniorDeduction({
      ...oneSeniorJoint.facts,
      taxpayer: { ...oneSeniorJoint.facts.taxpayer, hasValidSocialSecurityNumber: null },
    }, { modifiedAdjustedGrossIncomeCents: 15_000_000 });
    const unsupportedCentsPolicy = calculateFederalEnhancedSeniorDeduction(oneSeniorJoint.facts, {
      modifiedAdjustedGrossIncomeCents: 15_000_001,
    });
    const preEffectiveYear = calculateFederalEnhancedSeniorDeduction({
      ...oneSeniorJoint.facts,
      taxYear: 2024,
    }, { modifiedAdjustedGrossIncomeCents: 15_000_000 });

    expect(exactThreshold).toMatchObject({
      status: 'supported',
      eligibleIndividualCount: 1,
      maximumDeductionCents: 600_000,
      deductionCents: 600_000,
      phaseoutStartCents: 15_000_000,
    });
    expect(oneDollarAbove.deductionCents).toBe(599_994);
    expect(fullyPhasedOut.deductionCents).toBe(0);
    expect(bothSeniorJoint).toMatchObject({ eligibleIndividualCount: 2, deductionCents: 1_200_000 });
    expect(marriedSeparate).toMatchObject({ status: 'supported', deductionCents: 0 });
    expect(unresolvedSsn.status).toBe('needs_review');
    expect(unsupportedCentsPolicy.status).toBe('needs_review');
    expect(preEffectiveYear).toMatchObject({ availableForTaxYear: false, deductionCents: 0 });
    expect(exactThreshold.trace?.evaluatedRules.map((rule) => rule.ruleId)).toContain(
      'federal.2026.deductions.enhanced-senior',
    );
  });

  it('replays 2026 death-year qualifying-child residency locks from the current statute and proposed regulation', () => {
    expect(PHASE1_2026_DEATH_YEAR_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(3);

    for (const lock of PHASE1_2026_DEATH_YEAR_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.input)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority?.locator).toContain(source.locatorIncludes);
        if ('snapshotSha256' in source) {
          expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
          expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
          expectRetainedTaxAuthorityMatchesSnapshot({
            id: source.id,
            sourceEvidenceStatus: 'verified_snapshot',
            contentSha256: source.snapshotSha256,
            immutableSnapshotRef: source.snapshotRef,
          });
        }
      }

      const baseFacts = scenario('FED-FAM-031').facts;
      const baseDependent = baseFacts.dependents[0]!;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{ ...baseDependent, ...lock.input }],
      });
      const dependent = result.dependents[0];
      expect(dependent?.classification).toBe(lock.expected.classification);
      if (lock.expected.reasonIncludes) {
        expect(dependent?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
      }
    }
  });

  it('replays 2026 adoption and foster placement residency locks from proposed regulation REG-137604-07', () => {
    expect(PHASE1_2026_PLACEMENT_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(4);

    for (const lock of PHASE1_2026_PLACEMENT_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority?.locator).toContain(source.locatorIncludes);
        if ('snapshotSha256' in source) {
          expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
          expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
          expectRetainedTaxAuthorityMatchesSnapshot({
            id: source.id,
            sourceEvidenceStatus: 'verified_snapshot',
            contentSha256: source.snapshotSha256,
            immutableSnapshotRef: source.snapshotRef,
          });
        }
      }

      const baseFacts = scenario(lock.baseScenarioId).facts;
      const baseDependent = baseFacts.dependents[0]!;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{ ...baseDependent, ...lock.dependentFacts }],
      });
      expect(result.dependents[0]?.classification).toBe(lock.expected.classification);
      if (lock.expected.reasonIncludes) {
        expect(result.dependents[0]?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
      }
    }
  });

  it('replays placement plus temporary-absence residency locks for tax years 2024 through 2026', () => {
    expect(PHASE1_PLACEMENT_TEMPORARY_ABSENCE_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(7);

    for (const lock of PHASE1_PLACEMENT_TEMPORARY_ABSENCE_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.sourceAuthorities)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      const qualifyingChildTestsRule = getTaxAccuracyRule(
        `federal.${lock.taxYear}.dependents.qualifying-child-tests`,
      );
      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority?.locator).toContain(source.locatorIncludes);
        expect(qualifyingChildTestsRule?.authorityIds).toContain(source.id);
        if ('snapshotSha256' in source) {
          expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
          expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
          expectRetainedTaxAuthorityMatchesSnapshot({
            id: source.id,
            sourceEvidenceStatus: 'verified_snapshot',
            contentSha256: source.snapshotSha256,
            immutableSnapshotRef: source.snapshotRef,
          });
        }
      }

      const baseFacts = scenario(lock.baseScenarioId).facts;
      const baseDependent = baseFacts.dependents[0]!;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{ ...baseDependent, ...lock.dependentFacts }],
      });
      const dependent = result.dependents[0];
      expect(dependent?.classification).toBe(lock.expected.classification);
      if (lock.expected.headOfHousehold !== undefined) {
        expect(dependent?.isQualifyingPersonForHeadOfHousehold).toBe(lock.expected.headOfHousehold);
      }
      if (lock.expected.reasonIncludes) {
        expect(dependent?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
      }
    }
  });
  it('replays 2026 temporary-absence residency locks from proposed regulation REG-137604-07', () => {
    expect(PHASE1_2026_TEMPORARY_ABSENCE_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(4);

    for (const lock of PHASE1_2026_TEMPORARY_ABSENCE_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority?.locator).toContain(source.locatorIncludes);
        if ('snapshotSha256' in source) {
          expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
          expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
          expectRetainedTaxAuthorityMatchesSnapshot({
            id: source.id,
            sourceEvidenceStatus: 'verified_snapshot',
            contentSha256: source.snapshotSha256,
            immutableSnapshotRef: source.snapshotRef,
          });
        }
      }

      const baseFacts = scenario(lock.baseScenarioId).facts;
      const baseDependent = baseFacts.dependents[0]!;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{ ...baseDependent, ...lock.dependentFacts }],
      });
      const dependent = result.dependents[0];
      expect(dependent?.classification).toBe(lock.expected.classification);
      if (lock.expected.headOfHousehold !== undefined) {
        expect(dependent?.isQualifyingPersonForHeadOfHousehold).toBe(lock.expected.headOfHousehold);
      }
      if (lock.expected.reasonIncludes) {
        expect(dependent?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
      }
    }
  });

  it('replays exact-year birth/death and temporary-absence intersection locks', () => {
    expect(PHASE1_PARTIAL_LIFE_TEMPORARY_ABSENCE_LOCKS).toHaveLength(7);

    for (const lock of PHASE1_PARTIAL_LIFE_TEMPORARY_ABSENCE_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.sourceAuthorities)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority?.locator).toContain(source.locatorIncludes);
        expect(getTaxAccuracyRule(`federal.${lock.taxYear}.dependents.qualifying-child`)?.authorityIds)
          .toContain(source.id);
        if ('snapshotSha256' in source) {
          expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
          expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
          expectRetainedTaxAuthorityMatchesSnapshot({
            id: source.id,
            sourceEvidenceStatus: 'verified_snapshot',
            contentSha256: source.snapshotSha256,
            immutableSnapshotRef: source.snapshotRef,
          });
        }
      }

      const baseFacts = scenario(lock.baseScenarioId).facts;
      const baseDependent = baseFacts.dependents[0]!;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{ ...baseDependent, ...lock.dependentFacts }],
      });
      const dependent = result.dependents[0];
      expect(dependent?.classification).toBe(lock.expected.classification);
      if (lock.expected.headOfHousehold !== undefined) {
        expect(dependent?.isQualifyingPersonForHeadOfHousehold).toBe(lock.expected.headOfHousehold);
      }
      if (lock.expected.reasonIncludes) {
        expect(dependent?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
      }
    }
  });

  it('locks unresolved birth-hospital/death and overlapping-absence interactions as review-only', () => {
    expect(PHASE1_UNRESOLVED_RESIDENCY_INTERACTION_LOCKS).toHaveLength(14);
    expect(new Set(PHASE1_UNRESOLVED_RESIDENCY_INTERACTION_LOCKS.map((lock) => lock.taxYear)))
      .toEqual(new Set([2024, 2025, 2026]));

    for (const lock of PHASE1_UNRESOLVED_RESIDENCY_INTERACTION_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.sourceAuthorities)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);

      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
        expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
        expect(authority?.locator).toContain(source.locatorIncludes);
        expectRetainedTaxAuthorityMatchesSnapshot({
          id: source.id,
          sourceEvidenceStatus: 'verified_snapshot',
          contentSha256: source.snapshotSha256,
          immutableSnapshotRef: source.snapshotRef,
        });
      }

      for (const source of lock.sourceAuthorities) {
        const ruleSuffix = source.id.includes('section152e') || source.id.includes('form-8332')
          ? 'qualifying-child-section152e'
          : 'qualifying-child-tests';
        expect(getTaxAccuracyRule(`federal.${lock.taxYear}.dependents.${ruleSuffix}`)?.authorityIds)
          .toContain(source.id);
      }

      const baseFacts = scenario('FED-FAM-031').facts;
      const dependentId = baseFacts.dependents[0]!.id;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: baseFacts.dependents.map((dependent) => dependent.id === dependentId
          ? { ...dependent, ...lock.dependentFacts }
          : dependent),
      });
      const dependent = result.dependents.find((item) => item.dependentId === dependentId);

      expect(dependent?.classification).toBe(lock.expected.classification);
      expect(dependent?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
    }
  });

  it('resolves death-year placement source locks for 2024 through 2026 at the strict half boundary', () => {
    expect(PHASE1_DEATH_YEAR_PLACEMENT_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(6);

    for (const lock of PHASE1_DEATH_YEAR_PLACEMENT_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.sourceAuthorities)).toBe(true);
      expect(Object.isFrozen(lock.dependentFacts)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      const rule = getTaxAccuracyRule(`federal.${lock.taxYear}.dependents.qualifying-child-tests`);
      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority?.sourceSnapshotSha256).toBe(source.snapshotSha256);
        expect(authority?.immutableSnapshotRef).toBe(source.snapshotRef);
        expect(authority?.locator).toContain(source.locatorIncludes);
        expect(rule?.authorityIds).toContain(source.id);
        expectRetainedTaxAuthorityMatchesSnapshot({
          id: source.id,
          sourceEvidenceStatus: 'verified_snapshot',
          contentSha256: source.snapshotSha256,
          immutableSnapshotRef: source.snapshotRef,
        });
      }

      const baseFacts = scenario('FED-FAM-031').facts;
      const baseDependent = baseFacts.dependents[0]!;
      const result = resolveFederalFamilyStatus({
        ...baseFacts,
        taxYear: lock.taxYear,
        dependents: [{ ...baseDependent, ...lock.dependentFacts }],
      });
      const dependent = result.dependents[0];
      expect(dependent?.classification).toBe(lock.expected.classification);
      expect(dependent?.reasons.join(' ')).toContain(lock.expected.reasonIncludes);
      if (lock.expected.headOfHousehold !== undefined) {
        expect(dependent?.isQualifyingPersonForHeadOfHousehold).toBe(lock.expected.headOfHousehold);
      }
    }
  });
});
