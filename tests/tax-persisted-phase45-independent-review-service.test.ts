import { beforeEach, describe, expect, it, vi } from 'vitest';
import { phase45ReportedValueDigest, phase45SourceKind } from '@/engines/tax/accuracy/phase45-independent-review-contract';
import type { Phase45SourceTable } from '@/engines/tax/accuracy/phase45-independent-review-contract';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase45IndependentReviewSummary } from '@/services/tax-engine/persisted-phase45-independent-review-service';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerUserId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const recordId = '00000000-0000-4000-8000-000000000201';
const artifactId = '00000000-0000-4000-8000-000000000301';
const sourceDigest = 'a'.repeat(64);

function iraRecord(input: { readonly id?: string; readonly contribution?: number } = {}) {
  return {
    id: input.id ?? recordId,
    tax_profile_id: profileId,
    tax_year: 2025,
    recipient: 'primary',
    contribution_amount_cents: input.contribution ?? 650_000,
    is_covered_by_employer_plan: false,
    spouse_is_covered_by_employer_plan: false,
    is_spousal_ira: false,
    is_recharacterized: false,
    nondeductible_basis_cents: 0,
  };
}

function artifact(input: {
  readonly id?: string;
  readonly table?: string;
  readonly recordId?: string;
  readonly profileId?: string;
  readonly year?: number;
  readonly createdBy?: string;
  readonly documentOwner?: string;
  readonly linkDigest?: string;
  readonly documentDigest?: string;
  readonly kind?: string;
} = {}) {
  const table = input.table ?? 'tax_ira_contributions';
  return {
    id: input.id ?? artifactId,
    tax_profile_id: input.profileId ?? profileId,
    tax_year: input.year ?? 2025,
    source_record_table: table,
    source_record_id: input.recordId ?? recordId,
    source_kind: input.kind ?? phase45SourceKind(table) ?? 'adjustment',
    evidence_status: 'uploaded_needs_review',
    created_by: input.createdBy ?? ownerUserId,
    sha256_at_link: input.linkDigest ?? sourceDigest,
    document_owner_user_id: input.documentOwner ?? ownerUserId,
    document_checksum_sha256: input.documentDigest ?? sourceDigest,
  };
}

function review(input: {
  readonly id?: string;
  readonly sequence?: number;
  readonly field?: string;
  readonly value?: unknown;
  readonly observedDigest?: string | null;
  readonly outcome?: string;
  readonly recordId?: string;
  readonly artifactId?: string;
  readonly profileId?: string;
  readonly year?: number;
  readonly reviewer?: string;
  readonly role?: string;
  readonly sourceDocumentDigest?: string;
  readonly table?: Phase45SourceTable;
} = {}) {
  const table = input.table ?? 'tax_ira_contributions';
  const field = input.field ?? 'contribution_amount_cents';
  const record = input.recordId ?? recordId;
  const value = input.value ?? (field === 'recipient' ? (table === 'tax_businesses' ? 'spouse' : 'primary') : 650_000);
  const reportedDigest = phase45ReportedValueDigest({
    taxProfileId: input.profileId ?? profileId,
    taxYear: input.year ?? 2025,
    sourceRecordTable: table,
    sourceRecordId: record,
    sourceField: field,
    value,
  });
  const outcome = input.outcome ?? 'reviewer_matches_source';
  return {
    id: input.id ?? '00000000-0000-4000-8000-000000000401',
    review_sequence: input.sequence ?? 1,
    tax_profile_id: input.profileId ?? profileId,
    tax_year: input.year ?? 2025,
    source_record_table: table,
    source_record_id: record,
    source_artifact_id: input.artifactId ?? artifactId,
    source_field: field,
    reported_value_sha256: reportedDigest,
    observed_value_sha256: input.observedDigest === undefined
      ? (outcome === 'reviewer_unable_to_reconcile' ? null : reportedDigest)
      : input.observedDigest,
    source_document_sha256: input.sourceDocumentDigest ?? sourceDigest,
    review_outcome: outcome,
    reviewer_role: input.role ?? 'tax-reviewer',
    reviewed_by: input.reviewer ?? reviewerId,
  };
}

function loadInput(input: {
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly artifactLoadStatus?: 'loaded' | 'unavailable';
  readonly records?: readonly Record<string, unknown>[];
  readonly recordsByTable?: Partial<Record<Phase45SourceTable, readonly Record<string, unknown>[]>>;
  readonly businesses?: readonly Record<string, unknown>[];
  readonly rows?: readonly Record<string, unknown>[];
} = {}) {
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase45_independent_reviews: input.rows ?? [],
  });
  return {
    queries,
    promise: loadPersistedPhase45IndependentReviewSummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: 2025,
      ownerUserId,
      businesses: input.businesses ?? [],
      recordsByTable: input.recordsByTable ?? { tax_ira_contributions: input.records ?? [iraRecord()] },
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? [artifact()],
      },
    }),
  };
}

describe('persisted Phase 3/4/5 independent source review summary', () => {
  beforeEach(() => vi.clearAllMocks());

  it('counts latest field comparisons and returns only evidence counts and blockers', async () => {
    const { promise, queries } = loadInput({
      rows: [
        review({ id: 'review-2', sequence: 2, outcome: 'reviewer_conflicts_with_source', observedDigest: 'b'.repeat(64) }),
        review({ id: 'review-1', sequence: 1 }),
        review({ id: 'review-3', sequence: 3, field: 'recipient', outcome: 'reviewer_unable_to_reconcile' }),
      ],
    });
    const { summary } = await promise;

    expect(summary).toMatchObject({
      loadStatus: 'loaded',
      linkedSourceCount: 1,
      currentComparisonCount: 2,
      currentMatchCount: 0,
      currentConflictCount: 1,
      currentUnreconciledCount: 1,
      staleComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('1 current Phase 3/4/5 comparison(s) report a conflict with the linked source.');
    expect(summary.blockers).toContain('1 current Phase 3/4/5 comparison(s) could not be reconciled to the linked source.');
    expect(JSON.stringify(summary)).not.toContain(sourceDigest);
    expect(JSON.stringify(summary)).not.toContain('650000');
    expect(queries).toHaveLength(1);
    expect(queries[0]?.table).toBe('tax_phase45_independent_reviews');
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2025 });
  });

  it('marks an edited persisted fact or changed document checksum stale', async () => {
    const factStale = await loadInput({
      records: [iraRecord({ contribution: 650_001 })],
      rows: [review()],
    }).promise;
    expect(factStale.summary).toMatchObject({ currentComparisonCount: 0, staleComparisonCount: 1, verifiedFactCount: 0 });

    const documentStale = await loadInput({
      rows: [review({ sourceDocumentDigest: 'c'.repeat(64) })],
    }).promise;
    expect(documentStale.summary).toMatchObject({ currentComparisonCount: 0, staleComparisonCount: 1, verifiedFactCount: 0 });
  });

  it('rejects owner self-review, wrong reviewer roles, and invalid source links', async () => {
    const invalidReview = await loadInput({
      rows: [review({ reviewer: ownerUserId }), review({ id: 'review-2', sequence: 2, role: 'support-admin' })],
    }).promise;
    expect(invalidReview.summary.currentComparisonCount).toBe(0);
    expect(invalidReview.summary.blockers).toContain('Phase 3/4/5 independent comparison 1 has an invalid owner, year, field, reviewer, source link, digest, or outcome.');

    const invalidLink = await loadInput({ artifacts: [artifact({ documentDigest: 'c'.repeat(64) })], rows: [review()] }).promise;
    expect(invalidLink.summary.linkedSourceCount).toBe(0);
    expect(invalidLink.summary.blockers).toContain('One or more Phase 3/4/5 source links did not match the owner, year, exact persisted row, source category, or immutable document checksum.');
  });

  it('does not count business-linked adjustments unless their business belongs to the same owner and year', async () => {
    const result = await loadInput({
      recordsByTable: {
        tax_ira_contributions: [iraRecord()],
        tax_self_employed_insurance: [{
          id: '00000000-0000-4000-8000-000000000211',
          tax_profile_id: profileId,
          tax_year: 2025,
          business_id: '00000000-0000-4000-8000-000000000212',
          annual_premium_paid_cents: 25_000,
          eligible_months_count: 12,
          taxpayer_or_spouse_eligible_for_employer_plan: false,
          policy_type: 'medical',
        }],
      },
    }).promise;
    expect(result.summary.blockers).toContain('tax_self_employed_insurance row 1 has a missing or owner/year-mismatched business link.');
    expect(result.summary.calculationPermitted).toBe(false);
    expect(result.summary.verifiedFactCount).toBe(0);
  });

  it('counts a current tax-reviewer comparison for an explicit Phase 3 business recipient claim', async () => {
    const business = {
      id: recordId,
      tax_profile_id: profileId,
      tax_year: 2025,
      recipient: 'spouse',
    };
    const { promise } = loadInput({
      recordsByTable: { tax_businesses: [business] },
      artifacts: [artifact({ table: 'tax_businesses', kind: 'schedule_c' })],
      rows: [review({ table: 'tax_businesses', field: 'recipient', value: 'spouse' })],
    });
    const { summary } = await promise;

    expect(summary).toMatchObject({
      loadStatus: 'loaded',
      linkedSourceCount: 1,
      currentComparisonCount: 1,
      currentMatchCount: 1,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      staleComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('A matching source comparison does not establish legal ownership or tax attribution, eligibility, source completeness, worksheet limits, return lines, or calculation readiness.');
    expect(JSON.stringify(summary)).not.toContain('spouse');
  });

  it('does not offer legacy business rows with missing or invalid recipients as comparable facts', async () => {
    const { summary } = await loadInput({
      recordsByTable: {
        tax_businesses: [{ id: recordId, tax_profile_id: profileId, tax_year: 2025, recipient: null }],
      },
      artifacts: [artifact({ table: 'tax_businesses', kind: 'schedule_c' })],
    }).promise;

    expect(summary.calculationPermitted).toBe(false);
    expect(summary.currentComparisonCount).toBe(0);
    expect(summary.blockers).toContain('tax_businesses row 1 has no valid primary/spouse recipient claim for independent comparison.');
  });

  it('fails closed if source artifacts or comparison history cannot load', async () => {
    const noSources = await loadInput({ artifacts: [] }).promise;
    expect(noSources.summary).toMatchObject({ loadStatus: 'loaded', linkedSourceCount: 0, currentComparisonCount: 0, verifiedFactCount: 0 });

    const unavailable = await loadInput({ artifactLoadStatus: 'unavailable' }).promise;
    expect(unavailable.summary).toMatchObject({ loadStatus: 'unavailable', linkedSourceCount: null, currentComparisonCount: null, calculationPermitted: false, verifiedFactCount: 0 });
  });
});
