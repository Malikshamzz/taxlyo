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

import {
  bindFarmPartnershipK1InventorySources,
  farmPartnershipK1InventoryDigest,
  PHASE3_FARM_K1_INVENTORY_V1_VERSION,
  PHASE3_FARM_K1_INVENTORY_VERSION,
  type FarmPartnershipK1Inventory,
  type FarmPartnershipK1InventoryInput,
  type FarmPartnershipK1InventoryV2,
} from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';
import { loadPersistedPhase3FarmK1InventorySummary } from '@/services/tax-engine/persisted-phase3-farm-k1-inventory-service';

const profileId = '52000000-0000-4000-8000-000000000001';
const ownerId = 'owner-1';
const statementId = '52000000-0000-4000-8000-000000000002';
const coverageDocumentId = '52000000-0000-4000-8000-000000000003';
const k1DocumentId = '52000000-0000-4000-8000-000000000004';
const coverageHash = 'a'.repeat(64);
const k1Hash = 'b'.repeat(64);

function factsForYear(taxYear: 2024 | 2025 | 2026, coverageStatus: FarmPartnershipK1InventoryInput['coverageStatus'] = 'complete_with_k1s'): FarmPartnershipK1InventoryV2 {
  const input: FarmPartnershipK1InventoryInput = {
    schemaVersion: 'phase3-farm-k1-inventory-v2',
    taxYear,
    coverageStatus,
    coverageSource: { documentId: coverageDocumentId, pageStart: 1, pageEnd: 1 },
    entries: coverageStatus === 'complete_no_k1s' ? [] : [{
      entryId: '52000000-0000-4000-8000-000000000005',
      partnershipName: 'Hill Farm Partnership',
      partnershipEIN: '123456789',
      partnershipTaxPeriodStart: `${taxYear}-01-01`,
      partnershipTaxPeriodEnd: `${taxYear}-12-31`,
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
  };
  return bindFarmPartnershipK1InventorySources(input, new Map([
    [coverageDocumentId, coverageHash], [k1DocumentId, k1Hash],
  ]));
}

function statement(taxYear: 2024 | 2025 | 2026, revision = 1, coverageStatus: FarmPartnershipK1InventoryInput['coverageStatus'] = 'complete_with_k1s', suppliedFacts?: FarmPartnershipK1Inventory) {
  const facts = suppliedFacts ?? factsForYear(taxYear, coverageStatus);
  return {
    id: revision === 1 ? statementId : '52000000-0000-4000-8000-000000000006',
    statement_sequence: revision,
    tax_profile_id: profileId,
    tax_year: taxYear,
    inventory_facts: facts,
    inventory_facts_sha256: farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts }),
    coverage_document_sha256: coverageHash,
    created_by: ownerId,
  };
}

function review(row: ReturnType<typeof statement>, outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile' = 'reviewer_matches_source') {
  return {
    id: 'review-1',
    review_sequence: 1,
    inventory_statement_id: row.id,
    inventory_facts_sha256: row.inventory_facts_sha256,
    observed_inventory_facts_sha256: outcome === 'reviewer_matches_source'
      ? row.inventory_facts_sha256 : outcome === 'reviewer_conflicts_with_source' ? 'c'.repeat(64) : null,
    coverage_document_sha256: row.coverage_document_sha256,
    review_outcome: outcome,
    reviewer_role: 'tax-reviewer',
    reviewed_by: 'reviewer-1',
  };
}

describe('persisted Phase 3 farm partnership K-1 inventory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements' ? [] : []);
    mocks.readPersistedRowsForValueChunks.mockResolvedValue([
      { id: coverageDocumentId, user_id: ownerId, storage_path: 'private/coverage.pdf', file_size: 50, checksum_sha256: coverageHash },
      { id: k1DocumentId, user_id: ownerId, storage_path: 'private/k1.pdf', file_size: 75, checksum_sha256: k1Hash },
    ]);
    mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(true);
  });

  it('keeps missing inventory distinct from an independently reviewed no-K-1 inventory', async () => {
    const result = await loadPersistedPhase3FarmK1InventorySummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2024,
    });
    expect(result).toMatchObject({ loadStatus: 'loaded', currentStatus: 'not_reported', coverageStatus: null, currentReviewMatch: false, calculationPermitted: false, verifiedFactCount: 0 });
    expect(result.blockers.join(' ')).toContain('zero records do not prove');
  });

  it('counts only the latest current, independently matched K-1 inventory and returns counts without amounts', async () => {
    const current = statement(2025, 2);
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements'
      ? [statement(2025, 1), current]
      : [review(current)]);
    mocks.readPersistedRowsForValueChunks.mockResolvedValue([
      { id: coverageDocumentId, user_id: ownerId, storage_path: 'private/coverage.pdf', file_size: 50, checksum_sha256: coverageHash },
      { id: k1DocumentId, user_id: ownerId, storage_path: 'private/k1.pdf', file_size: 75, checksum_sha256: k1Hash },
    ]);
    const result = await loadPersistedPhase3FarmK1InventorySummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(result).toMatchObject({
      loadStatus: 'loaded', currentStatus: 'match', coverageStatus: 'complete_with_k1s',
      statementCount: 2, entryCount: 1, farmEntryCount: 1, currentReviewMatch: true, sourceDocumentCount: 2,
      box20CodeAQReportedCount: 1, box20CodeAQBlankCount: 0, box20CodeAQUnresolvedCount: 0, box20CodeAQMissingFromLegacyCount: 0,
      calculationPermitted: false, verifiedFactCount: 0,
    });
    expect(JSON.stringify(result)).not.toContain('5000');
    expect(mocks.verifyPhase3PrivateDocumentBytes).toHaveBeenCalledTimes(2);
  });

  it('treats changed source bytes and mismatched checksums as stale', async () => {
    const current = statement(2024);
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements'
      ? [current] : [review(current)]);
    mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(false);
    const result = await loadPersistedPhase3FarmK1InventorySummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2024,
    });
    expect(result.currentStatus).toBe('stale');
    expect(result.currentReviewMatch).toBe(false);
    expect(result.blockers.join(' ')).toContain('documents are missing, changed');
  });

  it('does not treat a matching source transcription as resolved farm attribution', async () => {
    const source = statement(2025);
    if (source.inventory_facts.schemaVersion !== PHASE3_FARM_K1_INVENTORY_VERSION) throw new Error('Expected a v2 K-1 inventory fixture.');
    const unresolvedFacts = { ...source.inventory_facts, entries: source.inventory_facts.entries.map((entry) => ({ ...entry, farmTradeStatus: 'unresolved' as const })) };
    const unresolved = { ...source, inventory_facts: unresolvedFacts };
    const unresolvedStatement = { ...unresolved, inventory_facts_sha256: farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts: unresolved.inventory_facts }) };
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements'
      ? [unresolvedStatement] : [review(unresolvedStatement)]);
    const result = await loadPersistedPhase3FarmK1InventorySummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(result).toMatchObject({ currentStatus: 'match', farmEntryCount: 0, unresolvedFarmClassificationCount: 1, currentReviewMatch: false });
    expect(result.blockers.join(' ')).toContain('classifications remain unresolved');
  });

  it('blocks Schedule SE line 1b when the K-1 code AQ payment or payment-time facts are unresolved', async () => {
    const source = statement(2025);
    if (source.inventory_facts.schemaVersion !== PHASE3_FARM_K1_INVENTORY_VERSION) throw new Error('Expected a v2 K-1 inventory fixture.');
    const unresolvedFacts: FarmPartnershipK1InventoryV2 = {
      ...source.inventory_facts,
      entries: source.inventory_facts.entries.map((entry) => ({ ...entry, box20CodeAQ: { status: 'unresolved', amountDollars: null } })),
    };
    const unresolved = { ...source, inventory_facts: unresolvedFacts };
    const unresolvedStatement = { ...unresolved, inventory_facts_sha256: farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts: unresolved.inventory_facts }) };
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements'
      ? [unresolvedStatement] : [review(unresolvedStatement)]);
    const result = await loadPersistedPhase3FarmK1InventorySummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(result).toMatchObject({ currentReviewMatch: false, box20CodeAQUnresolvedCount: 1, box20CodeAQMissingFromLegacyCount: 0 });
    expect(result.blockers.join(' ')).toContain('box 20 code AQ values remain unresolved');
    expect(result.blockers.join(' ')).toContain('date each CRP payment was received or Social Security retirement/disability benefit status');
  });

  it('keeps historical v1 records readable but does not accept them as a complete current K-1 inventory', async () => {
    const v2 = factsForYear(2024);
    const { schemaVersion, entries, ...rest } = v2;
    void schemaVersion;
    const legacyFacts = {
      ...rest,
      schemaVersion: PHASE3_FARM_K1_INVENTORY_V1_VERSION,
      entries: entries.map(({ box20CodeAQ, ...entry }) => { void box20CodeAQ; return entry; }),
    } as FarmPartnershipK1Inventory;
    const current = statement(2024, 1, 'complete_with_k1s', legacyFacts);
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements'
      ? [current] : [review(current)]);
    const result = await loadPersistedPhase3FarmK1InventorySummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2024,
    });
    expect(result).toMatchObject({ currentReviewMatch: false, box20CodeAQMissingFromLegacyCount: 1, box20CodeAQReportedCount: 0 });
    expect(result.blockers.join(' ')).toContain('uses v1. Save a v2 inventory');
  });

  it('keeps 2026 explicitly draft-only and never permits calculation', async () => {
    const current = statement(2026);
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_farm_k1_inventory_statements'
      ? [current] : [review(current)]);
    const result = await loadPersistedPhase3FarmK1InventorySummary({
      supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2026,
    });
    expect(result).toMatchObject({ sourceState: 'draft_only', currentStatus: 'match', calculationPermitted: false, verifiedFactCount: 0 });
    expect(result.blockers.join(' ')).toContain('year-specific partner instructions are unavailable');
  });
});

