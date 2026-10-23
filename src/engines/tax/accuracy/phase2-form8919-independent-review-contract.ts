import { createHash } from 'node:crypto';
import {
  isPhase2Form8919IndependentReviewField,
  type Phase2Form8919IndependentReviewField,
  type Phase2Form8919IndependentReviewValue,
} from './phase2-form8919-review-fields';

export type {
  Phase2Form8919IndependentReviewField,
  Phase2Form8919IndependentReviewOutcome,
  Phase2Form8919IndependentReviewValue,
} from './phase2-form8919-review-fields';
export { PHASE2_FORM8919_INDEPENDENT_REVIEW_FIELDS } from './phase2-form8919-review-fields';

export interface Phase2Form8919IndependentSourceReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly linkedSourceCount: number | null;
  readonly currentComparisonCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnreconciledCount: number | null;
  readonly staleComparisonCount: number | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

function validValue(field: Phase2Form8919IndependentReviewField, value: Phase2Form8919IndependentReviewValue): boolean {
  if (field === 'firm_name') return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 180;
  if (field === 'federal_identification_number') {
    return typeof value === 'string' && /^(?:\d{2}-\d{7}|\d{3}-\d{2}-\d{4}|\d{9})$/.test(value.trim());
  }
  if (field === 'reason_code') return value === 'A' || value === 'C' || value === 'G' || value === 'H';
  if (field === 'irs_correspondence_date') {
    if (value === null) return true;
    if (typeof value !== 'string') return false;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }
  if (field === 'received_1099_misc_or_nec') return typeof value === 'boolean';
  if (field === 'form_ss8_filed_by_return_date') return value === null || typeof value === 'boolean';
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Hashes one 2025 Form 8919 employer value without storing the raw observation. */
export function phase2Form8919ReportedValueDigest(args: {
  readonly recipientFactId: string;
  readonly employerPage: number;
  readonly employerLine: number;
  readonly sourceField: Phase2Form8919IndependentReviewField;
  readonly value: Phase2Form8919IndependentReviewValue;
}): string | null {
  if (!args.recipientFactId.trim()
    || !Number.isInteger(args.employerPage) || args.employerPage < 1 || args.employerPage > 50
    || !Number.isInteger(args.employerLine) || args.employerLine < 1 || args.employerLine > 5
    || !isPhase2Form8919IndependentReviewField(args.sourceField)
    || !validValue(args.sourceField, args.value)) return null;
  const normalizedValue = args.sourceField === 'federal_identification_number'
    ? (args.value as string).replaceAll('-', '')
    : args.value;
  return createHash('sha256')
    .update(JSON.stringify([
      'phase2-form8919-source-field-v1',
      args.recipientFactId,
      args.employerPage,
      args.employerLine,
      args.sourceField,
      normalizedValue,
    ]), 'utf8')
    .digest('hex');
}
