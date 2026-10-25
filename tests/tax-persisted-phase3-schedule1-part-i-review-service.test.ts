import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  readPersistedRows: vi.fn(),
  loadSchedule1PartISourceDocument: vi.fn(),
  verifySchedule1PartISourceDocumentBytes: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({ readPersistedRows: mocks.readPersistedRows }));
vi.mock('@/services/tax-engine/phase3-schedule1-part-i-reported-facts-service', () => ({
  loadSchedule1PartISourceDocument: mocks.loadSchedule1PartISourceDocument,
  verifySchedule1PartISourceDocumentBytes: mocks.verifySchedule1PartISourceDocumentBytes,
  schedule1PartIReportedFactsComplete: (facts: {
    readonly schemaVersion: string;
    readonly recipient: string;
    readonly reportedLineAmounts: Record<string, { readonly status: string }>;
    readonly reportedLineAdjustments: Record<string, { readonly status: string }>;
    readonly form1099KErrorOrPersonalLossAmount: { readonly status: string };
    readonly line2bAgreementDate: { readonly status: string };
    readonly line4FormIndicators: { readonly formLayout: string; readonly form4797?: { readonly status: string }; readonly form4684?: { readonly status: string } };
    readonly line7UnemploymentRepaymentIndicator: { readonly formLayout: string; readonly repaidOverpayment?: { readonly status: string } };
    readonly line8zDescriptions: { readonly status: string };
    readonly line14MovingExpenseIndicator: { readonly formLayout: string; readonly storageOnly?: { readonly status: string } };
    readonly line19bRecipientSsnStatus: { readonly status: string };
    readonly line19cAgreementDate: { readonly status: string };
    readonly line20MfsLivedApartIndicator: { readonly formLayout: string; readonly livedApartAllYear?: { readonly status: string } };
    readonly line24zDescriptions: { readonly status: string };
  }) => facts.schemaVersion === 'schedule1-part-i-reported-facts-v4'
    && facts.recipient !== 'unresolved'
    && Object.values(facts.reportedLineAmounts).every((line) => line.status !== 'unresolved')
    && Object.values(facts.reportedLineAdjustments).every((line) => line.status !== 'unresolved')
    && facts.form1099KErrorOrPersonalLossAmount.status !== 'unresolved'
    && facts.line2bAgreementDate.status !== 'unresolved'
    && (facts.line4FormIndicators.formLayout === 'no_form_check_boxes_2024'
      || (facts.line4FormIndicators.form4797?.status !== 'unresolved' && facts.line4FormIndicators.form4684?.status !== 'unresolved'))
    && facts.line8zDescriptions.status !== 'unresolved'
    && (facts.line7UnemploymentRepaymentIndicator.formLayout === 'no_repaid_overpayment_checkbox_2024' || facts.line7UnemploymentRepaymentIndicator.repaidOverpayment?.status !== 'unresolved')
    && (facts.line14MovingExpenseIndicator.formLayout === 'no_storage_only_checkbox_2024' || facts.line14MovingExpenseIndicator.storageOnly?.status !== 'unresolved')
    && facts.line19bRecipientSsnStatus.status !== 'unresolved'
    && facts.line19cAgreementDate.status !== 'unresolved'
    && (facts.line20MfsLivedApartIndicator.formLayout === 'no_mfs_lived_apart_checkbox_2024' || facts.line20MfsLivedApartIndicator.livedApartAllYear?.status !== 'unresolved')
    && facts.line24zDescriptions.status !== 'unresolved',
}));

import { SCHEDULE1_PART_I_REPORTED_LINE_CATALOG, schedule1PartIReportedFactsDigest, schedule1PartIPersistedReportedFactsSchema, type Schedule1PartIReportedFacts, type StoredSchedule1PartIReportedFacts } from '@/engines/tax/accuracy/phase3-schedule1-part-i-reported-facts-contract';
import { loadPersistedPhase3Schedule1PartIReportedFactsSummary } from '@/services/tax-engine/persisted-phase3-schedule1-part-i-review-service';

const profileId = '67000000-0000-4000-8000-000000000001';
const ownerId = 'owner-1';
const statementId = '67000000-0000-4000-8000-000000000002';
const sourceDocumentId = '67000000-0000-4000-8000-000000000003';
const sourceHash = 'a'.repeat(64);

function completeFacts(): Schedule1PartIReportedFacts {
  return {
    schemaVersion: 'schedule1-part-i-reported-facts-v4',
    taxYear: 2025,
    recipient: 'primary',
    reportedLineAmounts: Object.fromEntries(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[2025].amountLines.map((line) => [line, { status: 'blank', amountDollars: null }])) as Schedule1PartIReportedFacts['reportedLineAmounts'],
    reportedLineAdjustments: Object.fromEntries(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[2025].adjustmentLines.map((line) => [line, { status: 'blank', amountDollars: null }])) as Schedule1PartIReportedFacts['reportedLineAdjustments'],
    form1099KErrorOrPersonalLossAmount: { status: 'blank', amountDollars: null },
    line2bAgreementDate: { status: 'blank', date: null },
    line4FormIndicators: { formLayout: 'form_check_boxes_2025_2026', form4797: { status: 'observed', checked: false }, form4684: { status: 'observed', checked: false } },
    line7UnemploymentRepaymentIndicator: { formLayout: 'repaid_overpayment_checkbox_2025', repaidOverpayment: { status: 'observed', checked: false } },
    line8zDescriptions: { status: 'blank', entries: [] },
    line14MovingExpenseIndicator: { formLayout: 'storage_only_checkbox_2025', storageOnly: { status: 'observed', checked: false } },
    line19bRecipientSsnStatus: { status: 'blank' },
    line19cAgreementDate: { status: 'blank', date: null },
    line20MfsLivedApartIndicator: { formLayout: 'mfs_lived_apart_checkbox_2025_2026', livedApartAllYear: { status: 'observed', checked: false } },
    line24zDescriptions: { status: 'blank', entries: [] },
  };
}

function statement(facts: StoredSchedule1PartIReportedFacts = completeFacts()) {
  const digest = schedule1PartIReportedFactsDigest({ taxProfileId: profileId, sourceDocumentSha256: sourceHash, sourcePageStart: 1, sourcePageEnd: 2, facts });
  return {
    id: statementId, statement_sequence: 1, tax_profile_id: profileId, tax_year: 2025, recipient: 'primary',
    source_document_id: sourceDocumentId, source_document_sha256: sourceHash, source_page_start: 1, source_page_end: 2,
    reported_facts: facts, reported_facts_sha256: digest, created_by: ownerId,
  };
}

function currentReview(row: ReturnType<typeof statement>, outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile') {
  return {
    id: 'review-1', review_sequence: 1, schedule1_statement_id: row.id, recipient: row.recipient,
    reported_facts_sha256: row.reported_facts_sha256,
    observed_facts_sha256: outcome === 'reviewer_matches_source' ? row.reported_facts_sha256 : outcome === 'reviewer_conflicts_with_source' ? 'b'.repeat(64) : null,
    source_document_sha256: row.source_document_sha256, review_outcome: outcome, reviewer_role: 'tax-reviewer', reviewed_by: 'reviewer-1',
  };
}

describe('persisted Phase 3 Schedule 1 Part I review summary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readPersistedRows.mockResolvedValue([]);
    mocks.loadSchedule1PartISourceDocument.mockResolvedValue({ id: sourceDocumentId, user_id: ownerId, file_name: 'schedule1.pdf', storage_path: 'private/schedule1.pdf', file_size: 20, checksum_sha256: sourceHash });
    mocks.verifySchedule1PartISourceDocumentBytes.mockResolvedValue(true);
  });

  it('counts current independent matches without promoting reported values to tax facts', async () => {
    const row = statement();
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_schedule1_part_i_reported_facts' ? [row] : [currentReview(row, 'reviewer_matches_source')]);
    const result = await loadPersistedPhase3Schedule1PartIReportedFactsSummary({ supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025 });
    expect(result).toMatchObject({ loadStatus: 'loaded', currentStatus: 'match', latestStatementCount: 1, currentStatementCount: 1, currentReviewCount: 1, currentMatchCount: 1, pendingReviewCount: 0, staleStatementCount: 0, calculationPermitted: false, verifiedFactCount: 0 });
  });

  it('keeps unresolved lines and missing independent comparison as blockers', async () => {
    const facts = { ...completeFacts(), reportedLineAmounts: { ...completeFacts().reportedLineAmounts, '6': { status: 'unresolved' as const, amountDollars: null } } };
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_schedule1_part_i_reported_facts' ? [statement(facts)] : []);
    const result = await loadPersistedPhase3Schedule1PartIReportedFactsSummary({ supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025 });
    expect(result).toMatchObject({ currentStatus: 'pending', pendingReviewCount: 1, unresolvedLineCount: 1, currentMatchCount: 0, calculationPermitted: false });
    expect(result.blockers.join(' ')).toContain('Schedule 1 Part I amount line(s) remain unresolved');
  });

  it('marks changed source bytes stale instead of counting a source match', async () => {
    const row = statement();
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_schedule1_part_i_reported_facts' ? [row] : [currentReview(row, 'reviewer_matches_source')]);
    mocks.verifySchedule1PartISourceDocumentBytes.mockResolvedValue(false);
    const result = await loadPersistedPhase3Schedule1PartIReportedFactsSummary({ supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025 });
    expect(result).toMatchObject({ currentStatus: 'stale', staleStatementCount: 1, currentStatementCount: 0, currentMatchCount: 0 });
  });

  it('keeps an intact legacy v1 source visible but does not count its amount-only review as a current v2 match', async () => {
    const legacy = schedule1PartIPersistedReportedFactsSchema.parse({
      schemaVersion: 'schedule1-part-i-reported-facts-v1',
      taxYear: 2025,
      recipient: 'primary',
      reportedLineAmounts: Object.fromEntries(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[2025].amountLines.map((line) => [line, { status: 'blank', amountDollars: null }])),
    });
    const row = statement(legacy);
    mocks.readPersistedRows.mockImplementation(async (_client: unknown, table: string) => table === 'tax_phase3_schedule1_part_i_reported_facts' ? [row] : [currentReview(row, 'reviewer_matches_source')]);
    const result = await loadPersistedPhase3Schedule1PartIReportedFactsSummary({ supabase: {} as never, admin: {} as never, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025 });
    expect(result).toMatchObject({ currentStatementCount: 1, staleStatementCount: 0, currentMatchCount: 0, currentStatus: 'stale', pendingReviewCount: 1, unresolvedAdjustmentCount: 26, unresolvedSupplementalFactCount: 11 });
  });
});
