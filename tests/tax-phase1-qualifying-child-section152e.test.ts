import { describe, expect, it } from 'vitest';
import {
  getTaxAccuracyRule,
  TAX_ACCURACY_AUTHORITIES,
} from '../src/engines/tax/accuracy/rule-registry';
import { FEDERAL_FAMILY_GOLDEN_SCENARIOS } from '../src/engines/tax/accuracy/family-scenarios';
import { resolveFederalFamilyStatus } from '../src/engines/tax/accuracy/family-status';
import { createDeterministicFingerprint } from '../src/engines/tax/accuracy/integrity';
import {
  resolveQualifyingChildSection152e,
  SECTION152E_CUSTODIAL_PARENT_PRESERVED_BENEFIT_TESTS,
  SECTION152E_NONCUSTODIAL_PARENT_BENEFIT_SCOPE,
  SECTION152E_NONCUSTODIAL_PARENT_EXCLUDED_BENEFITS,
  type QualifyingChildSection152eFacts,
} from '../src/engines/tax/accuracy/qualifying-child-section152e';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';
import { PHASE1_SECTION152E_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-section152e-independent-golden-locks';

type Section152eFactOverrides = Omit<
  Partial<QualifyingChildSection152eFacts>,
  'parent1' | 'parent2' | 'custody' | 'release' | 'review'
> & {
  parent1?: Partial<QualifyingChildSection152eFacts['parent1']>;
  parent2?: Partial<QualifyingChildSection152eFacts['parent2']>;
  custody?: Partial<QualifyingChildSection152eFacts['custody']>;
  release?: Partial<QualifyingChildSection152eFacts['release']>;
  review?: Partial<QualifyingChildSection152eFacts['review']>;
};

function facts(taxYear = 2025, overrides: Section152eFactOverrides = {}): QualifyingChildSection152eFacts {
  const days = taxYear === 2024 ? 366 : 365;
  const parent1Nights = 210;
  const parent2Nights = days - parent1Nights;
  const defaults: QualifyingChildSection152eFacts = {
    separationBasis: 'lived_apart_last_six_months',
    parent1: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 40_000 },
    parent2: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 25_000 },
    currentTaxpayerParent: 'parent_2',
    currentReturnIncludesBothParents: false,
    totalChildSupportCents: 1_000_000,
    supportProvidedByOneOrBothParentsCents: 700_000,
    multipleSupportAgreementApplies: false,
    custody: {
      nightsWithParent1: parent1Nights,
      nightsWithParent2: parent2Nights,
      nightsInCustodyOfEitherParent: days,
      separationOccurredDuringTaxYear: false,
      childLivedWithBothParentsBeforeSeparation: null,
      postSeparationPeriodNights: null,
      postSeparationNightsWithParent1: null,
      postSeparationNightsWithParent2: null,
      temporaryAbsencesAllocated: true,
      nightWorkScheduleAffectsCustodialParent: false,
      childEmancipatedDuringTaxYear: false,
      nightsExcludeTimeAfterEmancipation: false,
    },
    release: {
      method: 'form_8332_or_similar_statement',
      releaseTaxYears: [taxYear],
      releaseAllFutureYears: false,
      releaseSignedYear: taxYear,
      releaseIdentifiesThisChild: true,
      releaseContainsRequiredFormInformation: true,
      releaseOnlyPurposeIsClaimRelease: true,
      signedByCustodialParent: true,
      releaseIsUnconditional: true,
      attachedToCurrentReturn: true,
      decreeEffectiveYear: null,
      decreeStatesNoncustodialParentMayClaim: null,
      decreeStatesCustodialParentWillNotClaim: null,
      decreePagesAndSignatureAttached: null,
      decreeChangedAfter1984ToDisallowClaim: null,
      noncustodialParentSupportCents: null,
      revocationStatusReviewed: true,
      revocationPresent: false,
      revocationTaxYears: null,
      revocationNoticeYear: null,
      revocationNoticeProvidedOrReasonablyAttempted: null,
    },
    review: {
      separationStatusVerified: true,
      parentIdentityVerified: true,
      supportAmountsVerified: true,
      custodyRecordVerified: true,
      releaseAndRevocationEvidenceVerified: true,
    },
  };
  return {
    ...defaults,
    ...overrides,
    parent1: { ...defaults.parent1, ...overrides.parent1 },
    parent2: { ...defaults.parent2, ...overrides.parent2 },
    custody: { ...defaults.custody, ...overrides.custody },
    release: { ...defaults.release, ...overrides.release },
    review: { ...defaults.review, ...overrides.review },
  };
}

function resolve(taxYear = 2025, overrides: Section152eFactOverrides = {}) {
  return resolveQualifyingChildSection152e({ taxYear, facts: facts(taxYear, overrides) });
}

describe('Phase 1 IRC § 152(e) divorced/separated-parent rule', () => {
  it('replays source-backed 2025 release and revocation cases from static expected results', () => {
    expect(PHASE1_SECTION152E_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(8);
    for (const lock of PHASE1_SECTION152E_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.input)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      for (const source of lock.sourceAuthorities) {
        const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === source.id);
        expect(authority?.sourceSnapshotSha256).toBe(source.sourceSnapshotSha256);
        expect(authority?.immutableSnapshotRef).toBe(source.immutableSnapshotRef);
        expectRetainedTaxAuthorityMatchesSnapshot({
          id: source.id,
          sourceEvidenceStatus: 'verified_snapshot',
          contentSha256: source.sourceSnapshotSha256,
          immutableSnapshotRef: source.immutableSnapshotRef,
        });
      }

      const rule = getTaxAccuracyRule(`federal.${lock.taxYear}.dependents.qualifying-child-section152e`);
      expect(rule?.authorityIds).toEqual(expect.arrayContaining(lock.sourceAuthorities.map(({ id }) => id)));
      const result = resolveQualifyingChildSection152e(lock.input);
      expect(result).toMatchObject(lock.expected);
      if (lock.expected.claimAuthorization === undefined) {
        expect(result).not.toHaveProperty('claimAuthorization');
      }
    }
  });

  it('locks exact-year Publication 501 sources, retained Form 8332, and a separate rule id', () => {
    const sourceCases = [
      [2024, 'irs.pub-501.2024.qualifying-child-section152e', 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352', 'irs.form-8332.2018.section152e-release', '61a06e5e6482c816fdd3f20736c3d48fc56aa981652b498b24d244c0758a81e2'],
      [2025, 'irs.pub-501.2025.qualifying-child-section152e', '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6', 'irs.form-8332.2025.section152e-release', '527e99ce5812bfcb61cde80dcac3858f7dde5cfcbd74f894f6deb1a7472089f7'],
    ] as const;
    for (const [taxYear, authorityId, digest, formAuthorityId, formDigest] of sourceCases) {
      const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === authorityId);
      expect(authority?.locator).toContain('four § 152(e) conditions');
      expect(authority?.sourceSnapshotSha256).toBe(digest);
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: digest,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
      const rule = getTaxAccuracyRule(`federal.${taxYear}.dependents.qualifying-child-section152e`);
      expect(rule?.implementation.formulaId).toBe('divorced-separated-parent-special-claim-rule-v1');
      expect(rule?.authorityIds).toContain(authorityId);
      expect(rule?.authorityIds).toContain(formAuthorityId);
      const formAuthority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === formAuthorityId);
      expect(formAuthority?.sourceSnapshotSha256).toBe(formDigest);
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: formAuthorityId,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: formDigest,
        immutableSnapshotRef: formAuthority!.immutableSnapshotRef,
      });
    }
    expect(getTaxAccuracyRule('federal.2024.dependents.qualifying-child-section152e')?.authorityIds)
      .not.toContain('irs.form-8332.2025.section152e-release');
    expect(getTaxAccuracyRule('federal.2025.dependents.qualifying-child-section152e')?.authorityIds)
      .not.toContain('irs.form-8332.2018.section152e-release');
    expect(getTaxAccuracyRule('federal.2026.dependents.qualifying-child-section152e')?.authorityIds)
      .not.toContain('irs.pub-501.2025.qualifying-child-section152e');
  });

  it('applies the special dependency and child-credit right only to the noncustodial parent', () => {
    const result = resolve();
    expect(result).toMatchObject({
      status: 'applies',
      custodialParent: 'parent_1',
      currentTaxpayerRole: 'noncustodial_parent',
      currentTaxpayerMayClaimDependentUnderSection152e: true,
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: true,
      claimAuthorization: {
        status: 'eligible',
        taxYear: 2025,
        claimantRole: 'noncustodial_parent',
        ruleId: 'federal.2025.dependents.qualifying-child-section152e',
      },
    });
    expect(result.noncustodialParentBenefitScope).toEqual(SECTION152E_NONCUSTODIAL_PARENT_BENEFIT_SCOPE);
    expect(result.noncustodialParentExcludedBenefits).toEqual(SECTION152E_NONCUSTODIAL_PARENT_EXCLUDED_BENEFITS);
    expect(result.custodialParentPreservedBenefitTests).toEqual(SECTION152E_CUSTODIAL_PARENT_PRESERVED_BENEFIT_TESTS);
    expect(result.noncustodialParentExcludedBenefits).toEqual(expect.arrayContaining([
      'head_of_household',
      'earned_income_credit',
      'child_and_dependent_care_credit',
      'dependent_care_benefits_exclusion',
    ]));
  });

  it('keeps the custodial parent role and does not issue a dependent-credit authorization to that parent', () => {
    const currentCustodialParent = resolve(2025, { currentTaxpayerParent: 'parent_1' });
    expect(currentCustodialParent).toMatchObject({
      status: 'applies',
      custodialParent: 'parent_1',
      currentTaxpayerRole: 'custodial_parent',
      currentTaxpayerMayClaimDependentUnderSection152e: false,
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: false,
    });
    expect(currentCustodialParent.claimAuthorization).toBeUndefined();
    expect(currentCustodialParent.custodialParentPreservedBenefitTests).toContain('head_of_household');
  });

  it('keeps § 152(e) claims out of the ordinary dependency classification and HOH scope', () => {
    const base = FEDERAL_FAMILY_GOLDEN_SCENARIOS.find((entry) => entry.id === 'FED-FAM-031')!.facts;
    const baseChild = base.dependents[0]!;
    const familyFor = (currentTaxpayerParent: 'parent_1' | 'parent_2') => resolveFederalFamilyStatus({
      ...base,
      taxYear: 2025,
      dependents: [{
        ...baseChild,
        qualifyingChildResidencyException: 'divorced_or_separated_parents',
        isQualifyingChildOfAnotherTaxpayer: true,
        qualifyingChildSection152eFacts: facts(2025, {
          currentTaxpayerParent,
          custody: currentTaxpayerParent === 'parent_1'
            ? { nightsWithParent1: 210, nightsWithParent2: 155 }
            : { nightsWithParent1: 210, nightsWithParent2: 155 },
        }),
        residencyNightsWithTaxpayer: currentTaxpayerParent === 'parent_1' ? 210 : 155,
      }],
    });

    const noncustodial = familyFor('parent_2').dependents[0]!;
    expect(noncustodial.qualifyingChildSection152e).toMatchObject({
      status: 'applies',
      currentTaxpayerRole: 'noncustodial_parent',
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: true,
    });
    expect(noncustodial.classification).toBe('needs_review');
    expect(noncustodial.isQualifyingPersonForHeadOfHousehold).toBe(false);

    const custodial = familyFor('parent_1').dependents[0]!;
    expect(custodial.qualifyingChildSection152e?.currentTaxpayerRole).toBe('custodial_parent');
    expect(custodial.classification).toBe('needs_review');
    expect(custodial.isQualifyingPersonForHeadOfHousehold).toBe(true);
  });

  it('uses nights to identify the custodial parent, then AGI for an exact-night tie', () => {
    const unequalNights = resolve(2025, {
      custody: { nightsWithParent1: 210, nightsWithParent2: 155 },
    });
    expect(unequalNights.custodialParent).toBe('parent_1');

    const equalNights = resolve(2025, {
      custody: { nightsWithParent1: 180, nightsWithParent2: 180, nightsInCustodyOfEitherParent: 360 },
    });
    expect(equalNights.custodialParent).toBe('parent_1');
    expect(resolve(2025, {
      parent1: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: null },
      custody: { nightsWithParent1: 180, nightsWithParent2: 180, nightsInCustodyOfEitherParent: 360 },
    }).status).toBe('needs_review');
    expect(resolve(2025, {
      parent2: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 40_000 },
      custody: { nightsWithParent1: 180, nightsWithParent2: 180, nightsInCustodyOfEitherParent: 360 },
    }).status).toBe('needs_review');
  });

  it('does not resolve contradictory parent-night and either-parent custody totals', () => {
    expect(resolve(2025, {
      custody: {
        nightsWithParent1: 200,
        nightsWithParent2: 200,
        nightsInCustodyOfEitherParent: 150,
      },
    }).status).toBe('needs_review');
    expect(resolve(2025, {
      custody: {
        nightsWithParent1: 200,
        nightsWithParent2: 150,
        nightsInCustodyOfEitherParent: 366,
      },
    }).status).toBe('needs_review');
  });

  it('uses post-separation nights when the parents separated during the year after living together', () => {
    const result = resolve(2025, {
      currentTaxpayerParent: 'parent_1',
      custody: {
        nightsWithParent1: 245,
        nightsWithParent2: 120,
        separationOccurredDuringTaxYear: true,
        childLivedWithBothParentsBeforeSeparation: true,
        postSeparationPeriodNights: 210,
        postSeparationNightsWithParent1: 90,
        postSeparationNightsWithParent2: 120,
      },
    });
    expect(result).toMatchObject({
      status: 'applies',
      custodialParent: 'parent_2',
      currentTaxpayerRole: 'noncustodial_parent',
    });
  });

  it('requires strictly more than half of support and excludes multiple-support agreements', () => {
    expect(resolve(2025, { supportProvidedByOneOrBothParentsCents: 500_000 }).status).toBe('does_not_apply');
    expect(resolve(2025, { supportProvidedByOneOrBothParentsCents: 500_001 }).status).toBe('applies');
    expect(resolve(2025, { multipleSupportAgreementApplies: true }).status).toBe('does_not_apply');
  });

  it('accepts Form 8332, a qualifying 1985–2008 decree, and the pre-1985 $600 exception', () => {
    const oldDecree = resolve(2025, {
      release: {
        method: 'post_1984_pre_2009_decree',
        releaseTaxYears: [2025],
        decreeEffectiveYear: 2008,
        decreeStatesNoncustodialParentMayClaim: true,
        releaseIsUnconditional: true,
        decreeStatesCustodialParentWillNotClaim: true,
        signedByCustodialParent: true,
        decreePagesAndSignatureAttached: true,
        attachedToCurrentReturn: true,
      },
    });
    expect(oldDecree.status).toBe('applies');

    const pre1985Decree = resolve(2025, {
      release: {
        method: 'pre_1985_decree',
        releaseTaxYears: [2025],
        decreeEffectiveYear: 1984,
        decreeStatesNoncustodialParentMayClaim: true,
        decreeChangedAfter1984ToDisallowClaim: false,
        noncustodialParentSupportCents: 60_000,
      },
    });
    expect(pre1985Decree.status).toBe('applies');
    expect(resolve(2025, {
      release: {
        method: 'pre_1985_decree',
        releaseTaxYears: [2025],
        decreeEffectiveYear: 1984,
        decreeStatesNoncustodialParentMayClaim: true,
        decreeChangedAfter1984ToDisallowClaim: false,
        noncustodialParentSupportCents: 59_999,
      },
    }).status).toBe('does_not_apply');
    expect(resolve(2025, {
      release: { method: 'post_1984_pre_2009_decree', decreeEffectiveYear: 2010 },
    }).status).toBe('does_not_apply');
  });

  it('honors the released year and revocation effective-year rule', () => {
    expect(resolve(2025, {
      release: { releaseTaxYears: [2024] },
    }).status).toBe('does_not_apply');
    expect(resolve(2025, {
      release: { releaseTaxYears: [], releaseAllFutureYears: true, releaseSignedYear: 2024 },
    }).status).toBe('applies');
    expect(resolve(2025, {
      release: {
        revocationPresent: true,
        revocationTaxYears: [2025],
        revocationNoticeYear: 2024,
        revocationNoticeProvidedOrReasonablyAttempted: true,
      },
    }).status).toBe('does_not_apply');
    expect(resolve(2025, {
      release: {
        revocationPresent: true,
        revocationTaxYears: [2025],
        revocationNoticeYear: 2025,
        revocationNoticeProvidedOrReasonablyAttempted: true,
      },
    }).status).toBe('applies');
  });

  it('leaves night-work, unresolved absence, emancipation, malformed, and unreviewed cases open', () => {
    expect(resolve(2025, { review: { custodyRecordVerified: false } }).status).toBe('needs_review');
    expect(resolve(2025, { custody: { nightWorkScheduleAffectsCustodialParent: true } }).status).toBe('needs_review');
    expect(resolve(2025, { custody: { temporaryAbsencesAllocated: false } }).status).toBe('needs_review');
    expect(resolve(2025, { custody: {
      childEmancipatedDuringTaxYear: true,
      nightsExcludeTimeAfterEmancipation: false,
    } }).status).toBe('needs_review');
    expect(resolve(2025, { custody: { nightsWithParent1: 366 } }).status).toBe('needs_review');
    expect(resolveQualifyingChildSection152e({ taxYear: 2025, facts: null }).status).toBe('needs_review');
    expect(resolveQualifyingChildSection152e({ taxYear: 2026, facts: facts(2026) }).status).toBe('needs_review');
  });
});
