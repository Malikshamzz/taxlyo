import { describe, expect, it } from 'vitest';
import { PHASE3_COGS_WORKPAPER_FIELDS } from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';
import { PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN } from './fixtures/phase3-5-independent-golden-locks';
import {
  reviewPersistedPhase3CogsWorkpaper,
  type Phase3CogsSourceFieldMatch,
} from '@/services/tax-engine/phase3-persisted-cogs-workpaper-adapter';

const taxProfileId = 'profile-1';
const businessId = 'business-1';
const receiptRecordId = 'receipt-1';
const sourceArtifactId = 'schedule-c-source-1';
const golden = PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN;

function currentMatches(): Phase3CogsSourceFieldMatch[] {
  return [
    { receiptRecordId, sourceArtifactId, sourceField: 'cost_of_goods_sold_cents' },
    ...PHASE3_COGS_WORKPAPER_FIELDS.map((field) => ({
      receiptRecordId,
      sourceArtifactId,
      sourceField: field.column,
    })),
  ];
}

function persistedReceipt(overrides: Record<string, unknown> = {}) {
  return {
    id: receiptRecordId,
    tax_profile_id: taxProfileId,
    business_id: businessId,
    cogs_workpaper_reported: true,
    cost_of_goods_sold_cents: golden.expected.candidateLine42Cents,
    ...Object.fromEntries(PHASE3_COGS_WORKPAPER_FIELDS.map((field) => [field.column, golden.input[field.key]])),
    ...overrides,
  };
}

function review(overrides: {
  readonly receiptRecords?: readonly Record<string, unknown>[];
  readonly businessRecords?: readonly Record<string, unknown>[];
  readonly currentFieldMatches?: readonly Phase3CogsSourceFieldMatch[];
  readonly receiptRecordId?: string;
} = {}) {
  const receiptRecords = overrides.receiptRecords ?? [persistedReceipt()];
  const businessRecords = overrides.businessRecords ?? [{
    id: businessId,
    tax_profile_id: taxProfileId,
    tax_year: 2025,
  }];
  return reviewPersistedPhase3CogsWorkpaper({
    taxProfileId,
    taxYear: 2025,
    receiptRecordId: overrides.receiptRecordId ?? receiptRecordId,
    receiptRecords,
    businessRecords,
    currentFieldMatches: overrides.currentFieldMatches ?? currentMatches(),
  });
}

describe('persisted Phase 3 Schedule C COGS workpaper adapter', () => {
  it('invokes review-only arithmetic only with one current source matching every Part III field and line 4', () => {
    const result = review();

    expect(result).toMatchObject({
      status: 'needs_review',
      sourceReviewComplete: true,
      arithmeticInvoked: true,
      worksheetStatus: 'needs_review',
      line42Reconciliation: 'match',
      calculationPermitted: false,
    });
    expect(JSON.stringify(result)).not.toContain(String(golden.expected.candidateLine42Cents));
    expect(JSON.stringify(result)).not.toContain('candidateLine42Cents');
    expect(JSON.stringify(result)).not.toContain('lineValues');
  });

  it('reports a line 42 discrepancy without returning either amount', () => {
    const result = review({
      receiptRecords: [persistedReceipt({ cost_of_goods_sold_cents: 0 })],
    });

    expect(result.line42Reconciliation).toBe('mismatch');
    expect(result.calculationPermitted).toBe(false);
    expect(JSON.stringify(result)).not.toContain(String(golden.expected.candidateLine42Cents));
  });

  it('fails closed when a field is missing, stale, or matched across separate artifacts', () => {
    const missingField = review({ currentFieldMatches: currentMatches().slice(1) });
    expect(missingField).toMatchObject({
      status: 'needs_review',
      sourceReviewComplete: false,
      arithmeticInvoked: false,
      line42Reconciliation: 'not_evaluated',
    });

    const splitArtifacts = currentMatches().map((match, index) => index === 0
      ? { ...match, sourceArtifactId: 'other-source' }
      : match);
    const splitArtifactResult = review({ currentFieldMatches: splitArtifacts });
    expect(splitArtifactResult.arithmeticInvoked).toBe(false);
    expect(splitArtifactResult.sourceReviewComplete).toBe(false);
  });

  it('blocks duplicate business workpapers and malformed ownership links', () => {
    const duplicateBusinessWorkpaper = review({
      receiptRecords: [persistedReceipt(), { ...persistedReceipt(), id: 'receipt-2' }],
    });
    expect(duplicateBusinessWorkpaper).toMatchObject({
      status: 'invalid_input',
      arithmeticInvoked: false,
      line42Reconciliation: 'not_evaluated',
    });

    const mismatchedOwner = review({ receiptRecords: [persistedReceipt({ tax_profile_id: 'other-profile' })] });
    expect(mismatchedOwner.status).toBe('invalid_input');
    expect(mismatchedOwner.arithmeticInvoked).toBe(false);
  });

  it('keeps taxpayer labor and inventory accounting-method changes from producing a candidate', () => {
    const taxpayerLabor = review({
      receiptRecords: [persistedReceipt({ labor_includes_taxpayer_services: true })],
    });
    expect(taxpayerLabor).toMatchObject({
      status: 'needs_review',
      sourceReviewComplete: true,
      arithmeticInvoked: true,
      line42Reconciliation: 'blocked',
    });

    const accountingChange = review({
      receiptRecords: [persistedReceipt({ inventory_accounting_method_changed: true })],
    });
    expect(accountingChange.line42Reconciliation).toBe('blocked');
  });

  it('does not coerce unsafe or negative reported money into a worksheet value', () => {
    const unsafe = review({
      receiptRecords: [persistedReceipt({ purchases_cents: Number.MAX_SAFE_INTEGER + 1 })],
    });
    expect(unsafe.status).toBe('invalid_input');
    expect(unsafe.line42Reconciliation).toBe('not_evaluated');
  });
});
