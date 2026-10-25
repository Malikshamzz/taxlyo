import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  requireAdminRole: vi.fn(),
  loadSourceArtifacts: vi.fn(),
  loadBusinessTipSummary: vi.fn(),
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
vi.mock('@/services/tax-engine/persisted-return-source-artifact-service', () => ({
  loadPersistedReturnSourceArtifacts: mocks.loadSourceArtifacts,
}));
vi.mock('@/services/tax-engine/persisted-phase2-schedule1a-business-tip-review-service', () => ({
  loadPersistedPhase2Schedule1ABusinessTipReviewSummary: mocks.loadBusinessTipSummary,
}));
vi.mock('@/services/tax-engine/phase2-business-tip-inventory-source-service', () => ({
  loadCurrentPhase2BusinessTipInventorySources: vi.fn(),
}));
vi.mock('server-only', () => ({}));

import { GET, POST } from '@/app/api/ms-admin/tax-reviews/phase2-schedule1a-business-tip-eligibility/route';

const ownerId = '00000000-0000-4000-8000-000000000101';
const reviewerId = '00000000-0000-4000-8000-000000000102';
const profileId = '00000000-0000-4000-8000-000000000103';
const businessId = '00000000-0000-4000-8000-000000000104';

function createAdminDouble(options: { readonly ownerId?: string; readonly eligibilityRows?: readonly Record<string, unknown>[] } = {}) {
  const inserted: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const rowsByTable: Record<string, readonly Record<string, unknown>[]> = {
    tax_businesses: [{ id: businessId, tax_profile_id: profileId, tax_year: 2025, recipient: 'primary' }],
    tax_profiles: [{ id: profileId, user_id: options.ownerId ?? ownerId, tax_year: 2025 }],
    tax_phase2_schedule1a_business_tip_eligibility_adjudications: options.eligibilityRows ?? [],
  };
  const from = vi.fn((table: string) => {
    let insertValues: Record<string, unknown> | null = null;
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      order: vi.fn(() => query),
      limit: vi.fn(() => query),
      maybeSingle: vi.fn(async () => ({ data: rowsByTable[table]?.[0] ?? null, error: null })),
      insert: vi.fn((values: Record<string, unknown>) => {
        insertValues = values;
        return query;
      }),
      single: vi.fn(async () => {
        if (insertValues) inserted.push({ table, values: insertValues });
        return { data: { id: 'new-review', review_sequence: 1, adjudication_status: insertValues?.adjudication_status, created_at: '2026-10-25T12:00:00Z' }, error: null };
      }),
    };
    return query;
  });
  const client = { from };
  return { client, inserted, from };
}

async function json(response: Response) {
  return response.json() as Promise<Record<string, unknown>>;
}

describe('Phase 2 Schedule 1-A self-employed business-tip eligibility route', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role');
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
    mocks.loadSourceArtifacts.mockResolvedValue({ loadStatus: 'loaded', records: [], blockers: [] });
    mocks.loadBusinessTipSummary.mockResolvedValue({ loadStatus: 'loaded', completeCurrentMatchSet: false });
  });

  it('refuses an eligibility adjudication until every current fact has an independent source match', async () => {
    const admin = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(admin.client);
    const response = await POST(new NextRequest('http://localhost'), { payload: {
      taxYear: 2025,
      businessId,
      sourceArtifactId: '00000000-0000-4000-8000-000000000105',
      recipient: 'primary',
      sourcePage: 1,
      occupationCode: '701',
      criteria: {
        occupationOnIrsList: true,
        cashOrCashEquivalent: true,
        receivedFromCustomer: true,
        voluntaryWithoutNonpaymentConsequence: true,
        notSubjectToNegotiation: true,
        customerOrPayorDeterminedAmount: true,
        serviceChargeRuleSatisfied: true,
        reportedOnPermittedStatement: true,
        sourceRecordsSupportTipAmount: true,
        notFromProhibitedService: true,
        specifiedServiceTradeOrBusinessRuleSatisfied: true,
        allocableDeductionsSupported: true,
      },
    } });
    expect(response.status).toBe(409);
    expect(await json(response)).toMatchObject({ error: expect.stringContaining('Every current business') });
    expect(admin.inserted).toEqual([]);
  });

  it('does not allow a taxpayer to inspect their own prior business-tip adjudication', async () => {
    const admin = createAdminDouble({ ownerId: reviewerId, eligibilityRows: [{ adjudication_status: 'eligible_candidate' }] });
    mocks.createAdminClient.mockReturnValue(admin.client);
    const response = await GET(new NextRequest('http://localhost'), { payload: { taxYear: 2025, businessId } });
    expect(response.status).toBe(403);
    expect(await json(response)).toMatchObject({ error: 'A reviewer cannot inspect their own taxpayer adjudications.' });
  });

  it('reports no prior adjudication without exposing source digests or amounts', async () => {
    const admin = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(admin.client);
    const response = await GET(new NextRequest('http://localhost'), { payload: { taxYear: 2025, businessId } });
    const body = await json(response);
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ reviewStatus: 'not_reviewed', lastRecordedStatus: null, netIncomeLimitCents: null, calculationPermitted: false, verifiedFactCount: 0 });
    expect(JSON.stringify(body)).not.toMatch(/[0-9a-f]{64}/);
  });

  it('rejects malformed reviewer findings before accessing the database', async () => {
    const response = await POST(new NextRequest('http://localhost'), { payload: {
      taxYear: 2024,
      businessId,
      sourceArtifactId: 'invalid',
      recipient: 'primary',
      sourcePage: 0,
      occupationCode: '000',
      criteria: {},
    } });
    expect(response.status).toBe(400);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });
});
