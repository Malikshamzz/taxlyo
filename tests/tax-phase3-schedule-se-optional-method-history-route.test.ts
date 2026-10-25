import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  scheduleSEOptionalMethodHistoryFactsDigest,
  SCHEDULE_SE_HISTORY_FORM_AUTHORITIES,
  SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR,
  type ScheduleSEOptionalMethodHistoryFacts,
} from '@/engines/tax/accuracy/phase3-schedule-se-optional-method-history-contract';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(), loadFullProfile: vi.fn(), loadScheduleSESourceDocument: vi.fn(),
  verifyScheduleSESourceDocumentBytes: vi.fn(), requireAdminRole: vi.fn(), readPersistedRows: vi.fn(),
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
}));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({ readPersistedRows: mocks.readPersistedRows }));
vi.mock('@/lib/auth/require-admin', () => ({ requireAdminRole: mocks.requireAdminRole, isAdminAuthorizationError: () => false }));
vi.mock('server-only', () => ({}));

import { GET as ownerGet, POST as ownerPost } from '@/app/api/tax-accuracy/federal-return/schedule-se-history/route';
import { POST as reviewerPost } from '@/app/api/ms-admin/tax-reviews/phase3-schedule-se-history/route';

const ownerId = '85000000-0000-4000-8000-000000000101';
const reviewerId = '85000000-0000-4000-8000-000000000102';
const profileId = '85000000-0000-4000-8000-000000000201';
const statementId = '85000000-0000-4000-8000-000000000301';
const documentId = '85000000-0000-4000-8000-000000000401';
const sourceBytes = 'private prior-year Schedule SE return source';
const sourceSha = createHash('sha256').update(sourceBytes).digest('hex');

function completeFacts(): ScheduleSEOptionalMethodHistoryFacts {
  const authority = SCHEDULE_SE_HISTORY_FORM_AUTHORITIES[2024]!;
  return {
    schemaVersion: 'schedule-se-optional-method-history-v2',
    taxYear: 2025,
    recipient: 'primary',
    historyTaxYear: 2024,
    historyCoverageStartTaxYear: SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR,
    formAuthorityId: authority.authorityId,
    formAuthoritySha256: authority.sha256,
    scheduleSEFiled: 'filed',
    sourceCoverage: 'schedule_se',
    scheduleSESection: 'single',
    actualNetEarningsLine: '4a',
    actualNetEarningsDollars: 27_705,
    line2Status: 'reported',
  };
}

const facts = completeFacts();
const sourcePageStart = 1;
const sourcePageEnd = 2;
const digest = scheduleSEOptionalMethodHistoryFactsDigest({ taxProfileId: profileId, sourceDocumentSha256: sourceSha, sourcePageStart, sourcePageEnd, facts });

function statementRow(patch: Record<string, unknown> = {}) {
  return {
    id: statementId, statement_sequence: 1, tax_profile_id: profileId, tax_year: 2025, history_tax_year: 2024,
    recipient: 'primary', source_document_id: documentId, source_document_sha256: sourceSha,
    source_page_start: sourcePageStart, source_page_end: sourcePageEnd, reported_facts: facts,
    reported_facts_sha256: digest, created_by: ownerId, created_at: '2026-10-25T12:00:00Z', ...patch,
  };
}

function createAdminDouble(options: { readonly owner?: string; readonly currentStatementId?: string } = {}) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const document = { id: documentId, user_id: options.owner ?? ownerId, file_name: 'prior-se.pdf', storage_path: 'private/prior-se.pdf', file_size: sourceBytes.length, checksum_sha256: sourceSha };
  const statement = statementRow({ created_by: options.owner ?? ownerId });
  const profile = { id: profileId, user_id: options.owner ?? ownerId, tax_year: 2025 };
  const client = {
    from(table: string) {
      let filters: Array<{ readonly column: string; readonly value: unknown }> = [];
      const query = {
        select() { return query; },
        eq(column: string, value: unknown) { filters = [...filters, { column, value }]; return query; },
        async maybeSingle() {
          if (table === 'tax_phase3_schedule_se_optional_method_history') return { data: filters.some((filter) => filter.column === 'id' && filter.value === statementId) ? statement : null, error: null };
          if (table === 'tax_profiles') return { data: filters.some((filter) => filter.value === profileId) ? profile : null, error: null };
          return { data: null, error: null };
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          const inserted = {
            select() { return inserted; },
            async single() { return { data: { id: statementId, statement_sequence: 1, review_sequence: 1, review_outcome: values.review_outcome, created_at: '2026-10-25T13:00:00Z' }, error: null }; },
          };
          return inserted;
        },
      };
      return query;
    },
  };
  mocks.loadScheduleSESourceDocument.mockResolvedValue(document);
  mocks.verifyScheduleSESourceDocumentBytes.mockResolvedValue(true);
  mocks.readPersistedRows.mockResolvedValue([{ id: options.currentStatementId ?? statementId, statement_sequence: 1, recipient: 'primary' }]);
  return { client: client as never, inserts };
}

describe('Phase 3 Schedule SE optional-method history routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId });
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
  });

  it('saves a source-byte-verified annual row under the authenticated target profile', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts }, supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ saved: true, calculationPermitted: false, verifiedFactCount: 0 });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_schedule_se_optional_method_history');
    expect(inserts[0]?.values).toMatchObject({
      tax_profile_id: profileId, tax_year: 2025, history_tax_year: 2024, recipient: 'primary',
      source_document_sha256: sourceSha, reported_facts_sha256: digest, created_by: ownerId,
    });
  });

  it('rejects an unverified source before appending a history row', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    mocks.verifyScheduleSESourceDocumentBytes.mockResolvedValue(false);
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts }, supabase: {} as never,
    } as never);
    expect(response.status).toBe(409);
    expect(inserts).toHaveLength(0);
  });

  it('rejects saving a partial history transcription', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const incomplete = { ...facts, actualNetEarningsDollars: null };
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: incomplete }, supabase: {} as never,
    } as never);
    expect(response.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });

  it('reports only independently matched post-1990 uses and leaves the lifetime count unresolved', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const usedFacts = { ...facts, line2Status: 'skipped' as const };
    const usedDigest = scheduleSEOptionalMethodHistoryFactsDigest({
      taxProfileId: profileId, sourceDocumentSha256: sourceSha, sourcePageStart, sourcePageEnd, facts: usedFacts,
    });
    mocks.readPersistedRows
      .mockResolvedValueOnce([statementRow({ reported_facts: usedFacts, reported_facts_sha256: usedDigest })])
      .mockResolvedValueOnce([{ id: documentId, user_id: ownerId, file_name: 'prior-se.pdf', storage_path: 'private/prior-se.pdf', file_size: sourceBytes.length, checksum_sha256: sourceSha }])
      .mockResolvedValueOnce([{
        history_statement_id: statementId, review_sequence: 1, recipient: 'primary',
        reported_facts_sha256: usedDigest, observed_facts_sha256: usedDigest, source_document_sha256: sourceSha,
        review_outcome: 'reviewer_matches_source', reviewer_role: 'tax-reviewer', reviewed_by: reviewerId,
      }]);
    const response = await ownerGet({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025 }, supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.coverage[0]).toMatchObject({
      recipient: 'primary',
      documentedNonfarmOptionalMethodYearsUsedSince1990: 1,
      documentedNonfarmOptionalMethodUseTaxYearsSince1990: [2024],
      lifetimeNonfarmOptionalMethodUseCount: null,
    });
    expect(body.blockers.some((blocker: string) => blocker.includes('pre-1990 use remains unresolved'))).toBe(true);
  });

  it('keeps the 2026 target explicitly draft-only with calculation disabled', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    mocks.readPersistedRows
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const response = await ownerGet({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2026 }, supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ taxYear: 2026, calculationPermitted: false, verifiedFactCount: 0 });
    expect(body.blockers).toContain('2026 Schedule SE source materials are drafts; this history evidence cannot enable a 2026 calculation.');
  });

  it('records a separate reviewer match for the exact current annual statement', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await reviewerPost({ user: { id: reviewerId } } as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: facts },
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0 });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_schedule_se_optional_method_history_reviews');
    expect(inserts[0]?.values).toMatchObject({
      history_statement_id: statementId, tax_profile_id: profileId, tax_year: 2025, history_tax_year: 2024,
      reported_facts_sha256: digest, observed_facts_sha256: digest, reviewer_role: 'tax-reviewer', reviewed_by: reviewerId,
    });
  });

  it('rejects owner self-review and superseded annual history statements', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    mocks.requireAdminRole.mockResolvedValueOnce({ user: { id: ownerId }, role: 'tax-reviewer' });
    const self = await reviewerPost({ user: { id: ownerId } } as never, { payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: facts } } as never);
    expect(self.status).toBe(409);
    expect(inserts).toHaveLength(0);

    mocks.readPersistedRows.mockResolvedValueOnce([{ id: '85000000-0000-4000-8000-000000000399', statement_sequence: 2, recipient: 'primary' }]);
    const stale = await reviewerPost({ user: { id: reviewerId } } as never, { payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: facts } } as never);
    expect(stale.status).toBe(409);
    expect(inserts).toHaveLength(0);
  });
});
