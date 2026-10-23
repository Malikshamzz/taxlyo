import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  requireAdminRole: vi.fn(),
  MockAdminAuthorizationError: class MockAdminAuthorizationError extends Error {
    constructor(message: string, public readonly status: 401 | 403) { super(message); }
  },
}));

vi.mock('@/lib/api-security', () => ({
  withApiSecurity: (options: { readonly schema: { safeParse(value: unknown): { readonly success: boolean; readonly data?: unknown } } }, handler: (request: unknown, context: { readonly payload: unknown }) => Promise<Response>) => async (request: unknown, context: { readonly payload: unknown }) => {
    const parsed = options.schema.safeParse(context.payload);
    if (!parsed.success || parsed.data === undefined) return new Response(JSON.stringify({ error: 'Validation failed' }), { status: 400 });
    return handler(request, { ...context, payload: parsed.data });
  },
}));

vi.mock('@/lib/auth/require-admin', () => ({
  requireAdminRole: mocks.requireAdminRole,
  isAdminAuthorizationError: (error: unknown) => error instanceof mocks.MockAdminAuthorizationError,
}));
vi.mock('@/services/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('server-only', () => ({}));

import { POST } from '@/app/api/ms-admin/tax-reviews/phase6-ptc-adjudications/route';

const ownerId = '00000000-0000-4000-8000-000000000001';
const reviewerId = '00000000-0000-4000-8000-000000000002';
const profileId = '00000000-0000-4000-8000-000000000003';
const claimId = '00000000-0000-4000-8000-000000000004';

type Filter = { readonly column: string; readonly operation: 'eq' | 'gt' | 'in'; readonly value: string | number | readonly (string | number)[] };

function createAdminDouble(rowsByTable: Record<string, readonly Record<string, unknown>[]>) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const client = {
    from(table: string) {
      return {
        select(columns: string) {
          let filters: Filter[] = [];
          let rangeStart = 0;
          let rangeEnd = Number.MAX_SAFE_INTEGER;
          let limit: number | null = null;
          let orderColumn = 'id';
          let orderAscending = true;
          const matches = (row: Record<string, unknown>) => filters.every((filter) => {
            const value = row[filter.column];
            if (filter.operation === 'eq') return value === filter.value;
            if (filter.operation === 'gt') return String(value ?? '') > String(filter.value);
            return (filter.value as readonly (string | number)[]).includes(value as string | number);
          });
          const selectedRows = () => {
            const selected = [...(rowsByTable[table] ?? [])]
              .filter(matches)
              .sort((left, right) => {
                const a = String(left[orderColumn] ?? '');
                const b = String(right[orderColumn] ?? '');
                return (a < b ? -1 : a > b ? 1 : 0) * (orderAscending ? 1 : -1);
              })
              .slice(rangeStart, rangeEnd + 1);
            return limit === null ? selected : selected.slice(0, limit);
          };
          const query: Record<string, unknown> = {
            eq(column: string, value: string | number) { filters = [...filters, { column, operation: 'eq', value }]; return query; },
            gt(column: string, value: string | number) { filters = [...filters, { column, operation: 'gt', value }]; return query; },
            in(column: string, value: readonly (string | number)[]) { filters = [...filters, { column, operation: 'in', value }]; return query; },
            order(column: string, options: { readonly ascending: boolean }) { orderColumn = column; orderAscending = options.ascending; return query; },
            range(from: number, to: number) { rangeStart = from; rangeEnd = to; return query; },
            limit(value: number) { limit = value; return query; },
            async maybeSingle() {
              const row = selectedRows()[0];
              return { data: row ? project(row, columns) : null, error: null };
            },
            then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
              return Promise.resolve({ data: selectedRows().map((row) => project(row, columns)), error: null }).then(resolve, reject);
            },
          };
          return query;
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          const query = {
            select() { return query; },
            async single() { return { data: { id: '00000000-0000-4000-8000-000000000004', review_sequence: 1, ...values, created_at: '2026-10-24T00:00:00.000Z' }, error: null }; },
          };
          return query;
        },
      };
    },
  };
  return { client: client as never, inserts };
}

function project(row: Record<string, unknown>, columns: string): Record<string, unknown> {
  return Object.fromEntries(columns.split(',').filter((column) => column in row).map((column) => [column, row[column]]));
}

describe('Phase 6 PTC reviewer adjudication route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
  });

  it('rejects callers without the tax-reviewer role before loading taxpayer data', async () => {
    mocks.requireAdminRole.mockRejectedValue(new mocks.MockAdminAuthorizationError('Admin access required.', 403));

    const response = await POST({} as never, {
      payload: { claimId, taxYear: 2025, adjudication: {} },
    } as never);

    expect(response.status).toBe(403);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('requires a queue claim ID and does not accept an owner profile ID from the browser', async () => {
    const response = await POST({} as never, {
      payload: { taxProfileId: profileId, taxYear: 2025, adjudication: {} },
    } as never);

    expect(response.status).toBe(400);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('blocks self-review before reading source reports or writing an adjudication', async () => {
    const { client, inserts } = createAdminDouble({
      tax_profiles: [{ id: profileId, user_id: reviewerId, tax_year: 2025 }],
      tax_federal_credit_claim_inventory: [{
        id: claimId,
        tax_profile_id: profileId,
        tax_year: 2025,
        credit_family: 'premium_tax_credit',
        supersedes_id: null,
        reported_facts: {},
        fact_status: 'reported_needs_review',
      }],
    });
    mocks.createAdminClient.mockReturnValue(client);

    const response = await POST({} as never, {
      payload: { claimId, taxYear: 2025, adjudication: {} },
    } as never);
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.error).toContain('cannot adjudicate their own');
    expect(inserts).toHaveLength(0);
  });

  it('requires a current structured Form 1095-A claim before saving reviewer tax facts', async () => {
    const { client, inserts } = createAdminDouble({
      tax_profiles: [{ id: profileId, user_id: ownerId, tax_year: 2025 }],
      tax_federal_credit_claim_inventory: [{
        id: claimId,
        tax_profile_id: profileId,
        tax_year: 2025,
        credit_family: 'premium_tax_credit',
        supersedes_id: null,
        reported_facts: {},
        fact_status: 'reported_needs_review',
      }],
    });
    mocks.createAdminClient.mockReturnValue(client);

    const response = await POST({} as never, {
      payload: { claimId, taxYear: 2025, adjudication: {} },
    } as never);
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toContain('valid 2025 Form 1095-A V4 report');
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(inserts).toHaveLength(0);
  });

  it('rejects a superseded claim revision before reading or writing adjudication facts', async () => {
    const { client, inserts } = createAdminDouble({
      tax_federal_credit_claim_inventory: [{
        id: claimId,
        tax_profile_id: profileId,
        tax_year: 2025,
        credit_family: 'premium_tax_credit',
        supersedes_id: null,
        reported_facts: {},
        fact_status: 'reported_needs_review',
      }, {
        id: '00000000-0000-4000-8000-000000000005',
        tax_profile_id: profileId,
        tax_year: 2025,
        credit_family: 'premium_tax_credit',
        supersedes_id: claimId,
        reported_facts: {},
        fact_status: 'reported_needs_review',
      }],
    });
    mocks.createAdminClient.mockReturnValue(client);

    const response = await POST({} as never, {
      payload: { claimId, taxYear: 2025, adjudication: {} },
    } as never);
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toContain('current PTC claim revision');
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(inserts).toHaveLength(0);
  });
});
