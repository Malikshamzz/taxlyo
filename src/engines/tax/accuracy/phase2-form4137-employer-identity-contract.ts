import { createHash } from 'node:crypto';

export type Phase2Form4137EmployerIdentityReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';

export interface Phase2Form4137EmployerIdentityReviewSummary {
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

function normalizedEin(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/[\s-]/g, '');
  return /^\d{9}$/.test(digits) ? digits : null;
}

/** Digests an EIN without retaining it, bound to the exact W-2/Form 4137 row pair. */
export function phase2Form4137EmployerIdentityEinDigest(input: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly recipientFactId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly employerId: string;
  readonly w2RecordId: string;
  readonly ein: string | null;
}): string | null {
  const ein = normalizedEin(input.ein);
  if (!input.taxProfileId.trim() || !input.recipientFactId.trim() || !input.employerId.trim()
    || !input.w2RecordId.trim() || !Number.isInteger(input.taxYear) || ein === null) return null;
  return createHash('sha256')
    .update(JSON.stringify([
      'phase2-form4137-w2-employer-ein-v1',
      input.taxProfileId,
      input.taxYear,
      input.recipientFactId,
      input.recipient,
      input.employerId,
      input.w2RecordId,
      ein,
    ]), 'utf8')
    .digest('hex');
}

export function isValidPhase2EmployerEin(value: unknown): value is string {
  return normalizedEin(value) !== null;
}
