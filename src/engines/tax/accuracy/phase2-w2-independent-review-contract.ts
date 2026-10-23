import { createHash } from 'node:crypto';
import {
  PHASE2_W2_INDEPENDENT_REVIEW_FIELDS,
  type Phase2W2IndependentReviewField,
} from './phase2-w2-review-fields';
export { PHASE2_W2_INDEPENDENT_REVIEW_FIELDS } from './phase2-w2-review-fields';
export type {
  Phase2W2IndependentReviewField,
  Phase2W2IndependentReviewOutcome,
} from './phase2-w2-review-fields';

export interface Phase2W2IndependentSourceReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly linkedW2SourceCount: number | null;
  readonly currentComparisonCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnreconciledCount: number | null;
  readonly staleComparisonCount: number | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

/** Hashes a saved Form W-2 amount, binding the value to its exact record and box. */
export function phase2W2ReportedValueDigest(args: {
  readonly w2RecordId: string;
  readonly sourceField: Phase2W2IndependentReviewField;
  readonly valueCents: number | null;
}): string | null {
  if (!args.w2RecordId.trim()) return null;
  if (!PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.some((field) => field.field === args.sourceField)) return null;
  if (args.valueCents !== null && (!Number.isSafeInteger(args.valueCents) || args.valueCents < 0)) return null;
  return createHash('sha256')
    .update(JSON.stringify([
      'phase2-w2-source-field-v1',
      args.w2RecordId,
      args.sourceField,
      args.valueCents === null ? 'unresolved' : `cents:${args.valueCents}`,
    ]), 'utf8')
    .digest('hex');
}
