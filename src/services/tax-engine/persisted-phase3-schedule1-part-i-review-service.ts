import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  schedule1PartIReportedFactsDigest,
  schedule1PartIPersistedReportedFactsSchema,
  upgradeSchedule1PartIStoredFacts,
  SCHEDULE1_FORM_AUTHORITIES,
  type Schedule1TaxYear,
} from '@/engines/tax/accuracy/phase3-schedule1-part-i-reported-facts-contract';
import {
  loadSchedule1PartISourceDocument,
  schedule1PartIReportedFactsComplete,
  verifySchedule1PartISourceDocumentBytes,
} from '@/services/tax-engine/phase3-schedule1-part-i-reported-facts-service';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';

type Row = Record<string, unknown>;
type Admin = SupabaseClient<Database>;
type CurrentStatus = 'not_reported' | 'pending' | 'match' | 'conflict' | 'unable_to_reconcile' | 'stale' | 'unavailable';

export interface Phase3Schedule1PartIReportedFactsSummary {
  readonly taxYear: number;
  readonly sourceState: 'final_form' | 'draft_only' | 'unsupported_year';
  readonly loadStatus: 'loaded' | 'unavailable' | 'unsupported_year';
  readonly currentStatus: CurrentStatus;
  readonly latestStatementCount: number | null;
  readonly currentStatementCount: number | null;
  readonly currentReviewCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnableToReconcileCount: number | null;
  readonly pendingReviewCount: number | null;
  readonly staleStatementCount: number | null;
  readonly unresolvedLineCount: number | null;
  readonly unresolvedAdjustmentCount: number | null;
  readonly unresolvedSupplementalFactCount: number | null;
  readonly unresolvedRecipientCount: number | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

function unavailable(taxYear: number, message: string, loadStatus: 'unavailable' | 'unsupported_year' = 'unavailable'): Phase3Schedule1PartIReportedFactsSummary {
  const supported = taxYear === 2024 || taxYear === 2025 || taxYear === 2026;
  return {
    taxYear,
    sourceState: taxYear === 2026 ? 'draft_only' : supported ? 'final_form' : 'unsupported_year',
    loadStatus,
    currentStatus: 'unavailable',
    latestStatementCount: null,
    currentStatementCount: null,
    currentReviewCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnableToReconcileCount: null,
    pendingReviewCount: null,
    staleStatementCount: null,
    unresolvedLineCount: null,
    unresolvedAdjustmentCount: null,
    unresolvedSupplementalFactCount: null,
    unresolvedRecipientCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [message],
  };
}

export function createUnavailablePhase3Schedule1PartIReportedFactsSummary(taxYear: number, message: string) {
  return unavailable(taxYear, message);
}

function latestByRecipient(rows: readonly Row[]): Row[] {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const key = String(row.recipient ?? '');
    const current = latest.get(key);
    if (!current || Number(row.statement_sequence) > Number(current.statement_sequence)) latest.set(key, row);
  }
  return [...latest.values()];
}

function latestReviewByStatement(rows: readonly Row[]): Map<string, Row> {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const id = String(row.schedule1_statement_id ?? '');
    const current = latest.get(id);
    if (!current || Number(row.review_sequence) > Number(current.review_sequence)) latest.set(id, row);
  }
  return latest;
}

export async function loadPersistedPhase3Schedule1PartIReportedFactsSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly admin: Admin | null;
  readonly taxProfileId: string;
  readonly ownerUserId: string;
  readonly taxYear: number;
}): Promise<Phase3Schedule1PartIReportedFactsSummary> {
  const { supabase, admin, taxProfileId, ownerUserId, taxYear } = input;
  if (taxYear !== 2024 && taxYear !== 2025 && taxYear !== 2026) return unavailable(taxYear, `No Schedule 1 Part I source contract is registered for tax year ${taxYear}.`, 'unsupported_year');
  if (!admin) return unavailable(taxYear, 'Private Schedule 1 source documents cannot be verified because the server document service is unavailable.');

  try {
    const year = taxYear as Schedule1TaxYear;
    const [statementRows, reviewRows] = await Promise.all([
      readPersistedRows(supabase, 'tax_phase3_schedule1_part_i_reported_facts', 'id,statement_sequence,tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by', [
        { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
        { column: 'tax_year', operator: 'eq', value: year },
      ], { orderColumn: 'statement_sequence' }),
      readPersistedRows(supabase, 'tax_phase3_schedule1_part_i_independent_reviews', 'id,review_sequence,schedule1_statement_id,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by', [
        { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
        { column: 'tax_year', operator: 'eq', value: year },
      ], { orderColumn: 'review_sequence' }),
    ]);
    const statements = latestByRecipient(statementRows as Row[]);
    const reviews = latestReviewByStatement(reviewRows as Row[]);
    let currentStatementCount = 0;
    let currentReviewCount = 0;
    let currentMatchCount = 0;
    let currentConflictCount = 0;
    let currentUnableToReconcileCount = 0;
    let pendingReviewCount = 0;
    let staleStatementCount = 0;
    let unresolvedLineCount = 0;
    let unresolvedAdjustmentCount = 0;
    let unresolvedSupplementalFactCount = 0;
    let unresolvedRecipientCount = 0;
    let staleReviewCount = 0;

    for (const statement of statements) {
      const parsed = schedule1PartIPersistedReportedFactsSchema.safeParse(statement.reported_facts);
      if (!parsed.success) { staleStatementCount += 1; continue; }
      const digestCurrent = parsed.data.taxYear === year && parsed.data.recipient === statement.recipient
        && statement.tax_profile_id === taxProfileId && statement.tax_year === year && statement.created_by === ownerUserId
        && schedule1PartIReportedFactsDigest({
          taxProfileId,
          sourceDocumentSha256: String(statement.source_document_sha256),
          sourcePageStart: Number(statement.source_page_start),
          sourcePageEnd: Number(statement.source_page_end),
          facts: parsed.data,
        }) === statement.reported_facts_sha256;
      const document = await loadSchedule1PartISourceDocument(admin, String(statement.source_document_id), ownerUserId);
      const bytesCurrent = Boolean(document && await verifySchedule1PartISourceDocumentBytes(admin, document, String(statement.source_document_sha256)));
      if (!digestCurrent || !bytesCurrent) { staleStatementCount += 1; continue; }
      currentStatementCount += 1;
      unresolvedLineCount += Object.values(parsed.data.reportedLineAmounts).filter((line) => line.status === 'unresolved').length;
      const currentFacts = upgradeSchedule1PartIStoredFacts(parsed.data);
      unresolvedAdjustmentCount += Object.values(currentFacts.reportedLineAdjustments).filter((line) => line.status === 'unresolved').length;
      unresolvedSupplementalFactCount += Number(currentFacts.form1099KErrorOrPersonalLossAmount.status === 'unresolved')
        + Number(currentFacts.line2bAgreementDate.status === 'unresolved')
        + Number(currentFacts.line4FormIndicators.formLayout === 'form_check_boxes_2025_2026' && currentFacts.line4FormIndicators.form4797.status === 'unresolved')
        + Number(currentFacts.line4FormIndicators.formLayout === 'form_check_boxes_2025_2026' && currentFacts.line4FormIndicators.form4684.status === 'unresolved')
        + Number('repaidOverpayment' in currentFacts.line7UnemploymentRepaymentIndicator && currentFacts.line7UnemploymentRepaymentIndicator.repaidOverpayment.status === 'unresolved')
        + Number(currentFacts.line8zDescriptions.status === 'unresolved')
        + Number('storageOnly' in currentFacts.line14MovingExpenseIndicator && currentFacts.line14MovingExpenseIndicator.storageOnly.status === 'unresolved')
        + Number(currentFacts.line19bRecipientSsnStatus.status === 'unresolved')
        + Number(currentFacts.line19cAgreementDate.status === 'unresolved')
        + Number(currentFacts.line20MfsLivedApartIndicator.formLayout === 'mfs_lived_apart_checkbox_2025_2026' && currentFacts.line20MfsLivedApartIndicator.livedApartAllYear.status === 'unresolved')
        + Number(currentFacts.line24zDescriptions.status === 'unresolved');
      if (parsed.data.recipient === 'unresolved') unresolvedRecipientCount += 1;
      const review = reviews.get(String(statement.id));
      const reviewCurrent = Boolean(review
        && review.recipient === statement.recipient
        && review.reported_facts_sha256 === statement.reported_facts_sha256
        && review.source_document_sha256 === statement.source_document_sha256
        && review.reviewer_role === 'tax-reviewer'
        && review.reviewed_by !== ownerUserId
        && ((review.review_outcome === 'reviewer_matches_source' && review.observed_facts_sha256 === statement.reported_facts_sha256 && parsed.data.schemaVersion === 'schedule1-part-i-reported-facts-v4' && schedule1PartIReportedFactsComplete(parsed.data))
          || (review.review_outcome === 'reviewer_conflicts_with_source' && typeof review.observed_facts_sha256 === 'string' && review.observed_facts_sha256 !== statement.reported_facts_sha256)
          || (review.review_outcome === 'reviewer_unable_to_reconcile' && review.observed_facts_sha256 === null)));
      if (!review) pendingReviewCount += 1;
      else if (!reviewCurrent) { staleReviewCount += 1; pendingReviewCount += 1; }
      else {
        currentReviewCount += 1;
        if (review.review_outcome === 'reviewer_matches_source') currentMatchCount += 1;
        else if (review.review_outcome === 'reviewer_conflicts_with_source') currentConflictCount += 1;
        else if (review.review_outcome === 'reviewer_unable_to_reconcile') currentUnableToReconcileCount += 1;
      }
    }

    const currentStatus = statements.length === 0 ? 'not_reported'
      : staleStatementCount > 0 || staleReviewCount > 0 ? 'stale'
        : currentConflictCount > 0 ? 'conflict'
          : currentUnableToReconcileCount > 0 ? 'unable_to_reconcile'
            : currentMatchCount === statements.length ? 'match' : 'pending';
    const blockers = [
      ...(statements.length === 0 ? ['No source-linked Schedule 1 reported-facts statement is recorded for this tax year.'] : []),
      ...(staleStatementCount > 0 ? ['A Schedule 1 statement source, owner/year binding, or fact digest is stale.'] : []),
      ...(pendingReviewCount > 0 ? ['The latest Schedule 1 Part I statement is awaiting a current independent source comparison.'] : []),
      ...(unresolvedLineCount > 0 ? [`${unresolvedLineCount} Schedule 1 Part I amount line(s) remain unresolved.`] : []),
      ...(unresolvedAdjustmentCount > 0 ? [`${unresolvedAdjustmentCount} Schedule 1 Part II adjustment amount line(s) remain unresolved.`] : []),
      ...(unresolvedSupplementalFactCount > 0 ? [`${unresolvedSupplementalFactCount} Schedule 1 Form 1099-K header amount, date, annual checkbox, recipient SSN-field status, or line 8z/24z detail fact(s) remain unresolved or require resubmission under the current contract.`] : []),
      ...(unresolvedRecipientCount > 0 ? ['A Schedule 1 Part I recipient is unresolved.'] : []),
      ...(currentConflictCount > 0 ? ['An independent reviewer found Schedule 1 reported facts that differ from the owner transcription.'] : []),
      ...(currentUnableToReconcileCount > 0 ? ['An independent reviewer could not reconcile a Schedule 1 source statement.'] : []),
      ...(taxYear === 2026 ? ['The 2026 Schedule 1 source is draft-only; no return calculation is supported.'] : []),
      'Source comparison covers the Form 1099-K header amount, owner-reported Part I/II amounts, and listed supplemental fields only; attached-source completeness, eligibility, income classification, and tax treatment are not adjudicated. The line 19b SSN value is intentionally not retained, so exact SSN correctness is not checked.',
    ];
    return {
      taxYear,
      sourceState: SCHEDULE1_FORM_AUTHORITIES[year].sourceState,
      loadStatus: 'loaded',
      currentStatus,
      latestStatementCount: statements.length,
      currentStatementCount,
      currentReviewCount,
      currentMatchCount,
      currentConflictCount,
      currentUnableToReconcileCount,
      pendingReviewCount,
      staleStatementCount,
      unresolvedLineCount,
      unresolvedAdjustmentCount,
      unresolvedSupplementalFactCount,
      unresolvedRecipientCount,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [...new Set(blockers)],
    };
  } catch {
    return unavailable(taxYear, 'Persisted Schedule 1 Part I facts and private source documents could not be verified.');
  }
}
