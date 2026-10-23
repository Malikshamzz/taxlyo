import { describe, expect, it, vi } from 'vitest';
import { createPhase3FactValueDigest } from '@/services/tax-engine/phase3-source-review-contract';

vi.mock('server-only', () => ({}));

import {
  loadPersistedPhase345FactReview,
  loadPersistedPhase345FactSnapshot,
} from '@/services/tax-engine/persisted-phase345-review-service';
import { PHASE3_PERSISTED_ENGINE_MAPPING_RELEASE_BLOCKERS } from '@/services/tax-engine/phase3-persisted-engine-mapping';

type QueryFilter =
  | { readonly operator: 'eq'; readonly column: string; readonly value: string | number }
  | { readonly operator: 'in'; readonly column: string; readonly values: readonly (string | number)[] }
  | { readonly operator: 'gt'; readonly column: string; readonly value: string | number };

interface QueryRecord {
  readonly table: string;
  readonly columns: string;
  readonly filters: QueryFilter[];
}

function createSupabaseDouble(rowsByTable: Readonly<Record<string, readonly Record<string, unknown>[]>>) {
  const queries: QueryRecord[] = [];
  const orderedRowsCache = new Map<string, Record<string, unknown>[]>();
  const client = {
    from(table: string) {
      return {
        select(columns: string) {
          const queryRecord: QueryRecord = { table, columns, filters: [] };
          queries.push(queryRecord);
          let orderColumn: string | null = null;
          let orderAscending = true;
          let rangeStart = 0;
          let rangeEnd = Number.MAX_SAFE_INTEGER;
          const query: Record<string, unknown> = {
            eq(column: string, value: string | number) {
              queryRecord.filters.push({ operator: 'eq', column, value });
              return query;
            },
            in(column: string, values: readonly (string | number)[]) {
              queryRecord.filters.push({ operator: 'in', column, values });
              return query;
            },
            gt(column: string, value: string | number) {
              queryRecord.filters.push({ operator: 'gt', column, value });
              return query;
            },
            order(column: string, options: { readonly ascending: boolean }) {
              orderColumn = column;
              orderAscending = options.ascending;
              return query;
            },
            range(from: number, to: number) {
              rangeStart = from;
              rangeEnd = to;
              return query;
            },
            then(resolve: (value: { data: Record<string, unknown>[]; error: null }) => unknown, reject?: (reason: unknown) => unknown) {
              const cursorFilter = queryRecord.filters.find((filter) => filter.operator === 'gt');
              const baseFilters = queryRecord.filters.filter((filter) => filter.operator !== 'gt');
              const cacheKey = JSON.stringify([table, baseFilters, orderColumn, orderAscending]);
              let orderedRows = orderedRowsCache.get(cacheKey);
              if (!orderedRows) {
                orderedRows = [...(rowsByTable[table] ?? [])].filter((row) => baseFilters.every((filter) =>
                  filter.operator === 'eq'
                    ? row[filter.column] === filter.value
                    : filter.values.includes(row[filter.column] as string | number),
                ));
                if (orderColumn) {
                  orderedRows = orderedRows.sort((left, right) => {
                    const a = left[orderColumn as string];
                    const b = right[orderColumn as string];
                    const result = typeof a === 'number' && typeof b === 'number'
                      ? a - b
                      : String(a).localeCompare(String(b));
                    return result * (orderAscending ? 1 : -1);
                  });
                }
                orderedRowsCache.set(cacheKey, orderedRows);
              }
              let cursorStart = rangeStart;
              if (cursorFilter?.operator === 'gt') {
                let low = 0;
                let high = orderedRows.length;
                while (low < high) {
                  const middle = Math.floor((low + high) / 2);
                  const left = orderedRows[middle]?.[cursorFilter.column];
                  const comparison = typeof left === 'number' && typeof cursorFilter.value === 'number'
                    ? left - cursorFilter.value
                    : String(left).localeCompare(String(cursorFilter.value));
                  if (comparison <= 0) low = middle + 1;
                  else high = middle;
                }
                cursorStart = low + rangeStart;
              }
              const rows = orderedRows.slice(cursorStart, cursorStart + rangeEnd - rangeStart + 1).map((row) => Object.fromEntries(
                columns.split(',').filter((column) => column in row).map((column) => [column, row[column]]),
              ));
              return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
            },
          };
          return query;
        },
      };
    },
  };

  return { client: client as never, queries };
}

const profileId = 'profile-1';
const businessId = 'business-1';
const taxYear = 2025;

const businessRow = {
  id: businessId,
  tax_profile_id: profileId,
  tax_year: taxYear,
  business_name: 'Example Consulting',
  recipient: 'primary',
  entity_type: 'sole_proprietorship',
  activity_type: 'consulting',
  accounting_method: 'cash',
  is_specified_service_trade_or_business: false,
  uses_agricultural_or_horticultural_cooperative: false,
};

function sourceReviewRow(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    id: 'review-1',
    review_sequence: 1,
    tax_profile_id: profileId,
    tax_year: taxYear,
    source_record_table: 'tax_business_expenses',
    source_record_id: 'expense-1',
    source_artifact_id: 'artifact-1',
    source_field: 'gross_amount_cents',
    fact_value_sha256: createPhase3FactValueDigest({
      table: 'tax_business_expenses',
      recordId: 'expense-1',
      field: 'gross_amount_cents',
      value: 10_000,
    }),
    review_outcome: 'taxpayer_matches_source',
    reviewed_by: 'user-1',
    created_at: '2026-10-08T00:00:00.000Z',
    ...overrides,
  };
}

function expenseRow(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    id: 'expense-1',
    tax_profile_id: profileId,
    business_id: businessId,
    category: 'supplies',
    gross_amount_cents: 10_000,
    business_use_percentage: 100,
    deductible_amount_cents: 10_000,
    documentation_verified: false,
    is_personal_disallowed: false,
    capitalization_required: false,
    ...overrides,
  };
}

describe('persisted Phase 3 review service', () => {
  it('scopes queries by profile, year, and selected business and blocks malformed facts', async () => {
    const { client, queries } = createSupabaseDouble({
      tax_businesses: [businessRow, { ...businessRow, id: 'other-business', tax_profile_id: 'other-profile' }],
      tax_business_expenses: [expenseRow({ category: 'invalid-category' }), expenseRow({ id: 'other-expense', business_id: 'other-business' })],
      tax_phase3_fact_source_reviews: [sourceReviewRow()],
    });

    const snapshot = await loadPersistedPhase345FactSnapshot(client, profileId, taxYear);

    expect(snapshot.review.loadStatus).toBe('loaded');
    expect(snapshot.review.calculationPermitted).toBe(false);
    expect(snapshot.review.releaseBlockers).toEqual(expect.arrayContaining([...PHASE3_PERSISTED_ENGINE_MAPPING_RELEASE_BLOCKERS]));
    expect(snapshot.review.dataQualityBlockers).toContain('tax_business_expenses row 1.category must be a supported Schedule C expense category.');
    expect(snapshot.recordsByTable.tax_business_expenses).toHaveLength(1);
    expect(snapshot.review.recordCounts.phase3.expenses).toBe(1);
    expect(snapshot.phase3SourceReviews).toHaveLength(1);
    expect(snapshot.phase3SourceReviews[0]?.isCurrent).toBe(true);

    const businessQuery = queries.find((query) => query.table === 'tax_businesses');
    expect(businessQuery?.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    expect(businessQuery?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: taxYear });
    expect(businessQuery?.columns.split(',')).toContain('business_name');
    const expenseQuery = queries.find((query) => query.table === 'tax_business_expenses');
    expect(expenseQuery?.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    expect(expenseQuery?.filters).toContainEqual({ operator: 'in', column: 'business_id', values: [businessId] });
    expect(expenseQuery?.columns.split(',')).toContain('payment_source');
    const sourceReviewsQuery = queries.find((query) => query.table === 'tax_phase3_fact_source_reviews');
    expect(sourceReviewsQuery?.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    expect(sourceReviewsQuery?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: taxYear });
  });

  it('adds current field-review conflicts to data-quality blockers without permitting calculation', async () => {
    const { client } = createSupabaseDouble({
      tax_businesses: [businessRow],
      tax_business_expenses: [expenseRow()],
      tax_phase3_fact_source_reviews: [sourceReviewRow({ review_outcome: 'taxpayer_conflicts_with_source' })],
    });

    const snapshot = await loadPersistedPhase345FactSnapshot(client, profileId, taxYear);

    expect(snapshot.phase3SourceReviews[0]?.isCurrent).toBe(true);
    expect(snapshot.review.dataQualityBlockers).toContain('1 current Phase 3 taxpayer source-review claim(s) report a conflict between a persisted fact and its linked source document.');
    expect(snapshot.review.calculationPermitted).toBe(false);
  });

  it('paginates append-only source-review history before selecting the latest claim', async () => {
    const reviews = Array.from({ length: 501 }, (_, index) => sourceReviewRow({
      id: `review-${index + 1}`,
      review_sequence: index + 1,
      review_outcome: index === 500 ? 'taxpayer_matches_source' : 'taxpayer_conflicts_with_source',
    }));
    const { client, queries } = createSupabaseDouble({
      tax_businesses: [businessRow],
      tax_business_expenses: [expenseRow()],
      tax_phase3_fact_source_reviews: reviews,
    });

    const snapshot = await loadPersistedPhase345FactSnapshot(client, profileId, taxYear);
    const sourceReviewQueries = queries.filter((query) => query.table === 'tax_phase3_fact_source_reviews');

    expect(sourceReviewQueries).toHaveLength(2);
    expect(snapshot.phase3SourceReviews).toHaveLength(501);
    expect(snapshot.phase3SourceReviews.at(-1)?.reviewStatus).toBe('current');
    expect(snapshot.phase3SourceReviews[0]?.reviewStatus).toBe('superseded');
    expect(snapshot.review.dataQualityBlockers.some((blocker) => blocker.includes('report a conflict'))).toBe(false);
  });

  it('reads every fact-ledger page before reporting counts', async () => {
    const expenses = Array.from({ length: 501 }, (_, index) => expenseRow({
      id: `expense-${String(index + 1).padStart(3, '0')}`,
    }));
    const { client, queries } = createSupabaseDouble({
      tax_businesses: [businessRow],
      tax_business_expenses: expenses,
    });

    const snapshot = await loadPersistedPhase345FactSnapshot(client, profileId, taxYear);
    const expenseQueries = queries.filter((query) => query.table === 'tax_business_expenses');

    expect(expenseQueries).toHaveLength(2);
    expect(snapshot.recordsByTable.tax_business_expenses).toHaveLength(501);
    expect(snapshot.review.recordCounts.phase3.expenses).toBe(501);
  });

  it('retains amendment history while exposing only the current fact and marking old source claims superseded', async () => {
    const oldExpense = expenseRow({ id: 'expense-old', gross_amount_cents: 10_000, deductible_amount_cents: 10_000 });
    const currentExpense = expenseRow({ id: 'expense-current', gross_amount_cents: 12_500, deductible_amount_cents: 12_500 });
    const supersession = {
      id: 'intake-current',
      tax_profile_id: profileId,
      tax_year: taxYear,
      source_record_table: 'tax_business_expenses',
      source_record_id: 'expense-current',
      supersedes_source_record_table: 'tax_business_expenses',
      supersedes_source_record_id: 'expense-old',
      submitted_by: 'user-1',
      fact_status: 'reported_needs_review',
      created_at: '2026-10-08T01:00:00.000Z',
    };
    const oldReview = sourceReviewRow({
      id: 'review-old',
      source_record_id: 'expense-old',
      fact_value_sha256: createPhase3FactValueDigest({
        table: 'tax_business_expenses',
        recordId: 'expense-old',
        field: 'gross_amount_cents',
        value: 10_000,
      }),
    });
    const { client } = createSupabaseDouble({
      tax_businesses: [businessRow],
      tax_business_expenses: [oldExpense, currentExpense],
      tax_phase3_fact_intake_events: [supersession],
      tax_phase3_fact_source_reviews: [oldReview],
    });

    const snapshot = await loadPersistedPhase345FactSnapshot(client, profileId, taxYear);

    expect(snapshot.review.loadStatus).toBe('loaded');
    expect(snapshot.review.calculationPermitted).toBe(false);
    expect(snapshot.recordsByTable.tax_business_expenses.map((row) => row.id)).toEqual(['expense-current']);
    expect(snapshot.review.recordCounts.phase3.expenses).toBe(1);
    expect(snapshot.phase3SourceReviews[0]?.reviewStatus).toBe('superseded');
    expect(snapshot.phase3SourceReviews[0]?.isCurrent).toBe(false);
    expect(snapshot.review.dataQualityBlockers.some((blocker) => blocker.includes('source-review claim(s) are stale'))).toBe(false);
  });

  it('uses the replacement business as current and blocks a supersession that still has linked rows', async () => {
    const oldBusiness = { ...businessRow, id: 'business-old', business_name: 'Old name' };
    const currentBusiness = { ...businessRow, id: 'business-current', business_name: 'Corrected name' };
    const event = {
      id: 'business-intake-current',
      tax_profile_id: profileId,
      tax_year: taxYear,
      source_record_table: 'tax_businesses',
      source_record_id: 'business-current',
      supersedes_source_record_table: 'tax_businesses',
      supersedes_source_record_id: 'business-old',
      submitted_by: 'user-1',
      fact_status: 'reported_needs_review',
      created_at: '2026-10-08T01:00:00.000Z',
    };
    const { client } = createSupabaseDouble({
      tax_businesses: [oldBusiness, currentBusiness],
      tax_business_expenses: [expenseRow({ business_id: 'business-old' })],
      tax_phase3_fact_intake_events: [event],
    });

    const snapshot = await loadPersistedPhase345FactSnapshot(client, profileId, taxYear);

    expect(snapshot.review.loadStatus).toBe('loaded');
    expect(snapshot.recordsByTable.tax_businesses.map((row) => row.id)).toEqual(['business-current']);
    expect(snapshot.review.dataQualityBlockers).toContain(
      'Phase 3 fact-intake event 1 supersedes a business that still has linked Schedule C facts.',
    );
    expect(snapshot.review.calculationPermitted).toBe(false);
  });

  it('chunks the selected business IDs before reading Phase 3 child ledgers', async () => {
    const businesses = Array.from({ length: 101 }, (_, index) => ({
      ...businessRow,
      id: `business-${String(index + 1).padStart(3, '0')}`,
    }));
    const expenses = [expenseRow({ id: 'expense-last-business', business_id: 'business-101' })];
    const { client, queries } = createSupabaseDouble({
      tax_businesses: businesses,
      tax_business_expenses: expenses,
    });

    const snapshot = await loadPersistedPhase345FactSnapshot(client, profileId, taxYear);
    const expenseQueries = queries.filter((query) => query.table === 'tax_business_expenses');

    expect(snapshot.review.loadStatus).toBe('loaded');
    expect(snapshot.recordsByTable.tax_business_expenses).toHaveLength(1);
    expect(snapshot.review.recordCounts.phase3.expenses).toBe(1);
    expect(expenseQueries).toHaveLength(2);
    expect(expenseQueries.map((query) => {
      const filter = query.filters.find((candidate) => candidate.operator === 'in');
      return filter?.operator === 'in' ? filter.values.length : 0;
    })).toEqual([100, 1]);
  });

  it('blocks a Form 1099 recipient that conflicts with its related business recipient claim', async () => {
    const form = {
      id: 'form-1099-1',
      tax_profile_id: profileId,
      business_id: businessId,
      form_type: '1099_nec',
      payer_name: 'Example Payer',
      recipient: 'spouse',
      reporting_status: 'original',
      corrects_form_id: null,
    };
    const { client } = createSupabaseDouble({
      tax_businesses: [businessRow],
      tax_1099_forms: [form],
    });

    const snapshot = await loadPersistedPhase345FactSnapshot(client, profileId, taxYear);

    expect(snapshot.review.dataQualityBlockers).toContain(
      'One or more active Form 1099 records report a different recipient than the related business claim; reconcile the recipient and any nominee, qualified-joint-venture, or community-property allocation.',
    );
    expect(snapshot.review.calculationPermitted).toBe(false);
  });

  it('accepts the exact persisted-row limit without treating the empty lookahead as overflow', async () => {
    const expenses = Array.from({ length: 50_000 }, (_, index) => expenseRow({
      id: `expense-${String(index + 1).padStart(5, '0')}`,
    }));
    const { client, queries } = createSupabaseDouble({
      tax_businesses: [businessRow],
      tax_business_expenses: expenses,
    });

    const snapshot = await loadPersistedPhase345FactSnapshot(client, profileId, taxYear);
    const expenseQueries = queries.filter((query) => query.table === 'tax_business_expenses');

    expect(expenseQueries).toHaveLength(101);
    expect(snapshot.review.loadStatus).toBe('loaded');
    expect(snapshot.recordsByTable.tax_business_expenses).toHaveLength(50_000);
    expect(snapshot.review.recordCounts.phase3.expenses).toBe(50_000);
  }, 20_000);

  it('marks a fact collection unavailable rather than truncating it above the persisted-row limit', async () => {
    const expenses = Array.from({ length: 50_001 }, (_, index) => expenseRow({
      id: `expense-${String(index + 1).padStart(5, '0')}`,
    }));
    const { client } = createSupabaseDouble({
      tax_businesses: [businessRow],
      tax_business_expenses: expenses,
    });

    const snapshot = await loadPersistedPhase345FactSnapshot(client, profileId, taxYear);

    expect(snapshot.review.loadStatus).toBe('unavailable');
    expect(snapshot.review.recordCounts.phase3.expenses).toBeNull();
    expect(snapshot.recordsByTable.tax_business_expenses).toEqual([]);
  }, 20_000);

  it('returns only counts and blockers from the review compatibility surface', async () => {
    const { client } = createSupabaseDouble({
      tax_businesses: [businessRow],
      tax_business_expenses: [expenseRow()],
    });

    const review = await loadPersistedPhase345FactReview(client, profileId, taxYear);

    expect(review.calculationPermitted).toBe(false);
    expect(review.recordCounts.phase3.expenses).toBe(1);
    expect(review).not.toHaveProperty('recordsByTable');
    expect(JSON.stringify(review)).not.toContain('expense-1');
  });
});
