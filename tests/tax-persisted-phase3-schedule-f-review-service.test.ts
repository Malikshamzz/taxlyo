import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  readPersistedRows: vi.fn(),
  readPersistedRowsForValueChunks: vi.fn(),
  loadCurrentScheduleFFarmInventory: vi.fn(),
  loadPersistedPhase3FarmK1InventorySummary: vi.fn(),
  verifyPhase3PrivateDocumentBytes: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({
  readPersistedRows: mocks.readPersistedRows,
  readPersistedRowsForValueChunks: mocks.readPersistedRowsForValueChunks,
}));
vi.mock('@/services/tax-engine/phase3-schedule-f-reported-facts-service', () => ({
  loadCurrentScheduleFFarmInventory: mocks.loadCurrentScheduleFFarmInventory,
  verifyPhase3PrivateDocumentBytes: mocks.verifyPhase3PrivateDocumentBytes,
}));
vi.mock('@/services/tax-engine/persisted-phase3-farm-k1-inventory-service', () => ({
  loadPersistedPhase3FarmK1InventorySummary: mocks.loadPersistedPhase3FarmK1InventorySummary,
  createUnavailablePhase3FarmK1InventorySummary: vi.fn(),
}));

import {
  SCHEDULE_F_REPORTED_LINE_CATALOG,
  scheduleFReportedFactsDigest,
  type ScheduleFReportedFacts,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';
import { loadPersistedPhase3ScheduleFIndependentReviewSummary } from '@/services/tax-engine/persisted-phase3-schedule-f-review-service';

const profileId = '00000000-0000-4000-8000-000000000001';
const ownerId = 'owner-1';
const activityId = '00000000-0000-4000-8000-000000000002';
const statementId = '00000000-0000-4000-8000-000000000003';
const sourceHash = 'a'.repeat(64);
const inventoryId = '00000000-0000-4000-8000-000000000004';
const inventoryHash = 'b'.repeat(64);

function factsForYear(taxYear: 2024 | 2025 | 2026): ScheduleFReportedFacts {
  const catalog = SCHEDULE_F_REPORTED_LINE_CATALOG[taxYear];
  const amountLines = Object.fromEntries(catalog.amountLines.map((line) => [line, {
    status: catalog.accrualMethodOnlyLines.includes(line) ? 'not_applicable' : 'reported',
    amountDollars: catalog.accrualMethodOnlyLines.includes(line) ? null : 0,
  }]));
  return {
    schemaVersion: 'schedule-f-reported-facts-v1',
    taxYear,
    farmActivityId: activityId,
    farmActivityName: 'North Farm',
    recipient: 'primary',
    principalCropOrActivity: 'Grain farming',
    principalActivityCode: '111100',
    accountingMethod: 'cash',
    materialParticipation: 'yes',
    required1099Payments: 'no',
    required1099Filing: 'not_applicable',
    cropInsuranceDeferralElection: 'unchecked',
    investmentAtRisk: 'all',
    reportedLineAmounts: amountLines,
    line32Descriptions: {
      '32a': { status: 'blank', description: null },
      '32b': { status: 'blank', description: null },
      '32c': { status: 'blank', description: null },
      '32d': { status: 'blank', description: null },
      '32e': { status: 'blank', description: null },
      '32f': { status: 'blank', description: null },
    },
  } as ScheduleFReportedFacts;
}

function statementForYear(taxYear: 2024 | 2025 | 2026) {
  const facts = factsForYear(taxYear);
  const digest = scheduleFReportedFactsDigest({
    taxProfileId: profileId,
    sourceDocumentSha256: sourceHash,
    sourcePageStart: 1,
    sourcePageEnd: 2,
    facts,
  });
  return {
    id: statementId,
    statement_sequence: 1,
    tax_profile_id: profileId,
    tax_year: taxYear,
    farm_activity_id: activityId,
    source_document_id: '00000000-0000-4000-8000-000000000005',
    source_document_sha256: sourceHash,
    source_page_start: 1,
    source_page_end: 2,
    inventory_attestation_id: inventoryId,
    inventory_sha256: inventoryHash,
    reported_facts: facts,
    reported_facts_sha256: digest,
    created_by: ownerId,
  };
}

function matchingReview(statement: ReturnType<typeof statementForYear>, outcome:
  'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile') {
  return {
    id: 'review-1',
    review_sequence: 1,
    schedule_f_statement_id: statement.id,
    reported_facts_sha256: statement.reported_facts_sha256,
    observed_facts_sha256: outcome === 'reviewer_matches_source'
      ? statement.reported_facts_sha256
      : outcome === 'reviewer_conflicts_with_source' ? 'c'.repeat(64) : null,
    source_document_sha256: statement.source_document_sha256,
    inventory_attestation_id: statement.inventory_attestation_id,
    inventory_sha256: statement.inventory_sha256,
    review_outcome: outcome,
    reviewer_role: 'tax-reviewer',
    reviewed_by: 'reviewer-1',
  };
}

describe('persisted Phase 3 Schedule F review summary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readPersistedRows.mockResolvedValue([]);
    mocks.readPersistedRowsForValueChunks.mockImplementation(async (_client: unknown, table: string) => table === 'documents'
      ? [{
        id: '00000000-0000-4000-8000-000000000005',
        user_id: ownerId,
        storage_path: 'private/farm.pdf',
        file_size: 24,
        checksum_sha256: sourceHash,
      }]
      : []);
    mocks.loadCurrentScheduleFFarmInventory.mockResolvedValue({
      id: inventoryId,
      sha256: inventoryHash,
      crosswalkCurrent: true,
      farmActivities: [{ activityId, activityName: 'North Farm', recipient: 'primary', kind: 'schedule_f' }],
    });
    mocks.loadPersistedPhase3FarmK1InventorySummary.mockResolvedValue({
      taxYear: 2024,
      sourceState: 'final_form',
      loadStatus: 'loaded',
      currentStatus: 'not_reported',
      coverageStatus: null,
      statementCount: 0,
      entryCount: 0,
      farmEntryCount: 0,
      unresolvedFarmClassificationCount: 0,
      box20CodeAQReportedCount: 0,
      box20CodeAQBlankCount: 0,
      box20CodeAQUnresolvedCount: 0,
      box20CodeAQMissingFromLegacyCount: 0,
      currentReviewMatch: false,
      sourceDocumentCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: ['No farm K-1 inventory was recorded.'],
    });
    mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(true);
  });

  it('counts a current independent transcription match without promoting facts into calculation', async () => {
    const statement = statementForYear(2024);
    mocks.readPersistedRows.mockResolvedValue([statement]);
    mocks.readPersistedRowsForValueChunks.mockImplementation(async (_client: unknown, table: string) => table === 'documents'
      ? [{
        id: statement.source_document_id,
        user_id: ownerId,
        storage_path: 'private/farm.pdf',
        file_size: 24,
        checksum_sha256: sourceHash,
      }]
      : [matchingReview(statement, 'reviewer_matches_source')]);

    const result = await loadPersistedPhase3ScheduleFIndependentReviewSummary({
      supabase: {} as never,
      admin: {} as never,
      taxProfileId: profileId,
      ownerUserId: ownerId,
      taxYear: 2024,
    });

    expect(result).toMatchObject({
      loadStatus: 'loaded',
      latestStatementCount: 1,
      currentStatementCount: 1,
      currentReviewCount: 1,
      currentMatchCount: 1,
      currentConflictCount: 0,
      currentUnableToReconcileCount: 0,
      pendingReviewCount: 0,
      staleStatementCount: 0,
      arithmeticEvaluationCount: 1,
      line9ArithmeticMatchCount: 1,
      line9ArithmeticMismatchCount: 0,
      line9ArithmeticBlockedCount: 0,
      line33ArithmeticMatchCount: 1,
      line33ArithmeticMismatchCount: 0,
      line33ArithmeticBlockedCount: 0,
      rawLine34ArithmeticMatchCount: 1,
      rawLine34ArithmeticDifferenceCount: 0,
      rawLine34ArithmeticBlockedCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(result.blockers.join(' ')).toContain('does not establish tax treatment');
    expect(mocks.verifyPhase3PrivateDocumentBytes).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      checksum_sha256: sourceHash,
      storage_path: 'private/farm.pdf',
    }), sourceHash);
  });

  it('uses the highest Schedule F statement sequence and does not reuse an older revision review', async () => {
    const oldStatement = { ...statementForYear(2024), id: '00000000-0000-4000-8000-000000000101', statement_sequence: 1 };
    const newestStatement = { ...statementForYear(2024), id: '00000000-0000-4000-8000-000000000102', statement_sequence: 2 };
    mocks.readPersistedRows.mockResolvedValue([oldStatement, newestStatement]);
    mocks.readPersistedRowsForValueChunks.mockImplementation(async (_client: unknown, table: string) => table === 'documents'
      ? [{
        id: newestStatement.source_document_id,
        user_id: ownerId,
        storage_path: 'private/farm.pdf',
        file_size: 24,
        checksum_sha256: sourceHash,
      }]
      : [matchingReview(oldStatement, 'reviewer_matches_source')]);

    const result = await loadPersistedPhase3ScheduleFIndependentReviewSummary({
      supabase: {} as never,
      admin: {} as never,
      taxProfileId: profileId,
      ownerUserId: ownerId,
      taxYear: 2024,
    });

    expect(result).toMatchObject({
      latestStatementCount: 1,
      currentStatementCount: 1,
      currentReviewCount: 0,
      currentMatchCount: 0,
      pendingReviewCount: 1,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
  });

  it('treats a stale current-year activity inventory as a stale statement', async () => {
    const statement = statementForYear(2025);
    mocks.readPersistedRows.mockResolvedValue([statement]);
    mocks.loadCurrentScheduleFFarmInventory.mockResolvedValue({
      id: inventoryId,
      sha256: inventoryHash,
      crosswalkCurrent: false,
      farmActivities: [],
    });
    mocks.readPersistedRowsForValueChunks.mockImplementation(async (_client: unknown, table: string) => table === 'documents'
      ? [{
        id: statement.source_document_id,
        user_id: ownerId,
        storage_path: 'private/farm.pdf',
        file_size: 24,
        checksum_sha256: sourceHash,
      }]
      : [matchingReview(statement, 'reviewer_matches_source')]);

    const result = await loadPersistedPhase3ScheduleFIndependentReviewSummary({
      supabase: {} as never,
      admin: {} as never,
      taxProfileId: profileId,
      ownerUserId: ownerId,
      taxYear: 2025,
    });

    expect(result).toMatchObject({
      currentStatementCount: 0,
      currentReviewCount: 0,
      staleStatementCount: 1,
      arithmeticEvaluationCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
  });

  it('requires 2024 Schedule F statements to bind to the current activity-only inventory', async () => {
    const statement = statementForYear(2024);
    mocks.readPersistedRows.mockResolvedValue([statement]);
    mocks.loadCurrentScheduleFFarmInventory.mockResolvedValue({
      id: '00000000-0000-4000-8000-000000000099',
      sha256: inventoryHash,
      crosswalkCurrent: true,
      farmActivities: [{ activityId, activityName: 'North Farm', recipient: 'primary', kind: 'schedule_f' }],
    });
    mocks.readPersistedRowsForValueChunks.mockImplementation(async (_client: unknown, table: string) => table === 'documents'
      ? [{
        id: statement.source_document_id,
        user_id: ownerId,
        storage_path: 'private/farm.pdf',
        file_size: 24,
        checksum_sha256: sourceHash,
      }]
      : [matchingReview(statement, 'reviewer_matches_source')]);

    const result = await loadPersistedPhase3ScheduleFIndependentReviewSummary({
      supabase: {} as never,
      admin: {} as never,
      taxProfileId: profileId,
      ownerUserId: ownerId,
      taxYear: 2024,
    });

    expect(mocks.loadCurrentScheduleFFarmInventory).toHaveBeenCalledWith({}, profileId, 2024);
    expect(result).toMatchObject({
      currentStatementCount: 0,
      currentReviewCount: 0,
      staleStatementCount: 1,
      arithmeticEvaluationCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
  });

  it('preserves reviewer conflicts and unable-to-reconcile outcomes as unresolved evidence', async () => {
    for (const outcome of ['reviewer_conflicts_with_source', 'reviewer_unable_to_reconcile'] as const) {
      const statement = statementForYear(2024);
      mocks.readPersistedRows.mockResolvedValue([statement]);
      mocks.readPersistedRowsForValueChunks.mockImplementation(async (_client: unknown, table: string) => table === 'documents'
        ? [{
          id: statement.source_document_id,
          user_id: ownerId,
          storage_path: 'private/farm.pdf',
          file_size: 24,
          checksum_sha256: sourceHash,
        }]
        : [matchingReview(statement, outcome)]);

      const result = await loadPersistedPhase3ScheduleFIndependentReviewSummary({
        supabase: {} as never,
        admin: {} as never,
        taxProfileId: profileId,
        ownerUserId: ownerId,
        taxYear: 2024,
      });
      expect(result.currentReviewCount).toBe(1);
      expect(result.arithmeticEvaluationCount).toBe(0);
      expect(result.currentConflictCount).toBe(outcome === 'reviewer_conflicts_with_source' ? 1 : 0);
      expect(result.currentUnableToReconcileCount).toBe(outcome === 'reviewer_unable_to_reconcile' ? 1 : 0);
      expect(result.calculationPermitted).toBe(false);
      vi.clearAllMocks();
      mocks.readPersistedRows.mockResolvedValue([]);
      mocks.readPersistedRowsForValueChunks.mockImplementation(async (_client: unknown, table: string) => table === 'documents'
        ? [{
          id: statement.source_document_id,
          user_id: ownerId,
          storage_path: 'private/farm.pdf',
          file_size: 24,
          checksum_sha256: sourceHash,
        }]
        : []);
      mocks.loadCurrentScheduleFFarmInventory.mockResolvedValue({
        id: inventoryId,
        sha256: inventoryHash,
        crosswalkCurrent: true,
        farmActivities: [{ activityId, activityName: 'North Farm', recipient: 'primary', kind: 'schedule_f' }],
      });
      mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(true);
    }
  });

  it('fails closed when private source bytes cannot be checked or the server document service is unavailable', async () => {
    const noAdmin = await loadPersistedPhase3ScheduleFIndependentReviewSummary({
      supabase: {} as never,
      admin: null,
      taxProfileId: profileId,
      ownerUserId: ownerId,
      taxYear: 2024,
    });
    expect(noAdmin).toMatchObject({ loadStatus: 'unavailable', calculationPermitted: false, verifiedFactCount: 0 });

    mocks.readPersistedRows.mockResolvedValue([statementForYear(2024)]);
    mocks.verifyPhase3PrivateDocumentBytes.mockResolvedValue(false);
    const staleBytes = await loadPersistedPhase3ScheduleFIndependentReviewSummary({
      supabase: {} as never,
      admin: {} as never,
      taxProfileId: profileId,
      ownerUserId: ownerId,
      taxYear: 2024,
    });
    expect(staleBytes).toMatchObject({ currentStatementCount: 0, staleStatementCount: 1, calculationPermitted: false });
  });
});
