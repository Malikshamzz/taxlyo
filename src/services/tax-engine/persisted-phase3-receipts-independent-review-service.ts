import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS,
  phase3ReceiptFieldDigest,
  type Phase3ReceiptIndependentReviewField,
  type Phase3ReceiptIndependentReviewOutcome,
  type Phase3ReceiptIndependentSourceReviewSummary,
} from '@/engines/tax/accuracy/phase3-receipts-independent-review-contract';
import { PHASE3_COGS_WORKPAPER_FIELDS } from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';
import type { Database } from '@/types/database';
import { readPersistedRows } from './persisted-row-pagination';
import type { Phase3CogsSourceFieldMatch } from './phase3-persisted-cogs-workpaper-adapter';

type Row = Record<string, unknown>;

export interface PersistedPhase3ReceiptIndependentReviewSnapshot {
  readonly summary: Phase3ReceiptIndependentSourceReviewSummary;
  /** Current reviewer matches retained for the server-only COGS arithmetic adapter. */
  readonly currentCogsSourceFieldMatches: readonly Phase3CogsSourceFieldMatch[];
}

function unavailableSummary(blockers: readonly string[] = []): Phase3ReceiptIndependentSourceReviewSummary {
  return {
    loadStatus: 'unavailable',
    linkedReceiptSourceCount: null,
    currentComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    staleComparisonCount: null,
    cogsWorkpaperReportedRecordCount: null,
    cogsWorkpaperCompleteRecordCount: null,
    cogsWorkpaperIncompleteRecordCount: null,
    cogsWorkpaperCurrentComparisonCount: null,
    cogsWorkpaperCurrentMatchCount: null,
    cogsWorkpaperCurrentConflictCount: null,
    cogsWorkpaperCurrentUnreconciledCount: null,
    cogsWorkpaperStaleComparisonCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [
      'Separate-account Phase 3 Schedule C receipt comparison history could not be securely loaded; no independent comparison evidence was used.',
      ...blockers,
    ],
  };
}

function loadedSummary(input: {
  readonly linkedReceiptSourceCount: number;
  readonly currentComparisonCount: number;
  readonly currentMatchCount: number;
  readonly currentConflictCount: number;
  readonly currentUnreconciledCount: number;
  readonly staleComparisonCount: number;
  readonly cogsWorkpaperReportedRecordCount: number;
  readonly cogsWorkpaperCompleteRecordCount: number;
  readonly cogsWorkpaperIncompleteRecordCount: number;
  readonly cogsWorkpaperCurrentComparisonCount: number;
  readonly cogsWorkpaperCurrentMatchCount: number;
  readonly cogsWorkpaperCurrentConflictCount: number;
  readonly cogsWorkpaperCurrentUnreconciledCount: number;
  readonly cogsWorkpaperStaleComparisonCount: number;
  readonly blockers: readonly string[];
}): Phase3ReceiptIndependentSourceReviewSummary {
  return {
    loadStatus: 'loaded',
    linkedReceiptSourceCount: input.linkedReceiptSourceCount,
    currentComparisonCount: input.currentComparisonCount,
    currentMatchCount: input.currentMatchCount,
    currentConflictCount: input.currentConflictCount,
    currentUnreconciledCount: input.currentUnreconciledCount,
    staleComparisonCount: input.staleComparisonCount,
    cogsWorkpaperReportedRecordCount: input.cogsWorkpaperReportedRecordCount,
    cogsWorkpaperCompleteRecordCount: input.cogsWorkpaperCompleteRecordCount,
    cogsWorkpaperIncompleteRecordCount: input.cogsWorkpaperIncompleteRecordCount,
    cogsWorkpaperCurrentComparisonCount: input.cogsWorkpaperCurrentComparisonCount,
    cogsWorkpaperCurrentMatchCount: input.cogsWorkpaperCurrentMatchCount,
    cogsWorkpaperCurrentConflictCount: input.cogsWorkpaperCurrentConflictCount,
    cogsWorkpaperCurrentUnreconciledCount: input.cogsWorkpaperCurrentUnreconciledCount,
    cogsWorkpaperStaleComparisonCount: input.cogsWorkpaperStaleComparisonCount,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [...new Set(input.blockers)],
  };
}

function integerSequence(value: unknown): bigint | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1) return BigInt(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    try {
      const parsed = BigInt(value);
      return parsed >= 1n ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function validDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

function getReviewField(value: unknown): Phase3ReceiptIndependentReviewField | null {
  return typeof value === 'string'
    && PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS.some((definition) => definition.field === value)
    ? value as Phase3ReceiptIndependentReviewField
    : null;
}

function getOutcome(value: unknown): Phase3ReceiptIndependentReviewOutcome | null {
  return value === 'reviewer_matches_source'
    || value === 'reviewer_conflicts_with_source'
    || value === 'reviewer_unable_to_reconcile'
    ? value
    : null;
}

function hasReportedCogsWorkpaper(record: Row): boolean {
  return record.cogs_workpaper_reported === true;
}

function cogsWorkpaperIsComplete(record: Row): boolean {
  const requiredValues = [
    'inventory_valuation_method',
    'quantities_costs_or_valuations_changed',
    'inventory_accounting_method_changed',
    'beginning_inventory_cents',
    'purchases_cents',
    'personal_use_withdrawals_cents',
    'cost_of_labor_cents',
    'labor_includes_taxpayer_services',
    'materials_and_supplies_cents',
    'other_costs_cents',
    'ending_inventory_cents',
  ];
  if (requiredValues.some((field) => record[field] === null || record[field] === undefined)) return false;

  const priorEnding = record.prior_year_ending_inventory_cents;
  const priorNotApplicableReason = record.prior_year_ending_inventory_not_applicable_reason;
  if ((priorEnding === null || priorEnding === undefined)
    === (typeof priorNotApplicableReason !== 'string' || priorNotApplicableReason.trim().length === 0)) return false;
  if (priorEnding !== null && priorEnding !== undefined && priorNotApplicableReason !== null && priorNotApplicableReason !== undefined) return false;

  if (record.inventory_valuation_method === 'other'
    && (typeof record.other_inventory_valuation_method_explanation !== 'string'
      || record.other_inventory_valuation_method_explanation.trim().length === 0)) return false;
  if (record.quantities_costs_or_valuations_changed === true
    && (typeof record.quantities_costs_or_valuations_change_explanation !== 'string'
      || record.quantities_costs_or_valuations_change_explanation.trim().length === 0)) return false;
  if (typeof priorEnding === 'number' && typeof record.beginning_inventory_cents === 'number'
    && priorEnding !== record.beginning_inventory_cents
    && (typeof record.beginning_inventory_difference_explanation !== 'string'
      || record.beginning_inventory_difference_explanation.trim().length === 0)) return false;
  return true;
}

function keyOf(receiptId: string, artifactId: string, field: string): string {
  return `${receiptId}:${artifactId}:${field}`;
}

/**
 * Summarizes latest reviewer comparisons for persisted Schedule C receipt
 * and Part III workpaper fields. It returns counts and blockers only; it
 * never marks a receipt value verified or feeds it into a calculation.
 */
export async function loadPersistedPhase3ReceiptIndependentReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly receiptRecords: readonly Row[];
  readonly businesses: readonly Row[];
  readonly sourceArtifacts: {
    readonly loadStatus: 'loaded' | 'unavailable';
    readonly records: readonly Row[];
  };
}): Promise<PersistedPhase3ReceiptIndependentReviewSnapshot> {
  if (input.sourceArtifacts.loadStatus !== 'loaded') {
    return {
      summary: unavailableSummary([
        'Tax-year source artifacts are unavailable for independent Phase 3 receipt comparison reconciliation.',
      ]),
      currentCogsSourceFieldMatches: [],
    };
  }

  const blockers: string[] = [];
  const businessesById = new Map<string, Row>();
  for (const business of input.businesses ?? []) {
    const id = typeof business.id === 'string' ? business.id : '';
    if (!id || businessesById.has(id)
      || business.tax_profile_id !== input.taxProfileId
      || Number(business.tax_year) !== input.taxYear) {
      blockers.push('The Phase 3 business snapshot contains a missing, duplicate, or mismatched business identity.');
      continue;
    }
    businessesById.set(id, business);
  }

  const receiptsById = new Map<string, Row>();
  for (const record of input.receiptRecords ?? []) {
    const id = typeof record.id === 'string' ? record.id : '';
    const businessId = typeof record.business_id === 'string' ? record.business_id : '';
    const business = businessesById.get(businessId);
    if (!id || receiptsById.has(id)
      || record.tax_profile_id !== input.taxProfileId
      || !business || business.tax_profile_id !== input.taxProfileId) {
      blockers.push('The persisted Schedule C receipt snapshot contains a missing, duplicate, or mismatched business record.');
      continue;
    }
    receiptsById.set(id, record);
  }

  const cogsWorkpaperRecords = input.taxYear === 2025
    ? [...receiptsById.values()].filter(hasReportedCogsWorkpaper)
    : [];
  const cogsWorkpaperReportedRecordCount = cogsWorkpaperRecords.length;
  const cogsWorkpaperCompleteRecordCount = cogsWorkpaperRecords.filter(cogsWorkpaperIsComplete).length;
  const cogsWorkpaperIncompleteRecordCount = cogsWorkpaperReportedRecordCount - cogsWorkpaperCompleteRecordCount;
  if (cogsWorkpaperIncompleteRecordCount > 0) {
    blockers.push(`${cogsWorkpaperIncompleteRecordCount} reported Schedule C Part III workpaper(s) have missing or inconsistent required inputs.`);
  }

  const supersessionRows = await readPersistedRows(
    input.supabase,
    'tax_phase3_fact_intake_events',
    'supersedes_source_record_id',
    [
      { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
      { column: 'tax_year', operator: 'eq', value: input.taxYear },
      { column: 'supersedes_source_record_table', operator: 'eq', value: 'tax_business_receipts' },
    ],
  );
  const supersededReceiptIds = new Set<string>();
  for (const event of supersessionRows) {
    if (typeof event.supersedes_source_record_id !== 'string' || event.supersedes_source_record_id.length === 0) {
      blockers.push('A Phase 3 receipt correction event has a malformed superseded record identity.');
    } else {
      supersededReceiptIds.add(event.supersedes_source_record_id);
    }
  }

  const relevantArtifacts = input.sourceArtifacts.records.filter(
    (artifact) => artifact.source_record_table === 'tax_business_receipts'
      && !supersededReceiptIds.has(String(artifact.source_record_id)),
  );
  const artifactsById = new Map<string, Row>();
  for (const artifact of relevantArtifacts) {
    const id = typeof artifact.id === 'string' ? artifact.id : '';
    const receiptId = typeof artifact.source_record_id === 'string' ? artifact.source_record_id : '';
    const record = receiptsById.get(receiptId);
    const structurallyValid = id.length > 0
      && !artifactsById.has(id)
      && artifact.tax_profile_id === input.taxProfileId
      && Number(artifact.tax_year) === input.taxYear
      && artifact.source_kind === 'schedule_c'
      && artifact.evidence_status === 'uploaded_needs_review'
      && artifact.created_by === input.ownerUserId
      && artifact.document_owner_user_id === input.ownerUserId
      && record !== undefined
      && record.id === receiptId
      && validDigest(artifact.sha256_at_link)
      && artifact.sha256_at_link === artifact.document_checksum_sha256;
    if (!structurallyValid) {
      blockers.push('One or more Phase 3 receipt source links did not match the owner, year, receipt row, business, or immutable document checksum.');
      continue;
    }
    artifactsById.set(id, artifact);
  }

  if (artifactsById.size === 0) {
    if (cogsWorkpaperReportedRecordCount > 0) {
      blockers.push('Reported Schedule C Part III workpaper fields have no valid linked source document for independent comparison.');
    }
    return {
      summary: loadedSummary({
        linkedReceiptSourceCount: 0,
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        cogsWorkpaperReportedRecordCount,
        cogsWorkpaperCompleteRecordCount,
        cogsWorkpaperIncompleteRecordCount,
        cogsWorkpaperCurrentComparisonCount: 0,
        cogsWorkpaperCurrentMatchCount: 0,
        cogsWorkpaperCurrentConflictCount: 0,
        cogsWorkpaperCurrentUnreconciledCount: 0,
        cogsWorkpaperStaleComparisonCount: 0,
        blockers,
      }),
      currentCogsSourceFieldMatches: [],
    };
  }

  try {
    const reviewRows = await readPersistedRows(
      input.supabase,
      'tax_phase3_receipts_independent_reviews',
      'id,review_sequence,tax_profile_id,tax_year,receipt_record_id,source_artifact_id,source_field,reported_value_sha256,observed_value_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by',
      [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: input.taxYear },
      ],
      { orderColumn: 'review_sequence' },
    );

    const latestCandidates = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
    const invalidLatestKeys = new Set<string>();
    const seenReviewIds = new Set<string>();
    for (const row of reviewRows) {
      const id = typeof row.id === 'string' ? row.id : '';
      const receiptId = typeof row.receipt_record_id === 'string' ? row.receipt_record_id : '';
      const artifactId = typeof row.source_artifact_id === 'string' ? row.source_artifact_id : '';
      const field = getReviewField(row.source_field);
      const key = receiptId && artifactId && field ? keyOf(receiptId, artifactId, field) : null;
      const sequence = integerSequence(row.review_sequence);
      if (!id || seenReviewIds.has(id)) {
        blockers.push('One or more Phase 3 receipt comparisons have a missing or duplicate identity.');
        if (key) invalidLatestKeys.add(key);
        continue;
      }
      seenReviewIds.add(id);
      if (!key || !sequence) {
        blockers.push('One or more Phase 3 receipt comparisons have an invalid source field or review sequence.');
        if (key) invalidLatestKeys.add(key);
        continue;
      }
      const previous = latestCandidates.get(key);
      if (previous && previous.sequence === sequence) {
        invalidLatestKeys.add(key);
        blockers.push('Phase 3 receipt comparisons contain a duplicate sequence for one artifact field.');
        continue;
      }
      if (!previous || sequence > previous.sequence) latestCandidates.set(key, { row, sequence });
    }

    let currentComparisonCount = 0;
    let currentMatchCount = 0;
    let currentConflictCount = 0;
    let currentUnreconciledCount = 0;
    let staleComparisonCount = 0;
    let cogsWorkpaperCurrentComparisonCount = 0;
    let cogsWorkpaperCurrentConflictCount = 0;
    let cogsWorkpaperCurrentUnreconciledCount = 0;
    let cogsWorkpaperStaleComparisonCount = 0;
    const cogsWorkpaperMatchedFieldKeys = new Set<string>();
    const currentCogsSourceFieldMatches: Phase3CogsSourceFieldMatch[] = [];
    for (const [key, candidate] of latestCandidates) {
      if (invalidLatestKeys.has(key)) continue;
      const { row } = candidate;
      const receiptId = String(row.receipt_record_id);
      const artifactId = String(row.source_artifact_id);
      const field = getReviewField(row.source_field);
      const record = receiptsById.get(receiptId);
      const artifact = artifactsById.get(artifactId);
      const sequence = integerSequence(row.review_sequence);
      if (supersededReceiptIds.has(receiptId)) continue;
      if (!field || !record || !artifact || !sequence
        || row.tax_profile_id !== input.taxProfileId
        || Number(row.tax_year) !== input.taxYear
        || artifact.source_record_id !== receiptId
        || row.reviewed_by === input.ownerUserId
        || typeof row.reviewed_by !== 'string'
        || row.reviewer_role !== 'tax-reviewer') {
        blockers.push('One or more Phase 3 receipt comparisons did not match the owner, year, reviewer role, receipt row, or linked source.');
        continue;
      }

      const expectedReportedDigest = phase3ReceiptFieldDigest({
        taxProfileId: input.taxProfileId,
        taxYear: input.taxYear,
        receiptRecordId: receiptId,
        sourceField: field,
        value: record[field],
      });
      const sourceDigest = artifact.sha256_at_link;
      const observedDigest = row.observed_value_sha256;
      if (!validDigest(sourceDigest)
        || sourceDigest !== artifact.document_checksum_sha256
        || expectedReportedDigest === null
        || !validDigest(row.reported_value_sha256)
        || !validDigest(row.source_document_sha256)) {
        blockers.push('One or more Phase 3 receipt comparisons have an invalid amount, source document, or comparison digest.');
        continue;
      }
      if (row.reported_value_sha256 !== expectedReportedDigest || row.source_document_sha256 !== sourceDigest) {
        staleComparisonCount += 1;
        if (PHASE3_COGS_WORKPAPER_FIELDS.some((definition) => definition.column === field)) {
          cogsWorkpaperStaleComparisonCount += 1;
        }
        blockers.push('One or more latest Phase 3 receipt comparisons are stale because the saved amount or linked document digest changed after review.');
        continue;
      }

      const outcome = getOutcome(row.review_outcome);
      const outcomeValid = outcome !== null
        && (outcome === 'reviewer_unable_to_reconcile'
          ? observedDigest === null
          : validDigest(observedDigest)
            && (outcome === 'reviewer_matches_source'
              ? observedDigest === expectedReportedDigest
              : observedDigest !== expectedReportedDigest));
      if (!outcomeValid) {
        blockers.push('One or more Phase 3 receipt comparisons have an inconsistent outcome and observation digest.');
        continue;
      }

      currentComparisonCount += 1;
      const isCogsWorkpaperField = PHASE3_COGS_WORKPAPER_FIELDS.some((definition) => definition.column === field);
      const isCogsLine42Field = field === 'cost_of_goods_sold_cents';
      if (isCogsWorkpaperField) cogsWorkpaperCurrentComparisonCount += 1;
      if (outcome === 'reviewer_matches_source') currentMatchCount += 1;
      if (outcome === 'reviewer_matches_source' && isCogsWorkpaperField) cogsWorkpaperMatchedFieldKeys.add(`${receiptId}:${field}`);
      if (outcome === 'reviewer_matches_source' && (isCogsWorkpaperField || isCogsLine42Field)) {
        currentCogsSourceFieldMatches.push({
          receiptRecordId: receiptId,
          sourceArtifactId: artifactId,
          sourceField: field,
        });
      }
      if (outcome === 'reviewer_conflicts_with_source') {
        currentConflictCount += 1;
        if (isCogsWorkpaperField) cogsWorkpaperCurrentConflictCount += 1;
      }
      if (outcome === 'reviewer_unable_to_reconcile') {
        currentUnreconciledCount += 1;
        if (isCogsWorkpaperField) cogsWorkpaperCurrentUnreconciledCount += 1;
      }
    }

    const expectedCogsWorkpaperFieldMatches = cogsWorkpaperReportedRecordCount * PHASE3_COGS_WORKPAPER_FIELDS.length;
    if (cogsWorkpaperReportedRecordCount > 0
      && cogsWorkpaperMatchedFieldKeys.size < expectedCogsWorkpaperFieldMatches) {
      blockers.push(`${expectedCogsWorkpaperFieldMatches - cogsWorkpaperMatchedFieldKeys.size} reported Schedule C Part III workpaper field(s) do not have a current independent source match.`);
    }

    if (artifactsById.size > 0 && currentComparisonCount === 0 && staleComparisonCount === 0) {
      blockers.push('Linked Phase 3 receipt documents have no current field-level comparisons; a document link alone does not compare any receipt amount.');
    }
    if (staleComparisonCount > 0) blockers.push(`${staleComparisonCount} latest Phase 3 receipt comparison(s) are stale and require a new review.`);
    if (currentConflictCount > 0) blockers.push(`${currentConflictCount} current Phase 3 receipt comparison(s) report a conflict with the linked source.`);
    if (currentUnreconciledCount > 0) blockers.push(`${currentUnreconciledCount} current Phase 3 receipt comparison(s) could not be reconciled to the linked source.`);
    if (currentComparisonCount > 0) {
      blockers.push('Selected Phase 3 receipt amount comparisons do not establish gross-receipts completeness, information-return classification, expense treatment, Schedule C net profit, or Schedule SE tax.');
    }

    return {
      summary: loadedSummary({
        linkedReceiptSourceCount: artifactsById.size,
        currentComparisonCount,
        currentMatchCount,
        currentConflictCount,
        currentUnreconciledCount,
        staleComparisonCount,
        cogsWorkpaperReportedRecordCount,
        cogsWorkpaperCompleteRecordCount,
        cogsWorkpaperIncompleteRecordCount,
        cogsWorkpaperCurrentComparisonCount,
        cogsWorkpaperCurrentMatchCount: cogsWorkpaperMatchedFieldKeys.size,
        cogsWorkpaperCurrentConflictCount,
        cogsWorkpaperCurrentUnreconciledCount,
        cogsWorkpaperStaleComparisonCount,
        blockers,
      }),
      currentCogsSourceFieldMatches,
    };
  } catch {
    return {
      summary: unavailableSummary([
        'The Phase 3 Schedule C receipt independent-review ledger query failed or returned an invalid page.',
      ]),
      currentCogsSourceFieldMatches: [],
    };
  }
}
