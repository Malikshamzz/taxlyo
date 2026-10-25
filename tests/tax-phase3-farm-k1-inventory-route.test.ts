import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bindFarmPartnershipK1InventorySources,
  farmPartnershipK1InventoryDigest,
  PHASE3_FARM_K1_INVENTORY_V1_VERSION,
  type FarmPartnershipK1InventoryV2,
  type FarmPartnershipK1Inventory,
  type FarmPartnershipK1InventoryInput,
} from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  loadFullProfile: vi.fn(),
  requireAdminRole: vi.fn(),
  readPersistedRows: vi.fn(),
  readPersistedRowsForValueChunks: vi.fn(),
  verifyPhase3PrivateDocumentBytes: vi.fn(),
}));

vi.mock('@/lib/api-security', () => ({
  withApiSecurity: (options: { readonly schema: { safeParse(value: unknown): { readonly success: boolean; readonly data?: unknown } } }, handler: (request: unknown, context: Record<string, unknown>) => Promise<Response>) => async (request: unknown, context: Record<string, unknown>) => {
    const parsed = options.schema.safeParse(context.payload);
    if (!parsed.success || parsed.data === undefined) return new Response(JSON.stringify({ error: 'Validation failed' }), { status: 400 });
    return handler(request, { ...context, payload: parsed.data });
  },
}));
vi.mock('@/services/profile/profile.service', () => ({ loadFullProfile: mocks.loadFullProfile }));
vi.mock('@/services/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/services/tax-engine/phase3-schedule-f-reported-facts-service', () => ({
  verifyPhase3PrivateDocumentBytes: mocks.verifyPhase3PrivateDocumentBytes,
}));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({
  readPersistedRows: mocks.readPersistedRows,
  readPersistedRowsForValueChunks: mocks.readPersistedRowsForValueChunks,
}));
vi.mock('@/lib/auth/require-admin', () => ({
  requireAdminRole: mocks.requireAdminRole,
  isAdminAuthorizationError: () => false,
}));
vi.mock('server-only', () => ({}));

import { GET as ownerGet, POST as ownerPost } from '@/app/api/tax-accuracy/federal-return/farm-k1-inventory/route';
import { POST as reviewerPost } from '@/app/api/ms-admin/tax-reviews/phase3-farm-k1-inventory/route';

const ownerId = '91000000-0000-4000-8000-000000000101';
const reviewerId = '91000000-0000-4000-8000-000000000102';
const profileId = '91000000-0000-4000-8000-000000000201';
const statementId = '91000000-0000-4000-8000-000000000301';
const coverageDocumentId = '91000000-0000-4000-8000-000000000401';
const k1DocumentId = '91000000-0000-4000-8000-000000000402';
const entryId = '91000000-0000-4000-8000-000000000501';
const coverageHash = 'a'.repeat(64);
const k1Hash = 'b'.repeat(64);

function inputFacts(override: Partial<FarmPartnershipK1InventoryInput> = {}): FarmPartnershipK1InventoryInput {
  return {
    schemaVersion: 'phase3-farm-k1-inventory-v2',
    taxYear: 2024,
    coverageStatus: 'complete_with_k1s',
    coverageSource: { documentId: coverageDocumentId, pageStart: 1, pageEnd: 1 },
    entries: [{
      entryId,
      partnershipName: 'North Farm Partnership',
      partnershipEIN: '123456789',
      partnershipTaxPeriodStart: '2024-01-01',
      partnershipTaxPeriodEnd: '2024-12-31',
      recipient: 'primary',
      farmTradeStatus: 'farm',
      partnerStatus: 'general_partner',
      finalK1: false,
      amendedK1: false,
      box14CodeA: { status: 'reported', amountDollars: 5000 },
      box14CodeB: { status: 'blank', amountDollars: null },
      box14CodeC: { status: 'unresolved', amountDollars: null },
      box20CodeAQ: { status: 'reported', amountDollars: 750 },
      source: { documentId: k1DocumentId, pageStart: 2, pageEnd: 3 },
    }],
    ...override,
  };
}

function persistedFacts(input = inputFacts()): FarmPartnershipK1InventoryV2 {
  return bindFarmPartnershipK1InventorySources(input, new Map([
    [coverageDocumentId, coverageHash],
    [k1DocumentId, k1Hash],
  ]));
}

function persistedV1Facts(): FarmPartnershipK1Inventory {
  const current = persistedFacts();
  return {
    ...current,
    schemaVersion: PHASE3_FARM_K1_INVENTORY_V1_VERSION,
    entries: current.entries.map(({ box20CodeAQ, ...entry }) => { void box20CodeAQ; return entry; }),
  };
}

function documents(owner = ownerId) {
  return [
    { id: coverageDocumentId, user_id: owner, file_name: 'coverage.pdf', storage_path: 'private/coverage.pdf', file_size: 40, checksum_sha256: coverageHash },
    { id: k1DocumentId, user_id: owner, file_name: 'farm-k1.pdf', storage_path: 'private/farm-k1.pdf', file_size: 60, checksum_sha256: k1Hash },
  ];
}

function statement(facts: FarmPartnershipK1Inventory = persistedFacts()) {
  return {
    id: statementId,
    statement_sequence: 1,
    tax_profile_id: profileId,
    tax_year: facts.taxYear,
    inventory_facts: facts,
    inventory_facts_sha256: farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts }),
    coverage_document_sha256: facts.coverageSource.documentSha256,
    created_by: ownerId,
    created_at: '2026-10-24T10:00:00Z',
  };
}

function createAdminDouble(options: { readonly sourceDocuments?: ReturnType<typeof documents>; readonly currentStatement?: ReturnType<typeof statement> } = {}) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const sourceDocuments = options.sourceDocuments ?? documents();
  const currentStatement = options.currentStatement ?? statement();
  const client = {
    from(table: string) {
      const filters: Array<{ readonly column: string; readonly value: unknown }> = [];
      const query: Record<string, unknown> = {
        select() { return query; },
        eq(column: string, value: unknown) { filters.push({ column, value }); return query; },
        in(column: string, values: readonly unknown[]) {
          for (const document of sourceDocuments) {
            if (filters.every((filter) => document[filter.column as keyof typeof document] === filter.value)
              && values.includes(document[column as keyof typeof document])) continue;
          }
          return query;
        },
        async maybeSingle() {
          if (table === 'tax_phase3_farm_k1_inventory_statements') {
            return { data: filters.every((filter) => currentStatement[filter.column as keyof typeof currentStatement] === filter.value) ? currentStatement : null, error: null };
          }
          if (table === 'tax_profiles') {
            const profile = { id: profileId, user_id: ownerId, tax_year: currentStatement.tax_year };
            return { data: filters.every((filter) => profile[filter.column as keyof typeof profile] === filter.value) ? profile : null, error: null };
          }
          return { data: null, error: null };
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          const insertQuery = {
            select() { return insertQuery; },
            async single() { return { data: { id: '91000000-0000-4000-8000-000000000701', statement_sequence: 1, review_sequence: 1, review_outcome: values.review_outcome, created_at: '2026-10-24T11:00:00Z' }, error: null }; },
          };
          return insertQuery;
        },
        then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
          const filtered = sourceDocuments.filter((document) => filters.every((filter) => document[filter.column as keyof typeof document] === filter.value));
          return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
  return { client: client as never, inserts, currentStatement, sourceDocuments };
}

describe('Phase 3 farm partnership K-1 owner and reviewer routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId });
    mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(true);
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => {
      if (table === 'tax_phase3_farm_k1_inventory_statements') return [statement()];
      if (table === 'documents') return documents();
      return [];
    });
  });

  it('saves a complete owner inventory only after checking every owner source document', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { facts: inputFacts() },
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0, taxCents: null, refundCents: null, balanceDueCents: null });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_farm_k1_inventory_statements');
    expect(inserts[0]?.values).toMatchObject({
      tax_profile_id: profileId,
      tax_year: 2024,
      coverage_document_sha256: coverageHash,
      created_by: ownerId,
    });
    expect(mocks.verifyPhase3PrivateDocumentBytes).toHaveBeenCalledTimes(2);
  });

  it('does not mark shared document references current when the saved entry checksum conflicts with coverage', async () => {
    const conflictedFacts = {
      ...persistedFacts(),
      entries: persistedFacts().entries.map((entry) => ({
        ...entry,
        source: { ...entry.source, documentId: coverageDocumentId, documentSha256: k1Hash },
      })),
    } as FarmPartnershipK1Inventory;
    const conflictedStatement = statement(conflictedFacts);
    const { client } = createAdminDouble({ currentStatement: conflictedStatement });
    mocks.createAdminClient.mockReturnValue(client);
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements'
      ? [conflictedStatement]
      : table === 'documents' ? documents() : []);

    const response = await ownerGet({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2024 },
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.statement).toMatchObject({ sourceBytesCurrent: false, factsDigestCurrent: true });
    expect(body.currentMatch).toBe(false);
    expect(body.calculationPermitted).toBe(false);
    expect(mocks.verifyPhase3PrivateDocumentBytes).not.toHaveBeenCalled();
  });

  it('keeps a historical v1 inventory readable but blocks its current match until the owner saves v2', async () => {
    const legacyStatement = statement(persistedV1Facts());
    const { client } = createAdminDouble({ currentStatement: legacyStatement });
    mocks.createAdminClient.mockReturnValue(client);
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements'
      ? [legacyStatement]
      : table === 'documents' ? documents() : []);

    const response = await ownerGet({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2024 },
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(body.statement.facts.schemaVersion).toBe(PHASE3_FARM_K1_INVENTORY_V1_VERSION);
    expect(body.statement.factsDigestCurrent).toBe(true);
    expect(body.currentMatch).toBe(false);
    expect(body.blockers.join(' ')).toContain('uses v1. Save a v2 inventory');
  });

  it('stores an independent match only when observations bind to the same current sources', async () => {
    const currentStatement = statement();
    const { client, inserts } = createAdminDouble({ currentStatement });
    mocks.createAdminClient.mockReturnValue(client);
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements'
      ? [currentStatement]
      : []);

    const response = await reviewerPost({} as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: inputFacts() },
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0, taxCents: null, refundCents: null, balanceDueCents: null });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_farm_k1_inventory_reviews');
    expect(inserts[0]?.values).toMatchObject({
      inventory_statement_id: statementId,
      tax_profile_id: profileId,
      tax_year: 2024,
      inventory_facts_sha256: currentStatement.inventory_facts_sha256,
      observed_inventory_facts_sha256: currentStatement.inventory_facts_sha256,
      review_outcome: 'reviewer_matches_source',
      reviewer_role: 'tax-reviewer',
      reviewed_by: reviewerId,
    });
  });

  it('rejects a reviewer match against a historical v1 inventory with no code AQ field', async () => {
    const legacyStatement = statement(persistedV1Facts());
    const { client, inserts } = createAdminDouble({ currentStatement: legacyStatement });
    mocks.createAdminClient.mockReturnValue(client);
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements'
      ? [legacyStatement] : []);
    const response = await reviewerPost({} as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: inputFacts() },
    } as never);
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.error).toContain('owner must save a v2 inventory');
    expect(inserts).toHaveLength(0);
  });
});
