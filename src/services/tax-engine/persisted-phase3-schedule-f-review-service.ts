import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  SCHEDULE_F_FORM_AUTHORITIES,
  scheduleFReportedFactsDigest,
  scheduleFReportedFactsSchema,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';
import { assessFederalScheduleFLineArithmetic } from '@/engines/tax/accuracy/federal-schedule-f-line-arithmetic';
import {
  loadCurrentScheduleFFarmInventory,
  verifyPhase3PrivateDocumentBytes,
} from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import {
  createUnavailablePhase3FarmK1InventorySummary,
  loadPersistedPhase3FarmK1InventorySummary,
  type Phase3FarmK1InventorySummary,
} from '@/services/tax-engine/persisted-phase3-farm-k1-inventory-service';
import {
  createUnavailablePhase3CrpPaymentTimingSummary,
  loadPersistedPhase3CrpPaymentTimingSummary,
  type Phase3CrpPaymentTimingSummary,
} from '@/services/tax-engine/persisted-phase3-crp-payment-timing-service';
import { readPersistedRows, readPersistedRowsForValueChunks } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';

type Row = Record<string, unknown>;
type ScheduleFYear = 2024 | 2025 | 2026;

export interface Phase3ScheduleFIndependentReviewSummary {
  readonly taxYear: number;
  readonly sourceState: 'final_form' | 'draft_only' | 'unsupported_year';
  readonly loadStatus: 'loaded' | 'unavailable' | 'unsupported_year';
  readonly latestStatementCount: number | null;
  readonly currentStatementCount: number | null;
  readonly currentReviewCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnableToReconcileCount: number | null;
  readonly pendingReviewCount: number | null;
  readonly staleStatementCount: number | null;
  readonly arithmeticEvaluationCount: number | null;
  readonly line9ArithmeticMatchCount: number | null;
  readonly line9ArithmeticMismatchCount: number | null;
  readonly line9ArithmeticBlockedCount: number | null;
  readonly line33ArithmeticMatchCount: number | null;
  readonly line33ArithmeticMismatchCount: number | null;
  readonly line33ArithmeticBlockedCount: number | null;
  readonly rawLine34ArithmeticMatchCount: number | null;
  readonly rawLine34ArithmeticDifferenceCount: number | null;
  readonly rawLine34ArithmeticBlockedCount: number | null;
  readonly farmK1Inventory: Phase3FarmK1InventorySummary;
  readonly crpPaymentTiming: Phase3CrpPaymentTimingSummary;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,inventory_attestation_id,inventory_sha256,reported_facts,reported_facts_sha256,created_by';
const REVIEW_FIELDS = 'id,review_sequence,schedule_f_statement_id,reported_facts_sha256,observed_facts_sha256,source_document_sha256,inventory_attestation_id,inventory_sha256,review_outcome,reviewer_role,reviewed_by';

function unavailableSummary(taxYear: number, blocker: string): Phase3ScheduleFIndependentReviewSummary {
  return {
    taxYear,
    sourceState: taxYear === 2026 ? 'draft_only' : taxYear === 2024 || taxYear === 2025 ? 'final_form' : 'unsupported_year',
    loadStatus: 'unavailable',
    latestStatementCount: null,
    currentStatementCount: null,
    currentReviewCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnableToReconcileCount: null,
    pendingReviewCount: null,
    staleStatementCount: null,
    arithmeticEvaluationCount: null,
    line9ArithmeticMatchCount: null,
    line9ArithmeticMismatchCount: null,
    line9ArithmeticBlockedCount: null,
    line33ArithmeticMatchCount: null,
    line33ArithmeticMismatchCount: null,
    line33ArithmeticBlockedCount: null,
    rawLine34ArithmeticMatchCount: null,
    rawLine34ArithmeticDifferenceCount: null,
    rawLine34ArithmeticBlockedCount: null,
    farmK1Inventory: createUnavailablePhase3FarmK1InventorySummary(taxYear, blocker),
    crpPaymentTiming: createUnavailablePhase3CrpPaymentTimingSummary(taxYear, blocker),
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [blocker],
  };
}

/**
 * Summarizes current owner-scoped Schedule F transcription and independent
 * review evidence for the active return-readiness path. A reviewer match only
 * confirms a transcription comparison; this service never promotes reported
 * Schedule F amounts into a tax calculation.
 */
export async function loadPersistedPhase3ScheduleFIndependentReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly admin: SupabaseClient<Database> | null;
  readonly taxProfileId: string;
  readonly ownerUserId: string;
  readonly taxYear: number;
}): Promise<Phase3ScheduleFIndependentReviewSummary> {
  const { supabase, admin, taxProfileId, ownerUserId, taxYear } = input;
  if (taxYear !== 2024 && taxYear !== 2025 && taxYear !== 2026) {
    return {
      ...unavailableSummary(taxYear, `No Schedule F reported-facts contract is registered for tax year ${taxYear}.`),
      loadStatus: 'unsupported_year',
      sourceState: 'unsupported_year',
    };
  }
  if (!admin) {
    return unavailableSummary(taxYear, 'Private Schedule F source documents could not be verified because the server document service is unavailable.');
  }

  try {
    const year = taxYear as ScheduleFYear;
    const [statements, inventory, farmK1Inventory, crpPaymentTiming] = await Promise.all([
      readPersistedRows(supabase, 'tax_phase3_schedule_f_reported_facts', STATEMENT_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
        { column: 'tax_year', operator: 'eq', value: year },
      ], { orderColumn: 'statement_sequence' }),
      loadCurrentScheduleFFarmInventory(supabase, taxProfileId, year),
      loadPersistedPhase3FarmK1InventorySummary({ supabase, admin, taxProfileId, ownerUserId, taxYear: year }),
      loadPersistedPhase3CrpPaymentTimingSummary({ supabase, admin, taxProfileId, ownerUserId, taxYear: year }),
    ]);

    const latestByActivity = new Map<string, Row>();
    for (const statement of statements) {
      if (typeof statement.farm_activity_id !== 'string' || typeof statement.statement_sequence !== 'number') continue;
      const current = latestByActivity.get(statement.farm_activity_id);
      if (!current || Number(statement.statement_sequence) > Number(current.statement_sequence)) {
        latestByActivity.set(statement.farm_activity_id, statement);
      }
    }
    const latestStatements = [...latestByActivity.values()];
    if (latestStatements.length === 0) {
      return {
        taxYear,
        sourceState: SCHEDULE_F_FORM_AUTHORITIES[year].sourceState,
        loadStatus: 'loaded',
        latestStatementCount: 0,
        currentStatementCount: 0,
        currentReviewCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnableToReconcileCount: 0,
        pendingReviewCount: 0,
        staleStatementCount: 0,
        arithmeticEvaluationCount: 0,
        line9ArithmeticMatchCount: 0,
        line9ArithmeticMismatchCount: 0,
        line9ArithmeticBlockedCount: 0,
        line33ArithmeticMatchCount: 0,
        line33ArithmeticMismatchCount: 0,
        line33ArithmeticBlockedCount: 0,
        rawLine34ArithmeticMatchCount: 0,
        rawLine34ArithmeticDifferenceCount: 0,
        rawLine34ArithmeticBlockedCount: 0,
        farmK1Inventory,
        crpPaymentTiming,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: [
          'No current Schedule F source statements were recorded; confirm whether farm activity or Schedule F source documents exist for this year.',
          'Schedule F activity inventory, profit or loss, Schedule SE, and Form 1040 integration remain unreleased.',
          ...farmK1Inventory.blockers,
          ...crpPaymentTiming.blockers,
          ...(year === 2026 ? ['The 2026 Schedule F form and instructions are draft-only.'] : []),
        ],
      };
    }

    const statementIds = latestStatements.map((row) => String(row.id));
    const documentIds = [...new Set(latestStatements.map((row) => String(row.source_document_id)))];
    const [reviews, documents] = await Promise.all([
      readPersistedRowsForValueChunks(admin, 'tax_phase3_schedule_f_independent_reviews', REVIEW_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
        { column: 'tax_year', operator: 'eq', value: year },
      ], 'schedule_f_statement_id', statementIds),
      readPersistedRowsForValueChunks(admin, 'documents', 'id,user_id,storage_path,file_size,checksum_sha256', [
        { column: 'user_id', operator: 'eq', value: ownerUserId },
      ], 'id', documentIds),
    ]);
    const documentsById = new Map(documents.map((row) => [String(row.id), row]));
    const latestReviewByStatement = new Map<string, Row>();
    for (const review of reviews) {
      const statementId = String(review.schedule_f_statement_id ?? '');
      const current = latestReviewByStatement.get(statementId);
      if (!current || Number(review.review_sequence) > Number(current.review_sequence)) {
        latestReviewByStatement.set(statementId, review);
      }
    }

    const bytesCurrentByDocument = new Map<string, boolean>();
    let currentStatementCount = 0;
    let currentReviewCount = 0;
    let currentMatchCount = 0;
    let currentConflictCount = 0;
    let currentUnableToReconcileCount = 0;
    let pendingReviewCount = 0;
    let staleStatementCount = 0;
    let arithmeticEvaluationCount = 0;
    let line9ArithmeticMatchCount = 0;
    let line9ArithmeticMismatchCount = 0;
    let line9ArithmeticBlockedCount = 0;
    let line33ArithmeticMatchCount = 0;
    let line33ArithmeticMismatchCount = 0;
    let line33ArithmeticBlockedCount = 0;
    let rawLine34ArithmeticMatchCount = 0;
    let rawLine34ArithmeticDifferenceCount = 0;
    let rawLine34ArithmeticBlockedCount = 0;

    for (const statement of latestStatements) {
      const statementId = String(statement.id);
      const documentId = String(statement.source_document_id);
      const document = documentsById.get(documentId);
      const facts = scheduleFReportedFactsSchema.safeParse(statement.reported_facts);
      const factData = facts.success ? facts.data : null;
      let documentBytesCurrent = false;
      if (document && document.user_id === ownerUserId) {
        documentBytesCurrent = bytesCurrentByDocument.get(documentId)
          ?? await verifyPhase3PrivateDocumentBytes(admin, {
            storage_path: typeof document.storage_path === 'string' ? document.storage_path : null,
            checksum_sha256: typeof document.checksum_sha256 === 'string' ? document.checksum_sha256 : null,
            file_size: typeof document.file_size === 'number' ? document.file_size : -1,
          }, String(statement.source_document_sha256));
        bytesCurrentByDocument.set(documentId, documentBytesCurrent);
      }
      const factDigestCurrent = facts.success && scheduleFReportedFactsDigest({
        taxProfileId,
        sourceDocumentSha256: String(statement.source_document_sha256),
        sourcePageStart: Number(statement.source_page_start),
        sourcePageEnd: Number(statement.source_page_end),
        facts: facts.data,
      }) === statement.reported_facts_sha256;
      const activityCurrent = Boolean(inventory?.crosswalkCurrent
        && inventory.id === statement.inventory_attestation_id
        && inventory.sha256 === statement.inventory_sha256
        && inventory.farmActivities.some((activity) => activity.activityId === statement.farm_activity_id
          && activity.activityName === factData?.farmActivityName
          && activity.recipient === factData?.recipient));
      const statementCurrent = statement.tax_profile_id === taxProfileId
        && statement.tax_year === year
        && statement.created_by === ownerUserId
        && Boolean(document && document.user_id === ownerUserId && document.checksum_sha256 === statement.source_document_sha256)
        && documentBytesCurrent
        && factDigestCurrent
        && activityCurrent;
      if (!statementCurrent) {
        staleStatementCount += 1;
        continue;
      }
      currentStatementCount += 1;

      const review = latestReviewByStatement.get(statementId);
      const observationDigestMatchesOutcome = Boolean(review && (
        review.review_outcome === 'reviewer_matches_source'
          ? review.observed_facts_sha256 === statement.reported_facts_sha256
          : review.review_outcome === 'reviewer_conflicts_with_source'
            ? typeof review.observed_facts_sha256 === 'string'
              && /^[0-9a-f]{64}$/.test(review.observed_facts_sha256)
              && review.observed_facts_sha256 !== statement.reported_facts_sha256
            : review.review_outcome === 'reviewer_unable_to_reconcile'
              && review.observed_facts_sha256 === null
      ));
      const reviewCurrent = Boolean(review
        && review.reported_facts_sha256 === statement.reported_facts_sha256
        && review.source_document_sha256 === statement.source_document_sha256
        && review.inventory_attestation_id === statement.inventory_attestation_id
        && review.inventory_sha256 === statement.inventory_sha256
        && review.reviewer_role === 'tax-reviewer'
        && typeof review.reviewed_by === 'string'
        && review.reviewed_by !== ownerUserId
        && observationDigestMatchesOutcome);
      if (!review) {
        pendingReviewCount += 1;
      } else if (!reviewCurrent) {
        staleStatementCount += 1;
      } else {
        currentReviewCount += 1;
        if (review.review_outcome === 'reviewer_matches_source') {
          currentMatchCount += 1;
          const arithmetic = assessFederalScheduleFLineArithmetic(factData);
          if (arithmetic.status === 'needs_review') {
            arithmeticEvaluationCount += 1;
            const line9Status = arithmetic.lineChecks['9']?.status;
            if (line9Status === 'match') line9ArithmeticMatchCount += 1;
            else if (line9Status === 'mismatch') line9ArithmeticMismatchCount += 1;
            else line9ArithmeticBlockedCount += 1;
            const line33Status = arithmetic.lineChecks['33']?.status;
            if (line33Status === 'match') line33ArithmeticMatchCount += 1;
            else if (line33Status === 'mismatch') line33ArithmeticMismatchCount += 1;
            else line33ArithmeticBlockedCount += 1;
            const line34Status = arithmetic.lineChecks['34']?.status;
            if (line34Status === 'match') rawLine34ArithmeticMatchCount += 1;
            else if (line34Status === 'mismatch') rawLine34ArithmeticDifferenceCount += 1;
            else rawLine34ArithmeticBlockedCount += 1;
          }
        }
        else if (review.review_outcome === 'reviewer_conflicts_with_source') currentConflictCount += 1;
        else if (review.review_outcome === 'reviewer_unable_to_reconcile') currentUnableToReconcileCount += 1;
        else staleStatementCount += 1;
      }
    }

    const blockers = [
      'A reviewer match confirms transcription against the selected source pages only; it does not establish tax treatment or a verified Schedule F amount.',
      'Schedule F line 34, Schedule 1 income, Schedule SE, QBI, loss limitations, credits, and Form 1040 are not calculated or integrated.',
      ...(year === 2026 ? ['The 2026 Schedule F form and instructions are draft-only.'] : []),
      ...(currentStatementCount === 0 ? ['No current, owner-bound Schedule F statement passed source-byte, facts-digest, and activity-currentness checks.'] : []),
      ...(pendingReviewCount > 0 ? [`${pendingReviewCount} current Schedule F statement(s) still need independent source review.`] : []),
      ...(currentConflictCount > 0 ? [`${currentConflictCount} current Schedule F review(s) conflict with the owner's reported transcription.`] : []),
      ...(currentUnableToReconcileCount > 0 ? [`${currentUnableToReconcileCount} current Schedule F review(s) could not be reconciled to their source.`] : []),
      ...(staleStatementCount > 0 ? [`${staleStatementCount} Schedule F statement or review record(s) are stale or fail source-currentness checks.`] : []),
      ...(arithmeticEvaluationCount > 0 ? ['Schedule F line 9, line 33, and raw line 34 checks are reported-form arithmetic only; they do not establish an allowable Schedule F amount.'] : []),
      ...farmK1Inventory.blockers,
      ...crpPaymentTiming.blockers,
    ];
    return {
      taxYear,
      sourceState: SCHEDULE_F_FORM_AUTHORITIES[year].sourceState,
      loadStatus: 'loaded',
      latestStatementCount: latestStatements.length,
      currentStatementCount,
      currentReviewCount,
      currentMatchCount,
      currentConflictCount,
      currentUnableToReconcileCount,
      pendingReviewCount,
      staleStatementCount,
      arithmeticEvaluationCount,
      line9ArithmeticMatchCount,
      line9ArithmeticMismatchCount,
      line9ArithmeticBlockedCount,
      line33ArithmeticMatchCount,
      line33ArithmeticMismatchCount,
      line33ArithmeticBlockedCount,
      rawLine34ArithmeticMatchCount,
      rawLine34ArithmeticDifferenceCount,
      rawLine34ArithmeticBlockedCount,
      farmK1Inventory,
      crpPaymentTiming,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers,
    };
  } catch {
    return {
      ...unavailableSummary(taxYear, 'Schedule F statements, K-1 inventory, independent reviews, or private source documents could not be loaded and revalidated; no farm amount is available.'),
      farmK1Inventory: createUnavailablePhase3FarmK1InventorySummary(taxYear, 'Farm partnership K-1 source evidence could not be loaded and revalidated.'),
      crpPaymentTiming: createUnavailablePhase3CrpPaymentTimingSummary(taxYear, 'CRP payment timing source evidence could not be loaded and revalidated.'),
    };
  }
}
