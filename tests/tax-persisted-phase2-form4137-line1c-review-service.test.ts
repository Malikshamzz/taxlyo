import { describe, expect, it, vi } from 'vitest';
import { deriveFederalForm4137EmployerLine1ColumnCCents } from '@/engines/tax/accuracy/federal-form-4137';
import { phase2Form4137Line1CValueDigest } from '@/engines/tax/accuracy/phase2-form4137-line1c-review-contract';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase2Form4137Line1CReviewSummary } from '@/services/tax-engine/persisted-phase2-form4137-line1c-review-service';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const factId = '00000000-0000-4000-8000-000000000201';
const artifactId = '00000000-0000-4000-8000-000000000301';
const sourceDigest = 'a'.repeat(64);

function employer(input: { readonly employerId?: string; readonly amountCents?: number } = {}) {
  const received = Array(12).fill(0);
  received[0] = input.amountCents ?? 0;
  return {
    employerId: input.employerId ?? 'employer-1',
    tipsReceivedByMonthCents: received,
    tipsReportedByMonthCents: Array(12).fill(0),
    tipsReportedFromPriorYearDecemberByDeadlineCents: 0,
    tipsReportedTimelyByFollowingTaxYearDeadlineCents: 0,
    qualifiedUnreportedTipsCents: 0,
    tippedOccupationIsListed: false,
    tradeOrBusinessIsNotSpecifiedServiceBusiness: false,
    supportingStatementAvailable: true,
    medicareOnlyGovernmentTipsCents: 0,
    adequateRecordsSupportAllocatedTipsBelowBox8: false,
    sourceDocumentReference: null,
  };
}

function fact(input: { readonly year?: number; readonly employers?: readonly ReturnType<typeof employer>[] } = {}) {
  return {
    id: factId,
    tax_profile_id: profileId,
    tax_year: input.year ?? 2025,
    recipient: 'primary' as const,
    rrta_compensation_cents: 0,
    data_source: 'user_entered' as const,
    employers: input.employers ?? [employer()],
  };
}

function source(year = 2025) {
  return {
    id: artifactId,
    tax_profile_id: profileId,
    tax_year: year,
    source_record_table: 'tax_form_4137_recipient_facts',
    source_record_id: factId,
    source_kind: 'form_4137_employer_identity',
    evidence_status: 'uploaded_needs_review',
    created_by: ownerId,
    sha256_at_link: sourceDigest,
    document_owner_user_id: ownerId,
    document_checksum_sha256: sourceDigest,
  };
}

function review(input: {
  readonly year?: number;
  readonly employerId?: string;
  readonly amountCents?: number;
  readonly observedCents?: number | null;
  readonly outcome?: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
  readonly sequence?: number;
  readonly sourceSha?: string;
  readonly sourceId?: string;
  readonly reviewer?: string;
} = {}) {
  const year = input.year ?? 2025;
  const employerId = input.employerId ?? 'employer-1';
  const amountCents = input.amountCents ?? 0;
  const outcome = input.outcome ?? 'reviewer_matches_source';
  const digest = (value: number | null) => value === null ? null : phase2Form4137Line1CValueDigest({
    taxProfileId: profileId, taxYear: year, recipientFactId: factId, recipient: 'primary', employerId, valueCents: value,
  });
  return {
    id: `review-${input.sequence ?? 1}`,
    review_sequence: input.sequence ?? 1,
    tax_profile_id: profileId,
    tax_year: year,
    recipient_fact_id: factId,
    source_artifact_id: input.sourceId ?? artifactId,
    recipient: 'primary',
    employer_id: employerId,
    reported_value_sha256: digest(amountCents),
    observed_value_sha256: outcome === 'reviewer_unable_to_reconcile' ? null : digest(input.observedCents ?? amountCents),
    source_document_sha256: input.sourceSha ?? sourceDigest,
    source_page: 1,
    review_outcome: outcome,
    reviewer_role: 'tax-reviewer',
    reviewed_by: input.reviewer ?? reviewerId,
  };
}

function load(input: {
  readonly year?: number;
  readonly factRow?: ReturnType<typeof fact> | null;
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly artifactLoadStatus?: 'loaded' | 'unavailable';
  readonly reviews?: readonly Record<string, unknown>[];
} = {}) {
  const year = input.year ?? 2025;
  const factRow = input.factRow === undefined ? fact({ year }) : input.factRow;
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase2_form4137_line1c_independent_reviews: input.reviews ?? (factRow ? [review({ year })] : []),
  });
  return {
    queries,
    promise: loadPersistedPhase2Form4137Line1CReviewSummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: year,
      ownerUserId: ownerId,
      recipientFacts: factRow ? [factRow] as never : [],
      sourceArtifacts: { loadStatus: input.artifactLoadStatus ?? 'loaded', records: input.artifacts ?? [source(year)] },
    }),
  };
}

describe('persisted Form 4137 line 1(c) review summary', () => {
  it.each([2024, 2025, 2026])('accepts a current source match, including zero, for %s', async (year) => {
    const row = fact({ year });
    const saved = row.employers[0];
    const amountCents = deriveFederalForm4137EmployerLine1ColumnCCents(saved)!;
    const snapshot = await load({ year, factRow: row, artifacts: [source(year)], reviews: [review({ year, amountCents })] }).promise;
    expect(snapshot.summary).toMatchObject({
      loadStatus: 'loaded', requiredEmployerRowCount: 1, currentComparisonCount: 1,
      currentMatchCount: 1, currentConflictCount: 0, currentUnreconciledCount: 0,
      staleComparisonCount: 0, completeCurrentMatchSet: true, calculationPermitted: false, verifiedFactCount: 0,
    });
    expect(JSON.stringify(snapshot)).not.toContain(sourceDigest);
  });

  it('requires a separate current comparison for each employer, including zero rows', async () => {
    const row = fact({ employers: [employer({ employerId: 'a', amountCents: 5_000 }), employer({ employerId: 'b', amountCents: 0 })] });
    const result = await load({ factRow: row, reviews: [review({ employerId: 'a', amountCents: 5_000 })] }).promise;
    expect(result.summary.completeCurrentMatchSet).toBe(false);
    expect(result.summary.requiredEmployerRowCount).toBe(2);
    expect(result.summary.blockers.join(' ')).toContain('zero amounts also require review');
  });

  it('ignores the separate qualified-tip source category when resolving the full Form 4137 source', async () => {
    const qualifiedTipSource = {
      ...source(),
      id: '00000000-0000-4000-8000-000000000302',
      source_kind: 'form_4137_qualified_tip',
    };
    const result = await load({ artifacts: [source(), qualifiedTipSource] }).promise;
    expect(result.summary.completeCurrentMatchSet).toBe(true);
  });

  it('detects a stale amount, source checksum, self-review, conflicts, and unresolved outcomes', async () => {
    const changedFact = fact({ employers: [employer({ amountCents: 2_000 })] });
    expect((await load({ factRow: changedFact, reviews: [review()] }).promise).summary.staleComparisonCount).toBe(1);
    expect((await load({ artifacts: [{ ...source(), document_checksum_sha256: 'b'.repeat(64) }] }).promise).summary.completeCurrentMatchSet).toBe(false);
    expect((await load({ reviews: [review({ reviewer: ownerId })] }).promise).summary.completeCurrentMatchSet).toBe(false);
    expect((await load({ reviews: [review({ outcome: 'reviewer_conflicts_with_source', observedCents: 1 })] }).promise).summary.currentConflictCount).toBe(1);
    expect((await load({ reviews: [review({ outcome: 'reviewer_unable_to_reconcile' })] }).promise).summary.currentUnreconciledCount).toBe(1);
  });

  it('fails closed when the source or append-only ledger cannot be loaded', async () => {
    expect((await load({ artifacts: [] }).promise).summary.completeCurrentMatchSet).toBe(false);
    expect((await load({ artifactLoadStatus: 'unavailable' }).promise).summary.loadStatus).toBe('unavailable');
    const { promise } = load();
    expect((await promise).summary.completeCurrentMatchSet).toBe(true);
  });
});
