import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSchedule1PartIUnresolvedFacts,
  schedule1PartIReportedFactsDigest,
  SCHEDULE1_PART_I_REPORTED_LINE_CATALOG,
  type Schedule1PartIReportedFacts,
} from '@/engines/tax/accuracy/phase3-schedule1-part-i-reported-facts-contract';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  loadFullProfile: vi.fn(),
  loadSchedule1PartISourceDocument: vi.fn(),
  verifySchedule1PartISourceDocumentBytes: vi.fn(),
  schedule1PartIReportedFactsComplete: vi.fn(),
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
vi.mock('@/services/tax-engine/phase3-schedule1-part-i-reported-facts-service', () => ({
  loadSchedule1PartISourceDocument: mocks.loadSchedule1PartISourceDocument,
  verifySchedule1PartISourceDocumentBytes: mocks.verifySchedule1PartISourceDocumentBytes,
  schedule1PartIReportedFactsComplete: mocks.schedule1PartIReportedFactsComplete,
}));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({ readPersistedRows: mocks.readPersistedRows }));
vi.mock('@/lib/auth/require-admin', () => ({ requireAdminRole: mocks.requireAdminRole, isAdminAuthorizationError: () => false }));
vi.mock('server-only', () => ({}));

import { POST as ownerPost } from '@/app/api/tax-accuracy/federal-return/schedule1-part-i/route';
import { POST as reviewerPost } from '@/app/api/ms-admin/tax-reviews/phase3-schedule1-part-i/route';

const ownerId = '66000000-0000-4000-8000-000000000101';
const reviewerId = '66000000-0000-4000-8000-000000000102';
const profileId = '66000000-0000-4000-8000-000000000201';
const statementId = '66000000-0000-4000-8000-000000000301';
const documentId = '66000000-0000-4000-8000-000000000401';
const sourceBytes = 'private filed Schedule 1 source';
const sourceSha = createHash('sha256').update(sourceBytes).digest('hex');
const sourcePageStart = 1;
const sourcePageEnd = 2;

function completeFacts(taxYear: 2024 | 2025 | 2026 = 2025): Schedule1PartIReportedFacts {
  const facts = createSchedule1PartIUnresolvedFacts(taxYear, 'primary');
  return {
    ...facts,
    reportedLineAmounts: Object.fromEntries(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear].amountLines.map((line) => [line, { status: 'blank', amountDollars: null }])) as Schedule1PartIReportedFacts['reportedLineAmounts'],
    reportedLineAdjustments: Object.fromEntries(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear].adjustmentLines.map((line) => [line, { status: 'blank', amountDollars: null }])) as Schedule1PartIReportedFacts['reportedLineAdjustments'],
    form1099KErrorOrPersonalLossAmount: { status: 'blank', amountDollars: null },
    line2bAgreementDate: { status: 'blank', date: null },
    line4FormIndicators: taxYear === 2024
      ? { formLayout: 'no_form_check_boxes_2024' }
      : { formLayout: 'form_check_boxes_2025_2026', form4797: { status: 'observed', checked: false }, form4684: { status: 'observed', checked: false } },
    line7UnemploymentRepaymentIndicator: taxYear === 2024
      ? { formLayout: 'no_repaid_overpayment_checkbox_2024' }
      : taxYear === 2025
        ? { formLayout: 'repaid_overpayment_checkbox_2025', repaidOverpayment: { status: 'observed', checked: false } }
        : { formLayout: 'repaid_overpayment_checkbox_2026_draft', repaidOverpayment: { status: 'observed', checked: false } },
    line8zDescriptions: { status: 'blank', entries: [] },
    line14MovingExpenseIndicator: taxYear === 2024
      ? { formLayout: 'no_storage_only_checkbox_2024' }
      : taxYear === 2025
        ? { formLayout: 'storage_only_checkbox_2025', storageOnly: { status: 'observed', checked: false } }
        : { formLayout: 'storage_only_checkbox_2026_draft', storageOnly: { status: 'observed', checked: false } },
    line19bRecipientSsnStatus: { status: 'blank' },
    line19cAgreementDate: { status: 'blank', date: null },
    line20MfsLivedApartIndicator: taxYear === 2024
      ? { formLayout: 'no_mfs_lived_apart_checkbox_2024' }
      : { formLayout: 'mfs_lived_apart_checkbox_2025_2026', livedApartAllYear: { status: 'observed', checked: false } },
    line24zDescriptions: { status: 'blank', entries: [] },
  };
}

const statementFacts = completeFacts();
const statementDigest = schedule1PartIReportedFactsDigest({ taxProfileId: profileId, sourceDocumentSha256: sourceSha, sourcePageStart, sourcePageEnd, facts: statementFacts });

function statementRow(patch: Record<string, unknown> = {}) {
  return {
    id: statementId, statement_sequence: 1, tax_profile_id: profileId, tax_year: 2025, recipient: 'primary',
    source_document_id: documentId, source_document_sha256: sourceSha, source_page_start: sourcePageStart,
    source_page_end: sourcePageEnd, reported_facts: statementFacts, reported_facts_sha256: statementDigest,
    created_by: ownerId, created_at: '2026-10-25T00:00:00Z', ...patch,
  };
}

function createAdminDouble(options: { readonly owner?: string; readonly currentStatementId?: string } = {}) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const document = { id: documentId, user_id: options.owner ?? ownerId, file_name: 'schedule1.pdf', storage_path: 'private/schedule1.pdf', file_size: sourceBytes.length, checksum_sha256: sourceSha };
  const statement = statementRow({ created_by: options.owner ?? ownerId });
  const profile = { id: profileId, user_id: options.owner ?? ownerId, tax_year: 2025 };
  const client = {
    from(table: string) {
      let filters: Array<{ readonly column: string; readonly value: unknown }> = [];
      const query = {
        select() { return query; },
        eq(column: string, value: unknown) { filters = [...filters, { column, value }]; return query; },
        async maybeSingle() {
          if (table === 'tax_phase3_schedule1_part_i_reported_facts') return { data: filters.some((filter) => filter.column === 'id' && filter.value === statementId) ? statement : null, error: null };
          if (table === 'tax_profiles') return { data: filters.some((filter) => filter.value === profileId) ? profile : null, error: null };
          return { data: null, error: null };
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          const inserted = {
            select() { return inserted; },
            async single() { return { data: { id: statementId, statement_sequence: 1, review_sequence: 1, review_outcome: values.review_outcome, created_at: '2026-10-25T00:01:00Z' }, error: null }; },
          };
          return inserted;
        },
      };
      return query;
    },
  };
  mocks.loadSchedule1PartISourceDocument.mockResolvedValue(document);
  mocks.verifySchedule1PartISourceDocumentBytes.mockResolvedValue(true);
  mocks.schedule1PartIReportedFactsComplete.mockImplementation((facts: Schedule1PartIReportedFacts) => facts.recipient !== 'unresolved'
    && facts.schemaVersion === 'schedule1-part-i-reported-facts-v4'
    && Object.values(facts.reportedLineAmounts).every((line) => line.status !== 'unresolved')
    && Object.values(facts.reportedLineAdjustments).every((line) => line.status !== 'unresolved')
    && facts.form1099KErrorOrPersonalLossAmount.status !== 'unresolved'
    && facts.line2bAgreementDate.status !== 'unresolved'
    && facts.line8zDescriptions.status !== 'unresolved'
    && (facts.line4FormIndicators.formLayout === 'no_form_check_boxes_2024' || (facts.line4FormIndicators.form4797.status !== 'unresolved' && facts.line4FormIndicators.form4684.status !== 'unresolved'))
    && (facts.line7UnemploymentRepaymentIndicator.formLayout === 'no_repaid_overpayment_checkbox_2024' || facts.line7UnemploymentRepaymentIndicator.repaidOverpayment.status !== 'unresolved')
    && (!('storageOnly' in facts.line14MovingExpenseIndicator) || facts.line14MovingExpenseIndicator.storageOnly.status !== 'unresolved')
    && facts.line19bRecipientSsnStatus.status !== 'unresolved'
    && facts.line19cAgreementDate.status !== 'unresolved'
    && (facts.line20MfsLivedApartIndicator.formLayout === 'no_mfs_lived_apart_checkbox_2024' || facts.line20MfsLivedApartIndicator.livedApartAllYear.status !== 'unresolved')
    && facts.line24zDescriptions.status !== 'unresolved');
  mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_schedule1_part_i_reported_facts'
    ? [{ id: options.currentStatementId ?? statementId, statement_sequence: 1, recipient: 'primary' }]
    : []);
  return { client: client as never, inserts, statement };
}

describe('Phase 3 Schedule 1 Part I reported-facts owner and reviewer routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId });
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
  });

  it('saves a 2025 Schedule 1 amount statement to the authenticated tax profile and checksum-verified document', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: statementFacts },
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ sourceState: 'final_form', calculationPermitted: false, verifiedFactCount: 0, additionalIncomeCents: null, adjustedGrossIncomeCents: null });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_schedule1_part_i_reported_facts');
    expect(inserts[0]?.values).toMatchObject({ tax_profile_id: profileId, tax_year: 2025, recipient: 'primary', source_document_sha256: sourceSha, reported_facts_sha256: statementDigest, created_by: ownerId });
  });

  it('saves a 2024 Schedule 1 statement with the 2024 checkbox layout', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const facts = completeFacts(2024);
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2024, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts },
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ sourceState: 'final_form', calculationPermitted: false, verifiedFactCount: 0 });
    expect(inserts[0]?.values).toMatchObject({ tax_year: 2024, reported_facts: { line14MovingExpenseIndicator: { formLayout: 'no_storage_only_checkbox_2024' }, line20MfsLivedApartIndicator: { formLayout: 'no_mfs_lived_apart_checkbox_2024' } } });
  });

  it('keeps 2026 Schedule 1 source facts draft-only and calculation-disabled', async () => {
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

  it('rejects stale private source bytes before inserting owner facts', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    mocks.verifySchedule1PartISourceDocumentBytes.mockResolvedValue(false);
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025, sourceDocumentId: documentId, sourcePageStart, sourcePageEnd, facts: statementFacts },
      supabase: {} as never,
    } as never);
    expect(response.status).toBe(409);
    expect(inserts).toHaveLength(0);
  });

  it('appends an independent match only for the latest owner revision and exact source', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await reviewerPost({ user: { id: reviewerId } } as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: statementFacts },
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0 });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_schedule1_part_i_independent_reviews');
    expect(inserts[0]?.values).toMatchObject({ schedule1_statement_id: statementId, tax_profile_id: profileId, reported_facts_sha256: statementDigest, observed_facts_sha256: statementDigest, reviewer_role: 'tax-reviewer', reviewed_by: reviewerId });
  });

  it('rejects self-review and superseded statements', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    mocks.requireAdminRole.mockResolvedValueOnce({ user: { id: ownerId }, role: 'tax-reviewer' });
    const self = await reviewerPost({ user: { id: ownerId } } as never, { payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: statementFacts } } as never);
    expect(self.status).toBe(409);
    expect(inserts).toHaveLength(0);
    mocks.readPersistedRows.mockResolvedValueOnce([{ id: '66000000-0000-4000-8000-000000000999', statement_sequence: 2, recipient: 'primary' }]);
    const stale = await reviewerPost({ user: { id: reviewerId } } as never, { payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: statementFacts } } as never);
    expect(stale.status).toBe(409);
    expect(inserts).toHaveLength(0);
  });

  it('rejects incomplete reviewer transcription rather than accepting a partial match', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const incomplete = createSchedule1PartIUnresolvedFacts(2025, 'primary');
    const response = await reviewerPost({ user: { id: reviewerId } } as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: incomplete },
    } as never);
    expect(response.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });
});
