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

import { GET, POST } from '@/app/api/ms-admin/tax-reviews/phase3-receipts/route';

const ownerId = '00000000-0000-4000-8000-000000000001';
const reviewerId = '00000000-0000-4000-8000-000000000002';
const profileId = '00000000-0000-4000-8000-000000000003';
const businessId = '00000000-0000-4000-8000-000000000004';
const receiptId = '00000000-0000-4000-8000-000000000005';
const artifactId = '00000000-0000-4000-8000-000000000006';
const documentId = '00000000-0000-4000-8000-000000000007';
const sourceBytes = 'private Schedule C receipt source';
const sourceSha256 = createHash('sha256').update(sourceBytes).digest('hex');

type Filter = { readonly column: string; readonly operation: 'eq' | 'gt' | 'in'; readonly value: string | number | readonly (string | number)[] };

function createAdminDouble(options: { readonly profileOwner?: string; readonly storedBytes?: string } = {}) {
  const inserts: Array<{ table: string; values: Record<string, unknown> }> = [];
  const rowsByTable: Record<string, readonly Record<string, unknown>[]> = {
    tax_profiles: [{ id: profileId, user_id: options.profileOwner ?? ownerId, tax_year: 2025 }],
    tax_businesses: [{ id: businessId, tax_profile_id: profileId, tax_year: 2025, recipient: 'primary' }],
    tax_business_receipts: [{
      id: receiptId,
      tax_profile_id: profileId,
      business_id: businessId,
      gross_sales_or_receipts_cents: 500_000,
      returns_and_allowances_cents: 0,
      chargebacks_cents: 0,
      unreported_cash_receipts_cents: 0,
      payment_platform_gross_cents: 0,
      payment_platform_fees_deducted_cents: 0,
      nominee_distributions_cents: 0,
      cost_of_goods_sold_cents: 0,
      other_business_income_cents: 0,
    }],
    tax_return_source_artifacts: [{
      id: artifactId,
      tax_profile_id: profileId,
      tax_year: 2025,
      document_id: documentId,
      source_record_table: 'tax_business_receipts',
      source_record_id: receiptId,
      source_kind: 'schedule_c',
      sha256_at_link: sourceSha256,
      evidence_status: 'uploaded_needs_review',
      created_by: options.profileOwner ?? ownerId,
      page_locator: 'page 2',
    }],
    documents: [{
      id: documentId,
      user_id: options.profileOwner ?? ownerId,
      storage_path: `${ownerId}/${documentId}.pdf`,
      checksum_sha256: sourceSha256,
      file_size: 1024,
      file_name: 'schedule-c-receipts.pdf',
    }],
  };

  const client = {
    from(table: string) {
      return {
        select() {
          let filters: Filter[] = [];
          let rowLimit: number | null = null;
          const query: Record<string, unknown> = {
            eq(column: string, value: string | number) { filters = [...filters, { column, operation: 'eq', value }]; return query; },
            gt(column: string, value: string | number) { filters = [...filters, { column, operation: 'gt', value }]; return query; },
            in(column: string, value: readonly (string | number)[]) { filters = [...filters, { column, operation: 'in', value }]; return query; },
            order() { return query; },
            limit(value: number) { rowLimit = value; return query; },
            maybeSingle() {
              const found = rowsByTable[table]?.find((row) => filters.every((filter) => {
                if (filter.operation === 'eq') return row[filter.column] === filter.value;
                if (filter.operation === 'gt') return String(row[filter.column] ?? '') > String(filter.value);
                return (filter.value as readonly (string | number)[]).includes(row[filter.column] as string | number);
              })) ?? null;
              return Promise.resolve({ data: found, error: null });
            },
            then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
              let found = (rowsByTable[table] ?? []).filter((row) => filters.every((filter) => {
                if (filter.operation === 'eq') return row[filter.column] === filter.value;
                if (filter.operation === 'gt') return String(row[filter.column] ?? '') > String(filter.value);
                return (filter.value as readonly (string | number)[]).includes(row[filter.column] as string | number);
              }));
              if (rowLimit !== null) found = found.slice(0, rowLimit);
              return Promise.resolve({ data: found, error: null }).then(resolve, reject);
            },
          };
          return query;
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          let selected = false;
          const query = {
            select() { selected = true; return query; },
            async single() {
              if (!selected) throw new Error('Expected select() after insert().');
              return { data: { id: '00000000-0000-4000-8000-000000000008', review_sequence: 1, ...values, created_at: '2026-10-22T19:00:00.000Z' }, error: null };
            },
          };
          return query;
        },
      };
    },
    storage: {
      from(bucket: string) {
        return {
          async download(path: string) {
            if (bucket !== 'documents' || path !== `${ownerId}/${documentId}.pdf`) return { data: null, error: new Error('unexpected object') };
            return { data: new Blob([options.storedBytes ?? sourceBytes]), error: null };
          },
          async createSignedUrl(path: string, expiresInSeconds: number) {
            if (bucket !== 'documents' || path !== `${ownerId}/${documentId}.pdf` || expiresInSeconds !== 300) {
              return { data: null, error: new Error('unexpected object') };
            }
            return { data: { signedUrl: 'https://storage.example/private-schedule-c.pdf?signature=temporary' }, error: null };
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

function nextRequest(url: string): never {
  return new Request(url) as never;
}

async function responseBody(response: Response) {
  return response.json() as Promise<Record<string, unknown>>;
}

describe('Phase 3 Schedule C receipt independent source-review route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
  });

  it('opens only the exact non-owner linked source with a short-lived signed URL', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await GET(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase3-receipts'), request({
      taxYear: 2025,
      receiptRecordId: receiptId,
      sourceArtifactId: artifactId,
    }));
    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.signedUrl).toContain('signature=temporary');
    expect(body.expiresInSeconds).toBe(300);
    expect(body.receiptRecordId).toBe(receiptId);
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
  });

  it('rechecks linked bytes and saves only digests for the exact receipt field', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase3-receipts'), request({
      taxYear: 2025,
      receiptRecordId: receiptId,
      sourceArtifactId: artifactId,
      sourceField: 'gross_sales_or_receipts_cents',
      observedAmountDollars: '5000.00',
      unableToReconcile: false,
      sourcePage: 2,
    }));
    const body = await responseBody(response);

    expect(response.status).toBe(201);
    expect((body.review as Record<string, unknown>).outcome).toBe('reviewer_matches_source');
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(inserts).toHaveLength(1);
    expect(inserts[0].table).toBe('tax_phase3_receipts_independent_reviews');
    expect(inserts[0].values).toMatchObject({
      tax_profile_id: profileId,
      tax_year: 2025,
      receipt_record_id: receiptId,
      source_artifact_id: artifactId,
      source_field: 'gross_sales_or_receipts_cents',
      reviewed_by: reviewerId,
      reviewer_role: 'tax-reviewer',
      source_document_sha256: sourceSha256,
      review_outcome: 'reviewer_matches_source',
    });
    expect(inserts[0].values).not.toHaveProperty('observed_value');
    expect(inserts[0].values).not.toHaveProperty('observed_amount_cents');
    expect(JSON.stringify(inserts[0].values)).not.toContain('500000');
  });

  it('blocks self-review, a source byte change, and fields outside the receipt allowlist', async () => {
    const payload = {
      taxYear: 2025,
      receiptRecordId: receiptId,
      sourceArtifactId: artifactId,
      sourceField: 'gross_sales_or_receipts_cents',
      observedAmountDollars: '5000.00',
      unableToReconcile: false,
      sourcePage: null,
    };

    const selfOwned = createAdminDouble({ profileOwner: reviewerId });
    mocks.createAdminClient.mockReturnValue(selfOwned.client);
    const selfReview = await POST(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase3-receipts'), request(payload));
    expect(selfReview.status).toBe(403);
    expect(selfOwned.inserts).toHaveLength(0);

    const changedBytes = createAdminDouble({ storedBytes: 'modified Schedule C source bytes' });
    mocks.createAdminClient.mockReturnValue(changedBytes.client);
    const staleSource = await POST(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase3-receipts'), request(payload));
    expect(staleSource.status).toBe(409);
    expect(changedBytes.inserts).toHaveLength(0);

    const invalidField = await POST(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase3-receipts'), request({ ...payload, sourceField: 'business_name' }));
    expect(invalidField.status).toBe(400);
  });
});
