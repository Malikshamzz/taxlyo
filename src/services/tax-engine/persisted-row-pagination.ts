import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

export const PERSISTED_ROW_PAGE_SIZE = 500;
export const MAX_PERSISTED_ROWS_PER_COLLECTION = 50_000;
export const PERSISTED_ROW_FILTER_CHUNK_SIZE = 100;

type FilterValue = string | number;

export type PersistedRowsFilter =
  | { readonly column: string; readonly operator: 'eq'; readonly value: FilterValue }
  | { readonly column: string; readonly operator: 'in'; readonly value: readonly FilterValue[] };

interface ReadResponse {
  readonly data: unknown[] | null;
  readonly error: { readonly message: string } | null;
}

interface ReadQuery extends PromiseLike<ReadResponse> {
  eq(column: string, value: FilterValue): ReadQuery;
  in(column: string, values: readonly FilterValue[]): ReadQuery;
  gt(column: string, value: FilterValue): ReadQuery;
  order(column: string, options: { readonly ascending: boolean }): ReadQuery;
  range(from: number, to: number): ReadQuery;
}

interface ReadOnlySupabaseClient {
  from(table: string): { select(columns: string): ReadQuery };
}

type PersistedRow = Record<string, unknown>;

export interface PersistedRowsPaginationOptions {
  /** Must be unique within the filtered collection. Defaults to the row id. */
  readonly orderColumn?: string;
}

function isRecord(value: unknown): value is PersistedRow {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stableId(value: unknown, table: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Persisted rows for ${table} must include a stable string id.`);
  }
  return value;
}

function cursorValue(value: unknown, table: string, column: string): string | number {
  if ((typeof value === 'string' && value.length > 0)
    || (typeof value === 'number' && Number.isFinite(value))) return value;
  throw new Error(`Persisted rows for ${table} must include a stable ${column} cursor.`);
}

function compareCursor(left: string | number, right: string | number): number {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  if (typeof left !== typeof right) {
    throw new Error('Persisted pagination returned cursor values with inconsistent types.');
  }
  if (typeof left === 'string' && typeof right === 'string') {
    if (/^-?\d+$/.test(left) && /^-?\d+$/.test(right)) {
      const leftInteger = BigInt(left);
      const rightInteger = BigInt(right);
      return leftInteger < rightInteger ? -1 : leftInteger > rightInteger ? 1 : 0;
    }
    return left < right ? -1 : left > right ? 1 : 0;
  }
  return 0;
}

function applyFilters(query: ReadQuery, filters: readonly PersistedRowsFilter[]): ReadQuery {
  return filters.reduce((current, filter) => filter.operator === 'eq'
    ? current.eq(filter.column, filter.value)
    : current.in(filter.column, filter.value), query);
}

/**
 * Reads a bounded collection in stable keyset pages. The final empty page is
 * intentional: it distinguishes exactly 50,000 rows from an incomplete set.
 */
export async function readPersistedRows(
  supabase: SupabaseClient<Database>,
  table: string,
  columns: string,
  filters: readonly PersistedRowsFilter[],
  options: PersistedRowsPaginationOptions = {},
): Promise<PersistedRow[]> {
  const reader = supabase as unknown as ReadOnlySupabaseClient;
  const rows: PersistedRow[] = [];
  const seenIds = new Set<string>();
  const orderColumn = options.orderColumn ?? 'id';
  let cursor: string | number | undefined;

  while (true) {
    let query = applyFilters(reader.from(table).select(columns), filters);
    if (cursor !== undefined) query = query.gt(orderColumn, cursor);
    query = query.order(orderColumn, { ascending: true }).range(0, PERSISTED_ROW_PAGE_SIZE - 1);

    const { data, error } = await Promise.resolve(query);
    if (error) throw new Error(`Persisted query failed for ${table}: ${error.message}`);
    const page = data ?? [];
    if (page.length > PERSISTED_ROW_PAGE_SIZE) {
      throw new Error(`Persisted query for ${table} returned more than one page.`);
    }

    let previousCursor = cursor;
    const pageRows = page.map((value) => {
      if (!isRecord(value)) throw new Error(`Persisted query for ${table} returned a malformed row.`);
      const id = stableId(value.id, table);
      if (seenIds.has(id)) throw new Error(`Persisted query for ${table} returned a duplicate row id.`);
      seenIds.add(id);
      const currentCursor = cursorValue(value[orderColumn], table, orderColumn);
      if (previousCursor !== undefined && compareCursor(currentCursor, previousCursor) <= 0) {
        throw new Error(`Persisted query for ${table} did not advance its ${orderColumn} cursor.`);
      }
      previousCursor = currentCursor;
      return value;
    });

    if (rows.length + pageRows.length > MAX_PERSISTED_ROWS_PER_COLLECTION) {
      throw new Error(`Persisted rows for ${table} exceed the supported row-count limit.`);
    }
    rows.push(...pageRows);
    if (pageRows.length < PERSISTED_ROW_PAGE_SIZE) return rows;

    cursor = cursorValue(pageRows[pageRows.length - 1]?.[orderColumn], table, orderColumn);
  }
}

/**
 * Reads records for a set of foreign keys without building an unbounded
 * PostgREST `in` expression. Each chunk is independently paged and the total
 * remains subject to the same fail-closed collection limit.
 */
export async function readPersistedRowsForValueChunks(
  supabase: SupabaseClient<Database>,
  table: string,
  columns: string,
  baseFilters: readonly PersistedRowsFilter[],
  valueColumn: string,
  values: readonly FilterValue[],
): Promise<PersistedRow[]> {
  const uniqueValues = [...new Set(values)];
  if (uniqueValues.length === 0) return [];

  const rows: PersistedRow[] = [];
  const seenIds = new Set<string>();
  for (let offset = 0; offset < uniqueValues.length; offset += PERSISTED_ROW_FILTER_CHUNK_SIZE) {
    const valueChunk = uniqueValues.slice(offset, offset + PERSISTED_ROW_FILTER_CHUNK_SIZE);
    const chunkRows = await readPersistedRows(supabase, table, columns, [
      ...baseFilters,
      { column: valueColumn, operator: 'in', value: valueChunk },
    ]);

    for (const row of chunkRows) {
      const id = stableId(row.id, table);
      if (seenIds.has(id)) throw new Error(`Persisted query for ${table} returned a duplicate row id across lookup chunks.`);
      seenIds.add(id);
      if (!valueChunk.includes(row[valueColumn] as FilterValue)) {
        throw new Error(`Persisted query for ${table} returned a row outside its requested lookup chunk.`);
      }
      if (rows.length >= MAX_PERSISTED_ROWS_PER_COLLECTION) {
        throw new Error(`Persisted rows for ${table} exceed the supported row-count limit.`);
      }
      rows.push(row);
    }
  }

  return rows;
}
