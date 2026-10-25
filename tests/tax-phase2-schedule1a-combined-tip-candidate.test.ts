import { describe, expect, it } from 'vitest';
import { calculatePhase2Schedule1ACombinedTipCandidate } from '@/engines/tax/accuracy/phase2-schedule1a-combined-tip-candidate';
import { calculateFederalW2Accuracy, FEDERAL_W2_2025_AUTHORITIES } from '@/engines/tax/accuracy/federal-w2-accuracy';
import { FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS } from '@/engines/tax/accuracy/federal-w2-scenarios';
import { PHASE2_SCHEDULE1A_COMBINED_TIP_GOLDEN_LOCKS } from './fixtures/phase2-2025-schedule1a-combined-tip-independent-golden-locks';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';

function lineValues(lines: readonly { readonly line: string; readonly amountCents?: number; readonly wholeThousands?: number }[]) {
  return Object.fromEntries(lines.map((line) => [
    line.line,
    'wholeThousands' in line ? line.wholeThousands : line.amountCents,
  ]));
}

describe('Phase 2 2025 Schedule 1-A combined qualified-tip candidate', () => {
  it('replays the independent combined line 4c/5/6/7 and phaseout golden locks', () => {
    for (const lock of PHASE2_SCHEDULE1A_COMBINED_TIP_GOLDEN_LOCKS) {
      for (const source of lock.sourceAuthorities) {
        const authority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === source.id);
        expect(authority?.contentSha256, `${lock.id}: ${source.id}`).toBe(source.sha256);
        expect(authority?.immutableSnapshotRef, `${lock.id}: ${source.id}`).toBe(source.immutableSnapshotRef);
        if (!authority) throw new Error(`Missing registered authority ${source.id}.`);
        expectRetainedTaxAuthorityMatchesSnapshot(authority);
      }
      const actual = calculatePhase2Schedule1ACombinedTipCandidate(lock.input);
      expect(actual.status, lock.id).toBe(lock.expected.status);
      expect(lineValues(actual.lines), lock.id).toEqual(lock.expected.lines);
      expect(actual.businesses.map(({ line5Cents }) => line5Cents), lock.id).toEqual(lock.expected.businessLine5Cents);
      expect(actual.calculationPermitted, lock.id).toBe(false);
      expect(actual.returnTaxCents, lock.id).toBeNull();
      expect(actual.refundCents, lock.id).toBeNull();
      expect(actual.balanceDueCents, lock.id).toBeNull();
      expect(actual.blockers, lock.id).toEqual([]);
      expect(lock.fixtureFingerprint, lock.id).toBe(lock.computedFingerprint);
    }
  });

  it('does not calculate the business subtotal with stale or unreviewed adjudications', () => {
    const base = PHASE2_SCHEDULE1A_COMBINED_TIP_GOLDEN_LOCKS[0]!.input;
    const input = {
      ...base,
      businesses: [
        { businessId: 'salon', reviewStatus: 'eligible_candidate', adjudicationCurrent: false, reportedQualifiedTipsCents: 100_000, netIncomeLimitCents: 200_000 },
      ],
    };
    const result = calculatePhase2Schedule1ACombinedTipCandidate(input);
    expect(result.status).toBe('needs_review');
    expect(result.lines).toEqual([]);
    expect(result.blockers.join(' ')).toContain('does not have a current adjudication');
  });

  it('surfaces a positive business-tip candidate in the W-2 trace and blocks return outputs', () => {
    const scenario = FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS.find(({ id }) => id === 'FED-W2-047');
    if (!scenario) throw new Error('The Phase 2 employee-tip scenario must be present.');
    const lock = PHASE2_SCHEDULE1A_COMBINED_TIP_GOLDEN_LOCKS[0]!;
    const result = calculateFederalW2Accuracy({
      ...scenario.input,
      schedule1ABusinessTipFactsReviewedZero: false,
      schedule1ABusinessTipCandidateEvidence: {
        completeBusinessActivityInventory: lock.input.completeBusinessActivityInventory,
        completeCurrentBusinessSourceMatches: lock.input.completeCurrentBusinessSourceMatches,
        allPotentialTipActivitiesSupported: lock.input.allPotentialTipActivitiesSupported,
        businesses: lock.input.businesses,
        schedule1AMagiLine3Cents: lock.input.schedule1AMagiLine3Cents,
        completeSchedule1AMagiSourceSet: lock.input.completeSchedule1AMagiSourceSet,
      },
    });
    expect(result.status).toBe('needs_review');
    expect(result.outputs.returnTaxCents).toBeNull();
    expect(result.blockers.join(' ')).toContain('Positive Schedule 1-A business-tip candidate amounts are traced for review only');
    const trace = result.worksheets.find((worksheet) => 'scope' in worksheet
      && worksheet.scope === 'source-reviewed-employee-and-business-tip-candidate-only');
    expect(trace?.status).toBe('candidate_only');
    expect(lineValues(trace?.lines ?? [])).toMatchObject({ '4c': 1_000_000, '5': 150_000, '6': 1_150_000, '7': 1_150_000 });
  });

  it('uses a current ineligible adjudication to resolve business line 5 to zero while keeping MAGI blocked', () => {
    const scenario = FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS.find(({ id }) => id === 'FED-W2-047');
    if (!scenario) throw new Error('The Phase 2 employee-tip scenario must be present.');
    const lock = PHASE2_SCHEDULE1A_COMBINED_TIP_GOLDEN_LOCKS[0]!;
    const lockedBusinesses = lock.input.businesses as readonly Record<string, unknown>[];
    const result = calculateFederalW2Accuracy({
      ...scenario.input,
      schedule1ABusinessTipFactsReviewedZero: false,
      schedule1ABusinessTipCandidateEvidence: {
        completeBusinessActivityInventory: true,
        completeCurrentBusinessSourceMatches: true,
        allPotentialTipActivitiesSupported: true,
        businesses: lockedBusinesses.map((business) => ({
          ...business,
          reviewStatus: 'ineligible',
        })),
      },
    });
    expect(result.status).toBe('needs_review');
    expect(result.outputs.returnTaxCents).toBeNull();
    expect(result.blockers.join(' ')).not.toContain('line 5 business tips are unresolved');
    const trace = result.worksheets.find((worksheet) => 'scope' in worksheet
      && worksheet.scope === 'source-reviewed-employee-and-business-tip-candidate-only');
    expect(lineValues(trace?.lines ?? [])).toMatchObject({ '5': 0 });
    expect(trace?.status).toBe('needs_review');
    expect(trace?.blockers.join(' ')).toContain('complete Form 1040 line 11b');
  });

  it('keeps lines 8–13 out until complete Form 1040 MAGI sources are verified', () => {
    const base = PHASE2_SCHEDULE1A_COMBINED_TIP_GOLDEN_LOCKS[0]!.input;
    const result = calculatePhase2Schedule1ACombinedTipCandidate({
      ...base,
      schedule1AMagiLine3Cents: undefined,
      completeSchedule1AMagiSourceSet: false,
    });
    expect(result.status).toBe('needs_review');
    expect(lineValues(result.lines)).toEqual({ '4c': 2_000_000, '5': 150_000, '6': 2_150_000, '7': 2_150_000 });
    expect(result.blockers.join(' ')).toContain('complete Form 1040 line 11b');
  });

  it('blocks unsupported business types, incomplete source matches, and malformed amounts', () => {
    const base = PHASE2_SCHEDULE1A_COMBINED_TIP_GOLDEN_LOCKS[0]!.input;
    const unsupported = calculatePhase2Schedule1ACombinedTipCandidate({ ...base, allPotentialTipActivitiesSupported: false });
    expect(unsupported.status).toBe('needs_review');
    expect(unsupported.lines).toEqual([]);
    expect(unsupported.blockers.join(' ')).toContain('outside the current Schedule C-only');

    const incomplete = calculatePhase2Schedule1ACombinedTipCandidate({ ...base, completeCurrentBusinessSourceMatches: false });
    expect(incomplete.status).toBe('needs_review');
    expect(incomplete.lines).toEqual([]);

    const malformed = calculatePhase2Schedule1ACombinedTipCandidate({ ...base, employeeQualifiedTipsCents: Number.MAX_SAFE_INTEGER });
    expect(malformed.status).toBe('needs_review');
    expect(malformed.lines).toEqual([]);
  });

  it('retains year and filing-status boundaries', () => {
    const base = PHASE2_SCHEDULE1A_COMBINED_TIP_GOLDEN_LOCKS[0]!.input;
    const notApplicable = calculatePhase2Schedule1ACombinedTipCandidate({ ...base, taxYear: 2024 });
    expect(notApplicable.status).toBe('not_applicable');
    expect(notApplicable.taxYear).toBe(2024);
    expect(notApplicable.lines).toEqual([]);

    const draft = calculatePhase2Schedule1ACombinedTipCandidate({ ...base, taxYear: 2026 });
    expect(draft.status).toBe('draft_only');
    expect(draft.taxYear).toBe(2026);
    expect(draft.lines).toEqual([]);

    const mfs = calculatePhase2Schedule1ACombinedTipCandidate({ ...base, filingStatus: 'married_separately' });
    expect(mfs.status).toBe('ineligible');
    expect(lineValues(mfs.lines)).toEqual({ '4c': 2_000_000, '5': 150_000, '6': 2_150_000, '7': 2_150_000 });
    expect(mfs.blockers.join(' ')).toContain('unavailable to taxpayers who file married filing separately');
  });
});
