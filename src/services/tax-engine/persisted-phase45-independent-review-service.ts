import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getPhase45ReviewField,
  getPhase45ReviewFields,
  PHASE45_INDEPENDENT_REVIEW_TABLES,
  phase45ReportedValueDigest,
  phase45SourceKind,
  type Phase45IndependentSourceReviewSummary,
  type Phase45IndependentReviewOutcome,
  type Phase45SourceTable,
} from '@/engines/tax/accuracy/phase45-independent-review-contract';
import type { Database } from '@/types/database';
import { readPersistedRows } from './persisted-row-pagination';

type Row = Record<string, unknown>;

export interface PersistedPhase45IndependentReviewSnapshot {
  readonly summary: Phase45IndependentSourceReviewSummary;
}

function unavailableSummary(blockers: readonly string[] = []): Phase45IndependentSourceReviewSummary {
  return {
    loadStatus: 'unavailable',
    linkedSourceCount: null,
    currentComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    staleComparisonCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [
      'Separate-account Phase 3/4/5 source comparison history could not be securely loaded; no independent comparison evidence was used.',
      ...blockers,
    ],
  };
}

function validDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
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

function reviewOutcome(value: unknown): value is Phase45IndependentReviewOutcome {
  return value === 'reviewer_matches_source'
    || value === 'reviewer_conflicts_with_source'
    || value === 'reviewer_unable_to_reconcile';
}

function key(table: string, recordId: string, artifactId: string, field: string): string {
  return `${table}:${recordId}:${artifactId}:${field}`;
}

/**
 * Counts latest owner-scoped Phase 3/4/5 field comparisons only. The result
 * never exposes reported values, observations, reviewer identities, or digests
 * and cannot promote any fact to calculation-grade status.
 */
export async function loadPersistedPhase45IndependentReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly businesses: readonly Row[];
  readonly recordsByTable: Readonly<Partial<Record<Phase45SourceTable, readonly Row[]>>>;
  readonly sourceArtifacts: {
    readonly loadStatus: 'loaded' | 'unavailable';
    readonly records: readonly Row[];
  };
}): Promise<PersistedPhase45IndependentReviewSnapshot> {
  if (input.sourceArtifacts.loadStatus !== 'loaded') {
    return { summary: unavailableSummary([
      'Tax-year source artifacts are unavailable for independent Phase 3/4/5 comparison reconciliation.',
    ]) };
  }

  try {
    const blockers: string[] = [];
    const currentValueDigests = new Map<string, string>();
    const recordsByKey = new Map<string, Row>();
    const businessById = new Map<string, Row>();
    for (const business of input.businesses) {
      const id = typeof business.id === 'string' ? business.id : '';
      if (!id || businessById.has(id)) {
        blockers.push('The Phase 3/4/5 review snapshot contains a missing or duplicate business identity.');
        continue;
      }
      businessById.set(id, business);
    }

    for (const table of PHASE45_INDEPENDENT_REVIEW_TABLES) {
      const seen = new Set<string>();
      for (const [index, record] of (input.recordsByTable[table] ?? []).entries()) {
        const recordId = typeof record.id === 'string' ? record.id : '';
        if (!recordId || seen.has(recordId)
          || record.tax_profile_id !== input.taxProfileId
          || Number(record.tax_year) !== input.taxYear) {
          blockers.push(`${table} contains a missing, duplicate, or owner/year-mismatched row that cannot be independently compared.`);
          continue;
        }
        seen.add(recordId);
        if (table === 'tax_businesses'
          && record.recipient !== 'primary'
          && record.recipient !== 'spouse') {
          blockers.push(`tax_businesses row ${index + 1} has no valid primary/spouse recipient claim for independent comparison.`);
        }
        if (table === 'tax_self_employed_insurance' || table === 'tax_self_employed_retirement') {
          const businessId = record.business_id;
          const business = typeof businessId === 'string' ? businessById.get(businessId) : undefined;
          if (businessId !== null && businessId !== undefined
            && (typeof businessId !== 'string'
              || !business
              || business.tax_profile_id !== input.taxProfileId
              || Number(business.tax_year) !== input.taxYear)) {
            blockers.push(`${table} row ${index + 1} has a missing or owner/year-mismatched business link.`);
            continue;
          }
        }
        recordsByKey.set(`${table}:${recordId}`, record);
        for (const field of getPhase45ReviewFields(table)) {
          const digest = phase45ReportedValueDigest({
            taxProfileId: input.taxProfileId,
            taxYear: input.taxYear,
            sourceRecordTable: table,
            sourceRecordId: recordId,
            sourceField: field.field,
            value: record[field.field],
          });
          if (digest) currentValueDigests.set(`${table}:${recordId}:${field.field}`, digest);
        }
      }
    }

    const artifactById = new Map<string, Row>();
    for (const artifact of input.sourceArtifacts.records) {
      if (artifact.source_record_table === null || artifact.source_record_table === undefined
        || typeof artifact.source_record_table !== 'string'
        || !PHASE45_INDEPENDENT_REVIEW_TABLES.includes(artifact.source_record_table as Phase45SourceTable)) continue;
      const id = typeof artifact.id === 'string' ? artifact.id : '';
      const table = artifact.source_record_table;
      const recordId = typeof artifact.source_record_id === 'string' ? artifact.source_record_id : '';
      const record = recordsByKey.get(`${table}:${recordId}`);
      const expectedKind = phase45SourceKind(table);
      const structurallyValid = Boolean(id)
        && !artifactById.has(id)
        && artifact.tax_profile_id === input.taxProfileId
        && Number(artifact.tax_year) === input.taxYear
        && artifact.source_record_id === recordId
        && artifact.source_kind === expectedKind
        && artifact.evidence_status === 'uploaded_needs_review'
        && artifact.created_by === input.ownerUserId
        && artifact.document_owner_user_id === input.ownerUserId
        && record !== undefined
        && record.tax_profile_id === input.taxProfileId
        && Number(record.tax_year) === input.taxYear
        && validDigest(artifact.sha256_at_link)
        && artifact.sha256_at_link === artifact.document_checksum_sha256;
      if (!structurallyValid) {
        blockers.push('One or more Phase 3/4/5 source links did not match the owner, year, exact persisted row, source category, or immutable document checksum.');
        continue;
      }
      artifactById.set(id, artifact);
    }

    const reviews = await readPersistedRows(
      input.supabase,
      'tax_phase45_independent_reviews',
      'id,review_sequence,tax_profile_id,tax_year,source_record_table,source_record_id,source_artifact_id,source_field,reported_value_sha256,observed_value_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by',
      [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: input.taxYear },
      ],
      { orderColumn: 'review_sequence' },
    );

    const latestByKey = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
    const seenReviewIds = new Set<string>();
    for (const [index, row] of reviews.entries()) {
      const id = typeof row.id === 'string' ? row.id : '';
      const table = typeof row.source_record_table === 'string' ? row.source_record_table : '';
      const recordId = typeof row.source_record_id === 'string' ? row.source_record_id : '';
      const artifactId = typeof row.source_artifact_id === 'string' ? row.source_artifact_id : '';
      const field = typeof row.source_field === 'string' ? row.source_field : '';
      const digest = row.reported_value_sha256;
      const observed = row.observed_value_sha256;
      const outcome = row.review_outcome;
      const sequence = integerSequence(row.review_sequence);
      const artifact = artifactById.get(artifactId);
      const fact = recordsByKey.get(`${table}:${recordId}`);
      const fieldAllowed = getPhase45ReviewField(table, field) !== null;
      const observationValid = reviewOutcome(outcome)
        && (outcome === 'reviewer_unable_to_reconcile'
          ? observed === null
          : validDigest(observed)
            && (outcome === 'reviewer_matches_source'
              ? observed === digest
              : observed !== digest));
      if (!id || seenReviewIds.has(id) || sequence === null
        || row.tax_profile_id !== input.taxProfileId
        || Number(row.tax_year) !== input.taxYear
        || typeof row.reviewed_by !== 'string'
        || row.reviewed_by === input.ownerUserId
        || row.reviewer_role !== 'tax-reviewer'
        || !fieldAllowed
        || !validDigest(digest)
        || !validDigest(row.source_document_sha256)
        || !artifact || artifact.source_record_table !== table
        || artifact.source_record_id !== recordId
        || !fact
        || !observationValid) {
        blockers.push(`Phase 3/4/5 independent comparison ${index + 1} has an invalid owner, year, field, reviewer, source link, digest, or outcome.`);
        continue;
      }
      seenReviewIds.add(id);
      const reviewKey = key(table, recordId, artifactId, field);
      const previous = latestByKey.get(reviewKey);
      if (previous && sequence <= previous.sequence) {
        blockers.push('Phase 3/4/5 comparison history contains duplicate or non-increasing review sequence values.');
        continue;
      }
      latestByKey.set(reviewKey, { row, sequence });
      if (row.source_document_sha256 !== artifact.sha256_at_link) {
        blockers.push('A Phase 3/4/5 comparison references a different document digest than its linked source artifact.');
      }
    }

    let currentComparisonCount = 0;
    let currentMatchCount = 0;
    let currentConflictCount = 0;
    let currentUnreconciledCount = 0;
    let staleComparisonCount = 0;
    for (const [reviewKey, latest] of latestByKey) {
      const row = latest.row;
      const table = String(row.source_record_table);
      const recordId = String(row.source_record_id);
      const artifactId = String(row.source_artifact_id);
      const field = String(row.source_field);
      const artifact = artifactById.get(artifactId);
      const currentDigest = currentValueDigests.get(`${table}:${recordId}:${field}`);
      if (!artifact || !currentDigest
        || currentDigest !== row.reported_value_sha256
        || artifact.sha256_at_link !== row.source_document_sha256) {
        staleComparisonCount += 1;
        continue;
      }
      currentComparisonCount += 1;
      if (row.review_outcome === 'reviewer_matches_source') currentMatchCount += 1;
      else if (row.review_outcome === 'reviewer_conflicts_with_source') currentConflictCount += 1;
      else if (row.review_outcome === 'reviewer_unable_to_reconcile') currentUnreconciledCount += 1;
      else blockers.push(`Phase 3/4/5 comparison ${reviewKey} has an unsupported outcome.`);
    }

    if (currentConflictCount > 0) blockers.push(`${currentConflictCount} current Phase 3/4/5 comparison(s) report a conflict with the linked source.`);
    if (currentUnreconciledCount > 0) blockers.push(`${currentUnreconciledCount} current Phase 3/4/5 comparison(s) could not be reconciled to the linked source.`);
    if (staleComparisonCount > 0) blockers.push(`${staleComparisonCount} Phase 3/4/5 comparison(s) are stale because a reported field or linked document changed.`);
    if (currentMatchCount > 0) {
      blockers.push('A matching source comparison does not establish legal ownership or tax attribution, eligibility, source completeness, worksheet limits, return lines, or calculation readiness.');
    }

    return {
      summary: {
        loadStatus: 'loaded',
        linkedSourceCount: artifactById.size,
        currentComparisonCount,
        currentMatchCount,
        currentConflictCount,
        currentUnreconciledCount,
        staleComparisonCount,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: [...new Set(blockers)],
      },
    };
  } catch {
    return { summary: unavailableSummary([
      'Phase 3/4/5 source comparisons could not be reconciled against the owner-scoped persisted facts.',
    ]) };
  }
}
