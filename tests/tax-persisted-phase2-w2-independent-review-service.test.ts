import { beforeEach, describe, expect, it, vi } from 'vitest';
import { phase2W2ReportedValueDigest } from '@/engines/tax/accuracy/phase2-w2-independent-review-contract';
import { PHASE2_W2_INDEPENDENT_REVIEW_FIELDS } from '@/engines/tax/accuracy/phase2-w2-review-fields';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase2W2IndependentReviewSummary } from '@/services/tax-engine/persisted-phase2-w2-independent-review-service';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerUserId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const w2RecordId = '00000000-0000-4000-8000-000000000201';
const artifactId = '00000000-0000-4000-8000-000000000301';
const sourceDigest = 'a'.repeat(64);

function record(input: {
  readonly id?: string;
  readonly box1?: number | null;
  readonly box12Tp?: number | null;
  readonly box14bCodes?: readonly string[] | null;
  readonly employerName?: string | null;
  readonly employerEin?: string | null;
} = {}) {
  return {
    id: input.id ?? w2RecordId,
    tax_profile_id: profileId,
    employer_name: input.employerName === undefined ? 'Harbor House Hotel LLC' : input.employerName,
    employer_ein: input.employerEin === undefined ? '123456789' : input.employerEin,
    box1_federal_taxable_wages_cents: input.box1 === undefined ? 500_000 : input.box1,
    box2_federal_income_tax_withheld_cents: 30_000,
    box3_social_security_wages_cents: 500_000,
    box4_social_security_tax_withheld_cents: 31_000,
    box5_medicare_wages_cents: 500_000,
    box6_medicare_tax_withheld_cents: 7_250,
    box7_social_security_tips_cents: 0,
    box8_allocated_tips_cents: 0,
    box12_code_tp_tips_cents: input.box12Tp ?? null,
    box14b_tipped_occupation_codes: input.box14bCodes ?? null,
    box14_rrta_compensation_cents: 0,
    box14_additional_medicare_tax_withheld_cents: 0,
  };
}

function artifact(input: {
  readonly id?: string;
  readonly recordId?: string;
  readonly profileId?: string;
  readonly year?: number;
  readonly createdBy?: string;
  readonly documentOwner?: string;
  readonly linkDigest?: string;
  readonly documentDigest?: string;
  readonly sourceKind?: string;
} = {}) {
  return {
    id: input.id ?? artifactId,
    tax_profile_id: input.profileId ?? profileId,
    tax_year: input.year ?? 2025,
    source_record_table: 'tax_w2_records',
    source_record_id: input.recordId ?? w2RecordId,
    source_kind: input.sourceKind ?? 'w2',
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
  readonly reportedAmount?: number;
  readonly reportedCodes?: readonly string[] | null;
  readonly reportedText?: string | null;
  readonly observedDigest?: string | null;
  readonly outcome?: string;
  readonly recordId?: string;
  readonly artifactId?: string;
  readonly profileId?: string;
  readonly year?: number;
  readonly reviewer?: string;
  readonly role?: string;
  readonly sourceDocumentDigest?: string;
} = {}) {
  const field = input.field ?? 'box1_federal_taxable_wages_cents';
  const recordId = input.recordId ?? w2RecordId;
  const reportedAmount = input.reportedAmount ?? (field === 'box2_federal_income_tax_withheld_cents' ? 30_000 : 500_000);
  const reportedText = input.reportedText ?? (field === 'employer_ein' ? '123456789' : 'Harbor House Hotel LLC');
  const reviewField = PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.find((definition) => definition.field === field);
  const reportedDigest = reviewField?.valueType === 'occupation_codes'
    ? phase2W2ReportedValueDigest({
      w2RecordId: recordId,
      sourceField: field as 'box14b_tipped_occupation_codes',
      valueCodes: input.reportedCodes ?? [],
    })
    : reviewField?.valueType === 'text'
      ? phase2W2ReportedValueDigest({
        w2RecordId: recordId,
        sourceField: field as 'employer_name' | 'employer_ein',
        valueText: reportedText,
      })
      : phase2W2ReportedValueDigest({
      w2RecordId: recordId,
      sourceField: field as 'box1_federal_taxable_wages_cents',
      valueCents: reportedAmount,
    });
  const outcome = input.outcome ?? 'reviewer_matches_source';
  return {
    id: input.id ?? '00000000-0000-4000-8000-000000000401',
    review_sequence: input.sequence ?? 1,
    tax_profile_id: input.profileId ?? profileId,
    tax_year: input.year ?? 2025,
    w2_record_id: recordId,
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
  readonly rows?: readonly Record<string, unknown>[];
  readonly taxYear?: number;
} = {}) {
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase2_w2_independent_reviews: input.rows ?? [],
  });
  return {
    queries,
    promise: loadPersistedPhase2W2IndependentReviewSummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: input.taxYear ?? 2025,
      ownerUserId,
      w2Records: input.records ?? [record()],
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? [artifact()],
      },
    }),
  };
}

describe('persisted Phase 2 independent W-2 source-review summary', () => {
  beforeEach(() => vi.clearAllMocks());

  it('counts only the latest current comparison for each linked W-2 box', async () => {
    const { promise, queries } = loadInput({
      rows: [
        review({ id: 'review-2', sequence: 2, outcome: 'reviewer_conflicts_with_source', observedDigest: 'b'.repeat(64) }),
        review({ id: 'review-1', sequence: 1 }),
        review({
          id: 'review-3',
          sequence: 3,
          field: 'box2_federal_income_tax_withheld_cents',
          outcome: 'reviewer_unable_to_reconcile',
        }),
      ],
    });

    const { summary } = await promise;

    expect(summary).toMatchObject({
      loadStatus: 'loaded',
      linkedW2SourceCount: 1,
      currentComparisonCount: 2,
      currentMatchCount: 0,
      currentConflictCount: 1,
      currentUnreconciledCount: 1,
      staleComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('1 current Phase 2 W-2 comparison(s) report a conflict with the linked source.');
    expect(summary.blockers).toContain('1 current Phase 2 W-2 comparison(s) could not be reconciled to the linked source.');
    expect(summary.blockers).toContain('Selected Phase 2 W-2 source-field comparisons do not verify compensation classification, tax treatment, eligibility, source completeness, or complete payroll liability.');
    expect((await promise).currentMatchingReviews).toEqual([]);
    expect(JSON.stringify(summary)).not.toContain(sourceDigest);
    expect(queries.map((query) => query.table)).toEqual(['tax_phase2_w2_independent_reviews']);
    expect(queries[0]?.columns).not.toContain('box1_federal_taxable_wages_cents');
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2025 });
  });

  it('marks a latest review stale when the saved W-2 box changed and never falls back to an older review', async () => {
    const { promise } = loadInput({
      records: [record({ box1: 550_000 })],
      rows: [
        review({ id: 'review-1', sequence: 1 }),
        review({ id: 'review-2', sequence: 2 }),
      ],
    });

    const { summary } = await promise;

    expect(summary).toMatchObject({ currentComparisonCount: 0, staleComparisonCount: 1, verifiedFactCount: 0 });
    expect(summary.blockers).toContain('1 latest Phase 2 W-2 comparison(s) are stale and require a new review.');
  });

  it('reconciles 2026 box 14b code digests and rejects 2026-only fields in a prior-year ledger', async () => {
    const currentCodes = await loadInput({
      taxYear: 2026,
      artifacts: [artifact({ year: 2026 })],
      records: [record({ box14bCodes: ['000', '123'] })],
      rows: [review({
        field: 'box14b_tipped_occupation_codes',
        year: 2026,
        reportedCodes: ['123', '000'],
      })],
    }).promise;
    expect(currentCodes.summary).toMatchObject({ currentComparisonCount: 1, currentMatchCount: 1, verifiedFactCount: 0 });
    expect(currentCodes.summary.blockers).toContain('Selected Phase 2 W-2 source-field comparisons do not verify compensation classification, tax treatment, eligibility, source completeness, or complete payroll liability.');

    const wrongYear = await loadInput({
      rows: [review({ field: 'box12_code_tp_tips_cents', year: 2025 })],
    }).promise;
    expect(wrongYear.summary.currentComparisonCount).toBe(0);
    expect(wrongYear.summary.blockers).toContain('One or more Phase 2 W-2 comparisons have an invalid source field or review sequence.');
  });

  it('reconciles employer identity comparisons for Schedule 1-A and marks changed EIN stale', async () => {
    const current = await loadInput({
      taxYear: 2026,
      artifacts: [artifact({ year: 2026 })],
      records: [record()],
      rows: [
        review({ id: 'identity-name', sequence: 1, field: 'employer_name', year: 2026 }),
        review({ id: 'identity-ein', sequence: 2, field: 'employer_ein', year: 2026 }),
      ],
    }).promise;
    expect(current.summary).toMatchObject({ currentComparisonCount: 2, currentMatchCount: 2, staleComparisonCount: 0 });
    expect(current.summary.calculationPermitted).toBe(false);
    expect(current.currentMatchingReviews).toEqual(expect.arrayContaining([
      expect.objectContaining({ w2RecordId, sourceArtifactId: artifactId, sourceField: 'employer_name', reviewId: 'identity-name' }),
      expect.objectContaining({ w2RecordId, sourceArtifactId: artifactId, sourceField: 'employer_ein', reviewId: 'identity-ein' }),
    ]));

    const stale = await loadInput({
      taxYear: 2026,
      artifacts: [artifact({ year: 2026 })],
      records: [record({ employerEin: '999999999' })],
      rows: [review({ id: 'identity-ein-changed', sequence: 1, field: 'employer_ein', year: 2026 })],
    }).promise;
    expect(stale.summary).toMatchObject({ currentComparisonCount: 0, staleComparisonCount: 1 });
    expect(stale.currentMatchingReviews).toEqual([]);
    expect(stale.summary.blockers.join(' ')).toContain('latest Phase 2 W-2 comparisons are stale');
  });

  it('rejects self-review, wrong reviewer role, mismatched document digest, and source ownership', async () => {
    const invalidReviews = await loadInput({
      rows: [
        review({ reviewer: ownerUserId }),
        review({ id: 'review-2', sequence: 2, field: 'box2_federal_income_tax_withheld_cents', role: 'support-admin' }),
      ],
    }).promise;
    expect(invalidReviews.summary.currentComparisonCount).toBe(0);
    expect(invalidReviews.summary.blockers).toContain('One or more Phase 2 W-2 comparisons did not match the owner, year, reviewer role, W-2 row, or linked source.');

    const invalidArtifact = await loadInput({ artifacts: [artifact({ documentDigest: 'c'.repeat(64) })] }).promise;
    expect(invalidArtifact.summary).toMatchObject({ linkedW2SourceCount: 0, currentComparisonCount: 0, verifiedFactCount: 0 });
    expect(invalidArtifact.summary.blockers).toContain('One or more Phase 2 W-2 source links did not match the owner, year, W-2 row, or immutable document checksum.');
  });

  it('returns a safe empty summary without links and fails closed when source or review data is unavailable', async () => {
    const noLinks = await loadInput({ artifacts: [] }).promise;
    expect(noLinks.summary).toMatchObject({
      loadStatus: 'loaded',
      linkedW2SourceCount: 0,
      currentComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });

    const unavailableArtifacts = await loadInput({ artifactLoadStatus: 'unavailable' }).promise;
    expect(unavailableArtifacts.summary).toMatchObject({
      loadStatus: 'unavailable',
      linkedW2SourceCount: null,
      currentComparisonCount: null,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });

  });
});
