import { describe, expect, it, vi } from 'vitest';
import {
  phase2Form4137TipEligibilityFactDigest,
  type QualifiedTipEligibilityCriteria,
} from '@/engines/tax/accuracy/phase2-qualified-tip-eligibility-contract';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase2Form4137TipEligibilitySummary } from '@/services/tax-engine/persisted-phase2-form4137-tip-eligibility-service';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const factId = '00000000-0000-4000-8000-000000000201';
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

function employer(amountCents = 12_345) {
  return {
    employerId: 'restaurant-1',
    tipsReceivedByMonthCents: Array(12).fill(10_000),
    tipsReportedByMonthCents: Array(12).fill(0),
    tipsReportedFromPriorYearDecemberByDeadlineCents: 0,
    tipsReportedTimelyByFollowingTaxYearDeadlineCents: 0,
    qualifiedUnreportedTipsCents: amountCents,
    tippedOccupationIsListed: false,
    tradeOrBusinessIsNotSpecifiedServiceBusiness: false,
    supportingStatementAvailable: false,
    medicareOnlyGovernmentTipsCents: 0,
    adequateRecordsSupportAllocatedTipsBelowBox8: false,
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

function artifact(input: { readonly year?: number; readonly digest?: string } = {}) {
  return {
    id: artifactId,
    tax_profile_id: profileId,
    tax_year: input.year ?? 2025,
    source_record_table: 'tax_form_4137_recipient_facts',
    source_record_id: factId,
    source_kind: 'form_4137_qualified_tip',
    evidence_status: 'uploaded_needs_review',
    created_by: ownerId,
    document_owner_user_id: ownerId,
    sha256_at_link: input.digest ?? sourceDigest,
    document_checksum_sha256: input.digest ?? sourceDigest,
  };
}

function review(input: {
  readonly year?: number;
  readonly sequence?: number;
  readonly criteria?: QualifiedTipEligibilityCriteria;
  readonly status?: 'eligible_candidate' | 'ineligible' | 'needs_review';
  readonly ruleVersion?: string;
  readonly sourceDocumentDigest?: string;
  readonly reviewer?: string;
  readonly sourcePage?: number;
} = {}) {
  const year = input.year ?? 2025;
  const employerFacts = employer();
  const criteria = input.criteria ?? allCriteria;
  const status = input.status ?? 'eligible_candidate';
  return {
    id: `eligibility-review-${input.sequence ?? 1}`,
    review_sequence: input.sequence ?? 1,
    tax_profile_id: profileId,
    tax_year: year,
    recipient_fact_id: factId,
    source_artifact_id: artifactId,
    recipient: 'primary',
    employer_id: 'restaurant-1',
    tip_fact_sha256: phase2Form4137TipEligibilityFactDigest({
      taxProfileId: profileId,
      taxYear: year,
      recipientFactId: factId,
      recipient: 'primary',
      employer: employerFacts,
    }),
    source_document_sha256: input.sourceDocumentDigest ?? sourceDigest,
    source_page: input.sourcePage ?? 2,
    occupation_code: criteria.occupationOnIrsList === true ? '101' : null,
    criteria,
    adjudication_status: status,
    rule_package_version: input.ruleVersion ?? (year === 2025 ? '2025-section224-final-v1' : '2026-section224-draft-v1'),
    reviewer_role: 'tax-reviewer',
    reviewed_by: input.reviewer ?? reviewerId,
  };
}

function load(input: {
  readonly year?: number;
  readonly row?: ReturnType<typeof fact> | null;
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly reviews?: readonly Record<string, unknown>[];
  readonly currentAmountKeys?: readonly string[];
  readonly artifactLoadStatus?: 'loaded' | 'unavailable';
} = {}) {
  const year = input.year ?? 2025;
  const row = input.row === undefined ? fact({ year }) : input.row;
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase2_form4137_tip_eligibility_adjudications: input.reviews ?? (row ? [review({ year })] : []),
  });
  return {
    queries,
    promise: loadPersistedPhase2Form4137TipEligibilitySummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: year,
      ownerUserId: ownerId,
      recipientFacts: row ? [row] as never : [],
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? [artifact({ year })],
      },
      currentMatchingAmountEmployerKeys: input.currentAmountKeys ?? [`${factId}:primary:restaurant-1`],
    }),
  };
}

describe('persisted Form 4137 qualified-tip eligibility adjudications', () => {
  it('uses only current, independent, source-bound 2025 eligible candidates and retains false calculation permission', async () => {
    const { promise, queries } = load();
    const snapshot = await promise;
    expect(snapshot.summary).toMatchObject({
      loadStatus: 'loaded',
      reviewStatus: 'current_eligible_candidate',
      requiredEmployerCount: 1,
      currentEligibleCount: 1,
      currentIneligibleCount: 0,
      currentNeedsReviewCount: 0,
      staleReviewCount: 0,
      completeCurrentEligibleSet: true,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(snapshot.currentEligibleEmployerKeys).toEqual([`${factId}:primary:restaurant-1`]);
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2025 });
    expect(JSON.stringify(snapshot)).not.toContain(sourceDigest);
  });

  it('blocks changed facts, missing amount matches, source changes, invalid reviewers and rule packages', async () => {
    const changedFact = await load({ row: fact({ amountCents: 15_000 }) }).promise;
    expect(changedFact.summary).toMatchObject({ staleReviewCount: 1, completeCurrentEligibleSet: false });

    const noAmountMatch = await load({ currentAmountKeys: [] }).promise;
    expect(noAmountMatch.summary).toMatchObject({ currentEligibleCount: 0, completeCurrentEligibleSet: false });

    const changedSource = await load({
      artifacts: [artifact({ digest: 'b'.repeat(64) })],
    }).promise;
    expect(changedSource.summary).toMatchObject({ staleReviewCount: 1, completeCurrentEligibleSet: false });

    const selfReview = await load({ reviews: [review({ reviewer: ownerId })] }).promise;
    expect(selfReview.summary).toMatchObject({ staleReviewCount: 1, completeCurrentEligibleSet: false });

    const wrongRule = await load({ reviews: [review({ ruleVersion: '2026-section224-draft-v1' })] }).promise;
    expect(wrongRule.summary).toMatchObject({ staleReviewCount: 1, completeCurrentEligibleSet: false });
  });

  it('never treats ineligible or unresolved criteria as eligible', async () => {
    const failed = { ...allCriteria, serviceChargeRuleSatisfied: false };
    const ineligible = await load({ reviews: [review({ criteria: failed, status: 'ineligible' })] }).promise;
    expect(ineligible.summary).toMatchObject({ currentEligibleCount: 0, currentIneligibleCount: 1, completeCurrentEligibleSet: false });

    const unresolved = { ...allCriteria, notFromProhibitedService: null };
    const needsReview = await load({ reviews: [review({ criteria: unresolved, status: 'needs_review' })] }).promise;
    expect(needsReview.summary).toMatchObject({ currentEligibleCount: 0, currentNeedsReviewCount: 1, completeCurrentEligibleSet: false });
  });

  it('keeps 2024 inapplicable and isolates 2026 as draft-only', async () => {
    const notApplicable = await load({ year: 2024 }).promise;
    expect(notApplicable.summary).toMatchObject({ reviewStatus: 'not_applicable', requiredEmployerCount: 0, calculationPermitted: false });
    expect(notApplicable.currentEligibleEmployerKeys).toEqual([]);

    const draft = await load({ year: 2026 }).promise;
    expect(draft.summary).toMatchObject({ reviewStatus: 'draft_only', requiredEmployerCount: 1, completeCurrentEligibleSet: false, calculationPermitted: false });
    expect(draft.currentEligibleEmployerKeys).toEqual([`${factId}:primary:restaurant-1`]);
    expect(draft.summary.blockers.some((blocker) => blocker.includes('draft-only'))).toBe(true);
  });
});
