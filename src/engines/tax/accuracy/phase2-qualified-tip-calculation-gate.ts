import type { FederalForm4137RecipientInput } from './federal-form-4137';
import type { Phase2Form4137TipEligibilityReviewSummary } from './phase2-qualified-tip-eligibility-contract';
import type { Phase2W2QualifiedTipEligibilityReviewSummary } from './phase2-w2-qualified-tip-contract';

interface W2QualifiedTipGateRow {
  readonly id: string;
  readonly compensation_lines: unknown;
}

/**
 * Determines whether qualified-tip facts need to block the W-2 adapter before
 * it can emit Schedule 1-A amounts. A 2025 Form 4137 candidate is usable only
 * after both separate amount and eligibility review services are current;
 * W-2-reported tips require their own complete source and eligibility review.
 */
export function qualifiedTipEligibilityBlockers(input: {
  readonly taxYear: number;
  readonly w2Rows: readonly W2QualifiedTipGateRow[];
  readonly form4137Facts: readonly FederalForm4137RecipientInput[];
  readonly eligibilityReview: Phase2Form4137TipEligibilityReviewSummary | null;
  readonly w2EligibilityReview: Phase2W2QualifiedTipEligibilityReviewSummary | null;
  readonly currentEligibleW2RecordIds: readonly string[];
}): readonly string[] {
  const positiveW2Rows = input.w2Rows.filter((row) => (
    Array.isArray(row.compensation_lines)
    && row.compensation_lines.some((candidate) => {
      if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) return false;
      const line = candidate as Record<string, unknown>;
      return line.kind === 'qualified_tip'
        && typeof line.amountCents === 'number'
        && Number.isSafeInteger(line.amountCents)
        && line.amountCents > 0;
    })
  ));
  const hasPositiveW2QualifiedTipClaim = positiveW2Rows.length > 0;
  const hasPositiveForm4137QualifiedTipClaim = input.form4137Facts.some((recipient) => (
    recipient.employers.some((employer) => employer.qualifiedUnreportedTipsCents > 0)
  ));

  if (!hasPositiveW2QualifiedTipClaim && !hasPositiveForm4137QualifiedTipClaim) return [];
  if (input.taxYear === 2024) {
    return [
      'Tax year 2024 has no Schedule 1-A qualified-tip deduction; positive W-2 or Form 4137 qualified-tip claims cannot enter this calculation.',
    ];
  }
  if (input.taxYear === 2026) {
    return [
      'Positive 2026 qualified-tip claims remain draft-only; the current eligibility adjudication can inform review but cannot authorize a tax-year 2026 Form 1040 calculation.',
    ];
  }

  const blockers: string[] = [];
  if (hasPositiveW2QualifiedTipClaim) {
    const currentEligibleW2RecordIds = new Set(input.currentEligibleW2RecordIds);
    const completeCurrentEligibleSet = input.w2EligibilityReview?.loadStatus === 'loaded'
      && input.w2EligibilityReview.reviewStatus === 'current_eligible_candidate'
      && input.w2EligibilityReview.completeCurrentEligibleSet;
    const unresolvedW2Rows = positiveW2Rows.filter((row) => (
      !completeCurrentEligibleSet || !currentEligibleW2RecordIds.has(row.id)
    ));
    if (unresolvedW2Rows.length > 0) {
      const reviewDetails = input.w2EligibilityReview?.blockers ?? [];
      blockers.push([
        'Positive W-2 qualified-tip amounts require a current independent source match and eligibility adjudication for each exact W-2 row; a Form 4137 review does not cover W-2-reported tips.',
        ...reviewDetails,
      ].join(' '));
    }
  }
  if (hasPositiveForm4137QualifiedTipClaim && !input.eligibilityReview?.completeCurrentEligibleSet) {
    blockers.push(
      'Positive Form 4137 qualified-tip amounts require current independent adjudication of the statutory criteria, occupation mapping, source amount, exact taxpayer/employer facts, and linked document before Schedule 1-A calculation.',
      ...(input.eligibilityReview?.blockers ?? ['The separate qualified-tip eligibility ledger is unavailable.']),
    );
  }
  return [...new Set(blockers)];
}
