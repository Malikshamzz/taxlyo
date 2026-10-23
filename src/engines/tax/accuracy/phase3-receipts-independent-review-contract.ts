import { createHash } from 'node:crypto';
import { PHASE3_COGS_WORKPAPER_FIELDS } from './phase3-cogs-workpaper-contract';

const RECEIPT_AMOUNT_FIELDS = [
  { field: 'gross_sales_or_receipts_cents', label: 'Gross sales or receipts', kind: 'cents' },
  { field: 'returns_and_allowances_cents', label: 'Returns and allowances', kind: 'cents' },
  { field: 'chargebacks_cents', label: 'Chargebacks', kind: 'cents' },
  { field: 'unreported_cash_receipts_cents', label: 'Unreported cash receipts', kind: 'cents' },
  { field: 'payment_platform_gross_cents', label: 'Payment platform gross', kind: 'cents' },
  { field: 'payment_platform_fees_deducted_cents', label: 'Payment platform fees deducted', kind: 'cents' },
  { field: 'nominee_distributions_cents', label: 'Nominee distributions', kind: 'cents' },
  { field: 'cost_of_goods_sold_cents', label: 'Cost of goods sold reported', kind: 'cents' },
  { field: 'other_business_income_cents', label: 'Other business income', kind: 'cents' },
] as const;

export const PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS = [
  ...RECEIPT_AMOUNT_FIELDS,
  ...PHASE3_COGS_WORKPAPER_FIELDS.map((field) => ({
    field: field.column,
    label: field.label,
    kind: field.reviewKind,
    nullable: true,
    ...('options' in field ? { options: field.options } : {}),
  })),
] as const;

export type Phase3ReceiptIndependentReviewField =
  (typeof PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS)[number]['field'];

export type Phase3ReceiptIndependentReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';

export type Phase3CogsArithmeticReviewStatus = 'loaded' | 'unavailable' | 'not_applicable' | 'unsupported';

export interface Phase3ReceiptIndependentSourceReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly linkedReceiptSourceCount: number | null;
  readonly currentComparisonCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnreconciledCount: number | null;
  readonly staleComparisonCount: number | null;
  readonly cogsWorkpaperReportedRecordCount: number | null;
  readonly cogsWorkpaperCompleteRecordCount: number | null;
  readonly cogsWorkpaperIncompleteRecordCount: number | null;
  readonly cogsWorkpaperCurrentComparisonCount: number | null;
  readonly cogsWorkpaperCurrentMatchCount: number | null;
  readonly cogsWorkpaperCurrentConflictCount: number | null;
  readonly cogsWorkpaperCurrentUnreconciledCount: number | null;
  readonly cogsWorkpaperStaleComparisonCount: number | null;
  /** Server-calculated Part III arithmetic summary; candidate dollar values are never returned. */
  readonly cogsArithmeticReviewStatus?: Phase3CogsArithmeticReviewStatus;
  readonly cogsArithmeticInvocationCount?: number | null;
  readonly cogsLine42CandidateCount?: number | null;
  readonly cogsLine42MatchCount?: number | null;
  readonly cogsLine42MismatchCount?: number | null;
  readonly cogsArithmeticBlockedCount?: number | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

/** Hashes one typed value with its owner, tax year, receipt row, and field identity. */
export function phase3ReceiptFieldDigest(args: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly receiptRecordId: string;
  readonly sourceField: Phase3ReceiptIndependentReviewField;
  readonly value: unknown;
}): string | null {
  if (!args.taxProfileId.trim() || !args.receiptRecordId.trim()) return null;
  if (!Number.isInteger(args.taxYear) || args.taxYear < 2024 || args.taxYear > 2026) return null;
  if (!PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS.some((item) => item.field === args.sourceField)) return null;
  const definition = PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS.find((item) => item.field === args.sourceField);
  if (!definition) return null;

  let canonicalValue: string;
  if (args.value === null) {
    if (!('nullable' in definition) || definition.nullable !== true) return null;
    canonicalValue = 'null';
  } else if (definition.kind === 'cents') {
    const raw = typeof args.value === 'number' || typeof args.value === 'string' ? String(args.value) : '';
    if (!/^\+?\d+$/.test(raw)) return null;
    const cents = BigInt(raw);
    if (cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    canonicalValue = `cents:${cents}`;
  } else if (definition.kind === 'boolean') {
    if (typeof args.value !== 'boolean') return null;
    canonicalValue = `boolean:${args.value ? 'true' : 'false'}`;
  } else if (definition.kind === 'choice') {
    if (typeof args.value !== 'string' || !('options' in definition)
      || !definition.options?.some((option) => option === args.value)) return null;
    canonicalValue = `choice:${args.value}`;
  } else {
    if (typeof args.value !== 'string' || args.value.length > 500) return null;
    canonicalValue = `text:${args.value}`;
  }

  return createHash('sha256')
    .update(JSON.stringify([
      'phase3-receipt-independent-source-field-v1',
      args.taxProfileId,
      args.taxYear,
      args.receiptRecordId,
      args.sourceField,
      canonicalValue,
    ]), 'utf8')
    .digest('hex');
}

/** Backward-compatible amount digest used by existing receipt-review fixtures. */
export function phase3ReceiptValueDigest(args: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly receiptRecordId: string;
  readonly sourceField: Phase3ReceiptIndependentReviewField;
  readonly valueCents: number;
}): string | null {
  return phase3ReceiptFieldDigest({ ...args, value: args.valueCents });
}
