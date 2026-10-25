import { describe, expect, it, vi } from 'vitest';
import { phase2Form4137QualifiedTipReportedValueDigest } from '@/engines/tax/accuracy/phase2-form4137-qualified-tip-review-contract';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase2Form4137QualifiedTipReviewSummary } from '@/services/tax-engine/persisted-phase2-form4137-qualified-tip-review-service';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const factId = '00000000-0000-4000-8000-000000000201';
const artifactId = '00000000-0000-4000-8000-000000000301';
const sourceDigest = 'a'.repeat(64);
const changedDigest = 'b'.repeat(64);

function employer(amountCents = 12_345) {
  return {
    employerId: 'restaurant-1',
    tipsReceivedByMonthCents: Array(12).fill(0),
    tipsReportedByMonthCents: Array(12).fill(0),
    tipsReportedFromPriorYearDecemberByDeadlineCents: 0,
    tipsReportedTimelyByFollowingTaxYearDeadlineCents: 0,
    qualifiedUnreportedTipsCents: amountCents,
    tippedOccupationIsListed: true,
    tradeOrBusinessIsNotSpecifiedServiceBusiness: true,
    supportingStatementAvailable: true,
    medicareOnlyGovernmentTipsCents: 0,
    adequateRecordsSupportAllocatedTipsBelowBox8: true,
    sourceDocumentReference: null,
  };
}

function fact(input: { readonly year?: number; readonly amountCents?: number } = {}) {
  return {
    id: factId,
    tax_profile_id: profileId,
    tax_year: input.year ?? 2025,
    recipient: 'primary' as const,
    rrta_compensation_cents: 0,
    employers: [employer(input.amountCents)],
    data_source: 'user_entered' as const,
  };
}

function artifact(input: {
  readonly year?: number;
  readonly id?: string;
  readonly owner?: string;
  readonly linkDigest?: string;
  readonly documentDigest?: string;
} = {}) {
  return {
    id: input.id ?? artifactId,
    tax_profile_id: profileId,
    tax_year: input.year ?? 2025,
    source_record_table: 'tax_form_4137_recipient_facts',
    source_record_id: factId,
    source_kind: 'form_4137_qualified_tip',
    evidence_status: 'uploaded_needs_review',
    created_by: input.owner ?? ownerId,
    sha256_at_link: input.linkDigest ?? sourceDigest,
    document_owner_user_id: input.owner ?? ownerId,
    document_checksum_sha256: input.documentDigest ?? sourceDigest,
  };
}

function review(input: {
  readonly sequence?: number;
  readonly year?: number;
  readonly reportedAmount?: number;
  readonly observedAmount?: number;
  readonly outcome?: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
  readonly sourceDocumentDigest?: string;
  readonly artifactId?: string;
  readonly reviewer?: string;
} = {}) {
  const year = input.year ?? 2025;
  const reported = phase2Form4137QualifiedTipReportedValueDigest({
    taxProfileId: profileId,
    taxYear: year,
    recipientFactId: factId,
    recipient: 'primary',
    employerId: 'restaurant-1',
    valueCents: input.reportedAmount ?? 12_345,
  });
  const outcome = input.outcome ?? 'reviewer_matches_source';
  const observed = outcome === 'reviewer_unable_to_reconcile' ? null : phase2Form4137QualifiedTipReportedValueDigest({
    taxProfileId: profileId,
    taxYear: year,
    recipientFactId: factId,
    recipient: 'primary',
    employerId: 'restaurant-1',
    valueCents: input.observedAmount ?? input.reportedAmount ?? 12_345,
  });
  return {
    id: `review-${input.sequence ?? 1}`,
    review_sequence: input.sequence ?? 1,
    tax_profile_id: profileId,
    tax_year: year,
    recipient_fact_id: factId,
    source_artifact_id: input.artifactId ?? artifactId,
    recipient: 'primary',
    employer_id: 'restaurant-1',
    reported_value_sha256: reported,
    observed_value_sha256: observed,
    source_document_sha256: input.sourceDocumentDigest ?? sourceDigest,
    source_page: 2,
    review_outcome: outcome,
    reviewer_role: 'tax-reviewer',
    reviewed_by: input.reviewer ?? reviewerId,
  };
}

function load(input: {
  readonly year?: number;
  readonly row?: ReturnType<typeof fact> | null;
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly artifactLoadStatus?: 'loaded' | 'unavailable';
  readonly reviews?: readonly Record<string, unknown>[];
} = {}) {
  const year = input.year ?? 2025;
  const row = input.row === undefined ? fact({ year }) : input.row;
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase2_form4137_qualified_tip_independent_reviews: input.reviews ?? (row ? [review({ year })] : []),
  });
  return {
    queries,
    promise: loadPersistedPhase2Form4137QualifiedTipReviewSummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: year,
      ownerUserId: ownerId,
      recipientFacts: row ? [row] as never : [],
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? [artifact({ year })],
      },
    }),
  };
}

describe('persisted Form 4137 qualified-tip independent source-review summary', () => {
  it('counts only current employer matches bound to the source checksum and saved row', async () => {
    const { promise, queries } = load();
    const snapshot = await promise;
    expect(snapshot.summary).toMatchObject({
      loadStatus: 'loaded', requiredEmployerCount: 1, currentComparisonCount: 1,
      currentMatchCount: 1, currentConflictCount: 0, currentUnreconciledCount: 0,
      staleComparisonCount: 0, completeCurrentMatchSet: true, calculationPermitted: false, verifiedFactCount: 0,
    });
    expect(snapshot.currentMatchingEmployerKeys).toEqual([`${factId}:primary:restaurant-1`]);
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2025 });
    expect(queries[0]?.columns).not.toContain('qualifiedUnreportedTipsCents');
    expect(JSON.stringify(snapshot)).not.toContain(sourceDigest);
  });

  it('detects changed saved amounts, changed document bytes, wrong reviewers, and missing sources', async () => {
    const changedFact = await load({ row: fact({ amountCents: 15_000 }) }).promise;
    expect(changedFact.summary).toMatchObject({ currentComparisonCount: 0, staleComparisonCount: 1, completeCurrentMatchSet: false });

    const changedBytes = await load({ artifacts: [artifact({ linkDigest: changedDigest, documentDigest: changedDigest })] }).promise;
    expect(changedBytes.summary).toMatchObject({ staleComparisonCount: 1, completeCurrentMatchSet: false });

    const selfReview = await load({ reviews: [review({ reviewer: ownerId })] }).promise;
    expect(selfReview.summary).toMatchObject({ currentMatchCount: 0, staleComparisonCount: 1, completeCurrentMatchSet: false });

    const noSource = await load({ artifacts: [] }).promise;
    expect(noSource.summary).toMatchObject({ requiredEmployerCount: 1, currentMatchCount: 0, completeCurrentMatchSet: false });
  });

  it('retains the latest conflict and unable-to-reconcile finding without falling back to an earlier match', async () => {
    const conflict = await load({ reviews: [review(), review({ sequence: 2, outcome: 'reviewer_conflicts_with_source', observedAmount: 99_999 })] }).promise;
    expect(conflict.summary).toMatchObject({ currentComparisonCount: 1, currentMatchCount: 0, currentConflictCount: 1, completeCurrentMatchSet: false });

    const unable = await load({ reviews: [review({ outcome: 'reviewer_unable_to_reconcile' })] }).promise;
    expect(unable.summary).toMatchObject({ currentComparisonCount: 1, currentUnreconciledCount: 1, completeCurrentMatchSet: false });
  });

  it('requires an explicit source comparison for zero and isolates 2026 draft evidence', async () => {
    const missingZero = await load({ row: fact({ amountCents: 0 }), artifacts: [], reviews: [] }).promise;
    expect(missingZero.summary).toMatchObject({ requiredEmployerCount: 1, currentMatchCount: 0, completeCurrentMatchSet: false, calculationPermitted: false });

    const reviewedZero = await load({
      row: fact({ amountCents: 0 }),
      reviews: [review({ reportedAmount: 0, observedAmount: 0 })],
    }).promise;
    expect(reviewedZero.summary).toMatchObject({
      requiredEmployerCount: 1, currentComparisonCount: 1, currentMatchCount: 1,
      completeCurrentMatchSet: true, calculationPermitted: false,
    });

    const draft = await load({ year: 2026 }).promise;
    expect(draft.summary).toMatchObject({ requiredEmployerCount: 1, currentMatchCount: 1, completeCurrentMatchSet: true, calculationPermitted: false });

    const unsupported = await load({ year: 2024 }).promise;
    expect(unsupported.summary).toMatchObject({ requiredEmployerCount: 0, completeCurrentMatchSet: true, calculationPermitted: false });
  });

  it('creates year-, recipient-, employer-, row-, and amount-specific digests without exposing cents', () => {
    const digest = phase2Form4137QualifiedTipReportedValueDigest({
      taxProfileId: profileId,
      taxYear: 2025,
      recipientFactId: factId,
      recipient: 'primary',
      employerId: 'restaurant-1',
      valueCents: 12_345,
    });
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).not.toContain('12345');
    const zeroDigest = phase2Form4137QualifiedTipReportedValueDigest({
      taxProfileId: profileId,
      taxYear: 2025,
      recipientFactId: factId,
      recipient: 'primary',
      employerId: 'restaurant-1',
      valueCents: 0,
    });
    expect(zeroDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(zeroDigest).not.toBe(digest);
    expect(phase2Form4137QualifiedTipReportedValueDigest({
      taxProfileId: profileId, taxYear: 2024, recipientFactId: factId, recipient: 'primary', employerId: 'restaurant-1', valueCents: 1,
    })).toBeNull();
  });
});
