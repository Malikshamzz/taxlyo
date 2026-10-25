import { createHash } from 'node:crypto';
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

import { GET, POST } from '@/app/api/ms-admin/tax-reviews/phase2-schedule1a-business-tips/route';

const ownerId = '00000000-0000-4000-8000-000000000101';
const reviewerId = '00000000-0000-4000-8000-000000000102';
const profileId = '00000000-0000-4000-8000-000000000103';
const businessId = '00000000-0000-4000-8000-000000000104';
const artifactId = '00000000-0000-4000-8000-000000000105';
const documentId = '00000000-0000-4000-8000-000000000106';
const sourceBytes = 'Private Schedule 1-A business tip workpaper';
const sourceDigest = createHash('sha256').update(sourceBytes).digest('hex');

function createAdminDouble(options: { readonly profileOwner?: string; readonly storedBytes?: string } = {}) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const rowsByTable: Record<string, readonly Record<string, unknown>[]> = {
    tax_return_source_artifacts: [{
      id: artifactId,
      tax_profile_id: profileId,
      tax_year: 2025,
      document_id: documentId,
      source_record_table: 'tax_businesses',
      source_record_id: businessId,
      source_kind: 'schedule1a_business_tips',
      page_locator: '1',
      sha256_at_link: sourceDigest,
      evidence_status: 'uploaded_needs_review',
      created_by: options.profileOwner ?? ownerId,
    }],
    tax_profiles: [{ id: profileId, user_id: options.profileOwner ?? ownerId, tax_year: 2025 }],
    tax_businesses: [{
      id: businessId,
      tax_profile_id: profileId,
      tax_year: 2025,
      business_name: 'Sunrise Consulting',
      recipient: 'primary',
      phase2_schedule1a_schedule_c_line31_net_profit_cents: 1_000_000,
      phase2_schedule1a_deductible_self_employment_tax_cents: 0,
      phase2_schedule1a_self_employed_retirement_plan_deduction_cents: 0,
      phase2_schedule1a_se_health_insurance_deduction_cents: 0,
      phase2_schedule1a_other_allocable_excluding_named_cents: 0,
      phase2_schedule1a_other_allocable_deductions_cents: null,
    }],
    tax_1099_forms: [],
    documents: [{
      id: documentId,
      user_id: options.profileOwner ?? ownerId,
      file_name: 'schedule1a-business-tip-record.pdf',
      storage_path: `${ownerId}/${documentId}.pdf`,
      file_size: 1_024,
      checksum_sha256: sourceDigest,
    }],
    tax_phase2_schedule1a_business_tip_independent_reviews: [],
    tax_phase3_fact_intake_events: [],
  };

  const createQuery = (table: string) => {
    let filters: Array<{ readonly column: string; readonly value: string | number | readonly (string | number)[]; readonly operation: 'eq' | 'gt' | 'in' }> = [];
    let selected = '*';
    let rowLimit: number | null = null;
    let sortColumn: string | null = null;
    let sortAscending = true;
    const matches = (row: Record<string, unknown>) => filters.every(({ column, value, operation }) => {
      if (operation === 'eq') return row[column] === value;
      if (operation === 'gt') return String(row[column] ?? '') > String(value);
      return (value as readonly (string | number)[]).includes(row[column] as string | number);
    });
    const selectedRows = () => {
      let rows = [...(rowsByTable[table] ?? [])].filter(matches);
      if (sortColumn) rows.sort((left, right) => String(left[sortColumn!] ?? '').localeCompare(String(right[sortColumn!] ?? '')) * (sortAscending ? 1 : -1));
      if (rowLimit !== null) rows = rows.slice(0, rowLimit);
      if (selected === '*') return rows;
      const columns = selected.split(',');
      return rows.map((row) => Object.fromEntries(columns.filter((column) => column in row).map((column) => [column, row[column]])));
    };
    const query = {
      select(columns: string) { selected = columns; return query; },
      eq(column: string, value: string | number) { filters = [...filters, { column, value, operation: 'eq' }]; return query; },
      gt(column: string, value: string | number) { filters = [...filters, { column, value, operation: 'gt' }]; return query; },
      in(column: string, value: readonly (string | number)[]) { filters = [...filters, { column, value, operation: 'in' }]; return query; },
      order(column: string, options: { readonly ascending: boolean }) { sortColumn = column; sortAscending = options.ascending; return query; },
      limit(value: number) { rowLimit = value; return query; },
      async maybeSingle() { return { data: selectedRows()[0] ?? null, error: null }; },
      insert(values: Record<string, unknown>) {
        inserts.push({ table, values });
        const insertQuery = {
          select(columns: string) { selected = columns; return insertQuery; },
          async single() {
            return {
              data: {
                id: '00000000-0000-4000-8000-000000000107',
                review_sequence: 1,
                review_outcome: values.review_outcome,
                created_at: '2026-10-24T00:00:00.000Z',
              },
              error: null,
            };
          },
        };
        return insertQuery;
      },
      then(resolve: (result: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return Promise.resolve({ data: selectedRows(), error: null }).then(resolve, reject);
      },
    };
    return query;
  };

  const client = {
    from(table: string) { return createQuery(table); },
    storage: {
      from(bucket: string) {
        return {
          async download(path: string) {
            if (bucket !== 'documents' || path !== `${ownerId}/${documentId}.pdf`) return { data: null, error: new Error('Unexpected source object.') };
            return { data: new Blob([options.storedBytes ?? sourceBytes]), error: null };
          },
          async createSignedUrl(path: string, expiresInSeconds: number) {
            if (bucket !== 'documents' || path !== `${ownerId}/${documentId}.pdf` || expiresInSeconds !== 300) return { data: null, error: new Error('Unexpected source object.') };
            return { data: { signedUrl: 'https://storage.example/private-business-tip.pdf?signature=temporary' }, error: null };
          },
        };
      },
    },
  };
  return { client: client as never, inserts };
}

function request(payload: unknown) {
  return { payload } as never;
}

function reviewPayload(overrides: Record<string, unknown> = {}) {
  return {
    taxYear: 2025,
    sourceRecordTable: 'tax_businesses',
    sourceRecordId: businessId,
    sourceArtifactId: artifactId,
    recipient: 'primary',
    sourceField: 'phase2_schedule1a_deductible_self_employment_tax_cents',
    observedValue: '0.00',
    unableToReconcile: false,
    sourcePage: 1,
    ...overrides,
  };
}

describe('Phase 2 Schedule 1-A business-tip reviewer route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
  });

  it('reports the 2024 source-review path as not applicable', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await GET({} as never, request({ taxYear: 2024 }));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ status: 'not_applicable', records: [], calculationPermitted: false, verifiedFactCount: 0 });
  });

  it('queues only exact non-owner fields after verifying source bytes and never returns the saved amount', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await GET({} as never, request({ taxYear: 2025 }));
    const body = await response.json() as { readonly records: readonly Record<string, unknown>[]; readonly calculationPermitted: false; readonly verifiedFactCount: 0 };
    expect(response.status).toBe(200);
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(body.records).toHaveLength(4);
    expect(body.records).toContainEqual(expect.objectContaining({
      sourceRecordId: businessId,
      sourceField: 'phase2_schedule1a_deductible_self_employment_tax_cents',
      reviewStatus: 'not reviewed',
      canReview: true,
    }));
    expect(body.records[0]).not.toHaveProperty('reportedValue');
    expect(JSON.stringify(body)).not.toContain('1000000');
  });

  it('records an explicit zero as a digest-only match after rehashing the exact source', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST({} as never, request(reviewPayload()));
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0, review: { outcome: 'reviewer_matches_source' } });
    expect(inserts).toHaveLength(1);
    expect(inserts[0].table).toBe('tax_phase2_schedule1a_business_tip_independent_reviews');
    expect(inserts[0].values).toMatchObject({
      tax_profile_id: profileId,
      tax_year: 2025,
      source_record_id: businessId,
      source_artifact_id: artifactId,
      source_document_sha256: sourceDigest,
      source_field: 'phase2_schedule1a_deductible_self_employment_tax_cents',
      reviewer_role: 'tax-reviewer',
      reviewed_by: reviewerId,
      review_outcome: 'reviewer_matches_source',
    });
    expect(inserts[0].values).not.toHaveProperty('observed_value_cents');
    expect(inserts[0].values).not.toHaveProperty('observedValue');
    expect(JSON.stringify(inserts[0].values)).not.toContain('0.00');
  });

  it('blocks self-review, modified source bytes, and 2024 review submissions', async () => {
    const selfReview = createAdminDouble({ profileOwner: reviewerId });
    mocks.createAdminClient.mockReturnValue(selfReview.client);
    const ownResponse = await POST({} as never, request(reviewPayload()));
    expect(ownResponse.status).toBe(403);
    expect(selfReview.inserts).toHaveLength(0);

    const changedBytes = createAdminDouble({ storedBytes: 'modified source document' });
    mocks.createAdminClient.mockReturnValue(changedBytes.client);
    const staleSource = await POST({} as never, request(reviewPayload()));
    expect(staleSource.status).toBe(409);
    expect(changedBytes.inserts).toHaveLength(0);

    const notApplicable = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(notApplicable.client);
    const invalidYear = await POST({} as never, request(reviewPayload({ taxYear: 2024 })));
    expect(invalidYear.status).toBe(400);
    expect(notApplicable.inserts).toHaveLength(0);
  });
});
