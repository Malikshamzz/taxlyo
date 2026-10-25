import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createScheduleSEUnresolvedFacts,
  scheduleSEReportedFactsDigest,
  type ScheduleSEReportedFacts,
} from '@/engines/tax/accuracy/phase3-schedule-se-reported-facts-contract';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  loadFullProfile: vi.fn(),
  loadScheduleSESourceDocument: vi.fn(),
  verifyScheduleSESourceDocumentBytes: vi.fn(),
  requireAdminRole: vi.fn(),
  readPersistedRows: vi.fn(),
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
vi.mock('@/services/tax-engine/phase3-schedule-se-reported-facts-service', () => ({
  loadScheduleSESourceDocument: mocks.loadScheduleSESourceDocument,
  verifyScheduleSESourceDocumentBytes: mocks.verifyScheduleSESourceDocumentBytes,
  scheduleSEReportedFactsComplete: (facts: ScheduleSEReportedFacts) => facts.recipient !== 'unresolved'
    && facts.form4361Exception !== 'unresolved'
    && facts.farmOptionalMethod !== 'unresolved'
    && facts.nonfarmOptionalMethod !== 'unresolved'
    && Object.values(facts.reportedLineAmounts).every((line) => line.status !== 'unresolved'),
}));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({ readPersistedRows: mocks.readPersistedRows }));
vi.mock('@/lib/auth/require-admin', () => ({ requireAdminRole: mocks.requireAdminRole, isAdminAuthorizationError: () => false }));
vi.mock('server-only', () => ({}));

import { POST as ownerPost } from '@/app/api/tax-accuracy/federal-return/schedule-se/route';
import { POST as reviewerPost } from '@/app/api/ms-admin/tax-reviews/phase3-schedule-se/route';

const ownerId = '93000000-0000-4000-8000-000000000101';
const reviewerId = '93000000-0000-4000-8000-000000000102';
const profileId = '93000000-0000-4000-8000-000000000201';
const statementId = '93000000-0000-4000-8000-000000000301';
const documentId = '93000000-0000-4000-8000-000000000401';
const sourceBytes = 'private Schedule SE filed source';
const sourceSha = createHash('sha256').update(sourceBytes).digest('hex');
const sourcePageStart = 1;
const sourcePageEnd = 2;

function completeFacts(taxYear: 2024 | 2025 | 2026 = 2025): ScheduleSEReportedFacts {
  const facts = createScheduleSEUnresolvedFacts(taxYear, 'primary');
  return {
    ...facts,
    form4361Exception: 'unchecked',
    farmOptionalMethod: 'not_elected',
    nonfarmOptionalMethod: 'not_elected',
    reportedLineAmounts: Object.fromEntries(Object.keys(facts.reportedLineAmounts).map((line) => [line, { status: 'blank', amountDollars: null }])) as ScheduleSEReportedFacts['reportedLineAmounts'],
  };
}

const statementFacts = completeFacts();
const statementDigest = scheduleSEReportedFactsDigest({
  taxProfileId: profileId,
  sourceDocumentSha256: sourceSha,
  sourcePageStart,
  sourcePageEnd,
  facts: statementFacts,
});

function statementRow(patch: Record<string, unknown> = {}) {
  return {
    id: statementId,
    statement_sequence: 1,
    tax_profile_id: profileId,
    tax_year: 2025,
    recipient: 'primary',
    source_document_id: documentId,
    source_document_sha256: sourceSha,
    source_page_start: sourcePageStart,
    source_page_end: sourcePageEnd,
    reported_facts: statementFacts,
    reported_facts_sha256: statementDigest,
    created_by: ownerId,
    created_at: '2026-10-24T12:00:00Z',
    ...patch,
  };
}

function createAdminDouble(options: { readonly owner?: string; readonly currentStatementId?: string } = {}) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const document = { id: documentId, user_id: options.owner ?? ownerId, file_name: 'schedule-se.pdf', storage_path: 'private/schedule-se.pdf', file_size: sourceBytes.length, checksum_sha256: sourceSha };
  const statement = statementRow({ created_by: options.owner ?? ownerId });
  const profile = { id: profileId, user_id: options.owner ?? ownerId, tax_year: 2025 };
  const client = {
    from(table: string) {
      let filters: Array<{ readonly column: string; readonly value: unknown }> = [];
      const query = {
        select() { return query; },
        eq(column: string, value: unknown) { filters = [...filters, { column, value }]; return query; },
        async maybeSingle() {
          if (table === 'tax_phase3_schedule_se_reported_facts') return { data: filters.some((filter) => filter.column === 'id' && filter.value === statementId) ? statement : null, error: null };
          if (table === 'tax_profiles') return { data: filters.some((filter) => filter.value === profileId) ? profile : null, error: null };
          return { data: null, error: null };
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          const inserted = {
            select() { return inserted; },
            async single() { return { data: { id: statementId, statement_sequence: 1, review_sequence: 1, review_outcome: values.review_outcome, created_at: '2026-10-24T13:00:00Z' }, error: null }; },
          };
          return inserted;
        },
      };
      return query;
    },
  };
  mocks.loadScheduleSESourceDocument.mockResolvedValue(document);
  mocks.verifyScheduleSESourceDocumentBytes.mockResolvedValue(true);
  mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_schedule_se_reported_facts'
    ? [{ id: options.currentStatementId ?? statementId, statement_sequence: 1, recipient: 'primary' }]
    : []);
  return { client: client as never, inserts, statement };
}

describe('Phase 3 Schedule SE reported-facts owner and reviewer routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId });
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
  });

  it('saves a 2025 Schedule SE statement against the exact authenticated tax profile and checksum-verified document', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: statementFacts },
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ sourceState: 'final_form', calculationPermitted: false, verifiedFactCount: 0, taxCents: null, refundCents: null, balanceDueCents: null });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_schedule_se_reported_facts');
    expect(inserts[0]?.values).toMatchObject({ tax_profile_id: profileId, tax_year: 2025, recipient: 'primary', source_document_sha256: sourceSha, reported_facts_sha256: statementDigest, created_by: ownerId });
  });

  it('keeps 2026 accepted source facts draft-only and calculation-disabled', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const facts = completeFacts(2026);
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2026, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts },
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ sourceState: 'draft_only', calculationPermitted: false, verifiedFactCount: 0 });
    expect(inserts[0]?.values.tax_year).toBe(2026);
  });

  it('rejects a stale private document before appending owner facts', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    mocks.verifyScheduleSESourceDocumentBytes.mockResolvedValue(false);
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: statementFacts },
      supabase: {} as never,
    } as never);
    expect(response.status).toBe(409);
    expect(inserts).toHaveLength(0);
  });

  it('records a separate reviewer comparison only after rechecking the latest owner revision and source', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await reviewerPost({ user: { id: reviewerId } } as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: statementFacts },
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0 });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_schedule_se_independent_reviews');
    expect(inserts[0]?.values).toMatchObject({ schedule_se_statement_id: statementId, tax_profile_id: profileId, reported_facts_sha256: statementDigest, observed_facts_sha256: statementDigest, reviewer_role: 'tax-reviewer', reviewed_by: reviewerId });
  });

  it('rejects self-review and superseded statements', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    mocks.requireAdminRole.mockResolvedValueOnce({ user: { id: ownerId }, role: 'tax-reviewer' });
    const self = await reviewerPost({ user: { id: ownerId } } as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: statementFacts },
    } as never);
    expect(self.status).toBe(409);
    expect(inserts).toHaveLength(0);

    mocks.readPersistedRows.mockResolvedValueOnce([{ id: '93000000-0000-4000-8000-000000000999', statement_sequence: 2, recipient: 'primary' }]);
    const stale = await reviewerPost({ user: { id: reviewerId } } as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: statementFacts },
    } as never);
    expect(stale.status).toBe(409);
    expect(inserts).toHaveLength(0);
  });

  it('rejects an incomplete independent observation instead of treating it as a partial match', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const incomplete = createScheduleSEUnresolvedFacts(2025, 'primary');
    const response = await reviewerPost({ user: { id: reviewerId } } as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: incomplete },
    } as never);
    expect(response.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });
});
