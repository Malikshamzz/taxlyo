import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  scheduleSEReportedFactsDigest,
  scheduleSEReportedFactsSchema,
  SCHEDULE_SE_FORM_AUTHORITIES,
  type ScheduleSETaxYear,
} from '@/engines/tax/accuracy/phase3-schedule-se-reported-facts-contract';
import {
  loadScheduleSESourceDocument,
  scheduleSEReportedFactsComplete,
  verifyScheduleSESourceDocumentBytes,
} from '@/services/tax-engine/phase3-schedule-se-reported-facts-service';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';

type Row = Record<string, unknown>;
type Admin = SupabaseClient<Database>;
type CurrentStatus = 'not_reported' | 'pending' | 'match' | 'conflict' | 'unable_to_reconcile' | 'stale' | 'unavailable';

export interface Phase3ScheduleSEReportedFactsSummary {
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
  readonly unresolvedRecipientCount: number | null;
  readonly unresolvedOptionalMethodCount: number | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by';
const REVIEW_FIELDS = 'id,review_sequence,schedule_se_statement_id,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by';

function unavailable(taxYear: number, message: string, loadStatus: 'unavailable' | 'unsupported_year' = 'unavailable'): Phase3ScheduleSEReportedFactsSummary {
  const supported = taxYear === 2024 || taxYear === 2025 || taxYear === 2026;
  return {
    taxYear,
    sourceState: taxYear === 2026 ? 'draft_only' : supported ? 'final_form' : 'unsupported_year',
    loadStatus,
    currentStatus: loadStatus === 'unsupported_year' ? 'unavailable' : 'unavailable',
    latestStatementCount: null,
    currentStatementCount: null,
    currentReviewCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnableToReconcileCount: null,
    pendingReviewCount: null,
    staleStatementCount: null,
    unresolvedLineCount: null,
    unresolvedRecipientCount: null,
    unresolvedOptionalMethodCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [message],
  };
}

export function createUnavailablePhase3ScheduleSEReportedFactsSummary(taxYear: number, message: string): Phase3ScheduleSEReportedFactsSummary {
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
    const statementId = String(row.schedule_se_statement_id ?? '');
    const current = latest.get(statementId);
    if (!current || Number(row.review_sequence) > Number(current.review_sequence)) latest.set(statementId, row);
  }
  return latest;
}

export async function loadPersistedPhase3ScheduleSEReportedFactsSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly admin: Admin | null;
  readonly taxProfileId: string;
  readonly ownerUserId: string;
  readonly taxYear: number;
}): Promise<Phase3ScheduleSEReportedFactsSummary> {
  const { supabase, admin, taxProfileId, ownerUserId, taxYear } = input;
  if (taxYear !== 2024 && taxYear !== 2025 && taxYear !== 2026) {
    return unavailable(taxYear, `No Schedule SE reported-facts contract is registered for tax year ${taxYear}.`, 'unsupported_year');
  }
  if (!admin) return unavailable(taxYear, 'Private Schedule SE source documents cannot be verified because the server document service is unavailable.');

  try {
    const year = taxYear as ScheduleSETaxYear;
    const [statementRows, reviewRows] = await Promise.all([
      readPersistedRows(supabase, 'tax_phase3_schedule_se_reported_facts', STATEMENT_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
        { column: 'tax_year', operator: 'eq', value: year },
      ], { orderColumn: 'statement_sequence' }),
      readPersistedRows(supabase, 'tax_phase3_schedule_se_independent_reviews', REVIEW_FIELDS, [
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
    let unresolvedRecipientCount = 0;
    let unresolvedOptionalMethodCount = 0;
    let staleReviewCount = 0;

    for (const statement of statements) {
      const parsed = scheduleSEReportedFactsSchema.safeParse(statement.reported_facts);
      if (!parsed.success) {
        staleStatementCount += 1;
        continue;
      }
      const digestCurrent = parsed.data.taxYear === year && parsed.data.recipient === statement.recipient
        && statement.tax_profile_id === taxProfileId && statement.tax_year === year && statement.created_by === ownerUserId
        && scheduleSEReportedFactsDigest({
          taxProfileId,
          sourceDocumentSha256: String(statement.source_document_sha256),
          sourcePageStart: Number(statement.source_page_start),
          sourcePageEnd: Number(statement.source_page_end),
          facts: parsed.data,
        }) === statement.reported_facts_sha256;
      const document = await loadScheduleSESourceDocument(admin, String(statement.source_document_id), ownerUserId);
      const bytesCurrent = Boolean(document && await verifyScheduleSESourceDocumentBytes(admin, document, String(statement.source_document_sha256)));
      if (!digestCurrent || !bytesCurrent) {
        staleStatementCount += 1;
        continue;
      }
      currentStatementCount += 1;
      const facts = parsed.data;
      unresolvedLineCount += Object.values(facts.reportedLineAmounts).filter((line) => line.status === 'unresolved').length;
      if (facts.recipient === 'unresolved') unresolvedRecipientCount += 1;
      if (facts.farmOptionalMethod === 'unresolved') unresolvedOptionalMethodCount += 1;
      if (facts.nonfarmOptionalMethod === 'unresolved') unresolvedOptionalMethodCount += 1;
      const review = reviews.get(String(statement.id));
      const reviewCurrent = Boolean(review
        && review.recipient === statement.recipient
        && review.reported_facts_sha256 === statement.reported_facts_sha256
        && review.source_document_sha256 === statement.source_document_sha256
        && review.reviewer_role === 'tax-reviewer'
        && review.reviewed_by !== ownerUserId
        && ((review.review_outcome === 'reviewer_matches_source' && review.observed_facts_sha256 === statement.reported_facts_sha256 && scheduleSEReportedFactsComplete(facts))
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
      ...(statements.length === 0 ? ['No source-linked Schedule SE line statement is recorded for this tax year.'] : []),
      ...(staleStatementCount > 0 ? ['A Schedule SE statement source document, owner/year binding, or fact digest is stale.'] : []),
      ...(pendingReviewCount > 0 ? ['The latest Schedule SE statement is awaiting a current independent source comparison.'] : []),
      ...(unresolvedLineCount > 0 ? [`${unresolvedLineCount} Schedule SE line amount(s) remain unresolved.`] : []),
      ...(unresolvedRecipientCount > 0 ? ['A Schedule SE recipient is unresolved.'] : []),
      ...(unresolvedOptionalMethodCount > 0 ? ['One or more farm/nonfarm optional-method elections are unresolved.'] : []),
      ...(currentConflictCount > 0 ? ['An independent reviewer found Schedule SE reported facts that differ from the owner transcription.'] : []),
      ...(currentUnableToReconcileCount > 0 ? ['An independent reviewer could not reconcile one or more Schedule SE source statements.'] : []),
      ...(taxYear === 2026 ? ['The 2026 Schedule SE form and instructions are draft-only; no calculation is supported.'] : []),
      'Source matching is transcription evidence only; optional-method eligibility, income classification, CRP taxability, and self-employment tax are not adjudicated.',
    ];
    return {
      taxYear,
      sourceState: SCHEDULE_SE_FORM_AUTHORITIES[year].sourceState,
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
      unresolvedRecipientCount,
      unresolvedOptionalMethodCount,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [...new Set(blockers)],
    };
  } catch {
    return unavailable(taxYear, 'Persisted Schedule SE reported facts and private source documents could not be verified.');
  }
}
