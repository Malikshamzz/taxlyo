import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { phase2Schedule1ABusinessTipInventoryDigest } from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-inventory-contract';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  requireAdminRole: vi.fn(),
  readPersistedRows: vi.fn(),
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
  isAdminAuthorizationError: () => false,
}));
vi.mock('@/services/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({ readPersistedRows: mocks.readPersistedRows }));
vi.mock('server-only', () => ({}));

import { POST } from '@/app/api/ms-admin/tax-reviews/phase2-schedule1a-business-tip-inventories/route';

const ownerId = '00000000-0000-4000-8000-000000000101';
const reviewerId = '00000000-0000-4000-8000-000000000102';
const profileId = '00000000-0000-4000-8000-000000000103';
const inventoryId = '00000000-0000-4000-8000-000000000104';
const documentId = '00000000-0000-4000-8000-000000000105';
const sourceBytes = 'Schedule C E F complete inventory';
const sourceDigest = createHash('sha256').update(sourceBytes).digest('hex');
const businessRowId = '00000000-0000-4000-8000-000000000106';
const inventoryPayload = {
  schemaVersion: 'business-tip-inventory-v3',
  activities: [{
    activityId: '00000000-0000-4000-8000-000000000109',
    kind: 'schedule_c',
    businessRecordId: businessRowId,
    businessRecordUpdatedAt: '2025-01-01T00:00:00+00:00',
    activityName: 'Sunrise Consulting',
    recipient: 'primary',
    reportedTipIncomeCents: 0,
  }],
  sourceRecordCrosswalk: [],
};
const inventoryHash = phase2Schedule1ABusinessTipInventoryDigest({
  taxProfileId: profileId,
  taxYear: 2025,
  sourceDocumentSha256: sourceDigest,
  inventory: inventoryPayload,
})!;

function createAdminDouble(options: { readonly owner?: string; readonly reviewer?: string; readonly storedBytes?: string; readonly newerInventory?: boolean } = {}) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const savedInventory = {
    id: inventoryId,
    inventory_sequence: 1,
    tax_profile_id: profileId,
    tax_year: 2025,
    activity_inventory: inventoryPayload,
    inventory_sha256: inventoryHash,
    source_document_id: documentId,
    source_document_sha256: sourceDigest,
    created_by: options.owner ?? ownerId,
    created_at: '2026-10-24T11:00:00.000Z',
  };
  const currentInventory = options.newerInventory ? { ...savedInventory, id: '00000000-0000-4000-8000-000000000107', inventory_sequence: 2 } : savedInventory;
  const rowFor = (table: string) => table === 'tax_phase2_schedule1a_business_tip_inventory_attestations'
    ? [savedInventory]
    : table === 'tax_profiles'
      ? [{ id: profileId, user_id: options.owner ?? ownerId, tax_year: 2025 }]
      : table === 'documents'
        ? [{ id: documentId, user_id: options.owner ?? ownerId, file_name: 'business-inventory.pdf', storage_path: 'private/inventory.pdf', file_size: 400, checksum_sha256: sourceDigest }]
        : [];

  const client = {
    from(table: string) {
      let filters: Array<{ readonly column: string; readonly value: unknown }> = [];
      let selected = '*';
      let rowLimit: number | null = null;
      let ascending = true;
      const query = {
        select(columns: string) { selected = columns; return query; },
        eq(column: string, value: unknown) { filters = [...filters, { column, value }]; return query; },
        order(_column: string, options: { readonly ascending: boolean }) { ascending = options.ascending; return query; },
        limit(value: number) { rowLimit = value; return query; },
        async maybeSingle() {
          const source: Array<Record<string, unknown>> = table === 'tax_phase2_schedule1a_business_tip_inventory_attestations' && filters.some((filter) => filter.column === 'tax_profile_id')
            ? [currentInventory]
            : rowFor(table) as Array<Record<string, unknown>>;
          const found = source.filter((row) => filters.every((filter) => row[filter.column as keyof typeof row] === filter.value));
          if (table === 'tax_phase2_schedule1a_business_tip_inventory_attestations') found.sort((left, right) => (Number(left.inventory_sequence) - Number(right.inventory_sequence)) * (ascending ? 1 : -1));
          const row = found.slice(0, rowLimit ?? 1)[0] ?? null;
          if (!row || selected === '*') return { data: row, error: null };
          return { data: Object.fromEntries(selected.split(',').map((column) => [column, row[column as keyof typeof row]])), error: null };
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          const inserted = {
            id: '00000000-0000-4000-8000-000000000108',
            review_sequence: 1,
            review_outcome: values.review_outcome,
            created_at: '2026-10-24T12:00:00.000Z',
          };
          const insertQuery = {
            select(columns: string) { selected = columns; return insertQuery; },
            async single() { return { data: inserted, error: null }; },
          };
          return insertQuery;
        },
      };
      return query;
    },
    storage: {
      from(bucket: string) {
        return {
          async download(path: string) {
            if (bucket !== 'documents' || path !== 'private/inventory.pdf') return { data: null, error: new Error('Unexpected source object.') };
            return { data: new Blob([options.storedBytes ?? sourceBytes]), error: null };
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
    inventoryAttestationId: inventoryId,
    outcome: 'reviewer_matches_source',
    sourcePageStart: 1,
    sourcePageEnd: 4,
    ...overrides,
  };
}

describe('Phase 2 business-tip inventory independent review route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.requireAdminRole.mockImplementation(async () => ({ user: { id: reviewerId }, role: 'tax-reviewer' }));
    mocks.readPersistedRows.mockImplementation(async (_admin: unknown, table: string) => table === 'tax_businesses' ? [{
      id: businessRowId,
      tax_profile_id: profileId,
      tax_year: 2025,
      business_name: 'Sunrise Consulting',
      recipient: 'primary',
      updated_at: '2025-01-01T00:00:00+00:00',
    }] : []);
  });

  it('records a non-owner match bound to the exact current attestation and source bytes', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST({} as never, request(reviewPayload()));
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0, review: { outcome: 'reviewer_matches_source' } });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase2_schedule1a_business_tip_inventory_reviews');
    expect(inserts[0]?.values).toMatchObject({
      inventory_attestation_id: inventoryId,
      tax_profile_id: profileId,
      tax_year: 2025,
      inventory_sha256: inventoryHash,
      observed_inventory_sha256: inventoryHash,
      source_document_sha256: sourceDigest,
      source_page_start: 1,
      source_page_end: 4,
      review_outcome: 'reviewer_matches_source',
      reviewer_role: 'tax-reviewer',
      reviewed_by: reviewerId,
    });
  });

  it('requires an independently transcribed inventory for a conflict and stores only its digest', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const missingObservation = await POST({} as never, request(reviewPayload({ outcome: 'reviewer_conflicts_with_source' })));
    expect(missingObservation.status).toBe(400);
    expect(inserts).toHaveLength(0);

    const observedInventory = {
      schemaVersion: 'business-tip-inventory-v3',
      activities: [...inventoryPayload.activities, {
        activityId: '00000000-0000-4000-8000-000000000110',
        kind: 'schedule_f',
        businessRecordId: null,
        businessRecordUpdatedAt: null,
        activityName: 'North Field Farm',
        recipient: 'spouse',
        reportedTipIncomeCents: null,
      }],
      sourceRecordCrosswalk: [],
    };
    const expectedObservedDigest = phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: profileId,
      taxYear: 2025,
      sourceDocumentSha256: sourceDigest,
      inventory: observedInventory,
    });
    const response = await POST({} as never, request(reviewPayload({ outcome: 'reviewer_conflicts_with_source', observedInventory })));
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0, review: { outcome: 'reviewer_conflicts_with_source' } });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.values).toMatchObject({
      review_outcome: 'reviewer_conflicts_with_source',
      observed_inventory_sha256: expectedObservedDigest,
    });
    expect(inserts[0]?.values).not.toHaveProperty('observed_inventory');
  });

  it('blocks self-review, stale inventory versions, and source files whose bytes changed', async () => {
    const selfReview = createAdminDouble({ owner: reviewerId });
    mocks.createAdminClient.mockReturnValue(selfReview.client);
    const selfResponse = await POST({} as never, request(reviewPayload()));
    expect(selfResponse.status).toBe(403);
    expect(selfReview.inserts).toHaveLength(0);

    const staleInventory = createAdminDouble({ newerInventory: true });
    mocks.createAdminClient.mockReturnValue(staleInventory.client);
    const staleResponse = await POST({} as never, request(reviewPayload()));
    expect(staleResponse.status).toBe(409);
    expect(staleInventory.inserts).toHaveLength(0);

    const changedSource = createAdminDouble({ storedBytes: 'changed bytes' });
    mocks.createAdminClient.mockReturnValue(changedSource.client);
    const changedResponse = await POST({} as never, request(reviewPayload()));
    expect(changedResponse.status).toBe(409);
    expect(changedSource.inserts).toHaveLength(0);
  });
});
