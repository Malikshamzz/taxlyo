import {
  PHASE3_COGS_WORKPAPER_FIELDS,
  type Phase3CogsWorkpaperColumn,
} from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';
import {
  calculateFederalScheduleCCogsWorksheet2025,
  type FederalScheduleCCogsWorksheet2025Result,
} from '@/engines/tax/accuracy/federal-schedule-c-cogs-worksheet-2025';
import type { Phase3ReceiptIndependentReviewField } from '@/engines/tax/accuracy/phase3-receipts-independent-review-contract';

type Row = Readonly<Record<string, unknown>>;

export interface Phase3CogsSourceFieldMatch {
  readonly receiptRecordId: string;
  readonly sourceArtifactId: string;
  readonly sourceField: Phase3ReceiptIndependentReviewField;
}

export interface Phase3PersistedCogsWorkpaperReview {
  readonly status: 'not_reported' | 'needs_review' | 'invalid_input' | 'unsupported';
  readonly sourceReviewComplete: boolean;
  readonly arithmeticInvoked: boolean;
  readonly worksheetStatus: FederalScheduleCCogsWorksheet2025Result['status'] | null;
  readonly line42Reconciliation: 'match' | 'mismatch' | 'blocked' | 'not_evaluated';
  readonly calculationPermitted: false;
  readonly blockers: readonly string[];
}

const REQUIRED_SOURCE_FIELDS = [
  'cost_of_goods_sold_cents',
  ...PHASE3_COGS_WORKPAPER_FIELDS.map((field) => field.column),
] as const satisfies readonly (Phase3ReceiptIndependentReviewField | Phase3CogsWorkpaperColumn)[];

const REQUIRED_SOURCE_FIELD_SET = new Set<string>(REQUIRED_SOURCE_FIELDS);
const MAX_SAFE_CENTS = BigInt(Number.MAX_SAFE_INTEGER);
const WORKSHEET_INTERNAL_SOURCE_REVIEW_BLOCKERS = new Set([
  'This 2025 Schedule C Part III worksheet is reported-input arithmetic only; no amount is approved for a return calculation.',
  'Inventory valuation-method eligibility and the reported inventory, purchases, labor, materials, and other costs are not independently source-reviewed here.',
]);
const SOURCE_MATCH_LIMITATION = 'The independent field matches establish transcription only; no amount is approved for return calculation, and inventory-method eligibility, accounting-method treatment, capitalization and uniform-capitalization rules, expense duplication, and tax treatment remain under review.';

function result(input: Omit<Phase3PersistedCogsWorkpaperReview, 'calculationPermitted'>): Phase3PersistedCogsWorkpaperReview {
  return { ...input, calculationPermitted: false };
}

function parseNonNegativeSafeCents(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value !== 'string' || !/^\+?\d+$/.test(value.trim())) return null;
  try {
    const cents = BigInt(value.trim());
    return cents <= MAX_SAFE_CENTS ? Number(cents) : null;
  } catch {
    return null;
  }
}

function normalizeWorkpaperInput(field: (typeof PHASE3_COGS_WORKPAPER_FIELDS)[number], value: unknown): unknown {
  if (field.inputKind === 'nullableMoney') {
    if (value === null || value === undefined) return value ?? null;
    return parseNonNegativeSafeCents(value) ?? value;
  }
  return value === undefined ? null : value;
}

function buildWorksheetInput(record: Row): Record<string, unknown> {
  const input: Record<string, unknown> = { taxYear: 2025, returnForm: '1040' };
  for (const field of PHASE3_COGS_WORKPAPER_FIELDS) {
    input[field.key] = normalizeWorkpaperInput(field, record[field.column]);
  }
  return input;
}

function reviewBlockers(blockers: readonly string[]): string[] {
  return [
    ...blockers.filter((blocker) => !WORKSHEET_INTERNAL_SOURCE_REVIEW_BLOCKERS.has(blocker)),
    SOURCE_MATCH_LIMITATION,
  ];
}

/**
 * Replays only the 2025 Schedule C Part III arithmetic for a current persisted
 * receipt row after one immutable Schedule C artifact has current independent
 * matches for all 16 workpaper fields and the reported Schedule C line 4.
 * It returns no dollar values and can never authorize a return calculation.
 */
export function reviewPersistedPhase3CogsWorkpaper(input: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly receiptRecordId: string;
  readonly receiptRecords: readonly Row[];
  readonly businessRecords: readonly Row[];
  readonly currentFieldMatches: readonly Phase3CogsSourceFieldMatch[];
}): Phase3PersistedCogsWorkpaperReview {
  if (!Number.isInteger(input.taxYear) || input.taxYear !== 2025) {
    return result({
      status: 'unsupported',
      sourceReviewComplete: false,
      arithmeticInvoked: false,
      worksheetStatus: null,
      line42Reconciliation: 'not_evaluated',
      blockers: ['Only the 2025 Schedule C Part III worksheet is implemented; no other year is estimated.'],
    });
  }
  if (typeof input.taxProfileId !== 'string' || input.taxProfileId.trim().length === 0
    || typeof input.receiptRecordId !== 'string' || input.receiptRecordId.trim().length === 0) {
    return result({
      status: 'invalid_input',
      sourceReviewComplete: false,
      arithmeticInvoked: false,
      worksheetStatus: null,
      line42Reconciliation: 'not_evaluated',
      blockers: ['A persisted Schedule C COGS review requires an owner, receipt, and tax-year identity.'],
    });
  }

  const receiptRows = input.receiptRecords.filter((row) => row.id === input.receiptRecordId);
  if (receiptRows.length !== 1) {
    return result({
      status: 'invalid_input',
      sourceReviewComplete: false,
      arithmeticInvoked: false,
      worksheetStatus: null,
      line42Reconciliation: 'not_evaluated',
      blockers: ['The persisted Schedule C receipt snapshot has a missing or duplicate row identity.'],
    });
  }
  const receiptRecord = receiptRows[0]!;
  if (receiptRecord.cogs_workpaper_reported !== true) {
    return result({
      status: 'not_reported',
      sourceReviewComplete: false,
      arithmeticInvoked: false,
      worksheetStatus: null,
      line42Reconciliation: 'not_evaluated',
      blockers: [],
    });
  }

  const businessId = receiptRecord.business_id;
  if (typeof businessId !== 'string' || receiptRecord.tax_profile_id !== input.taxProfileId) {
    return result({
      status: 'invalid_input',
      sourceReviewComplete: false,
      arithmeticInvoked: false,
      worksheetStatus: null,
      line42Reconciliation: 'not_evaluated',
      blockers: ['The persisted Schedule C COGS row does not match its owner-scoped business identity.'],
    });
  }
  const receiptRowsForBusiness = input.receiptRecords.filter((row) => row.business_id === businessId);
  const businessRows = input.businessRecords.filter((row) => row.id === businessId);
  if (receiptRowsForBusiness.length !== 1 || businessRows.length !== 1
    || businessRows[0]?.tax_profile_id !== input.taxProfileId
    || Number(businessRows[0]?.tax_year) !== input.taxYear) {
    return result({
      status: 'invalid_input',
      sourceReviewComplete: false,
      arithmeticInvoked: false,
      worksheetStatus: null,
      line42Reconciliation: 'not_evaluated',
      blockers: ['The persisted Schedule C COGS row has a missing, duplicate, or mismatched owner/year business link.'],
    });
  }

  const matchesByArtifact = new Map<string, Set<string>>();
  const seenMatchKeys = new Set<string>();
  for (const match of input.currentFieldMatches) {
    if (match.receiptRecordId !== input.receiptRecordId) continue;
    if (typeof match.sourceArtifactId !== 'string' || match.sourceArtifactId.trim().length === 0
      || !REQUIRED_SOURCE_FIELD_SET.has(match.sourceField)) {
      return result({
        status: 'invalid_input',
        sourceReviewComplete: false,
        arithmeticInvoked: false,
        worksheetStatus: null,
        line42Reconciliation: 'not_evaluated',
        blockers: ['The current Schedule C COGS source-comparison snapshot contains a malformed field identity.'],
      });
    }
    const matchKey = `${match.sourceArtifactId}:${match.sourceField}`;
    if (seenMatchKeys.has(matchKey)) {
      return result({
        status: 'invalid_input',
        sourceReviewComplete: false,
        arithmeticInvoked: false,
        worksheetStatus: null,
        line42Reconciliation: 'not_evaluated',
        blockers: ['The current Schedule C COGS source-comparison snapshot contains a duplicate match identity.'],
      });
    }
    seenMatchKeys.add(matchKey);
    const fields = matchesByArtifact.get(match.sourceArtifactId) ?? new Set<string>();
    fields.add(match.sourceField);
    matchesByArtifact.set(match.sourceArtifactId, fields);
  }

  const matchedArtifactId = [...matchesByArtifact.entries()]
    .find(([, fields]) => REQUIRED_SOURCE_FIELDS.every((field) => fields.has(field)))?.[0];
  if (!matchedArtifactId) {
    return result({
      status: 'needs_review',
      sourceReviewComplete: false,
      arithmeticInvoked: false,
      worksheetStatus: null,
      line42Reconciliation: 'not_evaluated',
      blockers: ['A single current Schedule C source document does not have independent matches for all Part III fields and the reported line 4 amount.'],
    });
  }

  const worksheet = calculateFederalScheduleCCogsWorksheet2025(buildWorksheetInput(receiptRecord));
  if (worksheet.status !== 'needs_review') {
    return result({
      status: worksheet.status,
      sourceReviewComplete: true,
      arithmeticInvoked: true,
      worksheetStatus: worksheet.status,
      line42Reconciliation: 'not_evaluated',
      blockers: reviewBlockers(worksheet.blockers),
    });
  }
  if (worksheet.candidateLine42Cents === null) {
    return result({
      status: 'needs_review',
      sourceReviewComplete: true,
      arithmeticInvoked: true,
      worksheetStatus: worksheet.status,
      line42Reconciliation: 'blocked',
      blockers: reviewBlockers(worksheet.blockers),
    });
  }

  const reportedLine42Cents = parseNonNegativeSafeCents(receiptRecord.cost_of_goods_sold_cents);
  if (reportedLine42Cents === null) {
    return result({
      status: 'invalid_input',
      sourceReviewComplete: true,
      arithmeticInvoked: true,
      worksheetStatus: worksheet.status,
      line42Reconciliation: 'not_evaluated',
      blockers: ['The persisted Schedule C line 4 amount is not safe, non-negative integer cents.'],
    });
  }

  const matchesReportedLine4 = worksheet.candidateLine42Cents === reportedLine42Cents;
  return result({
    status: 'needs_review',
    sourceReviewComplete: true,
    arithmeticInvoked: true,
    worksheetStatus: worksheet.status,
    line42Reconciliation: matchesReportedLine4 ? 'match' : 'mismatch',
    blockers: [
      ...reviewBlockers(worksheet.blockers),
      matchesReportedLine4
        ? 'The Schedule C Part III line 42 arithmetic matches the independently reviewed reported line 4 amount; tax treatment and return use remain unsupported.'
        : 'The Schedule C Part III line 42 arithmetic differs from the independently reviewed reported line 4 amount; the discrepancy requires resolution.',
    ],
  });
}
