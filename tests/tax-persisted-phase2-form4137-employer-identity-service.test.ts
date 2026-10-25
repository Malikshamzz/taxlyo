import { describe, expect, it, vi } from 'vitest';
import { phase2Form4137EmployerIdentityEinDigest } from '@/engines/tax/accuracy/phase2-form4137-employer-identity-contract';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase2Form4137EmployerIdentitySummary } from '@/services/tax-engine/persisted-phase2-form4137-employer-identity-service';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const factId = '00000000-0000-4000-8000-000000000201';
const w2Id = '00000000-0000-4000-8000-000000000202';
const formArtifactId = '00000000-0000-4000-8000-000000000301';
const w2ArtifactId = '00000000-0000-4000-8000-000000000302';
const formDigest = 'a'.repeat(64);
const w2Digest = 'b'.repeat(64);
const ein = '123456789';

function fact(input: { readonly ein?: string | null; readonly employerId?: string; readonly year?: number } = {}) {
  return {
    id: factId,
    tax_profile_id: profileId,
    tax_year: input.year ?? 2025,
    recipient: 'primary' as const,
    rrta_compensation_cents: 0,
    data_source: 'user_entered' as const,
    employers: [{
      employerId: input.employerId ?? 'employer-1',
      tipsReceivedByMonthCents: Array(12).fill(0),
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
    }],
  };
}

function w2(input: { readonly ein?: string | null; readonly employerId?: string; readonly id?: string } = {}) {
  return {
    id: input.id ?? w2Id,
    tax_profile_id: profileId,
    employer_id: input.employerId ?? 'employer-1',
    employer_ein: input.ein === undefined ? ein : input.ein,
    recipient: 'primary' as const,
  };
}

function artifact(input: { readonly id: string; readonly table: string; readonly recordId: string; readonly kind: string; readonly digest: string }) {
  return {
    id: input.id,
    tax_profile_id: profileId,
    tax_year: 2025,
    source_record_table: input.table,
    source_record_id: input.recordId,
    source_kind: input.kind,
    evidence_status: 'uploaded_needs_review',
    created_by: ownerId,
    sha256_at_link: input.digest,
    document_owner_user_id: ownerId,
    document_checksum_sha256: input.digest,
  };
}

function sourceArtifacts() {
  return [
    artifact({ id: formArtifactId, table: 'tax_form_4137_recipient_facts', recordId: factId, kind: 'form_4137_employer_identity', digest: formDigest }),
    artifact({ id: w2ArtifactId, table: 'tax_w2_records', recordId: w2Id, kind: 'w2', digest: w2Digest }),
  ];
}

function review(input: {
  readonly sequence?: number;
  readonly outcome?: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
  readonly reportedEin?: string;
  readonly observedW2Ein?: string | null;
  readonly observedFormEin?: string | null;
  readonly formSourceDigest?: string;
  readonly w2SourceDigest?: string;
  readonly formSourceId?: string;
  readonly w2SourceId?: string;
  readonly reviewer?: string;
} = {}) {
  const outcome = input.outcome ?? 'reviewer_matches_source';
  const digest = (value: string | null) => value === null ? null : phase2Form4137EmployerIdentityEinDigest({
    taxProfileId: profileId,
    taxYear: 2025,
    recipientFactId: factId,
    recipient: 'primary',
    employerId: 'employer-1',
    w2RecordId: w2Id,
    ein: value,
  });
  const reported = digest(input.reportedEin ?? ein);
  return {
    id: `review-${input.sequence ?? 1}`,
    review_sequence: input.sequence ?? 1,
    tax_profile_id: profileId,
    tax_year: 2025,
    recipient_fact_id: factId,
    w2_record_id: w2Id,
    form4137_source_artifact_id: input.formSourceId ?? formArtifactId,
    w2_source_artifact_id: input.w2SourceId ?? w2ArtifactId,
    recipient: 'primary',
    employer_id: 'employer-1',
    reported_w2_ein_sha256: reported,
    observed_w2_ein_sha256: outcome === 'reviewer_unable_to_reconcile' ? null : digest(input.observedW2Ein === undefined ? ein : input.observedW2Ein),
    observed_form4137_ein_sha256: outcome === 'reviewer_unable_to_reconcile' ? null : digest(input.observedFormEin === undefined ? ein : input.observedFormEin),
    form4137_source_document_sha256: input.formSourceDigest ?? formDigest,
    w2_source_document_sha256: input.w2SourceDigest ?? w2Digest,
    form4137_source_page: 1,
    w2_source_page: 1,
    review_outcome: outcome,
    reviewer_role: 'tax-reviewer',
    reviewed_by: input.reviewer ?? reviewerId,
  };
}

function load(input: {
  readonly year?: number;
  readonly factRow?: ReturnType<typeof fact> | null;
  readonly w2Rows?: readonly ReturnType<typeof w2>[];
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly artifactLoadStatus?: 'loaded' | 'unavailable';
  readonly reviews?: readonly Record<string, unknown>[];
} = {}) {
  const year = input.year ?? 2025;
  const factRow = input.factRow === undefined ? fact({ year }) : input.factRow;
  const rows = input.w2Rows ?? (factRow ? [w2()] : []);
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase2_form4137_employer_identity_reviews: input.reviews ?? (factRow ? [review()] : []),
  });
  return {
    queries,
    promise: loadPersistedPhase2Form4137EmployerIdentitySummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: year,
      ownerUserId: ownerId,
      w2Rows: rows as never,
      recipientFacts: factRow ? [factRow] as never : [],
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? sourceArtifacts(),
      },
    }),
  };
}

describe('persisted Form 4137/W-2 employer identity summary', () => {
  it.each([2024, 2025, 2026])('accepts only a current paired-source comparison for tax year %s', async (year) => {
    const artifacts = sourceArtifacts().map((row) => ({ ...row, tax_year: year }));
    const reviews = [review()];
    if (year !== 2025) {
      const expected = phase2Form4137EmployerIdentityEinDigest({
        taxProfileId: profileId, taxYear: year, recipientFactId: factId, recipient: 'primary',
        employerId: 'employer-1', w2RecordId: w2Id, ein,
      });
      reviews[0] = { ...reviews[0], tax_year: year, reported_w2_ein_sha256: expected,
        observed_w2_ein_sha256: expected, observed_form4137_ein_sha256: expected } as typeof reviews[number];
    }
    const snapshot = await load({ year, artifacts, reviews }).promise;
    expect(snapshot).toMatchObject({
      loadStatus: 'loaded', requiredEmployerRowCount: 1, currentComparisonCount: 1,
      currentMatchCount: 1, currentConflictCount: 0, currentUnreconciledCount: 0,
      staleComparisonCount: 0, completeCurrentMatchSet: true, calculationPermitted: false, verifiedFactCount: 0,
    });
    expect(JSON.stringify(snapshot)).not.toContain(ein);
    expect(JSON.stringify(snapshot)).not.toContain(formDigest);
  });

  it('fails closed for missing/stale documents, missing reviews, changed W-2 EINs, and self-review', async () => {
    expect((await load({ artifacts: [] }).promise).completeCurrentMatchSet).toBe(false);
    expect((await load({ reviews: [] }).promise).blockers.join(' ')).toContain('No independent W-2/Form 4137 EIN comparison');
    expect((await load({ w2Rows: [w2({ ein: '987654321' })] }).promise).staleComparisonCount).toBe(1);
    expect((await load({ reviews: [review({ reviewer: ownerId })] }).promise).staleComparisonCount).toBe(1);
    const changed = sourceArtifacts().map((row) => row.id === formArtifactId
      ? { ...row, document_checksum_sha256: 'c'.repeat(64) }
      : row);
    expect((await load({ artifacts: changed }).promise).completeCurrentMatchSet).toBe(false);
  });

  it('preserves current conflicts and unreconciled outcomes without falling back to an earlier match', async () => {
    const conflict = await load({ reviews: [review(), review({ sequence: 2, outcome: 'reviewer_conflicts_with_source', observedFormEin: '987654321' })] }).promise;
    expect(conflict).toMatchObject({ currentComparisonCount: 1, currentMatchCount: 0, currentConflictCount: 1, completeCurrentMatchSet: false });
    const unable = await load({ reviews: [review({ outcome: 'reviewer_unable_to_reconcile' })] }).promise;
    expect(unable).toMatchObject({ currentComparisonCount: 1, currentUnreconciledCount: 1, completeCurrentMatchSet: false });
  });

  it('blocks one EIN assigned to separate employer keys instead of counting duplicate employer rows', async () => {
    const duplicateFacts = {
      ...fact(),
      employers: [fact().employers[0], { ...fact().employers[0], employerId: 'employer-alias' }],
    };
    const duplicateW2Rows = [w2(), w2({ id: '00000000-0000-4000-8000-000000000203', employerId: 'employer-alias' })];
    const snapshot = await load({ factRow: duplicateFacts, w2Rows: duplicateW2Rows, reviews: [review()] }).promise;
    expect(snapshot.completeCurrentMatchSet).toBe(false);
    expect(snapshot.blockers.join(' ')).toContain('More than one saved W-2 employer key');
  });
});
