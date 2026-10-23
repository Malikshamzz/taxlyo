import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS,
  phase3ReceiptFieldDigest,
  phase3ReceiptValueDigest,
} from '@/engines/tax/accuracy/phase3-receipts-independent-review-contract';
import { PHASE3_COGS_WORKPAPER_FIELDS } from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase3ReceiptIndependentReviewSummary } from '@/services/tax-engine/persisted-phase3-receipts-independent-review-service';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerUserId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const receiptRecordId = '00000000-0000-4000-8000-000000000201';
const businessId = '00000000-0000-4000-8000-000000000202';
const artifactId = '00000000-0000-4000-8000-000000000301';
const sourceDigest = 'a'.repeat(64);

function receipt(input: { readonly id?: string; readonly gross?: number; readonly workpaperReported?: boolean } = {}) {
  return {
    id: input.id ?? receiptRecordId,
    tax_profile_id: profileId,
    business_id: businessId,
    gross_sales_or_receipts_cents: input.gross ?? 500_000,
    returns_and_allowances_cents: 0,
    chargebacks_cents: 0,
    unreported_cash_receipts_cents: 0,
    payment_platform_gross_cents: 0,
    payment_platform_fees_deducted_cents: 0,
    nominee_distributions_cents: 0,
    cost_of_goods_sold_cents: 0,
    other_business_income_cents: 0,
    cogs_workpaper_reported: input.workpaperReported ?? false,
  };
}

function cogsReceipt() {
  const workpaperValues = {
    inventory_valuation_method: 'cost',
    other_inventory_valuation_method_explanation: null,
    quantities_costs_or_valuations_changed: false,
    quantities_costs_or_valuations_change_explanation: null,
    inventory_accounting_method_changed: false,
    beginning_inventory_cents: 1_050_000,
    prior_year_ending_inventory_cents: 1_050_000,
    prior_year_ending_inventory_not_applicable_reason: null,
    beginning_inventory_difference_explanation: null,
    purchases_cents: 820_000,
    personal_use_withdrawals_cents: 32_000,
    cost_of_labor_cents: 440_000,
    labor_includes_taxpayer_services: false,
    materials_and_supplies_cents: 260_000,
    other_costs_cents: 110_000,
    ending_inventory_cents: 1_300_000,
  };
  return {
    ...receipt({ workpaperReported: true }),
    cost_of_goods_sold_cents: 1_348_000,
    ...workpaperValues,
  };
}

function business(input: { readonly id?: string; readonly year?: number; readonly profileId?: string } = {}) {
  return {
    id: input.id ?? businessId,
    tax_profile_id: input.profileId ?? profileId,
    tax_year: input.year ?? 2025,
  };
}

function artifact(input: {
  readonly id?: string;
  readonly recordId?: string;
  readonly profileId?: string;
  readonly year?: number;
  readonly createdBy?: string;
  readonly documentOwner?: string;
  readonly linkDigest?: string;
  readonly documentDigest?: string;
  readonly sourceKind?: string;
} = {}) {
  return {
    id: input.id ?? artifactId,
    tax_profile_id: input.profileId ?? profileId,
    tax_year: input.year ?? 2025,
    source_record_table: 'tax_business_receipts',
    source_record_id: input.recordId ?? receiptRecordId,
    source_kind: input.sourceKind ?? 'schedule_c',
    evidence_status: 'uploaded_needs_review',
    created_by: input.createdBy ?? ownerUserId,
    sha256_at_link: input.linkDigest ?? sourceDigest,
    document_owner_user_id: input.documentOwner ?? ownerUserId,
    document_checksum_sha256: input.documentDigest ?? sourceDigest,
  };
}

function review(input: {
  readonly id?: string;
  readonly sequence?: number;
  readonly field?: string;
  readonly reportedCents?: number;
  readonly observedDigest?: string | null;
  readonly outcome?: string;
  readonly receiptId?: string;
  readonly artifactId?: string;
  readonly profileId?: string;
  readonly year?: number;
  readonly reviewer?: string;
  readonly role?: string;
  readonly sourceDocumentDigest?: string;
} = {}) {
  const field = input.field ?? 'gross_sales_or_receipts_cents';
  const recordId = input.receiptId ?? receiptRecordId;
  const reportedCents = input.reportedCents ?? (field === 'returns_and_allowances_cents' ? 0 : 500_000);
  const reportedDigest = phase3ReceiptValueDigest({
    taxProfileId: input.profileId ?? profileId,
    taxYear: input.year ?? 2025,
    receiptRecordId: recordId,
    sourceField: field as 'gross_sales_or_receipts_cents',
    valueCents: reportedCents,
  });
  const outcome = input.outcome ?? 'reviewer_matches_source';
  return {
    id: input.id ?? '00000000-0000-4000-8000-000000000401',
    review_sequence: input.sequence ?? 1,
    tax_profile_id: input.profileId ?? profileId,
    tax_year: input.year ?? 2025,
    receipt_record_id: recordId,
    source_artifact_id: input.artifactId ?? artifactId,
    source_field: field,
    reported_value_sha256: reportedDigest,
    observed_value_sha256: input.observedDigest === undefined
      ? (outcome === 'reviewer_unable_to_reconcile' ? null : reportedDigest)
      : input.observedDigest,
    source_document_sha256: input.sourceDocumentDigest ?? sourceDigest,
    review_outcome: outcome,
    reviewer_role: input.role ?? 'tax-reviewer',
    reviewed_by: input.reviewer ?? reviewerId,
  };
}

function fieldReview(record: Record<string, unknown>, field: string, sequence: number) {
  const reportedDigest = phase3ReceiptFieldDigest({
    taxProfileId: profileId,
    taxYear: 2025,
    receiptRecordId: String(record.id),
    sourceField: field as (typeof PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS)[number]['field'],
    value: record[field],
  });
  return {
    id: `cogs-review-${sequence}`,
    review_sequence: sequence,
    tax_profile_id: profileId,
    tax_year: 2025,
    receipt_record_id: String(record.id),
    source_artifact_id: artifactId,
    source_field: field,
    reported_value_sha256: reportedDigest,
    observed_value_sha256: reportedDigest,
    source_document_sha256: sourceDigest,
    review_outcome: 'reviewer_matches_source',
    reviewer_role: 'tax-reviewer',
    reviewed_by: reviewerId,
  };
}

function loadInput(input: {
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly artifactLoadStatus?: 'loaded' | 'unavailable';
  readonly receipts?: readonly Record<string, unknown>[];
  readonly businesses?: readonly Record<string, unknown>[];
  readonly rows?: readonly Record<string, unknown>[];
} = {}) {
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase3_receipts_independent_reviews: input.rows ?? [],
  });
  return {
    queries,
    promise: loadPersistedPhase3ReceiptIndependentReviewSummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: 2025,
      ownerUserId,
      receiptRecords: input.receipts ?? [receipt()],
      businesses: input.businesses ?? [business()],
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? [artifact()],
      },
    }),
  };
}

describe('persisted Phase 3 independent Schedule C receipt review summary', () => {
  beforeEach(() => vi.clearAllMocks());

  it('counts only the latest field comparisons and returns counts without saved amounts or digests', async () => {
    const { promise, queries } = loadInput({
      rows: [
        review({ id: 'review-2', sequence: 2, outcome: 'reviewer_conflicts_with_source', observedDigest: 'b'.repeat(64) }),
        review({ id: 'review-1', sequence: 1 }),
        review({
          id: 'review-3',
          sequence: 3,
          field: 'returns_and_allowances_cents',
          reportedCents: 0,
          outcome: 'reviewer_unable_to_reconcile',
        }),
      ],
    });
    const { summary } = await promise;

    expect(summary).toMatchObject({
      loadStatus: 'loaded',
      linkedReceiptSourceCount: 1,
      currentComparisonCount: 2,
      currentMatchCount: 0,
      currentConflictCount: 1,
      currentUnreconciledCount: 1,
      staleComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('1 current Phase 3 receipt comparison(s) report a conflict with the linked source.');
    expect(summary.blockers).toContain('1 current Phase 3 receipt comparison(s) could not be reconciled to the linked source.');
    expect(summary.blockers).toContain('Selected Phase 3 receipt amount comparisons do not establish gross-receipts completeness, information-return classification, expense treatment, Schedule C net profit, or Schedule SE tax.');
    expect(JSON.stringify(summary)).not.toContain(sourceDigest);
    expect(JSON.stringify(summary)).not.toContain('500000');
    expect(queries.map((query) => query.table)).toEqual([
      'tax_phase3_fact_intake_events',
      'tax_phase3_receipts_independent_reviews',
    ]);
    expect(queries[0]?.columns).not.toContain('gross_sales_or_receipts_cents');
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2025 });
  });

  it('marks an edited amount or changed linked document digest stale and never uses an older match', async () => {
    const factStale = await loadInput({
      receipts: [receipt({ gross: 550_000 })],
      rows: [review({ id: 'review-1', sequence: 1 }), review({ id: 'review-2', sequence: 2 })],
    }).promise;
    expect(factStale.summary).toMatchObject({ currentComparisonCount: 0, staleComparisonCount: 1, verifiedFactCount: 0 });

    const documentStale = await loadInput({
      rows: [review({ sourceDocumentDigest: 'c'.repeat(64) })],
    }).promise;
    expect(documentStale.summary).toMatchObject({ currentComparisonCount: 0, staleComparisonCount: 1, verifiedFactCount: 0 });
  });

  it('rejects self-review, wrong reviewer roles, cross-year businesses, and invalid source links', async () => {
    const invalidReviews = await loadInput({
      rows: [
        review({ reviewer: ownerUserId }),
        review({ id: 'review-2', sequence: 2, field: 'returns_and_allowances_cents', reportedCents: 0, role: 'support-admin' }),
      ],
    }).promise;
    expect(invalidReviews.summary.currentComparisonCount).toBe(0);
    expect(invalidReviews.summary.blockers).toContain('One or more Phase 3 receipt comparisons did not match the owner, year, reviewer role, receipt row, or linked source.');

    const invalidBusiness = await loadInput({ businesses: [business({ year: 2024 })] }).promise;
    expect(invalidBusiness.summary.linkedReceiptSourceCount).toBe(0);
    expect(invalidBusiness.summary.verifiedFactCount).toBe(0);

    const invalidArtifact = await loadInput({ artifacts: [artifact({ documentDigest: 'c'.repeat(64) })] }).promise;
    expect(invalidArtifact.summary).toMatchObject({ linkedReceiptSourceCount: 0, currentComparisonCount: 0, verifiedFactCount: 0 });
    expect(invalidArtifact.summary.blockers).toContain('One or more Phase 3 receipt source links did not match the owner, year, receipt row, business, or immutable document checksum.');
  });

  it('fails closed when source artifacts or the reviewer ledger cannot be loaded', async () => {
    const noLinks = await loadInput({ artifacts: [] }).promise;
    expect(noLinks.summary).toMatchObject({
      loadStatus: 'loaded',
      linkedReceiptSourceCount: 0,
      currentComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });

    const unavailableArtifacts = await loadInput({ artifactLoadStatus: 'unavailable' }).promise;
    expect(unavailableArtifacts.summary).toMatchObject({
      loadStatus: 'unavailable',
      linkedReceiptSourceCount: null,
      currentComparisonCount: null,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });

    const explicitlyUnprovidedWorkpaper = await loadInput({
      receipts: [receipt({ workpaperReported: true })],
      rows: [],
    }).promise;
    expect(explicitlyUnprovidedWorkpaper.summary).toMatchObject({
      cogsWorkpaperReportedRecordCount: 1,
      cogsWorkpaperCompleteRecordCount: 0,
      cogsWorkpaperIncompleteRecordCount: 1,
      cogsWorkpaperCurrentComparisonCount: 0,
      cogsWorkpaperCurrentMatchCount: 0,
    });

    const allFields = PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS.map((field) => field.field);
    expect(allFields).toHaveLength(25);
    expect(allFields.slice(9)).toHaveLength(PHASE3_COGS_WORKPAPER_FIELDS.length);
  });

  it('retains only current independent matches for the same Schedule C source artifact', async () => {
    const record = cogsReceipt();
    const fieldRows = [
      fieldReview(record, 'cost_of_goods_sold_cents', 1),
      ...PHASE3_COGS_WORKPAPER_FIELDS.map((field, index) => fieldReview(record, field.column, index + 2)),
    ];
    const result = await loadInput({ receipts: [record], rows: fieldRows }).promise;

    expect(result.summary).toMatchObject({
      cogsWorkpaperReportedRecordCount: 1,
      cogsWorkpaperCompleteRecordCount: 1,
      cogsWorkpaperCurrentMatchCount: PHASE3_COGS_WORKPAPER_FIELDS.length,
    });
    expect(result.currentCogsSourceFieldMatches).toHaveLength(PHASE3_COGS_WORKPAPER_FIELDS.length + 1);
    expect(result.currentCogsSourceFieldMatches.every((match) =>
      match.receiptRecordId === receiptRecordId && match.sourceArtifactId === artifactId,
    )).toBe(true);
    expect(result.currentCogsSourceFieldMatches.map((match) => match.sourceField)).toContain('cost_of_goods_sold_cents');
    expect(JSON.stringify(result.currentCogsSourceFieldMatches)).not.toContain('1348000');
  });
});
