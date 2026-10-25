import { describe, expect, it, vi } from 'vitest';
import {
  PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS,
  phase2Schedule1AMagiReportedValueDigest,
} from '@/engines/tax/accuracy/phase2-schedule1a-magi-independent-review-contract';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase2Schedule1AMagiIndependentReviewSummary } from '@/services/tax-engine/persisted-phase2-schedule1a-magi-independent-review-service';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerUserId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const recordId = '00000000-0000-4000-8000-000000000201';
const artifactId = '00000000-0000-4000-8000-000000000301';
const sourceDigest = 'a'.repeat(64);
const otherDigest = 'b'.repeat(64);

type Field = (typeof PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS)[number]['field'];

function factRow(input: {
  readonly year?: number;
  readonly id?: string;
  readonly puertoRico?: number | null;
  readonly form2555Line45?: number | null;
  readonly form2555Line50?: number | null;
  readonly form4563Line15?: number | null;
} = {}) {
  return {
    id: input.id ?? recordId,
    tax_profile_id: profileId,
    tax_year: input.year ?? 2025,
    puerto_rico_excluded_income_cents: input.puertoRico === undefined ? 0 : input.puertoRico,
    form2555_line45_cents: input.form2555Line45 === undefined ? 0 : input.form2555Line45,
    form2555_line50_cents: input.form2555Line50 === undefined ? 0 : input.form2555Line50,
    form4563_line15_cents: input.form4563Line15 === undefined ? 0 : input.form4563Line15,
  };
}

function sourceArtifact(input: {
  readonly id?: string;
  readonly year?: number;
  readonly recordId?: string;
  readonly table?: string;
  readonly linkDigest?: string;
  readonly documentDigest?: string;
  readonly owner?: string;
} = {}) {
  const year = input.year ?? 2025;
  return {
    id: input.id ?? artifactId,
    tax_profile_id: profileId,
    tax_year: year,
    source_record_table: input.table ?? (year === 2025 ? 'tax_phase2_schedule1a_magi_facts' : 'tax_phase2_schedule1a_2026_magi_facts'),
    source_record_id: input.recordId ?? recordId,
    source_kind: 'schedule1a_magi',
    evidence_status: 'uploaded_needs_review',
    created_by: input.owner ?? ownerUserId,
    sha256_at_link: input.linkDigest ?? sourceDigest,
    document_owner_user_id: input.owner ?? ownerUserId,
    document_checksum_sha256: input.documentDigest ?? sourceDigest,
  };
}

function review(input: {
  readonly id?: string;
  readonly sequence?: number;
  readonly year?: number;
  readonly table?: string;
  readonly recordId?: string;
  readonly artifactId?: string;
  readonly field: Field;
  readonly reportedCents?: number | null;
  readonly observedCents?: number | null;
  readonly outcome?: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
  readonly sourceDocumentDigest?: string;
  readonly reviewer?: string;
}): Record<string, unknown> {
  const year = input.year ?? 2025;
  const rowId = input.recordId ?? recordId;
  const reportedCents = input.reportedCents ?? 0;
  const reportedDigest = phase2Schedule1AMagiReportedValueDigest({
    taxProfileId: profileId,
    taxYear: year,
    sourceRecordId: rowId,
    sourceField: input.field,
    valueCents: reportedCents,
  });
  const outcome = input.outcome ?? 'reviewer_matches_source';
  const observedCents = input.observedCents ?? reportedCents;
  const observedDigest = outcome === 'reviewer_unable_to_reconcile'
    ? null
    : phase2Schedule1AMagiReportedValueDigest({
      taxProfileId: profileId,
      taxYear: year,
      sourceRecordId: rowId,
      sourceField: input.field,
      valueCents: observedCents,
    });
  return {
    id: input.id ?? `review-${input.field}-${input.sequence ?? 1}`,
    review_sequence: input.sequence ?? 1,
    tax_profile_id: profileId,
    tax_year: year,
    source_record_table: input.table ?? (year === 2025 ? 'tax_phase2_schedule1a_magi_facts' : 'tax_phase2_schedule1a_2026_magi_facts'),
    source_record_id: rowId,
    source_artifact_id: input.artifactId ?? artifactId,
    source_field: input.field,
    reported_value_sha256: reportedDigest,
    observed_value_sha256: observedDigest,
    source_document_sha256: input.sourceDocumentDigest ?? sourceDigest,
    source_page: 2,
    review_outcome: outcome,
    reviewer_role: 'tax-reviewer',
    reviewed_by: input.reviewer ?? reviewerId,
  };
}

function matchingReviews(input: { readonly year?: number; readonly row?: ReturnType<typeof factRow> } = {}) {
  const year = input.year ?? 2025;
  const row = input.row ?? factRow({ year });
  return PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS.map((field, index) => review({
    year,
    sequence: index + 1,
    field: field.field,
    reportedCents: row[field.field],
  }));
}

function load(input: {
  readonly year?: number;
  readonly row?: ReturnType<typeof factRow> | null;
  readonly rowLoadStatus?: 'loaded' | 'unavailable';
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly artifactLoadStatus?: 'loaded' | 'unavailable';
  readonly reviews?: readonly Record<string, unknown>[];
} = {}) {
  const year = input.year ?? 2025;
  const row = input.row === undefined ? factRow({ year }) : input.row;
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase2_schedule1a_magi_independent_reviews: input.reviews ?? (row ? matchingReviews({ year, row }) : []),
  });
  return {
    queries,
    promise: loadPersistedPhase2Schedule1AMagiIndependentReviewSummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: year,
      ownerUserId,
      row,
      rowLoadStatus: input.rowLoadStatus ?? 'loaded',
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? [sourceArtifact({ year })],
      },
    }),
  };
}

describe('persisted Phase 2 Schedule 1-A MAGI independent source-review summary', () => {
  it('counts only current matches bound to the year-specific facts row and checksum-linked document', async () => {
    const { promise, queries } = load();
    const snapshot = await promise;

    expect(snapshot.summary).toMatchObject({
      loadStatus: 'loaded',
      requiredFieldCount: 4,
      currentComparisonCount: 4,
      currentMatchCount: 4,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      staleComparisonCount: 0,
      currentLinkedSourceCount: 1,
      completeCurrentMatchSet: true,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(snapshot.currentMatchingFields).toHaveLength(4);
    expect(snapshot.linkedSourceArtifactIds).toEqual([artifactId]);
    expect(queries.map((query) => query.table)).toEqual(['tax_phase2_schedule1a_magi_independent_reviews']);
    expect(queries[0]?.columns).not.toContain('puerto_rico_excluded_income_cents');
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2025 });
    expect(JSON.stringify(snapshot.summary)).not.toContain(sourceDigest);
  });

  it('supports 2026 reviews only against the isolated 2026 MAGI facts table', async () => {
    const snapshot = await load({ year: 2026 }).promise;
    expect(snapshot.summary).toMatchObject({ completeCurrentMatchSet: true, currentMatchCount: 4, currentLinkedSourceCount: 1 });
    expect(snapshot.summary.blockers).toEqual([]);

    const wrongYearTable = await load({
      year: 2026,
      artifacts: [sourceArtifact({ year: 2026, table: 'tax_phase2_schedule1a_magi_facts' })],
    }).promise;
    expect(wrongYearTable.summary).toMatchObject({ completeCurrentMatchSet: false, currentLinkedSourceCount: 0 });
  });

  it('keeps the latest conflict and unreconciled outcome instead of falling back to an earlier match', async () => {
    const rows = matchingReviews();
    rows.push(review({
      field: 'puerto_rico_excluded_income_cents',
      sequence: 5,
      outcome: 'reviewer_conflicts_with_source',
      observedCents: 100,
    }));
    rows.push(review({
      field: 'form2555_line45_cents',
      sequence: 6,
      outcome: 'reviewer_unable_to_reconcile',
    }));
    const summary = (await load({ reviews: rows }).promise).summary;
    expect(summary).toMatchObject({
      currentComparisonCount: 4,
      currentMatchCount: 2,
      currentConflictCount: 1,
      currentUnreconciledCount: 1,
      completeCurrentMatchSet: false,
    });
    expect(summary.blockers.join(' ')).toContain('conflicts with the reported value');
    expect(summary.blockers.join(' ')).toContain('could not be reconciled');
  });

  it('marks a changed fact digest or document checksum stale and fails closed', async () => {
    const changedFact = await load({
      row: factRow({ puertoRico: 100 }),
      reviews: matchingReviews({ row: factRow() }),
    }).promise;
    expect(changedFact.summary).toMatchObject({ currentComparisonCount: 3, staleComparisonCount: 1, completeCurrentMatchSet: false });
    expect(changedFact.summary.blockers.join(' ')).toContain('stale against the current MAGI value or source document');

    const changedDocument = await load({
      artifacts: [sourceArtifact({ linkDigest: otherDigest, documentDigest: otherDigest })],
    }).promise;
    expect(changedDocument.summary).toMatchObject({ staleComparisonCount: 4, completeCurrentMatchSet: false });
  });

  it('does not treat unresolved fields, wrong reviewers, malformed outcomes, or missing sources as matches', async () => {
    const unresolved = await load({ row: factRow({ form4563Line15: null }) }).promise;
    expect(unresolved.summary).toMatchObject({ currentMatchCount: 3, completeCurrentMatchSet: false });
    expect(unresolved.summary.blockers.join(' ')).toContain('is unresolved');

    const wrongReviewerRows = matchingReviews().map((row, index) => index === 0 ? { ...row, reviewed_by: ownerUserId } : row);
    const wrongReviewer = await load({ reviews: wrongReviewerRows }).promise;
    expect(wrongReviewer.summary).toMatchObject({ currentMatchCount: 3, staleComparisonCount: 1, completeCurrentMatchSet: false });

    const noSource = await load({ artifacts: [] }).promise;
    expect(noSource.summary).toMatchObject({ currentLinkedSourceCount: 0, completeCurrentMatchSet: false });
  });

  it('rejects ambiguous multiple source artifacts and fails closed when the ledger cannot load', async () => {
    const duplicateSources = await load({
      artifacts: [sourceArtifact(), sourceArtifact({ id: '00000000-0000-4000-8000-000000000302' })],
    }).promise;
    expect(duplicateSources.summary).toMatchObject({ currentLinkedSourceCount: 2, currentComparisonCount: 0, completeCurrentMatchSet: false });
    expect(duplicateSources.summary.blockers.join(' ')).toContain('Multiple Schedule 1-A MAGI source documents');

    const unavailable = await load({ artifactLoadStatus: 'unavailable' }).promise;
    expect(unavailable.summary).toMatchObject({ loadStatus: 'unavailable', calculationPermitted: false, verifiedFactCount: 0 });
  });

  it('has no 2024 MAGI review path and hashes exact year, row, field, and whole-dollar value', async () => {
    const unsupported = await load({ year: 2024 }).promise;
    expect(unsupported.summary.loadStatus).toBe('unavailable');
    expect(unsupported.summary.completeCurrentMatchSet).toBe(false);
    const digest = phase2Schedule1AMagiReportedValueDigest({
      taxProfileId: profileId,
      taxYear: 2025,
      sourceRecordId: recordId,
      sourceField: 'puerto_rico_excluded_income_cents',
      valueCents: 100,
    });
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(phase2Schedule1AMagiReportedValueDigest({
      taxProfileId: profileId,
      taxYear: 2025,
      sourceRecordId: recordId,
      sourceField: 'puerto_rico_excluded_income_cents',
      valueCents: 101,
    })).toBeNull();
    expect(phase2Schedule1AMagiReportedValueDigest({
      taxProfileId: profileId,
      taxYear: 2024,
      sourceRecordId: recordId,
      sourceField: 'puerto_rico_excluded_income_cents',
      valueCents: 0,
    })).toBeNull();
  });
});
