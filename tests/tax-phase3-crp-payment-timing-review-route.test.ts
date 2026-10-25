import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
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
vi.mock('@/services/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({
  readPersistedRows: mocks.readPersistedRows,
  readPersistedRowsForValueChunks: mocks.readPersistedRowsForValueChunks,
}));
vi.mock('@/services/tax-engine/phase3-schedule-f-reported-facts-service', () => ({
  verifyPhase3PrivateDocumentBytes: mocks.verifyPhase3PrivateDocumentBytes,
}));
vi.mock('@/lib/auth/require-admin', () => ({
  requireAdminRole: mocks.requireAdminRole,
  isAdminAuthorizationError: () => false,
}));
vi.mock('server-only', () => ({}));

import {
  bindCrpPaymentTimingSources,
  crpPaymentTimingDigest,
  type CrpPaymentTimingInput,
} from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';
import { POST as reviewerPost } from '@/app/api/ms-admin/tax-reviews/phase3-crp-payment-timing/route';

const ownerId = '67000000-0000-4000-8000-000000000101';
const reviewerId = '67000000-0000-4000-8000-000000000102';
const profileId = '67000000-0000-4000-8000-000000000201';
const statementId = '67000000-0000-4000-8000-000000000301';
const coverageDocumentId = '67000000-0000-4000-8000-000000000401';
const paymentDocumentId = '67000000-0000-4000-8000-000000000402';
const benefitDocumentId = '67000000-0000-4000-8000-000000000403';
const hashes = new Map([
  [coverageDocumentId, 'a'.repeat(64)],
  [paymentDocumentId, 'b'.repeat(64)],
  [benefitDocumentId, 'c'.repeat(64)],
]);

function inputFacts(overrides: Partial<CrpPaymentTimingInput> = {}): CrpPaymentTimingInput {
  return {
    schemaVersion: 'phase3-crp-payment-timing-v1',
    taxYear: 2025,
    coverageStatus: 'complete_with_payments',
    coverageSource: { documentId: coverageDocumentId, pageStart: 1, pageEnd: 1 },
    events: [{
      eventId: '67000000-0000-4000-8000-000000000501',
      sourceKind: 'schedule_f_line4b',
      sourceRecordId: '67000000-0000-4000-8000-000000000502',
      recipient: 'primary',
      dateReceived: { status: 'reported', value: '2025-02-15' },
      amount: { status: 'reported', amountCents: 125_000 },
      benefitStatusAtReceipt: 'receiving_retirement',
      paymentSource: { documentId: paymentDocumentId, pageStart: 2, pageEnd: 2 },
      benefitStatusSource: { documentId: benefitDocumentId, pageStart: 3, pageEnd: 3 },
    }],
    ...overrides,
  };
}

function row(ownerFacts = bindCrpPaymentTimingSources(inputFacts(), hashes)) {
  return {
    id: statementId,
    statement_sequence: 1,
    tax_profile_id: profileId,
    tax_year: 2025,
    payment_facts: ownerFacts,
    payment_facts_sha256: crpPaymentTimingDigest({ taxProfileId: profileId, facts: ownerFacts }),
    coverage_document_sha256: ownerFacts.coverageSource.documentSha256,
    created_by: ownerId,
    created_at: '2026-10-24T10:00:00Z',
  };
}

function docs(owner = ownerId) {
  return [
    { id: coverageDocumentId, user_id: owner, file_name: 'coverage.pdf', storage_path: 'private/coverage.pdf', file_size: 50, checksum_sha256: hashes.get(coverageDocumentId) },
    { id: paymentDocumentId, user_id: owner, file_name: 'payment.pdf', storage_path: 'private/payment.pdf', file_size: 60, checksum_sha256: hashes.get(paymentDocumentId) },
    { id: benefitDocumentId, user_id: owner, file_name: 'benefit.pdf', storage_path: 'private/benefit.pdf', file_size: 70, checksum_sha256: hashes.get(benefitDocumentId) },
  ];
}

function adminClient(ownerRow: ReturnType<typeof row>, inserts: Array<{ table: string; values: Record<string, unknown> }> = []) {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const query = {
        select() { return query; },
        eq(column: string, value: unknown) { filters.push([column, value]); return query; },
        async maybeSingle() {
          if (table === 'tax_phase3_crp_payment_timing_statements') return { data: filters.some(([column, value]) => column === 'id' && value !== ownerRow.id) ? null : ownerRow, error: null };
          if (table === 'tax_profiles') return { data: { id: profileId, user_id: ownerId, tax_year: 2025 }, error: null };
          return { data: null, error: null };
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          return { select() { return { async single() { return { data: { id: '67000000-0000-4000-8000-000000000601', review_sequence: 1, review_outcome: values.review_outcome, created_at: '2026-10-24T11:00:00Z' }, error: null }; } }; } };
        },
      };
      return query;
    },
  };
}

describe('Phase 3 CRP payment timing independent reviewer route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
    mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(true);
    const ownerRow = row();
    mocks.readPersistedRows.mockResolvedValue([ownerRow]);
    mocks.readPersistedRowsForValueChunks.mockResolvedValue(docs());
    mocks.createAdminClient.mockReturnValue(adminClient(ownerRow));
  });

  it('stores only a digest for a different reviewer current complete transcription', async () => {
    const inserts: Array<{ table: string; values: Record<string, unknown> }> = [];
    mocks.createAdminClient.mockReturnValue(adminClient(row(), inserts));
    const response = await reviewerPost({} as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts: inputFacts() },
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ saved: true, calculationPermitted: false, verifiedFactCount: 0 });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_crp_payment_timing_reviews');
    expect(inserts[0]?.values).toMatchObject({
      payment_timing_statement_id: statementId,
      tax_profile_id: profileId,
      tax_year: 2025,
      review_outcome: 'reviewer_matches_source',
      reviewer_role: 'tax-reviewer',
      reviewed_by: reviewerId,
    });
    expect(inserts[0]?.values).not.toHaveProperty('observed_facts');
    expect(inserts[0]?.values.observed_payment_facts_sha256).toBe(inserts[0]?.values.payment_facts_sha256);
  });

  it('rejects a reviewer match when the independent observation differs from the source', async () => {
    const observedFacts = inputFacts({ events: inputFacts().events.map((event) => ({ ...event, dateReceived: { status: 'reported', value: '2025-02-16' } })) });
    const response = await reviewerPost({} as never, {
      payload: { statementId, outcome: 'reviewer_matches_source', observedFacts },
    } as never);
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error).toContain('does not support the selected review outcome');
  });

  it('rejects self-review even when the owner source documents and statement are current', async () => {
    mocks.requireAdminRole.mockResolvedValue({ user: { id: ownerId }, role: 'tax-reviewer' });
    const response = await reviewerPost({} as never, {
      payload: { statementId, outcome: 'reviewer_unable_to_reconcile' },
    } as never);
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.error).toContain('no longer current');
  });
});
