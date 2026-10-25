import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  farmK1Box20CodeAQTranscriptionComplete,
  farmPartnershipK1InventoryDigest,
  farmPartnershipK1InventorySchema,
  PHASE3_FARM_K1_AUTHORITIES,
  type FarmK1TaxYear,
} from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';
import { verifyPhase3PrivateDocumentBytes } from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import { readPersistedRows, readPersistedRowsForValueChunks } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';

type Row = Record<string, unknown>;
export type FarmK1InventoryCurrentStatus = 'not_reported' | 'unresolved' | 'pending' | 'match' | 'conflict' | 'unable_to_reconcile' | 'stale' | 'unavailable';

export interface Phase3FarmK1InventorySummary {
  readonly taxYear: number;
  readonly sourceState: 'final_form' | 'draft_only' | 'unsupported_year';
  readonly loadStatus: 'loaded' | 'unavailable' | 'unsupported_year';
  readonly currentStatus: FarmK1InventoryCurrentStatus;
  readonly coverageStatus: 'complete_with_k1s' | 'complete_no_k1s' | 'unresolved' | null;
  readonly statementCount: number | null;
  readonly entryCount: number | null;
  readonly farmEntryCount: number | null;
  readonly unresolvedFarmClassificationCount: number | null;
  readonly box20CodeAQReportedCount: number | null;
  readonly box20CodeAQBlankCount: number | null;
  readonly box20CodeAQUnresolvedCount: number | null;
  readonly box20CodeAQMissingFromLegacyCount: number | null;
  readonly currentReviewMatch: boolean;
  readonly sourceDocumentCount: number | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by';
const REVIEW_FIELDS = 'id,review_sequence,inventory_statement_id,inventory_facts_sha256,observed_inventory_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by';
const DOCUMENT_FIELDS = 'id,user_id,storage_path,file_size,checksum_sha256';

function emptySummary(taxYear: number, loadStatus: Phase3FarmK1InventorySummary['loadStatus'], currentStatus: FarmK1InventoryCurrentStatus, blocker: string): Phase3FarmK1InventorySummary {
  return {
    taxYear,
    sourceState: taxYear === 2026 ? 'draft_only' : taxYear === 2024 || taxYear === 2025 ? 'final_form' : 'unsupported_year',
    loadStatus,
    currentStatus,
    coverageStatus: null,
    statementCount: loadStatus === 'loaded' ? 0 : null,
    entryCount: loadStatus === 'loaded' ? 0 : null,
    farmEntryCount: loadStatus === 'loaded' ? 0 : null,
    unresolvedFarmClassificationCount: loadStatus === 'loaded' ? 0 : null,
    box20CodeAQReportedCount: loadStatus === 'loaded' ? 0 : null,
    box20CodeAQBlankCount: loadStatus === 'loaded' ? 0 : null,
    box20CodeAQUnresolvedCount: loadStatus === 'loaded' ? 0 : null,
    box20CodeAQMissingFromLegacyCount: loadStatus === 'loaded' ? 0 : null,
    currentReviewMatch: false,
    sourceDocumentCount: loadStatus === 'loaded' ? 0 : null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [blocker],
  };
}

export function createUnavailablePhase3FarmK1InventorySummary(taxYear: number, blocker: string): Phase3FarmK1InventorySummary {
  return emptySummary(taxYear, 'unavailable', 'unavailable', blocker);
}

/**
 * Summarizes source-current, independent transcription coverage for farm
 * partnership Schedule K-1s. A match proves the listed records against the
 * selected documents only; it does not prove that the taxpayer omitted no K-1.
 */
export async function loadPersistedPhase3FarmK1InventorySummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly admin: SupabaseClient<Database> | null;
  readonly taxProfileId: string;
  readonly ownerUserId: string;
  readonly taxYear: number;
}): Promise<Phase3FarmK1InventorySummary> {
  const { supabase, admin, taxProfileId, ownerUserId, taxYear } = input;
  if (taxYear !== 2024 && taxYear !== 2025 && taxYear !== 2026) {
    return emptySummary(taxYear, 'unsupported_year', 'unavailable', `No farm partnership Schedule K-1 source contract is registered for tax year ${taxYear}.`);
  }
  if (!admin) return emptySummary(taxYear, 'unavailable', 'unavailable', 'Private farm Schedule K-1 source documents could not be re-hashed because the server document service is unavailable.');

  try {
    const year = taxYear as FarmK1TaxYear;
    const statements = await readPersistedRows(supabase, 'tax_phase3_farm_k1_inventory_statements', STATEMENT_FIELDS, [
      { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
      { column: 'tax_year', operator: 'eq', value: year },
    ], { orderColumn: 'statement_sequence' });
    let latest: Row | null = null;
    for (const statement of statements) {
      if (!latest || Number(statement.statement_sequence) > Number(latest.statement_sequence)) latest = statement;
    }
    if (!latest) return {
      ...emptySummary(taxYear, 'loaded', 'not_reported', 'No farm partnership Schedule K-1 inventory is recorded; zero records do not prove that no K-1 was received.'),
      blockers: [
        'No farm partnership Schedule K-1 inventory is recorded; zero records do not prove that no K-1 was received.',
        ...(year === 2026 ? ['The 2026 Schedule K-1 form is draft-only and year-specific partner instructions are unavailable.'] : []),
      ],
    };

    const parsed = farmPartnershipK1InventorySchema.safeParse(latest.inventory_facts);
    if (!parsed.success || latest.tax_profile_id !== taxProfileId || latest.tax_year !== year || latest.created_by !== ownerUserId) {
      return {
        ...emptySummary(taxYear, 'loaded', 'stale', 'The latest farm K-1 inventory is malformed or no longer bound to the owner and exact tax year.'),
        statementCount: statements.length,
        blockers: ['The latest farm K-1 inventory is malformed or no longer bound to the owner and exact tax year.'],
      };
    }
    const facts = parsed.data;
    const documentReferences = [facts.coverageSource, ...facts.entries.map((entry) => entry.source)];
    const expectedHashes = new Map<string, string>();
    let conflictingDocumentReference = false;
    for (const source of documentReferences) {
      const previous = expectedHashes.get(source.documentId);
      if (previous && previous !== source.documentSha256) conflictingDocumentReference = true;
      expectedHashes.set(source.documentId, source.documentSha256);
    }
    const documentIds = [...expectedHashes.keys()];
    const documents = await readPersistedRowsForValueChunks(admin, 'documents', DOCUMENT_FIELDS, [
      { column: 'user_id', operator: 'eq', value: ownerUserId },
    ], 'id', documentIds);
    const documentsById = new Map(documents.map((document) => [String(document.id), document]));
    let sourcesCurrent = !conflictingDocumentReference && documents.length === documentIds.length;
    const bytesCurrentByDocument = new Map<string, boolean>();
    for (const [documentId, expectedHash] of expectedHashes) {
      const document = documentsById.get(documentId);
      if (!document || document.user_id !== ownerUserId || document.checksum_sha256 !== expectedHash) {
        sourcesCurrent = false;
        continue;
      }
      let bytesCurrent = bytesCurrentByDocument.get(documentId);
      if (bytesCurrent === undefined) {
        bytesCurrent = await verifyPhase3PrivateDocumentBytes(admin, {
          storage_path: typeof document.storage_path === 'string' ? document.storage_path : null,
          checksum_sha256: typeof document.checksum_sha256 === 'string' ? document.checksum_sha256 : null,
          file_size: typeof document.file_size === 'number' ? document.file_size : -1,
        }, expectedHash);
        bytesCurrentByDocument.set(documentId, bytesCurrent);
      }
      if (!bytesCurrent) sourcesCurrent = false;
    }
    const factsDigestCurrent = farmPartnershipK1InventoryDigest({ taxProfileId, facts }) === latest.inventory_facts_sha256
      && latest.coverage_document_sha256 === facts.coverageSource.documentSha256;
    const reviewRows = await readPersistedRows(supabase, 'tax_phase3_farm_k1_inventory_reviews', REVIEW_FIELDS, [
      { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
      { column: 'tax_year', operator: 'eq', value: year },
    ], { orderColumn: 'review_sequence' });
    let latestReview: Row | null = null;
    for (const review of reviewRows) {
      if (review.inventory_statement_id !== latest.id) continue;
      if (!latestReview || Number(review.review_sequence) > Number(latestReview.review_sequence)) latestReview = review;
    }
    const observationMatchesOutcome = latestReview && (
      latestReview.review_outcome === 'reviewer_matches_source'
        ? latestReview.observed_inventory_facts_sha256 === latest.inventory_facts_sha256
        : latestReview.review_outcome === 'reviewer_conflicts_with_source'
          ? typeof latestReview.observed_inventory_facts_sha256 === 'string'
            && /^[0-9a-f]{64}$/.test(latestReview.observed_inventory_facts_sha256)
            && latestReview.observed_inventory_facts_sha256 !== latest.inventory_facts_sha256
          : latestReview.review_outcome === 'reviewer_unable_to_reconcile'
            && latestReview.observed_inventory_facts_sha256 === null
    );
    const box20CodeAQTranscriptionComplete = farmK1Box20CodeAQTranscriptionComplete(facts);
    const reviewCurrent = Boolean(box20CodeAQTranscriptionComplete && latestReview
      && latestReview.inventory_facts_sha256 === latest.inventory_facts_sha256
      && latestReview.coverage_document_sha256 === latest.coverage_document_sha256
      && latestReview.reviewer_role === 'tax-reviewer'
      && typeof latestReview.reviewed_by === 'string'
      && latestReview.reviewed_by !== ownerUserId
      && observationMatchesOutcome);
    const current = sourcesCurrent && factsDigestCurrent && reviewCurrent;
    const currentStatus: FarmK1InventoryCurrentStatus = !sourcesCurrent || !factsDigestCurrent ? 'stale'
      : !reviewCurrent ? 'pending'
        : latestReview?.review_outcome === 'reviewer_matches_source' ? 'match'
          : latestReview?.review_outcome === 'reviewer_conflicts_with_source' ? 'conflict'
            : 'unable_to_reconcile';
    const farmEntries = facts.entries.filter((entry) => entry.farmTradeStatus === 'farm');
    const unresolvedFarmClassificationCount = facts.entries.filter((entry) => entry.farmTradeStatus === 'unresolved').length;
    const codeAQValues = facts.entries.flatMap((entry) => 'box20CodeAQ' in entry ? [entry.box20CodeAQ] : []);
    const box20CodeAQReportedCount = codeAQValues.filter((amount) => amount.status === 'reported').length;
    const box20CodeAQBlankCount = codeAQValues.filter((amount) => amount.status === 'blank').length;
    const box20CodeAQUnresolvedCount = codeAQValues.filter((amount) => amount.status === 'unresolved').length;
    const box20CodeAQMissingFromLegacyCount = facts.entries.length - codeAQValues.length;
    const blockers = [
      ...(facts.coverageStatus === 'unresolved' ? ['The owner has not attested to complete farm partnership Schedule K-1 coverage.'] : []),
      ...(!sourcesCurrent ? ['One or more private K-1 or coverage documents are missing, changed, or do not match their saved owner-bound checksums.'] : []),
      ...(!factsDigestCurrent ? ['The saved farm K-1 facts digest or coverage document binding is stale.'] : []),
      ...(!reviewCurrent ? ['A current independent tax-reviewer comparison of the complete K-1 inventory is missing or stale.'] : []),
      ...(reviewCurrent && latestReview?.review_outcome === 'reviewer_conflicts_with_source' ? ['The independent reviewer found a conflict in the farm K-1 inventory transcription.'] : []),
      ...(reviewCurrent && latestReview?.review_outcome === 'reviewer_unable_to_reconcile' ? ['The independent reviewer could not reconcile the farm K-1 inventory against its sources.'] : []),
      ...(unresolvedFarmClassificationCount > 0 ? [`${unresolvedFarmClassificationCount} partnership K-1 farm/nonfarm classifications remain unresolved.`] : []),
      ...(facts.schemaVersion === 'phase3-farm-k1-inventory-v1' ? ['This saved inventory uses v1. Save a v2 inventory, which includes box 20 code AQ for each listed K-1, and obtain a new independent review.'] : []),
      ...(box20CodeAQUnresolvedCount > 0 ? [`${box20CodeAQUnresolvedCount} partnership K-1 box 20 code AQ values remain unresolved.`] : []),
      'Schedule SE line 1b remains undetermined: the inventory does not capture the date each CRP payment was received or Social Security retirement/disability benefit status on that date, and it does not include CRP payments reported on Schedule F.',
      ...(year === 2026 ? ['The 2026 Schedule K-1 is draft-only and its year-specific partner instructions are unavailable; this record cannot support a tax calculation.'] : []),
      'A source match only confirms the submitted inventory against the selected documents. It cannot prove that no partnership K-1 was omitted, decide farm attribution, or determine deductible self-employment earnings.',
    ];
    return {
      taxYear,
      sourceState: PHASE3_FARM_K1_AUTHORITIES[year].sourceState,
      loadStatus: 'loaded',
      currentStatus: facts.coverageStatus === 'unresolved' && current ? 'unresolved' : currentStatus,
      coverageStatus: facts.coverageStatus,
      statementCount: statements.length,
      entryCount: facts.entries.length,
      farmEntryCount: farmEntries.length,
      unresolvedFarmClassificationCount,
      box20CodeAQReportedCount,
      box20CodeAQBlankCount,
      box20CodeAQUnresolvedCount,
      box20CodeAQMissingFromLegacyCount,
      currentReviewMatch: Boolean(current && latestReview?.review_outcome === 'reviewer_matches_source'
        && facts.coverageStatus.startsWith('complete_') && unresolvedFarmClassificationCount === 0),
      sourceDocumentCount: documentIds.length,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers,
    };
  } catch {
    return emptySummary(taxYear, 'unavailable', 'unavailable', 'Farm K-1 inventory statements, independent reviews, or private source documents could not be loaded and revalidated.');
  }
}

