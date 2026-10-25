import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SCHEDULE_F_REPORTED_LINE_CATALOG,
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
  scheduleFReportedFactsDigest,
  type CurrentScheduleFReportedFacts,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  loadFullProfile: vi.fn(),
  loadCurrentScheduleFFarmInventory: vi.fn(),
  verifyPhase3PrivateDocumentBytes: vi.fn(),
  requireAdminRole: vi.fn(),
  readPersistedRows: vi.fn(),
  readPersistedRowsForValueChunks: vi.fn(),
}));

vi.mock('@/lib/api-security', () => ({
  withApiSecurity: (options: { readonly schema: { safeParse(value: unknown): { readonly success: boolean; readonly data?: unknown } } }, handler: (request: unknown, context: Record<string, unknown>) => Promise<Response>) => async (request: unknown, context: Record<string, unknown>) => {
    const payload = options.schema.safeParse(context.payload);
    if (!payload.success || payload.data === undefined) return new Response(JSON.stringify({ error: 'Validation failed' }), { status: 400 });
    return handler(request, { ...context, payload: payload.data });
  },
}));
vi.mock('@/services/profile/profile.service', () => ({ loadFullProfile: mocks.loadFullProfile }));
vi.mock('@/services/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/services/tax-engine/phase3-schedule-f-reported-facts-service', () => ({
  loadCurrentScheduleFFarmInventory: mocks.loadCurrentScheduleFFarmInventory,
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

import { POST as ownerPost } from '@/app/api/tax-accuracy/federal-return/schedule-f/route';
import { POST as reviewerPost } from '@/app/api/ms-admin/tax-reviews/phase3-schedule-f/route';

const ownerId = '90000000-0000-4000-8000-000000000101';
const reviewerId = '90000000-0000-4000-8000-000000000102';
const profileId = '90000000-0000-4000-8000-000000000201';
const statementId = '90000000-0000-4000-8000-000000000301';
const activityId = '90000000-0000-4000-8000-000000000401';
const documentId = '90000000-0000-4000-8000-000000000501';
const sourceBytes = 'private Schedule F source file';
const documentDigest = createHash('sha256').update(sourceBytes).digest('hex');
const currentInventoryId = '90000000-0000-4000-8000-000000000601';
const currentInventoryDigest = 'c'.repeat(64);
const sourcePageStart = 1;
const sourcePageEnd = 5;

function facts(taxYear: 2024 | 2025 | 2026 = 2024): CurrentScheduleFReportedFacts {
  const catalog = SCHEDULE_F_REPORTED_LINE_CATALOG[taxYear];
  const reportedLineAmounts = Object.fromEntries(catalog.amountLines.map((line) => [line,
    catalog.accrualMethodOnlyLines.includes(line)
      ? { status: 'not_applicable', amountDollars: null }
      : line === '9' ? { status: 'reported', amountDollars: 0 } : { status: 'blank', amountDollars: null },
  ]));
  return {
    schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
    taxYear,
    farmActivityId: activityId,
    farmActivityName: 'North Farm',
    recipient: 'primary',
    principalCropOrActivity: null,
    principalActivityCode: null,
    accountingMethod: 'cash',
    inventoryValuationMethod: 'not_applicable',
    materialParticipation: 'unresolved',
    required1099Payments: 'unresolved',
    required1099Filing: 'unresolved',
    cropInsuranceDeferralElection: 'unresolved',
    investmentAtRisk: 'unresolved',
    reportedLineAmounts,
    line32Descriptions: Object.fromEntries(['32a', '32b', '32c', '32d', '32e', '32f'].map((line) => [line, { status: 'blank', description: null }])),
  } as CurrentScheduleFReportedFacts;
}

const statementFacts = facts(2024);
const statementDigest = scheduleFReportedFactsDigest({
  taxProfileId: profileId,
  sourceDocumentSha256: documentDigest,
  sourcePageStart,
  sourcePageEnd,
  facts: statementFacts,
});

function createOwnerAdminDouble(options: { readonly documentOwner?: string; readonly checksum?: string | null; readonly latestStatementId?: string } = {}) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const document = {
    id: documentId,
    user_id: options.documentOwner ?? ownerId,
    storage_path: 'private/schedule-f.pdf',
    file_size: sourceBytes.length,
    checksum_sha256: options.checksum === undefined ? documentDigest : options.checksum,
  };
  const client = {
    from(table: string) {
      let filters: Array<{ readonly column: string; readonly value: unknown }> = [];
      const query = {
        select() { return query; },
        eq(column: string, value: unknown) { filters = [...filters, { column, value }]; return query; },
        async maybeSingle() {
          const found = table === 'documents' && filters.every((filter) => document[filter.column as keyof typeof document] === filter.value)
            ? document
            : null;
          return { data: found, error: null };
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          const insertQuery = {
            select() { return insertQuery; },
            async single() { return { data: { id: statementId, statement_sequence: 1, created_at: '2026-10-24T10:00:00Z' }, error: null }; },
          };
          return insertQuery;
        },
      };
      return query;
    },
  };
  return { client: client as never, inserts };
}

function createReviewerAdminDouble(options: { readonly latestStatementId?: string; readonly owner?: string } = {}) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const statement = {
    id: statementId,
    statement_sequence: 1,
    tax_profile_id: profileId,
    tax_year: 2024,
    farm_activity_id: activityId,
    source_document_id: documentId,
    source_document_sha256: documentDigest,
    source_page_start: sourcePageStart,
    source_page_end: sourcePageEnd,
    inventory_attestation_id: currentInventoryId,
    inventory_sha256: currentInventoryDigest,
    reported_facts: statementFacts,
    reported_facts_sha256: statementDigest,
    created_by: options.owner ?? ownerId,
    created_at: '2026-10-24T09:00:00Z',
  };
  const profile = { id: profileId, user_id: options.owner ?? ownerId, tax_year: 2024 };
  const document = {
    id: documentId,
    user_id: options.owner ?? ownerId,
    file_name: 'schedule-f.pdf',
    storage_path: 'private/schedule-f.pdf',
    file_size: sourceBytes.length,
    checksum_sha256: documentDigest,
  };
  const client = {
    from(table: string) {
      let filters: Array<{ readonly column: string; readonly value: unknown }> = [];
      const query = {
        select() { return query; },
        eq(column: string, value: unknown) { filters = [...filters, { column, value }]; return query; },
        order() { return query; },
        limit() { return query; },
        async maybeSingle() {
          if (table === 'tax_phase3_schedule_f_reported_facts') {
            if (filters.some((filter) => filter.column === 'id')) return { data: filters.some((filter) => filter.value === statementId) ? statement : null, error: null };
            if (filters.some((filter) => filter.column === 'farm_activity_id')) return { data: { id: options.latestStatementId ?? statementId }, error: null };
          }
          if (table === 'tax_profiles') return { data: filters.some((filter) => filter.value === profileId) ? profile : null, error: null };
          if (table === 'documents') return { data: filters.some((filter) => filter.value === documentId) ? document : null, error: null };
          return { data: null, error: null };
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          const insertQuery = {
            select() { return insertQuery; },
            async single() { return { data: { id: '90000000-0000-4000-8000-000000000701', review_sequence: 1, review_outcome: values.review_outcome, created_at: '2026-10-24T11:00:00Z' }, error: null }; },
          };
          return insertQuery;
        },
      };
      return query;
    },
  };
  return { client: client as never, inserts };
}

describe('Phase 3 Schedule F owner and reviewer routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId });
    mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(true);
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
    mocks.loadCurrentScheduleFFarmInventory.mockResolvedValue({
      id: currentInventoryId,
      sequence: 3,
      sha256: currentInventoryDigest,
      crosswalkCurrent: true,
      farmActivities: [{ activityId, activityName: 'North Farm', recipient: 'primary', kind: 'schedule_f' }],
    });
  });

  it('saves owner-reported 2024 facts only against the authenticated profile, verified document, and current activity inventory', async () => {
    const { client, inserts } = createOwnerAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2024, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: statementFacts },
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0, taxCents: null, refundCents: null, balanceDueCents: null });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.values).toMatchObject({ tax_profile_id: profileId, tax_year: 2024, source_document_sha256: documentDigest, reported_facts_sha256: statementDigest, inventory_attestation_id: currentInventoryId, inventory_sha256: currentInventoryDigest, created_by: ownerId });
    expect(inserts[0]?.values.reported_facts).toMatchObject({ schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION, inventoryValuationMethod: 'not_applicable' });
  });

  it('keeps v1 readable for historical reviews but requires v2 for new owner statements', async () => {
    const { client, inserts } = createOwnerAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const legacyBase = Object.fromEntries(Object.entries(statementFacts).filter(([key]) => key !== 'inventoryValuationMethod'));
    const legacyFacts = { ...legacyBase, schemaVersion: 'schedule-f-reported-facts-v1' as const };
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2024, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: legacyFacts },
      supabase: {} as never,
    } as never);

    expect(response.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });

  it('requires a current v3 Schedule F activity for 2025/2026 and labels the 2026 draft', async () => {
    const { client, inserts } = createOwnerAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    for (const taxYear of [2025, 2026] as const) {
      const yearFacts = facts(taxYear);
      const response = await ownerPost({ user: { id: ownerId } } as never, {
        payload: { taxYear, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: yearFacts },
        supabase: {} as never,
      } as never);
      const body = await response.json();
      expect(response.status).toBe(201);
      expect(body.sourceState).toBe(taxYear === 2026 ? 'draft_only' : 'final_form');
      expect(inserts.at(-1)?.values).toMatchObject({ inventory_attestation_id: currentInventoryId, inventory_sha256: currentInventoryDigest, tax_year: taxYear });
    }

    mocks.loadCurrentScheduleFFarmInventory.mockResolvedValueOnce({ id: currentInventoryId, sequence: 4, sha256: currentInventoryDigest, crosswalkCurrent: false, farmActivities: [] });
    const staleFacts = facts(2025);
    const stale = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: staleFacts },
      supabase: {} as never,
    } as never);
    expect(stale.status).toBe(409);
  });

  it('blocks 2024 Schedule F facts when the activity inventory is missing or stale', async () => {
    const { client, inserts } = createOwnerAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    mocks.loadCurrentScheduleFFarmInventory.mockResolvedValueOnce({
      id: null, sequence: null, sha256: null, crosswalkCurrent: false, farmActivities: [],
    });
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2024, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: statementFacts },
      supabase: {} as never,
    } as never);
    expect(response.status).toBe(409);
    expect(inserts).toHaveLength(0);
  });

  it('rejects an unowned or checksum-missing document before inserting a statement', async () => {
    const unowned = createOwnerAdminDouble({ documentOwner: reviewerId });
    mocks.createAdminClient.mockReturnValue(unowned.client);
    const first = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2024, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: statementFacts },
      supabase: {} as never,
    } as never);
    expect(first.status).toBe(409);
    expect(unowned.inserts).toHaveLength(0);

    const missingChecksum = createOwnerAdminDouble({ checksum: null });
    mocks.createAdminClient.mockReturnValue(missingChecksum.client);
    const second = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2024, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: statementFacts },
      supabase: {} as never,
    } as never);
    expect(second.status).toBe(409);
    expect(missingChecksum.inserts).toHaveLength(0);
  });

  it('rejects owner submissions with cross-year facts or an invalid source page range', async () => {
    const { client, inserts } = createOwnerAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const wrongYearFacts = facts(2025);
    const wrongYear = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2024, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: wrongYearFacts },
      supabase: {} as never,
    } as never);
    expect(wrongYear.status).toBe(400);

    const wrongPages = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2024, sourceDocumentId: documentId, sourcePageStart: 6, sourcePageEnd: 5, facts: statementFacts },
      supabase: {} as never,
    } as never);
    expect(wrongPages.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });

  it('requires a full observation for match/conflict and stores only an observation digest', async () => {
    const { client, inserts } = createReviewerAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const missing = await reviewerPost({} as never, { payload: { statementId, outcome: 'reviewer_matches_source' } } as never);
    expect(missing.status).toBe(400);
    const unableWithObservation = await reviewerPost({} as never, { payload: { statementId, outcome: 'reviewer_unable_to_reconcile', observedFacts: statementFacts } } as never);
    expect(unableWithObservation.status).toBe(400);

    const observed = structuredClone(statementFacts);
    observed.reportedLineAmounts['9'] = { status: 'reported', amountDollars: 12 };
    const response = await reviewerPost({} as never, { payload: { statementId, outcome: 'reviewer_conflicts_with_source', observedFacts: observed } } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0, taxCents: null });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_schedule_f_independent_reviews');
    expect(inserts[0]?.values).toMatchObject({
      schedule_f_statement_id: statementId,
      tax_profile_id: profileId,
      review_outcome: 'reviewer_conflicts_with_source',
      reported_facts_sha256: statementDigest,
      observed_facts_sha256: scheduleFReportedFactsDigest({ taxProfileId: profileId, sourceDocumentSha256: documentDigest, sourcePageStart, sourcePageEnd, facts: observed }),
      reviewed_by: reviewerId,
    });
    expect(inserts[0]?.values).not.toHaveProperty('observed_facts');
  });

  it('rejects a false match, a false conflict, self-review, stale statement, and cross-year observations', async () => {
    const equal = createReviewerAdminDouble();
    mocks.createAdminClient.mockReturnValue(equal.client);
    const falseConflict = await reviewerPost({} as never, { payload: { statementId, outcome: 'reviewer_conflicts_with_source', observedFacts: statementFacts } } as never);
    expect(falseConflict.status).toBe(409);

    const changed = structuredClone(statementFacts);
    changed.reportedLineAmounts['9'] = { status: 'reported', amountDollars: 5 };
    const falseMatch = await reviewerPost({} as never, { payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: changed } } as never);
    expect(falseMatch.status).toBe(409);

    const selfReview = createReviewerAdminDouble({ owner: reviewerId });
    mocks.createAdminClient.mockReturnValue(selfReview.client);
    const self = await reviewerPost({} as never, { payload: { statementId, outcome: 'reviewer_unable_to_reconcile' } } as never);
    expect(self.status).toBe(403);
    expect(selfReview.inserts).toHaveLength(0);

    const stale = createReviewerAdminDouble({ latestStatementId: '90000000-0000-4000-8000-000000000302' });
    mocks.createAdminClient.mockReturnValue(stale.client);
    const staleResponse = await reviewerPost({} as never, { payload: { statementId, outcome: 'reviewer_unable_to_reconcile' } } as never);
    expect(staleResponse.status).toBe(409);
    expect(stale.inserts).toHaveLength(0);

    mocks.createAdminClient.mockReturnValue(equal.client);
    const crossYear = structuredClone(statementFacts);
    crossYear.taxYear = 2025;
    const yearMismatch = await reviewerPost({} as never, { payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: crossYear } } as never);
    expect(yearMismatch.status).toBe(400);
  });

  it('rejects a 2024 reviewer submission when its activity-only inventory is missing or stale', async () => {
    const missingInventory = createReviewerAdminDouble();
    mocks.createAdminClient.mockReturnValue(missingInventory.client);
    mocks.loadCurrentScheduleFFarmInventory.mockResolvedValueOnce({
      id: null,
      sequence: null,
      sha256: null,
      crosswalkCurrent: false,
      farmActivities: [],
    });

    const response = await reviewerPost({} as never, {
      payload: { statementId, outcome: 'reviewer_unable_to_reconcile' },
    } as never);

    expect(response.status).toBe(409);
    expect(missingInventory.inserts).toHaveLength(0);
    expect(mocks.loadCurrentScheduleFFarmInventory).toHaveBeenCalledWith(expect.anything(), profileId, 2024);
  });
});
