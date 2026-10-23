import { beforeEach, describe, expect, it, vi } from 'vitest';
import { phase1ReportedValueDigest } from '@/engines/tax/accuracy/phase1-independent-review-contract';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase1IndependentReviewSummary } from '@/services/tax-engine/persisted-phase1-independent-review-service';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerUserId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const memberId = '00000000-0000-4000-8000-000000000201';
const artifactId = '00000000-0000-4000-8000-000000000301';
const sourceDigest = 'a'.repeat(64);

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
    source_record_table: 'household_members',
    source_record_id: input.recordId ?? memberId,
    source_kind: input.sourceKind ?? 'taxpayer_identity',
    evidence_status: 'uploaded_needs_review',
    created_by: input.createdBy ?? ownerUserId,
    sha256_at_link: input.linkDigest ?? sourceDigest,
    document_owner_user_id: input.documentOwner ?? ownerUserId,
    document_checksum_sha256: input.documentDigest ?? sourceDigest,
  };
}

function member(input: { readonly id?: string; readonly relationship?: string; readonly dateOfBirth?: string | null } = {}) {
  return {
    id: input.id ?? memberId,
    tax_profile_id: profileId,
    relationship: input.relationship ?? 'daughter',
    date_of_birth: input.dateOfBirth === undefined ? '2010-02-28' : input.dateOfBirth,
    tax_citizenship_status: 'us_citizen',
    tax_is_blind: false,
    date_of_death: null,
    was_alive_at_tax_year_end: true,
    qualifying_child_residency_exception: 'none',
    qualifying_child_placement_type: null,
    qualifying_child_placement_date: null,
    residency_nights_since_placement: null,
    qualifying_child_required_hospital_stay: null,
    qualifying_child_hospital_first_night: null,
    qualifying_child_first_night_home_after_hospital: null,
    qualifying_child_hospital_nights_with_taxpayer: null,
    qualifying_child_would_have_resided_but_for_hospitalization: null,
    qualifying_child_tiebreaker_nights_with_taxpayer: 200,
    qualifying_child_other_claimants_inventory_complete: true,
    is_taxpayer_biological_or_adoptive_parent: true,
    is_spouse_biological_or_adoptive_parent: false,
    residency_nights_with_taxpayer: 200,
    full_time_student_months: 0,
    is_permanently_and_totally_disabled: false,
    gross_income_cents: 0,
    total_support_cents: 100000,
    support_provided_by_taxpayer_cents: 80000,
    support_provided_by_member_cents: 10000,
    filed_joint_return: false,
    joint_return_only_for_refund: null,
    relationship_valid_under_local_law: true,
    is_qualifying_child_of_another_taxpayer: false,
    is_designated_claimant_under_multiple_support_agreement: false,
  };
}

function review(input: {
  readonly id?: string;
  readonly sequence?: number;
  readonly field?: string;
  readonly reportedValue?: unknown;
  readonly observedDigest?: string | null;
  readonly outcome?: string;
  readonly memberId?: string;
  readonly artifactId?: string;
  readonly profileId?: string;
  readonly year?: number;
  readonly reviewer?: string;
  readonly role?: string;
  readonly sourceDocumentDigest?: string;
} = {}) {
  const field = input.field ?? 'relationship';
  const value = input.reportedValue === undefined ? 'daughter' : input.reportedValue;
  const reportedDigest = phase1ReportedValueDigest({
    householdMemberId: input.memberId ?? memberId,
    sourceField: field,
    value,
  });
  const outcome = input.outcome ?? 'reviewer_matches_source';
  return {
    id: input.id ?? '00000000-0000-4000-8000-000000000401',
    review_sequence: input.sequence ?? 1,
    tax_profile_id: input.profileId ?? profileId,
    tax_year: input.year ?? 2025,
    household_member_id: input.memberId ?? memberId,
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
  readonly members?: readonly Record<string, unknown>[];
  readonly rows?: readonly Record<string, unknown>[];
  readonly householdMemberCount?: number;
} = {}) {
  const { client, queries } = createPaginatedSupabaseDouble({
    household_members: input.members ?? [member()],
    tax_phase1_household_independent_reviews: input.rows ?? [],
  });
  return {
    queries,
    promise: loadPersistedPhase1IndependentReviewSummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: 2025,
      ownerUserId,
      householdMemberCount: input.householdMemberCount ?? 1,
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? [artifact()],
      },
    }),
  };
}

describe('persisted Phase 1 independent household-review summary', () => {
  beforeEach(() => vi.clearAllMocks());

  it('counts only the latest current comparison for each linked artifact field', async () => {
    const { promise, queries } = loadInput({
      rows: [
        review({ id: 'review-2', sequence: 2, outcome: 'reviewer_conflicts_with_source', observedDigest: 'b'.repeat(64) }),
        review({ id: 'review-1', sequence: 1 }),
        review({
          id: 'review-3',
          sequence: 3,
          field: 'date_of_birth',
          reportedValue: '2010-02-28',
          outcome: 'reviewer_unable_to_reconcile',
        }),
      ],
    });

    const { summary } = await promise;

    expect(summary).toMatchObject({
      loadStatus: 'loaded',
      currentHouseholdMemberCount: 1,
      linkedHouseholdSourceCount: 1,
      currentComparisonCount: 2,
      currentMatchCount: 0,
      currentConflictCount: 1,
      currentUnreconciledCount: 1,
      staleComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('1 current Phase 1 household comparison(s) report a conflict with the linked source.');
    expect(summary.blockers).toContain('1 current Phase 1 household comparison(s) could not be reconciled to the linked source.');
    expect(JSON.stringify(summary)).not.toContain('daughter');
    expect(JSON.stringify(summary)).not.toContain(sourceDigest);
    expect(queries.map((query) => query.table)).toEqual(['household_members', 'tax_phase1_household_independent_reviews']);
    expect(queries[0]?.columns).not.toContain('first_name');
    expect(queries[1]?.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    expect(queries[1]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2025 });
  });

  it('does not fall back when the latest persisted value digest is stale', async () => {
    const { promise } = loadInput({
      members: [member({ dateOfBirth: '2010-03-01' })],
      rows: [
        review({ id: 'review-1', sequence: 1, field: 'date_of_birth', reportedValue: '2010-02-28' }),
        review({ id: 'review-2', sequence: 2, field: 'date_of_birth', reportedValue: '2010-02-28' }),
      ],
    });

    const { summary } = await promise;

    expect(summary).toMatchObject({ currentComparisonCount: 0, staleComparisonCount: 1, verifiedFactCount: 0 });
    expect(summary.blockers).toContain('1 latest Phase 1 household comparison(s) are stale and require a new review.');
  });

  it('rejects self-review, wrong reviewer role, and invalid source links', async () => {
    const mismatchedReviewers = await loadInput({
      rows: [
        review({ reviewer: ownerUserId }),
        review({ id: 'review-2', sequence: 2, field: 'date_of_birth', reportedValue: '2010-02-28', role: 'support-admin' }),
      ],
    }).promise;
    expect(mismatchedReviewers.summary.currentComparisonCount).toBe(0);
    expect(mismatchedReviewers.summary.blockers).toContain('One or more Phase 1 household comparisons did not match the owner, year, reviewer role, household row, or linked source.');

    const invalidSource = await loadInput({ artifacts: [artifact({ documentDigest: 'c'.repeat(64) })] }).promise;
    expect(invalidSource.summary).toMatchObject({ linkedHouseholdSourceCount: 0, currentComparisonCount: 0, verifiedFactCount: 0 });
    expect(invalidSource.summary.blockers).toContain('One or more Phase 1 household source links did not match the owner, year, household row, or immutable document checksum.');
  });

  it('returns a safe empty summary when no household source links exist and fails closed on load errors', async () => {
    const noLinks = await loadInput({ artifacts: [] }).promise;
    expect(noLinks.summary).toMatchObject({
      loadStatus: 'loaded',
      currentHouseholdMemberCount: 1,
      linkedHouseholdSourceCount: 0,
      currentComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });

    const unavailable = await loadInput({ artifactLoadStatus: 'unavailable' }).promise;
    expect(unavailable.summary).toMatchObject({
      loadStatus: 'unavailable',
      currentHouseholdMemberCount: 1,
      linkedHouseholdSourceCount: null,
      currentComparisonCount: null,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
  });
});
