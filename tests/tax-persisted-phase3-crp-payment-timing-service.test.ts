import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  readPersistedRows: vi.fn(),
  readPersistedRowsForValueChunks: vi.fn(),
  verifyPhase3PrivateDocumentBytes: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({
  readPersistedRows: mocks.readPersistedRows,
  readPersistedRowsForValueChunks: mocks.readPersistedRowsForValueChunks,
}));
vi.mock('@/services/tax-engine/phase3-schedule-f-reported-facts-service', () => ({
  verifyPhase3PrivateDocumentBytes: mocks.verifyPhase3PrivateDocumentBytes,
}));
vi.mock('@/services/tax-engine/phase3-crp-payment-timing-source-service', () => ({
  createUnavailableCrpPaymentTimingSourceOptions: () => ({
    farmActivities: [], farmActivityInventoryCurrent: false, farmActivitySourceAmountsCurrent: false, farmActivityAmounts: [],
    farmPartnerships: [], farmPartnershipInventoryCurrent: false, farmPartnershipSourceAmountsCurrent: false, farmPartnershipAmounts: [],
  }),
  loadCurrentCrpPaymentTimingSourceOptions: async () => ({
    farmActivities: [], farmActivityInventoryCurrent: true, farmActivitySourceAmountsCurrent: true,
    farmActivityAmounts: [{ sourceRecordId: '65000000-0000-4000-8000-000000000006', amountStatus: 'reported', amountDollars: 2000 }],
    farmPartnerships: [], farmPartnershipInventoryCurrent: true, farmPartnershipSourceAmountsCurrent: true, farmPartnershipAmounts: [],
  }),
}));

import {
  bindCrpPaymentTimingSources,
  crpPaymentTimingDigest,
  type CrpPaymentTimingFacts,
  type CrpPaymentTimingInput,
} from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';
import { loadPersistedPhase3CrpPaymentTimingSummary } from '@/services/tax-engine/persisted-phase3-crp-payment-timing-service';

const profileId = '65000000-0000-4000-8000-000000000001';
const ownerId = 'owner-1';
const eventId = '65000000-0000-4000-8000-000000000002';
const coverageDocumentId = '65000000-0000-4000-8000-000000000003';
const paymentDocumentId = '65000000-0000-4000-8000-000000000004';
const benefitDocumentId = '65000000-0000-4000-8000-000000000005';
const activityId = '65000000-0000-4000-8000-000000000006';
const hashes = new Map([
  [coverageDocumentId, 'a'.repeat(64)],
  [paymentDocumentId, 'b'.repeat(64)],
  [benefitDocumentId, 'c'.repeat(64)],
]);

function factsInput(override: Partial<CrpPaymentTimingInput> = {}): CrpPaymentTimingInput {
  return {
    schemaVersion: 'phase3-crp-payment-timing-v1',
    taxYear: 2025,
    coverageStatus: 'complete_with_payments',
    coverageSource: { documentId: coverageDocumentId, pageStart: 1, pageEnd: 1 },
    events: [{
      eventId,
      sourceKind: 'schedule_f_line4b',
      sourceRecordId: activityId,
      recipient: 'primary',
      dateReceived: { status: 'reported', value: '2025-02-15' },
      amount: { status: 'reported', amountCents: 125_000 },
      benefitStatusAtReceipt: 'receiving_retirement',
      paymentSource: { documentId: paymentDocumentId, pageStart: 2, pageEnd: 2 },
      benefitStatusSource: { documentId: benefitDocumentId, pageStart: 3, pageEnd: 3 },
    }],
    ...override,
  };
}

function persistedFacts(override: Partial<CrpPaymentTimingInput> = {}): CrpPaymentTimingFacts {
  return bindCrpPaymentTimingSources(factsInput(override), hashes);
}

function statement(facts = persistedFacts(), sequence = 1) {
  const digest = crpPaymentTimingDigest({ taxProfileId: profileId, facts });
  return {
    id: `65000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`,
    statement_sequence: sequence,
    tax_profile_id: profileId,
    tax_year: facts.taxYear,
    payment_facts: facts,
    payment_facts_sha256: digest,
    coverage_document_sha256: facts.coverageSource.documentSha256,
    created_by: ownerId,
  };
}

function review(row: ReturnType<typeof statement>, outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile' = 'reviewer_matches_source') {
  return {
    id: 'review-1',
    review_sequence: 1,
    payment_timing_statement_id: row.id,
    payment_facts_sha256: row.payment_facts_sha256,
    observed_payment_facts_sha256: outcome === 'reviewer_matches_source'
      ? row.payment_facts_sha256 : outcome === 'reviewer_conflicts_with_source' ? 'd'.repeat(64) : null,
    coverage_document_sha256: row.coverage_document_sha256,
    review_outcome: outcome,
    reviewer_role: 'tax-reviewer',
    reviewed_by: 'reviewer-1',
  };
}

function documents(owner = ownerId) {
  return [
    { id: coverageDocumentId, user_id: owner, storage_path: 'private/coverage.pdf', file_size: 50, checksum_sha256: hashes.get(coverageDocumentId) },
    { id: paymentDocumentId, user_id: owner, storage_path: 'private/payment.pdf', file_size: 60, checksum_sha256: hashes.get(paymentDocumentId) },
    { id: benefitDocumentId, user_id: owner, storage_path: 'private/benefit.pdf', file_size: 70, checksum_sha256: hashes.get(benefitDocumentId) },
  ];
}

describe('persisted Phase 3 CRP payment timing evidence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_crp_payment_timing_statements' ? [] : []);
    mocks.readPersistedRowsForValueChunks.mockResolvedValue(documents());
    mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(true);
  });

  it('keeps missing payment evidence distinct from complete no-payment coverage', async () => {
    const result = await loadPersistedPhase3CrpPaymentTimingSummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2024,
    });
    expect(result).toMatchObject({ loadStatus: 'loaded', currentStatus: 'not_reported', coverageStatus: null, currentReviewMatch: false, calculationPermitted: false, verifiedFactCount: 0 });
    expect(result.blockers.join(' ')).toContain('confirm whether Schedule F line 4b or farm partnership K-1 box 20 code AQ includes CRP payments');
  });

  it('marks a current, source-matched complete event transcription without releasing the event amount', async () => {
    const row = statement();
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_crp_payment_timing_statements'
      ? [row] : table === 'tax_phase3_crp_payment_timing_reviews' ? [review(row)] : []);
    const result = await loadPersistedPhase3CrpPaymentTimingSummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(result).toMatchObject({
      sourceState: 'final_form', loadStatus: 'loaded', currentStatus: 'match', coverageStatus: 'complete_with_payments',
      statementCount: 1, eventCount: 1, unresolvedRecipientCount: 0, unresolvedDateCount: 0,
      unresolvedAmountCount: 0, unresolvedBenefitStatusCount: 0, currentReviewMatch: true,
      calculationPermitted: false, verifiedFactCount: 0,
    });
    expect(result.blockers.join(' ')).toContain('Schedule F line 4b includes other agricultural program payments');
    expect(mocks.verifyPhase3PrivateDocumentBytes).toHaveBeenCalledTimes(3);
  });

  it('keeps unresolved dates and missing independent review blocked', async () => {
    const row = statement(persistedFacts({ events: factsInput().events.map((event) => ({ ...event, dateReceived: { status: 'unresolved', value: null } })) }));
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_crp_payment_timing_statements' ? [row] : []);
    const result = await loadPersistedPhase3CrpPaymentTimingSummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(result).toMatchObject({ currentStatus: 'unresolved', unresolvedDateCount: 1, currentReviewMatch: false });
    expect(result.blockers.join(' ')).toContain('lack a resolved recipient, exact receipt date, amount');
  });

  it('marks source changes or reviewer-owner identity as stale', async () => {
    const row = statement();
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_crp_payment_timing_statements'
      ? [row] : table === 'tax_phase3_crp_payment_timing_reviews' ? [{ ...review(row), reviewed_by: ownerId }] : []);
    mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(false);
    const result = await loadPersistedPhase3CrpPaymentTimingSummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(result).toMatchObject({ currentStatus: 'stale', currentReviewMatch: false });
    expect(result.blockers.join(' ')).toContain('source-document bytes');
  });

  it('keeps 2026 timing facts draft-only and blocks unsupported years', async () => {
    const draft = statement(persistedFacts({ taxYear: 2026 }));
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_crp_payment_timing_statements' ? [draft] : []);
    const draftResult = await loadPersistedPhase3CrpPaymentTimingSummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2026,
    });
    expect(draftResult).toMatchObject({ sourceState: 'draft_only', currentStatus: 'pending', currentReviewMatch: false, calculationPermitted: false });
    expect(draftResult.blockers.join(' ')).toContain('draft-only');
    const unsupported = await loadPersistedPhase3CrpPaymentTimingSummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2027,
    });
    expect(unsupported).toMatchObject({ loadStatus: 'unsupported_year', calculationPermitted: false });
  });
});
