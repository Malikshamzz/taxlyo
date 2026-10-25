import { createHash } from 'node:crypto';
import {
  PHASE2_W2_INDEPENDENT_REVIEW_FIELDS,
  type Phase2W2IndependentReviewField,
} from './phase2-w2-review-fields';
export { PHASE2_W2_INDEPENDENT_REVIEW_FIELDS } from './phase2-w2-review-fields';
export type {
  Phase2W2IndependentReviewField,
  Phase2W2IndependentReviewOutcome,
  Phase2W2IndependentReviewValueType,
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

function canonicalTextValue(field: Phase2W2IndependentReviewField, value: string | null): string | null {
  if (value === null) return 'unresolved';
  if (typeof value !== 'string') return null;
  if (field === 'employer_ein') {
    const digits = value.replace(/[\s-]/g, '');
    if (digits === '') return 'text:';
    return /^\d{9}$/.test(digits) ? `text:${digits}` : null;
  }
  return `text:${value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US')}`;
}

/** Hashes a saved Form W-2 source value, binding it to the exact record and field. */
export function phase2W2ReportedValueDigest(args: {
  readonly w2RecordId: string;
  readonly sourceField: Phase2W2IndependentReviewField;
  readonly valueCents?: number | null;
  readonly valueCodes?: readonly string[] | null;
  readonly valueText?: string | null;
}): string | null {
  if (typeof args.w2RecordId !== 'string' || !args.w2RecordId.trim()) return null;
  const field = PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.find((candidate) => candidate.field === args.sourceField);
  if (!field) return null;
  let canonicalValue: string;
  if (field.valueType === 'occupation_codes') {
    if (!('valueCodes' in args)) return null;
    const codes = args.valueCodes;
    if (codes !== null && (!Array.isArray(codes)
      || codes.length > 2
      || codes.some((code) => typeof code !== 'string' || !/^\d{3}$/.test(code))
      || new Set(codes).size !== codes.length)) return null;
    canonicalValue = codes === null ? 'unresolved' : `codes:${[...codes].sort().join(',')}`;
  } else if (field.valueType === 'text') {
    if (!('valueText' in args)) return null;
    const text = canonicalTextValue(args.sourceField, args.valueText ?? null);
    if (text === null) return null;
    canonicalValue = text;
  } else {
    if (!('valueCents' in args)) return null;
    const value = args.valueCents;
    if (value !== null && (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)) return null;
    canonicalValue = value === null ? 'unresolved' : `cents:${value}`;
  }
  return createHash('sha256')
    .update(JSON.stringify([
      'phase2-w2-source-field-v1',
      args.w2RecordId,
      args.sourceField,
      canonicalValue,
    ]), 'utf8')
    .digest('hex');
}
