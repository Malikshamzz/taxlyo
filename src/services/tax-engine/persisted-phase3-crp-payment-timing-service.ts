import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  assessCrpPaymentTimingAmountReconciliation,
  crpPaymentTimingDigest,
  crpPaymentTimingFactsSchema,
  crpPaymentTimingSources,
  hasCompleteCrpEventTranscription,
  PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES,
  type CrpPaymentTimingFacts,
  type CrpPaymentTimingAmountReconciliation,
} from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';
import {
  createUnavailableCrpPaymentTimingSourceOptions,
  loadCurrentCrpPaymentTimingSourceOptions,
} from '@/services/tax-engine/phase3-crp-payment-timing-source-service';
import { verifyPhase3PrivateDocumentBytes } from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import { readPersistedRows, readPersistedRowsForValueChunks } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';

type Row = Record<string, unknown>;
type Admin = SupabaseClient<Database>;
type CurrentStatus = 'not_reported' | 'unresolved' | 'pending' | 'match' | 'conflict' | 'unable_to_reconcile' | 'stale' | 'unavailable';

export interface Phase3CrpPaymentTimingSummary {
  readonly taxYear: number;
  readonly sourceState: 'final_form' | 'draft_only' | 'unsupported_year';
  readonly loadStatus: 'loaded' | 'unavailable' | 'unsupported_year';
  readonly currentStatus: CurrentStatus;
  readonly coverageStatus: 'complete_with_payments' | 'complete_no_payments' | 'unresolved' | null;
  readonly statementCount: number | null;
  readonly eventCount: number | null;
  readonly unresolvedRecipientCount: number | null;
  readonly unresolvedDateCount: number | null;
  readonly unresolvedAmountCount: number | null;
  readonly unresolvedBenefitStatusCount: number | null;
  readonly currentReviewMatch: boolean;
  readonly sourceAmountReconciliation: CrpPaymentTimingAmountReconciliation;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,payment_facts,payment_facts_sha256,coverage_document_sha256,created_by';
const REVIEW_FIELDS = 'id,review_sequence,payment_timing_statement_id,payment_facts_sha256,observed_payment_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by';
const DOCUMENT_FIELDS = 'id,user_id,storage_path,file_size,checksum_sha256';

function unavailable(taxYear: number, message: string, status: 'unavailable' | 'unsupported_year' = 'unavailable'): Phase3CrpPaymentTimingSummary {
  return {
    taxYear,
    sourceState: taxYear === 2026 ? 'draft_only' : taxYear === 2024 || taxYear === 2025 ? 'final_form' : 'unsupported_year',
    loadStatus: status,
    currentStatus: status === 'unsupported_year' ? 'unavailable' : status,
    coverageStatus: null,
    statementCount: null,
    eventCount: null,
    unresolvedRecipientCount: null,
    unresolvedDateCount: null,
    unresolvedAmountCount: null,
    unresolvedBenefitStatusCount: null,
    currentReviewMatch: false,
    sourceAmountReconciliation: assessCrpPaymentTimingAmountReconciliation({
      facts: null,
      sources: createUnavailableCrpPaymentTimingSourceOptions(),
    }),
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [message],
  };
}

export function createUnavailablePhase3CrpPaymentTimingSummary(taxYear: number, message: string): Phase3CrpPaymentTimingSummary {
  return unavailable(taxYear, message);
}

export async function loadOwnedCrpPaymentTimingDocuments(
  admin: Admin,
  ownerUserId: string,
  facts: CrpPaymentTimingFacts,
): Promise<Map<string, Row> | null> {
  const expectedHashes = new Map<string, string>();
  for (const source of crpPaymentTimingSources(facts)) {
    const prior = expectedHashes.get(source.documentId);
    if (prior !== undefined && prior !== source.documentSha256) return null;
    expectedHashes.set(source.documentId, source.documentSha256);
  }
  const documentIds = [...expectedHashes.keys()];
  const documents = await readPersistedRowsForValueChunks(admin, 'documents', DOCUMENT_FIELDS, [
    { column: 'user_id', operator: 'eq', value: ownerUserId },
  ], 'id', documentIds);
  if (documents.length !== documentIds.length) return null;
  const byId = new Map(documents.map((document) => [String(document.id), document]));
  for (const [documentId, checksum] of expectedHashes) {
    const document = byId.get(documentId);
    if (!document || document.user_id !== ownerUserId || document.checksum_sha256 !== checksum
      || !await verifyPhase3PrivateDocumentBytes(admin, {
        storage_path: typeof document.storage_path === 'string' ? document.storage_path : null,
        checksum_sha256: typeof document.checksum_sha256 === 'string' ? document.checksum_sha256 : null,
        file_size: typeof document.file_size === 'number' ? document.file_size : -1,
      }, checksum)) return null;
  }
  return byId;
}

export async function loadPersistedPhase3CrpPaymentTimingSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly admin: Admin | null;
  readonly taxProfileId: string;
  readonly ownerUserId: string;
  readonly taxYear: number;
}): Promise<Phase3CrpPaymentTimingSummary> {
  const { supabase, admin, taxProfileId, ownerUserId, taxYear } = input;
  if (taxYear !== 2024 && taxYear !== 2025 && taxYear !== 2026) {
    return unavailable(taxYear, `No CRP payment timing contract is registered for tax year ${taxYear}.`, 'unsupported_year');
  }
  if (!admin) return unavailable(taxYear, 'Private CRP payment and Social Security evidence cannot be checked because the server document service is unavailable.');

  try {
    const year = taxYear;
    const sourceAmounts = await loadCurrentCrpPaymentTimingSourceOptions({ supabase, admin, taxProfileId, ownerUserId, taxYear: year });
    const statements = await readPersistedRows(supabase, 'tax_phase3_crp_payment_timing_statements', STATEMENT_FIELDS, [
      { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
      { column: 'tax_year', operator: 'eq', value: year },
    ], { orderColumn: 'statement_sequence' });
    const latest = statements.reduce<Row | null>((current, row) => !current || Number(row.statement_sequence) > Number(current.statement_sequence) ? row : current, null);
    if (!latest) {
      return {
        ...unavailable(year, 'CRP payment source scope has not been recorded; confirm whether Schedule F line 4b or farm partnership K-1 box 20 code AQ includes CRP payments.'),
        loadStatus: 'loaded',
        currentStatus: 'not_reported',
        coverageStatus: null,
        statementCount: 0,
        eventCount: 0,
        unresolvedRecipientCount: 0,
        unresolvedDateCount: 0,
        unresolvedAmountCount: 0,
        unresolvedBenefitStatusCount: 0,
        sourceAmountReconciliation: assessCrpPaymentTimingAmountReconciliation({ facts: null, sources: sourceAmounts }),
      };
    }

    const parsed = crpPaymentTimingFactsSchema.safeParse(latest.payment_facts);
    const facts = parsed.success ? parsed.data : null;
    const reviews = await readPersistedRows(supabase, 'tax_phase3_crp_payment_timing_reviews', REVIEW_FIELDS, [
      { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
      { column: 'tax_year', operator: 'eq', value: year },
    ], { orderColumn: 'review_sequence' });
    const latestReview = reviews.reduce<Row | null>((current, row) => row.payment_timing_statement_id !== latest.id
      ? current
      : !current || Number(row.review_sequence) > Number(current.review_sequence) ? row : current, null);
    const digestCurrent = Boolean(facts && crpPaymentTimingDigest({ taxProfileId, facts }) === latest.payment_facts_sha256);
    let sourceBytesCurrent = false;
    if (facts) sourceBytesCurrent = Boolean(await loadOwnedCrpPaymentTimingDocuments(admin, ownerUserId, facts));
    const statementCurrent = latest.tax_profile_id === taxProfileId && latest.tax_year === year
      && latest.created_by === ownerUserId && digestCurrent && sourceBytesCurrent
      && facts?.coverageSource.documentSha256 === latest.coverage_document_sha256;
    const completeTranscription = facts ? hasCompleteCrpEventTranscription(facts) : false;
    const observationMatchesOutcome = Boolean(latestReview && (
      latestReview.review_outcome === 'reviewer_matches_source'
        ? latestReview.observed_payment_facts_sha256 === latest.payment_facts_sha256
        : latestReview.review_outcome === 'reviewer_conflicts_with_source'
          ? typeof latestReview.observed_payment_facts_sha256 === 'string'
            && /^[0-9a-f]{64}$/.test(latestReview.observed_payment_facts_sha256)
            && latestReview.observed_payment_facts_sha256 !== latest.payment_facts_sha256
          : latestReview.review_outcome === 'reviewer_unable_to_reconcile'
            && latestReview.observed_payment_facts_sha256 === null
    ));
    const reviewCurrent = Boolean(statementCurrent && completeTranscription && latestReview
      && latestReview.payment_facts_sha256 === latest.payment_facts_sha256
      && latestReview.coverage_document_sha256 === latest.coverage_document_sha256
      && latestReview.reviewer_role === 'tax-reviewer'
      && latestReview.reviewed_by !== ownerUserId
      && observationMatchesOutcome);
    const currentStatus: CurrentStatus = !facts || facts.coverageStatus === 'unresolved' || !completeTranscription
      ? 'unresolved'
      : !statementCurrent
        ? 'stale'
        : !latestReview
          ? 'pending'
          : !reviewCurrent
            ? 'stale'
            : latestReview.review_outcome === 'reviewer_matches_source'
              ? 'match'
              : latestReview.review_outcome === 'reviewer_conflicts_with_source'
                ? 'conflict'
                : 'unable_to_reconcile';
    const sourceAmountReconciliation = assessCrpPaymentTimingAmountReconciliation({
      facts: currentStatus === 'match' ? facts : null,
      sources: sourceAmounts,
    });
    const events = facts?.events ?? [];
    const blockers = [
      'CRP source-amount checks are review-only and do not determine Schedule SE line 1b or any downstream tax amount.',
      ...sourceAmountReconciliation.blockers,
      ...(facts?.coverageStatus === 'unresolved' ? ['The owner has not confirmed complete CRP payment source coverage.'] : []),
      ...(!completeTranscription ? ['One or more CRP events lack a resolved recipient, exact receipt date, amount, or evidence-backed Social Security status at receipt.'] : []),
      ...(!statementCurrent ? ['The latest CRP payment timing statement, source-document bytes, owner, year, or digest is stale or invalid.'] : []),
      ...(statementCurrent && !latestReview ? ['The current CRP payment timing statement is awaiting independent review.'] : []),
      ...(currentStatus === 'conflict' ? ['The current reviewer observation conflicts with the owner CRP payment timing transcription.'] : []),
      ...(currentStatus === 'unable_to_reconcile' ? ['The reviewer could not reconcile one or more CRP payment timing facts.'] : []),
      ...(year === 2026 ? ['The 2026 Schedule SE and supporting instructions are draft-only; no 2026 calculation is supported.'] : []),
    ];
    return {
      taxYear: year,
      sourceState: PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES[year].sourceState,
      loadStatus: 'loaded',
      currentStatus,
      coverageStatus: facts?.coverageStatus ?? null,
      statementCount: statements.length,
      eventCount: facts ? facts.events.length : null,
      unresolvedRecipientCount: facts ? events.filter((event) => event.recipient === 'unresolved').length : null,
      unresolvedDateCount: facts ? events.filter((event) => event.dateReceived.status === 'unresolved').length : null,
      unresolvedAmountCount: facts ? events.filter((event) => event.amount.status === 'unresolved').length : null,
      unresolvedBenefitStatusCount: facts ? events.filter((event) => event.benefitStatusAtReceipt === 'unresolved').length : null,
      currentReviewMatch: currentStatus === 'match' && facts?.coverageStatus.startsWith('complete_') === true,
      sourceAmountReconciliation,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [...new Set(blockers)],
    };
  } catch {
    return unavailable(taxYear, 'Persisted CRP payment timing facts or private evidence could not be loaded safely.');
  }
}
