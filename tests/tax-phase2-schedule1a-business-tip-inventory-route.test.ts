import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  loadFullProfile: vi.fn(),
  readPersistedRows: vi.fn(),
}));

vi.mock('@/lib/api-security', () => ({
  withApiSecurity: (options: { readonly schema: { safeParse(value: unknown): { readonly success: boolean; readonly data?: unknown } } }, handler: (request: unknown, context: { readonly payload: unknown; readonly supabase: unknown }) => Promise<Response>) => async (request: unknown, context: { readonly payload: unknown; readonly supabase: unknown }) => {
    const parsed = options.schema.safeParse(context.payload);
    if (!parsed.success || parsed.data === undefined) return new Response(JSON.stringify({ error: 'Validation failed' }), { status: 400 });
    return handler(request, { ...context, payload: parsed.data });
  },
}));
vi.mock('@/services/profile/profile.service', () => ({ loadFullProfile: mocks.loadFullProfile }));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({ readPersistedRows: mocks.readPersistedRows }));
vi.mock('@/services/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('server-only', () => ({}));

import { POST } from '@/app/api/tax-accuracy/federal-return/business-tip-inventory/route';

const ownerId = '00000000-0000-4000-8000-000000000101';
const profileId = '00000000-0000-4000-8000-000000000102';
const businessId = '00000000-0000-4000-8000-000000000103';
const documentId = '00000000-0000-4000-8000-000000000104';
const businessName = 'Sunrise Consulting';
const sourceBytes = 'Complete business activity inventory workpaper';
const sourceDigest = createHash('sha256').update(sourceBytes).digest('hex');

function createAdminDouble(options: { readonly owner?: string; readonly storedBytes?: string } = {}) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const client = {
    from(table: string) {
      let selected = '*';
      let filters: Array<{ readonly column: string; readonly value: unknown }> = [];
      const query = {
        select(columns: string) { selected = columns; return query; },
        eq(column: string, value: unknown) { filters = [...filters, { column, value }]; return query; },
        async maybeSingle() {
          const row = table === 'documents'
            ? { id: documentId, user_id: options.owner ?? ownerId, file_name: 'activity-inventory.pdf', storage_path: 'private/activity-inventory.pdf', file_size: 200, checksum_sha256: sourceDigest }
            : null;
          const matches = row && filters.every((filter) => row[filter.column as keyof typeof row] === filter.value) ? row : null;
          return { data: matches && selected !== '*' ? Object.fromEntries(selected.split(',').map((column) => [column, matches[column as keyof typeof matches]])) : matches, error: null };
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          const inserted = {
            id: '00000000-0000-4000-8000-000000000105',
            inventory_sequence: 1,
            ...values,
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
            if (bucket !== 'documents' || path !== 'private/activity-inventory.pdf') return { data: null, error: new Error('Unexpected source object.') };
            return { data: new Blob([options.storedBytes ?? sourceBytes]), error: null };
          },
        };
      },
    },
  };
  return { client: client as never, inserts };
}

const savedBusiness = {
  id: businessId,
  tax_profile_id: profileId,
  tax_year: 2025,
  business_name: businessName,
  recipient: 'primary',
  updated_at: '2025-01-01T00:00:00+00:00',
};

function request() {
  return { user: { id: ownerId } } as never;
}

function context(payload: unknown) {
  return { payload, supabase: {} as never } as never;
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    taxYear: 2025,
    schemaVersion: 'business-tip-inventory-v3',
    sourceDocumentId: documentId,
    attestsCompleteInventory: true,
    activities: [{
      activityId: '00000000-0000-4000-8000-000000000107',
      kind: 'schedule_c',
      businessRecordId: businessId,
      businessRecordUpdatedAt: savedBusiness.updated_at,
      activityName: businessName,
      recipient: 'primary',
      reportedTipIncomeCents: 0,
    }, {
      activityId: '00000000-0000-4000-8000-000000000108',
      kind: 'schedule_f',
      businessRecordId: null,
      businessRecordUpdatedAt: null,
      activityName: 'North Field Farm',
      recipient: 'spouse',
      reportedTipIncomeCents: null,
    }],
    sourceRecordCrosswalk: [],
    ...overrides,
  };
}

describe('Phase 2 business-tip inventory owner intake route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId });
    mocks.readPersistedRows.mockImplementation(async (_admin: unknown, table: string, _columns: string, filters: readonly { readonly column: string; readonly value: unknown }[]) =>
      table === 'tax_businesses' && filters.some((filter) => filter.column === 'tax_year' && filter.value === 2025) ? [savedBusiness] : [],
    );
  });

  it('stores a source-bound immutable snapshot after exact current Schedule C coverage is checked', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST(request(), context(payload()));
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({
      saved: true,
      taxYear: 2025,
      status: 'reported_needs_review',
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase2_schedule1a_business_tip_inventory_attestations');
    expect(inserts[0]?.values).toMatchObject({
      tax_profile_id: profileId,
      tax_year: 2025,
      source_document_id: documentId,
      source_document_sha256: sourceDigest,
      attests_complete_inventory: true,
      created_by: ownerId,
    });
    expect(inserts[0]?.values.inventory_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('stores a 2024 activity inventory with null tip facts and no section 224 applicability', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST(request(), context(payload({
      taxYear: 2024,
      activities: [{
        activityId: '00000000-0000-4000-8000-000000000109',
        kind: 'schedule_f',
        businessRecordId: null,
        businessRecordUpdatedAt: null,
        activityName: 'North Field Farm',
        recipient: 'primary',
        reportedTipIncomeCents: null,
      }],
    })));
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ taxYear: 2024, tipDeductionApplicable: false, calculationPermitted: false, verifiedFactCount: 0 });
    expect(inserts[0]?.values).toMatchObject({ tax_profile_id: profileId, tax_year: 2024 });
    expect(inserts[0]?.values.inventory_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((inserts[0]?.values.activity_inventory as { readonly activities: readonly { readonly reportedTipIncomeCents: number | null }[] }).activities[0]?.reportedTipIncomeCents).toBeNull();
  });

  it('rejects any 2024 activity inventory that includes a tip amount', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST(request(), context(payload({
      taxYear: 2024,
      activities: [{
        activityId: '00000000-0000-4000-8000-000000000109',
        kind: 'schedule_f',
        businessRecordId: null,
        businessRecordUpdatedAt: null,
        activityName: 'North Field Farm',
        recipient: 'primary',
        reportedTipIncomeCents: 0,
      }],
    })));
    expect(response.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });

  it('rejects an omitted current Schedule C row and never stores a source with changed bytes', async () => {
    const omittedBusiness = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(omittedBusiness.client);
    const omittedPayload = payload({ activities: [{
      activityId: '00000000-0000-4000-8000-000000000109',
      kind: 'schedule_f', businessRecordId: null, businessRecordUpdatedAt: null, activityName: 'North Field Farm', recipient: 'spouse', reportedTipIncomeCents: null,
    }] });
    const omitted = await POST(request(), context(omittedPayload));
    expect(omitted.status).toBe(409);
    expect(omittedBusiness.inserts).toHaveLength(0);

    const changedDocument = createAdminDouble({ storedBytes: 'changed bytes' });
    mocks.createAdminClient.mockReturnValue(changedDocument.client);
    const stale = await POST(request(), context(payload()));
    expect(stale.status).toBe(409);
    expect(changedDocument.inserts).toHaveLength(0);
  });

  it('requires an explicit crosswalk for every current business-profile, rental-property, and Form 1099 row', async () => {
    const sourceId = '00000000-0000-4000-8000-000000000110';
    const formId = '00000000-0000-4000-8000-000000000111';
    mocks.readPersistedRows.mockImplementation(async (_admin: unknown, table: string) => {
      if (table === 'tax_businesses') return [savedBusiness];
      if (table === 'tax_1099_forms') return [{
        id: formId, tax_profile_id: profileId, form_type: '1099_nec', payer_name: 'Gig Payer',
        recipient: 'primary', reporting_status: 'original', updated_at: '2025-01-02T00:00:00+00:00',
      }];
      if (table === 'business_profiles') return [{
        id: sourceId, tax_profile_id: profileId, business_name: 'Sunrise Consulting', business_activity: 'Consulting',
        occupation: null, is_farmer: false, is_fisherman: false, is_airbnb_host: false, start_date: null, end_date: null,
        updated_at: '2025-01-01T00:00:00+00:00',
      }];
      return [];
    });
    const missingSourceCrosswalk = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(missingSourceCrosswalk.client);
    const missing = await POST(request(), context(payload()));
    expect(missing.status).toBe(409);
    expect(missingSourceCrosswalk.inserts).toHaveLength(0);

    const completeSourceCrosswalk = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(completeSourceCrosswalk.client);
    const complete = await POST(request(), context(payload({ sourceRecordCrosswalk: [{
      sourceTable: 'business_profiles', sourceRecordId: sourceId, sourceUpdatedAt: '2025-01-01T00:00:00+00:00',
      disposition: 'not_applicable', activityId: null,
      reason: 'The saved profile record ended before this tax year; the tax-year source workpaper confirms no reportable activity.',
    }, {
      sourceTable: 'tax_1099_forms', sourceRecordId: formId, sourceUpdatedAt: '2025-01-02T00:00:00+00:00',
      disposition: 'represented', activityId: '00000000-0000-4000-8000-000000000107', reason: null,
    }] })));
    expect(complete.status).toBe(201);
    const savedInventory = completeSourceCrosswalk.inserts[0]?.values.activity_inventory as {
      readonly schemaVersion: string;
      readonly sourceRecordCrosswalk: readonly { readonly sourceTable: string; readonly sourceRecordId: string; readonly disposition: string }[];
    };
    expect(savedInventory.schemaVersion).toBe('business-tip-inventory-v3');
    expect(savedInventory.sourceRecordCrosswalk).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceTable: 'business_profiles', sourceRecordId: sourceId, disposition: 'not_applicable' }),
      expect.objectContaining({ sourceTable: 'tax_1099_forms', sourceRecordId: formId, disposition: 'represented' }),
    ]));
  });
});
