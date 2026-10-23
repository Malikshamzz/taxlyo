import { describe, expect, it } from 'vitest';
import { getTaxAccuracyRule, TAX_ACCURACY_AUTHORITIES } from '../src/engines/tax/accuracy/rule-registry';
import { FEDERAL_FAMILY_GOLDEN_SCENARIOS } from '../src/engines/tax/accuracy/family-scenarios';
import { resolveFederalFamilyStatus } from '../src/engines/tax/accuracy/family-status';
import { createDeterministicFingerprint } from '../src/engines/tax/accuracy/integrity';
import {
  QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE,
  resolveQualifyingChildTiebreaker,
  type QualifyingChildTiebreakerClaimant,
  type QualifyingChildTiebreakerInput,
} from '../src/engines/tax/accuracy/qualifying-child-tiebreaker';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';
import { PHASE1_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase1-independent-golden-locks';

function otherClaimant(
  id: string,
  overrides: Partial<QualifyingChildTiebreakerClaimant> = {},
): QualifyingChildTiebreakerClaimant {
  return {
    id,
    qualifiesAsQualifyingChild: true,
    parentCount: 0,
    jointReturnOfBothParents: false,
    claimsChild: true,
    adjustedGrossIncomeDollars: 15_000,
    nightsWithChild: null,
    ...overrides,
  };
}

function input(overrides: Partial<QualifyingChildTiebreakerInput> = {}): QualifyingChildTiebreakerInput {
  return {
    taxYear: 2025,
    otherClaimantsInventoryComplete: true,
    currentTaxpayer: {
      id: 'current-return',
      qualifiesAsQualifyingChild: true,
      parentCount: 0,
      jointReturnOfBothParents: false,
      claimsChild: true,
      adjustedGrossIncomeDollars: 18_000,
      nightsWithChild: 180,
    },
    otherClaimants: [otherClaimant('other-return')],
    ...overrides,
  };
}

describe('Phase 1 qualifying-child multiple-taxpayer tiebreaker', () => {
  it('replays independent Publication 501 examples 1–3 from static expected results', () => {
    expect(PHASE1_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(3);
    for (const lock of PHASE1_INDEPENDENT_GOLDEN_LOCKS) {
      expect(Object.isFrozen(lock)).toBe(true);
      expect(Object.isFrozen(lock.input)).toBe(true);
      expect(Object.isFrozen(lock.expected)).toBe(true);
      const { fixtureFingerprint, ...fingerprintedLock } = lock;
      expect(createDeterministicFingerprint(fingerprintedLock)).toBe(fixtureFingerprint);

      const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === lock.authorityId);
      expect(authority?.sourceSnapshotSha256).toBe(lock.authoritySnapshotSha256);
      expect(authority?.immutableSnapshotRef).toBe(lock.sourceSnapshotRef);
      expect(authority?.locator).toContain('claimant priority');
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: lock.authorityId,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: lock.authoritySnapshotSha256,
        immutableSnapshotRef: lock.sourceSnapshotRef,
      });
      expect(resolveQualifyingChildTiebreaker(lock.input)).toMatchObject(lock.expected);
    }
  });

  it('locks the year-specific Publication 501 authority and all five benefit groups', () => {
    for (const [taxYear, authorityId, digest] of [
      [2024, 'irs.pub-501.2024.qualifying-child-tiebreaker', 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352'],
      [2025, 'irs.pub-501.2025.qualifying-child-tiebreaker', '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6'],
    ] as const) {
      const authority = TAX_ACCURACY_AUTHORITIES.find((entry) => entry.id === authorityId);
      expect(authority?.locator).toContain('claimant priority');
      expect(authority?.sourceSnapshotSha256).toBe(digest);
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: digest,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
      const rule = getTaxAccuracyRule(`federal.${taxYear}.dependents.qualifying-child-tiebreaker`);
      expect(rule?.authorityIds).toContain(authorityId);
      expect(rule?.implementation.formulaId)
        .toBe('qualifying-child-multiple-taxpayer-tiebreaker-v3-special-residency-night-reconciliation');
      expect(rule?.version).toBe(`${taxYear}.3.0`);
    }

    expect(QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE).toHaveLength(5);
    expect(QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE).toEqual(expect.arrayContaining([
      'child_tax_credit_credit_for_other_dependents_additional_child_tax_credit',
      'head_of_household',
      'child_and_dependent_care_credit',
      'dependent_care_benefits_exclusion',
      'earned_income_credit',
    ]));
  });

  it('gives priority to the sole qualifying parent even when a competing nonparent has higher AGI', () => {
    const result = resolveQualifyingChildTiebreaker(input({
      currentTaxpayer: {
        id: 'grandparent-return', qualifiesAsQualifyingChild: true, parentCount: 0,
        jointReturnOfBothParents: false, claimsChild: true, adjustedGrossIncomeDollars: 30_000, nightsWithChild: 365,
      },
      otherClaimants: [otherClaimant('parent-return', {
        parentCount: 1, claimsChild: true, adjustedGrossIncomeDollars: 15_000, nightsWithChild: 365,
      })],
    }));

    expect(result).toMatchObject({ status: 'resolved', currentTaxpayerMayTreatChildAsQualifyingChild: false, winningClaimantId: 'parent-return' });
  });

  it('allows a nonparent only when no parent claims and the nonparent has higher AGI than every eligible parent', () => {
    const eligible = resolveQualifyingChildTiebreaker(input({
      currentTaxpayer: {
        id: 'grandparent-return', qualifiesAsQualifyingChild: true, parentCount: 0,
        jointReturnOfBothParents: false, claimsChild: true, adjustedGrossIncomeDollars: 18_000, nightsWithChild: 365,
      },
      otherClaimants: [otherClaimant('parent-return', {
        parentCount: 1, claimsChild: false, adjustedGrossIncomeDollars: 15_000, nightsWithChild: 365,
      })],
    }));
    const blockedByParentAgi = resolveQualifyingChildTiebreaker(input({
      currentTaxpayer: {
        id: 'grandparent-return', qualifiesAsQualifyingChild: true, parentCount: 0,
        jointReturnOfBothParents: false, claimsChild: true, adjustedGrossIncomeDollars: 9_000, nightsWithChild: 365,
      },
      otherClaimants: [otherClaimant('parent-return', {
        parentCount: 1, claimsChild: false, adjustedGrossIncomeDollars: 15_000, nightsWithChild: 365,
      })],
    }));

    expect(eligible.currentTaxpayerMayTreatChildAsQualifyingChild).toBe(true);
    expect(blockedByParentAgi).toMatchObject({ status: 'resolved', currentTaxpayerMayTreatChildAsQualifyingChild: false, winningClaimantId: 'parent-return' });
  });

  it('uses highest AGI if no parent meets the qualifying-child tests', () => {
    const result = resolveQualifyingChildTiebreaker(input({
      otherClaimants: [otherClaimant('higher-agi-return', { adjustedGrossIncomeDollars: 20_000 })],
    }));
    expect(result).toMatchObject({ status: 'resolved', currentTaxpayerMayTreatChildAsQualifyingChild: false, winningClaimantId: 'higher-agi-return' });
  });

  it('uses more custody nights, then higher AGI, when two nonjoint parents both claim', () => {
    const custodyWinner = resolveQualifyingChildTiebreaker(input({
      currentTaxpayer: {
        id: 'parent-a-return', qualifiesAsQualifyingChild: true, parentCount: 1,
        jointReturnOfBothParents: false, claimsChild: true, adjustedGrossIncomeDollars: 15_000, nightsWithChild: 183,
      },
      otherClaimants: [otherClaimant('parent-b-return', {
        parentCount: 1, claimsChild: true, adjustedGrossIncomeDollars: 30_000, nightsWithChild: 182,
      })],
    }));
    const agiWinner = resolveQualifyingChildTiebreaker(input({
      currentTaxpayer: {
        id: 'parent-a-return', qualifiesAsQualifyingChild: true, parentCount: 1,
        jointReturnOfBothParents: false, claimsChild: true, adjustedGrossIncomeDollars: 30_000, nightsWithChild: 182,
      },
      otherClaimants: [otherClaimant('parent-b-return', {
        parentCount: 1, claimsChild: true, adjustedGrossIncomeDollars: 15_000, nightsWithChild: 182,
      })],
    }));

    expect(custodyWinner.currentTaxpayerMayTreatChildAsQualifyingChild).toBe(true);
    expect(agiWinner.currentTaxpayerMayTreatChildAsQualifyingChild).toBe(true);
    expect(agiWinner.reason).toContain('higher AGI');
  });

  it('recognizes a joint return of both parents as one parent claimant unit', () => {
    const result = resolveQualifyingChildTiebreaker(input({
      currentTaxpayer: {
        id: 'nonparent-return', qualifiesAsQualifyingChild: true, parentCount: 0,
        jointReturnOfBothParents: false, claimsChild: true, adjustedGrossIncomeDollars: 50_000, nightsWithChild: 365,
      },
      otherClaimants: [otherClaimant('parents-joint-return', {
        parentCount: 2, jointReturnOfBothParents: true, claimsChild: true, adjustedGrossIncomeDollars: 10_000, nightsWithChild: 365,
      })],
    }));
    expect(result).toMatchObject({ status: 'resolved', currentTaxpayerMayTreatChildAsQualifyingChild: false, winningClaimantId: 'parents-joint-return' });
  });

  it('integrates a resolved tiebreaker into dependent and filing-status eligibility, and leaves missing facts open', () => {
    const base = FEDERAL_FAMILY_GOLDEN_SCENARIOS.find((entry) => entry.id === 'FED-FAM-031')!.facts;
    const baseChild = base.dependents[0]!;
    const resolve = (completeRoster: boolean) => resolveFederalFamilyStatus({
      ...base,
      taxYear: 2025,
      taxpayer: { ...base.taxpayer, adjustedGrossIncomeDollars: 25_000 },
      dependents: [{
        ...baseChild,
        isQualifyingChildOfAnotherTaxpayer: true,
        isTaxpayerBiologicalOrAdoptiveParent: true,
        isSpouseBiologicalOrAdoptiveParent: false,
        qualifyingChildOtherClaimantsInventoryComplete: completeRoster,
        qualifyingChildOtherClaimants: completeRoster ? [otherClaimant('grandparent-return')] : null,
      }],
    });

    const unresolved = resolve(false).dependents[0]!;
    const resolved = resolve(true);

    expect(unresolved.classification).toBe('needs_review');
    expect(unresolved.qualifyingChildTiebreaker?.status).toBe('needs_review');
    expect(resolved.dependents[0]).toMatchObject({
      classification: 'qualifying_child',
      qualifyingChildTiebreaker: {
        status: 'resolved',
        currentTaxpayerMayTreatChildAsQualifyingChild: true,
        winningClaimantId: 'current-taxpayer-return',
      },
    });
    expect(resolved.eligibleFilingStatuses).toContain('head_of_household');
  });

  it('routes the divorced or separated parent release rule to its own unresolved result', () => {
    const base = FEDERAL_FAMILY_GOLDEN_SCENARIOS.find((entry) => entry.id === 'FED-FAM-031')!.facts;
    const resolution = resolveFederalFamilyStatus({
      ...base,
      taxYear: 2025,
      dependents: [{
        ...base.dependents[0]!,
        isQualifyingChildOfAnotherTaxpayer: true,
        qualifyingChildResidencyException: 'divorced_or_separated_parents',
      }],
    });

    expect(resolution.dependents[0]?.classification).toBe('needs_review');
    expect(resolution.dependents[0]?.qualifyingChildTiebreaker).toBeNull();
    expect(resolution.dependents[0]?.qualifyingChildSection152e).toMatchObject({ status: 'needs_review' });
    expect(resolution.dependents[0]?.qualifyingChildSection152e?.reason).toContain('§ 152(e)');
  });

  it('fails closed on unresolved inventory, unknown candidate eligibility, AGI ties, and unsupported tax years', () => {
    const incomplete = resolveQualifyingChildTiebreaker(input({ otherClaimantsInventoryComplete: false }));
    const unknownEligibility = resolveQualifyingChildTiebreaker(input({
      otherClaimants: [otherClaimant('unknown-return', { qualifiesAsQualifyingChild: null })],
    }));
    const tiedAgi = resolveQualifyingChildTiebreaker(input({
      currentTaxpayer: {
        id: 'nonparent-a', qualifiesAsQualifyingChild: true, parentCount: 0,
        jointReturnOfBothParents: false, claimsChild: true, adjustedGrossIncomeDollars: 18_000, nightsWithChild: 365,
      },
      otherClaimants: [otherClaimant('nonparent-b', { adjustedGrossIncomeDollars: 18_000 })],
    }));
    const unsupportedYear = resolveQualifyingChildTiebreaker(input({ taxYear: 2026 }));

    expect(incomplete.status).toBe('needs_review');
    expect(unknownEligibility.status).toBe('needs_review');
    expect(tiedAgi.status).toBe('needs_review');
    expect(unsupportedYear.status).toBe('needs_review');
  });
});
