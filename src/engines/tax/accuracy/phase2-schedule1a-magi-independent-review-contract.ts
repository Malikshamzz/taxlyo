import { createHash } from 'node:crypto';
import {
  PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS,
  type Phase2Schedule1AMagiIndependentReviewField,
} from './phase2-schedule1a-magi-review-fields';
export { PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS } from './phase2-schedule1a-magi-review-fields';
export type {
  Phase2Schedule1AMagiIndependentReviewField,
  Phase2Schedule1AMagiIndependentReviewOutcome,
} from './phase2-schedule1a-magi-review-fields';

export interface Phase2Schedule1AMagiIndependentReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly requiredFieldCount: 4;
  readonly currentComparisonCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnreconciledCount: number | null;
  readonly staleComparisonCount: number | null;
  readonly currentLinkedSourceCount: number | null;
  readonly completeCurrentMatchSet: boolean;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

export function phase2Schedule1AMagiReportedValueDigest(args: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly sourceRecordId: string;
  readonly sourceField: Phase2Schedule1AMagiIndependentReviewField;
  readonly valueCents: number | null;
}): string | null {
  if (!args.taxProfileId.trim() || !args.sourceRecordId.trim()) return null;
  if (args.taxYear !== 2025 && args.taxYear !== 2026) return null;
  if (!PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS.some((field) => field.field === args.sourceField)) return null;
  if (args.valueCents === null || !Number.isSafeInteger(args.valueCents) || args.valueCents < 0 || args.valueCents % 100 !== 0) return null;
  return createHash('sha256')
    .update(JSON.stringify([
      'phase2-schedule1a-magi-source-field-v1',
      args.taxProfileId,
      args.taxYear,
      args.sourceRecordId,
      args.sourceField,
      `cents:${args.valueCents}`,
    ]), 'utf8')
    .digest('hex');
}
