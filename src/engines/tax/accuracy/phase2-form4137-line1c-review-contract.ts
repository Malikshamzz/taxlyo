import { createHash } from 'node:crypto';

export type Phase2Form4137Line1CReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';

export interface Phase2Form4137Line1CReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly requiredEmployerRowCount: number | null;
  readonly currentComparisonCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnreconciledCount: number | null;
  readonly staleComparisonCount: number | null;
  readonly completeCurrentMatchSet: boolean;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

/** Digest one calculated line 1(c) amount; raw source observations are never persisted. */
export function phase2Form4137Line1CValueDigest(input: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly recipientFactId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly employerId: string;
  readonly valueCents: number | null;
}): string | null {
  if (!input.taxProfileId.trim() || !input.recipientFactId.trim() || !input.employerId.trim()
    || ![2024, 2025, 2026].includes(input.taxYear)
    || (input.recipient !== 'primary' && input.recipient !== 'spouse')
    || input.valueCents === null || !Number.isSafeInteger(input.valueCents) || input.valueCents < 0) return null;
  return createHash('sha256')
    .update(JSON.stringify([
      'phase2-form4137-line1c-source-v1',
      input.taxProfileId,
      input.taxYear,
      input.recipientFactId,
      input.recipient,
      input.employerId,
      `cents:${input.valueCents}`,
    ]), 'utf8')
    .digest('hex');
}
