import { describe, expect, it, vi } from 'vitest';
import {
  assessW2QualifiedTipEligibility,
  phase2W2QualifiedTipAmountDigest,
  phase2W2QualifiedTipFactDigest,
  readW2QualifiedTipClaim,
  type PersistedW2QualifiedTipClaimRecord,
  type QualifiedTipEligibilityCriteria,
} from '@/engines/tax/accuracy/phase2-w2-qualified-tip-contract';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase2W2QualifiedTipEligibilitySummary } from '@/services/tax-engine/persisted-phase2-w2-qualified-tip-service';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const recordId = '00000000-0000-4000-8000-000000000201';
const artifactId = '00000000-0000-4000-8000-000000000301';
const sourceDigest = 'a'.repeat(64);
const allCriteria: QualifiedTipEligibilityCriteria = {
  occupationOnIrsList: true,
  cashOrCashEquivalent: true,
  receivedFromCustomerOrTipSharing: true,
  voluntaryWithoutNonpaymentConsequence: true,
  notSubjectToNegotiation: true,
  customerOrPayorDeterminedAmount: true,
  serviceChargeRuleSatisfied: true,
  reportedOnPermittedStatementOrForm4137: true,
  notFromProhibitedService: true,
};

function w2Record(input: { readonly year?: number; readonly amountCents?: number; readonly recordId?: string } = {}): PersistedW2QualifiedTipClaimRecord {
  const amountCents = input.amountCents ?? 80_000;
  return {
    id: input.recordId ?? recordId,
    tax_profile_id: profileId,
    tax_year: input.year ?? 2025,
    recipient: 'primary',
    employer_id: 'restaurant-1',
    reporting_status: 'original',
    corrects_w2_id: null,
    box7_social_security_tips_cents: 100_000,
    compensation_lines: [{
      kind: 'qualified_tip',
      amountCents,
      tippedOccupationIsListed: true,
      supportingStatementAvailable: true,
    }],
  };
}

function artifact(input: { readonly year?: number; readonly digest?: string; readonly recordId?: string } = {}) {
  const digest = input.digest ?? sourceDigest;
  return {
    id: artifactId,
    tax_profile_id: profileId,
    tax_year: input.year ?? 2025,
    source_record_table: 'tax_w2_records',
    source_record_id: input.recordId ?? recordId,
    source_kind: 'w2_qualified_tip',
    evidence_status: 'uploaded_needs_review',
    created_by: ownerId,
    document_owner_user_id: ownerId,
    sha256_at_link: digest,
    document_checksum_sha256: digest,
  };
}

function review(input: {
  readonly year?: number;
  readonly amountCents?: number;
  readonly criteria?: QualifiedTipEligibilityCriteria;
  readonly reviewer?: string;
  readonly sourceDigest?: string;
  readonly amountOutcome?: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
  readonly sequence?: number;
  readonly status?: 'eligible_candidate' | 'ineligible' | 'needs_review';
  readonly record?: PersistedW2QualifiedTipClaimRecord;
} = {}) {
  const year = input.year ?? 2025;
  const record = input.record ?? w2Record({ year, amountCents: input.amountCents });
  const amountCents = readW2QualifiedTipClaim(record.compensation_lines)?.amountCents ?? 0;
  const criteria = input.criteria ?? allCriteria;
  const assessment = assessW2QualifiedTipEligibility({ taxYear: year, occupationCode: '101', criteria });
  const amountDigest = phase2W2QualifiedTipAmountDigest({ w2RecordId: record.id, amountCents });
  return {
    id: `w2-tip-review-${input.sequence ?? 1}`,
    review_sequence: input.sequence ?? 1,
    tax_profile_id: profileId,
    tax_year: year,
    w2_record_id: record.id,
    source_artifact_id: artifactId,
    tip_fact_sha256: phase2W2QualifiedTipFactDigest({ taxProfileId: profileId, taxYear: year, record }),
    reported_amount_sha256: amountDigest,
    observed_amount_sha256: input.amountOutcome === 'reviewer_conflicts_with_source' ? 'b'.repeat(64) : amountDigest,
    source_document_sha256: input.sourceDigest ?? sourceDigest,
    source_page: 1,
    occupation_code: '101',
    criteria,
    amount_review_outcome: input.amountOutcome ?? 'reviewer_matches_source',
    adjudication_status: input.status ?? assessment.status,
    rule_package_version: year === 2025 ? '2025-section224-final-v1' : '2026-section224-draft-v1',
    reviewer_role: 'tax-reviewer',
    reviewed_by: input.reviewer ?? reviewerId,
  };
}

function load(input: {
  readonly year?: number;
  readonly records?: readonly PersistedW2QualifiedTipClaimRecord[];
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly reviews?: readonly Record<string, unknown>[];
  readonly artifactLoadStatus?: 'loaded' | 'unavailable';
} = {}) {
  const year = input.year ?? 2025;
  const records = input.records ?? [w2Record({ year })];
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase2_w2_tip_eligibility_adjudications: input.reviews ?? [review({ year, record: records[0] })],
  });
  return {
    queries,
    promise: loadPersistedPhase2W2QualifiedTipEligibilitySummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: year,
      ownerUserId: ownerId,
      w2Records: records,
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? [artifact({ year })],
      },
    }),
  };
}

describe('persisted W-2 qualified-tip adjudications', () => {
  it('accepts only a current 2025 source match, eligibility finding, and rule package for the exact W-2 row', async () => {
    const { promise, queries } = load();
    const snapshot = await promise;
    expect(snapshot.summary).toMatchObject({
      loadStatus: 'loaded',
      reviewStatus: 'current_eligible_candidate',
      requiredW2Count: 1,
      currentEligibleCount: 1,
      currentIneligibleCount: 0,
      currentNeedsReviewCount: 0,
      staleReviewCount: 0,
      completeCurrentEligibleSet: true,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(snapshot.currentEligibleW2RecordIds).toEqual([recordId]);
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2025 });
    expect(JSON.stringify(snapshot)).not.toContain(sourceDigest);
  });

  it('blocks stale amounts, stale facts, wrong source bytes, self-reviewers, and unresolved or ineligible findings', async () => {
    const changedAmount = await load({
      records: [w2Record({ amountCents: 85_000 })],
      reviews: [review({ record: w2Record({ amountCents: 80_000 }) })],
    }).promise;
    expect(changedAmount.summary).toMatchObject({ staleReviewCount: 1, completeCurrentEligibleSet: false });

    const changedSource = await load({ artifacts: [artifact({ digest: 'b'.repeat(64) })] }).promise;
    expect(changedSource.summary).toMatchObject({ staleReviewCount: 1, completeCurrentEligibleSet: false });

    const selfReview = await load({ reviews: [review({ reviewer: ownerId })] }).promise;
    expect(selfReview.summary).toMatchObject({ staleReviewCount: 1, completeCurrentEligibleSet: false });

    const conflicts = await load({ reviews: [review({ amountOutcome: 'reviewer_conflicts_with_source' })] }).promise;
    expect(conflicts.summary).toMatchObject({ currentEligibleCount: 0, currentNeedsReviewCount: 1, completeCurrentEligibleSet: false });

    const failedCriteria = { ...allCriteria, serviceChargeRuleSatisfied: false };
    const ineligible = await load({ reviews: [review({ criteria: failedCriteria, status: 'ineligible' })] }).promise;
    expect(ineligible.summary).toMatchObject({ currentEligibleCount: 0, currentIneligibleCount: 1, completeCurrentEligibleSet: false });
  });

  it('requires one exact checksum-linked tip-support source and keeps 2026 draft-only', async () => {
    const missingSource = await load({ artifacts: [] }).promise;
    expect(missingSource.summary).toMatchObject({ currentNeedsReviewCount: 1, completeCurrentEligibleSet: false });

    const draft = await load({ year: 2026 }).promise;
    expect(draft.summary).toMatchObject({ reviewStatus: 'draft_only', currentEligibleCount: 1, calculationPermitted: false });
    expect(draft.currentEligibleW2RecordIds).toEqual([]);

    const notApplicable = await load({ year: 2024, artifactLoadStatus: 'unavailable' }).promise;
    expect(notApplicable.summary).toMatchObject({ reviewStatus: 'not_applicable', requiredW2Count: 0, calculationPermitted: false });
  });
});
