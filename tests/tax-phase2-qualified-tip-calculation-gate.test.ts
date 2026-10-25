import { describe, expect, it } from 'vitest';
import type { FederalForm4137RecipientInput } from '@/engines/tax/accuracy/federal-form-4137';
import {
  qualifiedTipEligibilityBlockers,
} from '@/engines/tax/accuracy/phase2-qualified-tip-calculation-gate';
import type { Phase2Form4137TipEligibilityReviewSummary } from '@/engines/tax/accuracy/phase2-qualified-tip-eligibility-contract';
import type { Phase2W2QualifiedTipEligibilityReviewSummary } from '@/engines/tax/accuracy/phase2-w2-qualified-tip-contract';

function form4137(amountCents: number): FederalForm4137RecipientInput {
  return {
    recipient: 'primary',
    dataSource: 'user_entered',
    rrtaCompensationCents: 0,
    employers: [{
      employerId: 'restaurant-1',
      tipsReceivedByMonthCents: Array(12).fill(100_000),
      tipsReportedByMonthCents: Array(12).fill(0),
      tipsReportedFromPriorYearDecemberByDeadlineCents: 0,
      tipsReportedTimelyByFollowingTaxYearDeadlineCents: 0,
      qualifiedUnreportedTipsCents: amountCents,
      tippedOccupationIsListed: false,
      tradeOrBusinessIsNotSpecifiedServiceBusiness: false,
      supportingStatementAvailable: false,
      medicareOnlyGovernmentTipsCents: 0,
      adequateRecordsSupportAllocatedTipsBelowBox8: false,
    }],
  };
}

function summary(completeCurrentEligibleSet: boolean): Phase2Form4137TipEligibilityReviewSummary {
  return {
    loadStatus: 'loaded',
    reviewStatus: completeCurrentEligibleSet ? 'current_eligible_candidate' : 'needs_review',
    requiredEmployerCount: 1,
    currentEligibleCount: completeCurrentEligibleSet ? 1 : 0,
    currentIneligibleCount: 0,
    currentNeedsReviewCount: completeCurrentEligibleSet ? 0 : 1,
    staleReviewCount: 0,
    completeCurrentEligibleSet,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: completeCurrentEligibleSet ? [] : ['eligibility review incomplete'],
  };
}

function w2Summary(completeCurrentEligibleSet: boolean): Phase2W2QualifiedTipEligibilityReviewSummary {
  return {
    loadStatus: 'loaded',
    reviewStatus: completeCurrentEligibleSet ? 'current_eligible_candidate' : 'needs_review',
    requiredW2Count: completeCurrentEligibleSet ? 1 : 2,
    currentEligibleCount: completeCurrentEligibleSet ? 1 : 1,
    currentIneligibleCount: 0,
    currentNeedsReviewCount: completeCurrentEligibleSet ? 0 : 1,
    staleReviewCount: 0,
    completeCurrentEligibleSet,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: completeCurrentEligibleSet ? [] : ['W-2 tip eligibility review incomplete'],
  };
}

describe('Phase 2 qualified-tip calculation gate', () => {
  it('does not require eligibility review for zero qualified-tip amounts', () => {
    for (const taxYear of [2024, 2025, 2026]) {
      expect(qualifiedTipEligibilityBlockers({
        taxYear,
        w2Rows: [{ id: 'w2-1', compensation_lines: [{ kind: 'qualified_tip', amountCents: 0 }] }],
        form4137Facts: [form4137(0)],
        eligibilityReview: null,
        w2EligibilityReview: null,
        currentEligibleW2RecordIds: [],
      })).toEqual([]);
    }
  });

  it('rejects positive 2024 claims and keeps every 2026 claim draft-only', () => {
    const unsupported2024 = qualifiedTipEligibilityBlockers({
      taxYear: 2024,
      w2Rows: [{ id: 'w2-1', compensation_lines: [{ kind: 'qualified_tip', amountCents: 1 }] }],
      form4137Facts: [form4137(1)],
      eligibilityReview: null,
      w2EligibilityReview: null,
      currentEligibleW2RecordIds: [],
    });
    expect(unsupported2024).toHaveLength(1);
    expect(unsupported2024[0]).toContain('Tax year 2024 has no Schedule 1-A');

    const draft2026 = qualifiedTipEligibilityBlockers({
      taxYear: 2026,
      w2Rows: [{ id: 'w2-1', compensation_lines: [{ kind: 'qualified_tip', amountCents: 1 }] }],
      form4137Facts: [form4137(1)],
      eligibilityReview: summary(true),
      w2EligibilityReview: null,
      currentEligibleW2RecordIds: [],
    });
    expect(draft2026).toHaveLength(1);
    expect(draft2026[0]).toContain('remain draft-only');
  });

  it('blocks W-2 tips until the exact W-2 row has a current source-bound eligibility adjudication', () => {
    const blockers = qualifiedTipEligibilityBlockers({
      taxYear: 2025,
      w2Rows: [{ id: 'w2-1', compensation_lines: [{ kind: 'qualified_tip', amountCents: 100_000 }] }],
      form4137Facts: [],
      eligibilityReview: summary(true),
      w2EligibilityReview: null,
      currentEligibleW2RecordIds: [],
    });
    expect(blockers).toHaveLength(1);
    expect(blockers[0]).toContain('each exact W-2 row');
  });

  it('requires a complete current eligibility set for positive Form 4137 subsets', () => {
    const incomplete = qualifiedTipEligibilityBlockers({
      taxYear: 2025,
      w2Rows: [],
      form4137Facts: [form4137(10_000)],
      eligibilityReview: summary(false),
      w2EligibilityReview: null,
      currentEligibleW2RecordIds: [],
    });
    expect(incomplete).toContain('Positive Form 4137 qualified-tip amounts require current independent adjudication of the statutory criteria, occupation mapping, source amount, exact taxpayer/employer facts, and linked document before Schedule 1-A calculation.');
    expect(incomplete).toContain('eligibility review incomplete');
  });

  it('allows only a current eligible 2025 Form 4137 set past this eligibility gate', () => {
    expect(qualifiedTipEligibilityBlockers({
      taxYear: 2025,
      w2Rows: [],
      form4137Facts: [form4137(10_000)],
      eligibilityReview: summary(true),
      w2EligibilityReview: null,
      currentEligibleW2RecordIds: [],
    })).toEqual([]);

    const mixed = qualifiedTipEligibilityBlockers({
      taxYear: 2025,
      w2Rows: [{ id: 'w2-1', compensation_lines: [{ kind: 'qualified_tip', amountCents: 10_000 }] }],
      form4137Facts: [form4137(10_000)],
      eligibilityReview: summary(true),
      w2EligibilityReview: null,
      currentEligibleW2RecordIds: [],
    });
    expect(mixed).toHaveLength(1);
    expect(mixed[0]).toContain('each exact W-2 row');
  });

  it('allows only current eligible W-2 rows past the 2025 eligibility gate', () => {
    expect(qualifiedTipEligibilityBlockers({
      taxYear: 2025,
      w2Rows: [{ id: 'w2-current', compensation_lines: [{ kind: 'qualified_tip', amountCents: 10_000 }] }],
      form4137Facts: [],
      eligibilityReview: null,
      w2EligibilityReview: w2Summary(true),
      currentEligibleW2RecordIds: ['w2-current'],
    })).toEqual([]);

    const mixed = qualifiedTipEligibilityBlockers({
      taxYear: 2025,
      w2Rows: [
        { id: 'w2-current', compensation_lines: [{ kind: 'qualified_tip', amountCents: 10_000 }] },
        { id: 'w2-unreviewed', compensation_lines: [{ kind: 'qualified_tip', amountCents: 20_000 }] },
      ],
      form4137Facts: [],
      eligibilityReview: null,
      w2EligibilityReview: w2Summary(false),
      currentEligibleW2RecordIds: ['w2-current'],
    });
    expect(mixed).toHaveLength(1);
  });
});
