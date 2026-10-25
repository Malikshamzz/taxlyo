import { createHash } from 'node:crypto';

export type Phase2Form4137QualifiedTipReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';

export interface Phase2Form4137QualifiedTipReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly requiredEmployerCount: number | null;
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

/** Fingerprints one saved employer amount without returning or storing the amount. */
export function phase2Form4137QualifiedTipReportedValueDigest(args: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly recipientFactId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly employerId: string;
  readonly valueCents: number | null;
}): string | null {
  if (!args.taxProfileId.trim() || !args.recipientFactId.trim() || !args.employerId.trim()) return null;
  if (args.taxYear !== 2025 && args.taxYear !== 2026) return null;
  if (args.recipient !== 'primary' && args.recipient !== 'spouse') return null;
  if (args.valueCents === null || !Number.isSafeInteger(args.valueCents) || args.valueCents < 0) return null;
  return createHash('sha256')
    .update(JSON.stringify([
      'phase2-form4137-qualified-tip-source-v1',
      args.taxProfileId,
      args.taxYear,
      args.recipientFactId,
      args.recipient,
      args.employerId,
      `cents:${args.valueCents}`,
    ]), 'utf8')
    .digest('hex');
}
