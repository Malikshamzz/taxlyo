type Scalar = string | number;

export type PaginatedQueryFilter =
  | { readonly operator: 'eq'; readonly column: string; readonly value: Scalar }
  | { readonly operator: 'in'; readonly column: string; readonly values: readonly Scalar[] }
  | { readonly operator: 'gt'; readonly column: string; readonly value: Scalar };

export interface PaginatedQueryCall {
  readonly table: string;
  readonly columns: string;
  readonly filters: PaginatedQueryFilter[];
}

function compareValues(left: unknown, right: unknown): number {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  const leftText = String(left);
  const rightText = String(right);
  if (/^-?\d+$/.test(leftText) && /^-?\d+$/.test(rightText)) {
    const leftInteger = BigInt(leftText);
    const rightInteger = BigInt(rightText);
    return leftInteger < rightInteger ? -1 : leftInteger > rightInteger ? 1 : 0;
  }
  return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
}

export function createPaginatedSupabaseDouble(
  rowsByTable: Readonly<Record<string, readonly Record<string, unknown>[]>>,
) {
  const queries: PaginatedQueryCall[] = [];
  const client = {
    from(table: string) {
      return {
        select(columns: string) {
          const queryRecord: PaginatedQueryCall = { table, columns, filters: [] };
          queries.push(queryRecord);
          let orderColumn = 'id';
          let orderAscending = true;
          let rangeStart = 0;
          let rangeEnd = Number.MAX_SAFE_INTEGER;
          const query: Record<string, unknown> = {
            eq(column: string, value: Scalar) {
              queryRecord.filters.push({ operator: 'eq', column, value });
              return query;
            },
            in(column: string, values: readonly Scalar[]) {
              queryRecord.filters.push({ operator: 'in', column, values });
              return query;
            },
            gt(column: string, value: Scalar) {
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
            then(
              resolve: (value: { data: Record<string, unknown>[]; error: null }) => unknown,
              reject?: (reason: unknown) => unknown,
            ) {
              const orderedRows = [...(rowsByTable[table] ?? [])]
                .filter((row) => queryRecord.filters.every((filter) => {
                  const value = row[filter.column];
                  if (filter.operator === 'eq') return value === filter.value;
                  if (filter.operator === 'in') return filter.values.includes(value as Scalar);
                  return compareValues(value, filter.value) > 0;
                }))
                .sort((left, right) => compareValues(left[orderColumn], right[orderColumn]) * (orderAscending ? 1 : -1));
              const data = orderedRows.slice(rangeStart, rangeEnd + 1).map((row) => Object.fromEntries(
                columns.split(',').filter((column) => column in row).map((column) => [column, row[column]]),
              ));
              return Promise.resolve({ data, error: null }).then(resolve, reject);
            },
          };
          return query;
        },
      };
    },
  };

  return { client: client as never, queries };
}
