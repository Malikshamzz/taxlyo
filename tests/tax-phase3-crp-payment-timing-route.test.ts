import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  loadFullProfile: vi.fn(),
  loadPersistedPhase3FarmK1InventorySummary: vi.fn(),
  loadCurrentScheduleFFarmInventory: vi.fn(),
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
vi.mock('@/services/tax-engine/persisted-phase3-farm-k1-inventory-service', () => ({
  loadPersistedPhase3FarmK1InventorySummary: mocks.loadPersistedPhase3FarmK1InventorySummary,
}));
vi.mock('@/services/tax-engine/phase3-schedule-f-reported-facts-service', () => ({
  loadCurrentScheduleFFarmInventory: mocks.loadCurrentScheduleFFarmInventory,
  verifyPhase3PrivateDocumentBytes: mocks.verifyPhase3PrivateDocumentBytes,
}));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({
  readPersistedRows: mocks.readPersistedRows,
  readPersistedRowsForValueChunks: mocks.readPersistedRowsForValueChunks,
}));
vi.mock('server-only', () => ({}));

import {
  bindFarmPartnershipK1InventorySources,
  farmPartnershipK1InventoryDigest,
  type FarmPartnershipK1InventoryInput,
} from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';
import type { CrpPaymentTimingInput } from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';
import { POST as ownerPost } from '@/app/api/tax-accuracy/federal-return/crp-payment-timing/route';

const ownerId = '66000000-0000-4000-8000-000000000101';
const profileId = '66000000-0000-4000-8000-000000000201';
const partnershipId = '66000000-0000-4000-8000-000000000301';
const entryId = '66000000-0000-4000-8000-000000000302';
const coverageDocumentId = '66000000-0000-4000-8000-000000000401';
const paymentDocumentId = '66000000-0000-4000-8000-000000000402';
const benefitDocumentId = '66000000-0000-4000-8000-000000000403';
const coverageHash = 'a'.repeat(64);
const paymentHash = 'c'.repeat(64);
const benefitHash = 'd'.repeat(64);

function k1Facts(): FarmPartnershipK1InventoryInput {
  return {
    schemaVersion: 'phase3-farm-k1-inventory-v2',
    taxYear: 2025,
    coverageStatus: 'complete_with_k1s',
    coverageSource: { documentId: coverageDocumentId, pageStart: 1, pageEnd: 1 },
    entries: [{
      entryId,
      partnershipName: 'North Farm Partnership',
      partnershipEIN: '123456789',
      partnershipTaxPeriodStart: '2025-01-01',
      partnershipTaxPeriodEnd: '2025-12-31',
      recipient: 'primary',
      farmTradeStatus: 'farm',
      partnerStatus: 'general_partner',
      finalK1: false,
      amendedK1: false,
      box14CodeA: { status: 'reported', amountDollars: 5000 },
      box14CodeB: { status: 'blank', amountDollars: null },
      box14CodeC: { status: 'blank', amountDollars: null },
      box20CodeAQ: { status: 'reported', amountDollars: 750 },
      source: { documentId: coverageDocumentId, pageStart: 2, pageEnd: 3 },
    }],
  };
}

function payload(recipient: 'primary' | 'spouse' | 'unresolved' = 'primary'): { facts: CrpPaymentTimingInput } {
  return {
    facts: {
      schemaVersion: 'phase3-crp-payment-timing-v1',
      taxYear: 2025,
      coverageStatus: 'complete_with_payments',
      coverageSource: { documentId: coverageDocumentId, pageStart: 1, pageEnd: 1 },
      events: [{
        eventId: '66000000-0000-4000-8000-000000000501',
        sourceKind: 'k1_box20_code_aq',
        sourceRecordId: entryId,
        recipient,
        dateReceived: { status: 'reported', value: '2025-02-15' },
        amount: { status: 'reported', amountCents: 75_000 },
        benefitStatusAtReceipt: 'receiving_retirement',
        paymentSource: { documentId: paymentDocumentId, pageStart: 2, pageEnd: 2 },
        benefitStatusSource: { documentId: benefitDocumentId, pageStart: 3, pageEnd: 3 },
      }],
    },
  };
}

function adminClient(inserts: Array<{ table: string; values: Record<string, unknown> }>) {
  return {
    from(table: string) {
      return {
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          return { select() { return { async single() { return { data: { id: '66000000-0000-4000-8000-000000000601', statement_sequence: 1, created_at: '2026-10-24T12:00:00Z' }, error: null }; } }; } };
        },
      };
    },
  };
}

describe('Phase 3 CRP payment timing owner route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId });
    mocks.loadPersistedPhase3FarmK1InventorySummary.mockResolvedValue({ currentReviewMatch: true });
    mocks.loadCurrentScheduleFFarmInventory.mockResolvedValue({ crosswalkCurrent: false, farmActivities: [] });
    mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(true);
    const facts = k1Facts();
    const persistedFacts = bindFarmPartnershipK1InventorySources(facts, new Map([[coverageDocumentId, coverageHash]]));
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements' ? [{
      id: partnershipId,
      statement_sequence: 1,
      tax_profile_id: profileId,
      tax_year: 2025,
      inventory_facts: persistedFacts,
      inventory_facts_sha256: farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts: persistedFacts as never }),
    }] : []);
    mocks.readPersistedRowsForValueChunks.mockResolvedValue([
      { id: coverageDocumentId, user_id: ownerId, file_name: 'coverage.pdf', storage_path: 'private/coverage.pdf', file_size: 100, checksum_sha256: coverageHash },
      { id: paymentDocumentId, user_id: ownerId, file_name: 'payment.pdf', storage_path: 'private/payment.pdf', file_size: 100, checksum_sha256: paymentHash },
      { id: benefitDocumentId, user_id: ownerId, file_name: 'benefit.pdf', storage_path: 'private/benefit.pdf', file_size: 100, checksum_sha256: benefitHash },
    ]);
  });

  it('saves a source-bound CRP event linked to the current independently matched partner K-1', async () => {
    const inserts: Array<{ table: string; values: Record<string, unknown> }> = [];
    mocks.createAdminClient.mockReturnValue(adminClient(inserts));
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: payload(),
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ saved: true, taxYear: 2025, calculationPermitted: false, verifiedFactCount: 0, taxCents: null });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_crp_payment_timing_statements');
    expect(inserts[0]?.values).toMatchObject({ tax_profile_id: profileId, tax_year: 2025, created_by: ownerId, coverage_document_sha256: coverageHash });
    const facts = inserts[0]?.values.payment_facts as { events: Array<{ paymentSource: { documentSha256: string }; benefitStatusSource: { documentSha256: string } }> };
    expect(facts.events[0]?.paymentSource.documentSha256).toBe(paymentHash);
    expect(facts.events[0]?.benefitStatusSource.documentSha256).toBe(benefitHash);
    expect(mocks.verifyPhase3PrivateDocumentBytes).toHaveBeenCalledTimes(3);
  });

  it('rejects resolved recipient attribution that conflicts with the source partnership K-1', async () => {
    const inserts: Array<{ table: string; values: Record<string, unknown> }> = [];
    mocks.createAdminClient.mockReturnValue(adminClient(inserts));
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: payload('spouse'),
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.error).toContain('recipient conflicts');
    expect(inserts).toHaveLength(0);
  });

  it('rejects K-1 CRP events when the independent K-1 review is stale or incomplete', async () => {
    mocks.loadPersistedPhase3FarmK1InventorySummary.mockResolvedValue({ currentReviewMatch: false });
    const inserts: Array<{ table: string; values: Record<string, unknown> }> = [];
    mocks.createAdminClient.mockReturnValue(adminClient(inserts));
    const response = await ownerPost({ user: { id: ownerId } } as never, {
      payload: payload(),
      supabase: {} as never,
    } as never);
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.error).toContain('current, independently matched');
    expect(inserts).toHaveLength(0);
  });
});
