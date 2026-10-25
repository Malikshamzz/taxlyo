import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  phase2W2ReportedValueDigest,
  type Phase2W2IndependentReviewOutcome,
  type Phase2W2IndependentReviewField,
  type Phase2W2IndependentSourceReviewSummary,
} from '@/engines/tax/accuracy/phase2-w2-independent-review-contract';
import { PHASE2_W2_INDEPENDENT_REVIEW_FIELDS } from '@/engines/tax/accuracy/phase2-w2-review-fields';
import type { Database } from '@/types/database';
import { readPersistedRows } from './persisted-row-pagination';

type Row = Record<string, unknown>;

export interface PersistedPhase2W2IndependentReviewSnapshot {
  readonly summary: Phase2W2IndependentSourceReviewSummary;
  /** Internal source bindings for downstream review services; never serialize these IDs. */
  readonly linkedW2Artifacts: readonly {
    readonly w2RecordId: string;
    readonly sourceArtifactId: string;
  }[];
  /** Only latest, current, matching comparisons are included. */
  readonly currentMatchingReviews: readonly {
    readonly w2RecordId: string;
    readonly sourceArtifactId: string;
    readonly sourceField: Phase2W2IndependentReviewField;
    readonly reviewId: string;
  }[];
}

function unavailableSummary(blockers: readonly string[] = []): Phase2W2IndependentSourceReviewSummary {
  return {
    loadStatus: 'unavailable',
    linkedW2SourceCount: null,
    currentComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    staleComparisonCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [
      'Separate-account Phase 2 W-2 comparison history could not be securely loaded; no independent comparison evidence was used.',
      ...blockers,
    ],
  };
}

function loadedSummary(input: {
  readonly linkedW2SourceCount: number;
  readonly currentComparisonCount: number;
  readonly currentMatchCount: number;
  readonly currentConflictCount: number;
  readonly currentUnreconciledCount: number;
  readonly staleComparisonCount: number;
  readonly blockers: readonly string[];
}): Phase2W2IndependentSourceReviewSummary {
  return {
    loadStatus: 'loaded',
    linkedW2SourceCount: input.linkedW2SourceCount,
    currentComparisonCount: input.currentComparisonCount,
    currentMatchCount: input.currentMatchCount,
    currentConflictCount: input.currentConflictCount,
    currentUnreconciledCount: input.currentUnreconciledCount,
    staleComparisonCount: input.staleComparisonCount,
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

function getReviewField(value: unknown): Phase2W2IndependentReviewField | null {
  return typeof value === 'string'
    && PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.some((definition) => definition.field === value)
    ? value as Phase2W2IndependentReviewField
    : null;
}

function digestStoredW2Value(
  w2RecordId: string,
  field: Phase2W2IndependentReviewField,
  record: Row,
): string | null {
  const definition = PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.find((candidate) => candidate.field === field);
  if (!definition) return null;
  const raw = record[field];
  if (definition.valueType === 'text') {
    if (raw === null) {
      return phase2W2ReportedValueDigest({ w2RecordId, sourceField: field, valueText: null });
    }
    return typeof raw === 'string'
      ? phase2W2ReportedValueDigest({ w2RecordId, sourceField: field, valueText: raw })
      : null;
  }
  if (definition.valueType === 'occupation_codes') {
    if (raw === null) {
      return phase2W2ReportedValueDigest({ w2RecordId, sourceField: field, valueCodes: null });
    }
    if (!Array.isArray(raw)
      || raw.length > 2
      || raw.some((code) => typeof code !== 'string' || !/^\d{3}$/.test(code))
      || new Set(raw).size !== raw.length) return null;
    return phase2W2ReportedValueDigest({ w2RecordId, sourceField: field, valueCodes: raw as readonly string[] });
  }
  if (raw === null) {
    const nullableFields: ReadonlySet<Phase2W2IndependentReviewField> = new Set([
      'box8_allocated_tips_cents',
      'box12_code_tp_tips_cents',
      'employer_name',
      'employer_ein',
      'box14_rrta_compensation_cents',
      'box14_additional_medicare_tax_withheld_cents',
    ]);
    return nullableFields.has(field)
      ? phase2W2ReportedValueDigest({ w2RecordId, sourceField: field, valueCents: null })
      : null;
  }
  const value = typeof raw === 'number'
    ? raw
    : typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  return Number.isSafeInteger(value) && value >= 0
    ? phase2W2ReportedValueDigest({ w2RecordId, sourceField: field, valueCents: value })
    : null;
}

function reviewKey(w2RecordId: string, artifactId: string, field: string): string {
  return `${w2RecordId}:${artifactId}:${field}`;
}

function isOutcome(value: unknown): value is Phase2W2IndependentReviewOutcome {
  return value === 'reviewer_matches_source'
    || value === 'reviewer_conflicts_with_source'
    || value === 'reviewer_unable_to_reconcile';
}

/**
 * Summarizes the latest owner-scoped W-2 box comparisons for return readiness.
 * Only counts and blockers leave this server-only function. No review outcome
 * changes a saved W-2 fact or authorizes tax calculation.
 */
export async function loadPersistedPhase2W2IndependentReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly w2Records: readonly Row[];
  readonly sourceArtifacts: {
    readonly loadStatus: 'loaded' | 'unavailable';
    readonly records: readonly Row[];
  };
}): Promise<PersistedPhase2W2IndependentReviewSnapshot> {
  if (input.sourceArtifacts.loadStatus !== 'loaded') {
    return {
      summary: unavailableSummary([
        'Tax-year source artifacts are unavailable for independent W-2 comparison reconciliation.',
      ]),
      linkedW2Artifacts: [],
      currentMatchingReviews: [],
    };
  }

  const blockers: string[] = [];
  const w2RecordsById = new Map<string, Row>();
  for (const record of input.w2Records) {
    const id = typeof record.id === 'string' ? record.id : '';
    if (!id || record.tax_profile_id !== input.taxProfileId || w2RecordsById.has(id)) {
      blockers.push('The persisted W-2 snapshot contains a missing, duplicate, or mismatched record identity.');
      continue;
    }
    w2RecordsById.set(id, record);
  }

  const relevantArtifacts = input.sourceArtifacts.records.filter(
    (artifact) => artifact.source_record_table === 'tax_w2_records',
  );
  const artifactsById = new Map<string, Row>();
  for (const artifact of relevantArtifacts) {
    const id = typeof artifact.id === 'string' ? artifact.id : '';
    const w2RecordId = typeof artifact.source_record_id === 'string' ? artifact.source_record_id : '';
    const record = w2RecordsById.get(w2RecordId);
    const structurallyValid = id.length > 0
      && !artifactsById.has(id)
      && artifact.tax_profile_id === input.taxProfileId
      && Number(artifact.tax_year) === input.taxYear
      && artifact.source_kind === 'w2'
      && artifact.evidence_status === 'uploaded_needs_review'
      && artifact.created_by === input.ownerUserId
      && artifact.document_owner_user_id === input.ownerUserId
      && record !== undefined
      && record.id === w2RecordId
      && validDigest(artifact.sha256_at_link)
      && artifact.sha256_at_link === artifact.document_checksum_sha256;
    if (!structurallyValid) {
      blockers.push('One or more Phase 2 W-2 source links did not match the owner, year, W-2 row, or immutable document checksum.');
      continue;
    }
    artifactsById.set(id, artifact);
  }

  if (artifactsById.size === 0) {
    return {
      summary: loadedSummary({
        linkedW2SourceCount: 0,
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        blockers,
      }),
      linkedW2Artifacts: [],
      currentMatchingReviews: [],
    };
  }

  try {
    const reviewRows = await readPersistedRows(
      input.supabase,
      'tax_phase2_w2_independent_reviews',
      'id,review_sequence,tax_profile_id,tax_year,w2_record_id,source_artifact_id,source_field,reported_value_sha256,observed_value_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by',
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
      const w2RecordId = typeof row.w2_record_id === 'string' ? row.w2_record_id : '';
      const artifactId = typeof row.source_artifact_id === 'string' ? row.source_artifact_id : '';
      const fieldName = typeof row.source_field === 'string' ? row.source_field : '';
      const field = getReviewField(fieldName);
      const definition = PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.find((candidate) => candidate.field === field);
      const fieldAppliesToYear = definition?.taxYear === undefined || definition.taxYear === input.taxYear;
      const key = w2RecordId && artifactId && field && fieldAppliesToYear ? reviewKey(w2RecordId, artifactId, fieldName) : null;
      const sequence = integerSequence(row.review_sequence);
      if (!id || seenReviewIds.has(id)) {
        blockers.push('One or more Phase 2 W-2 comparisons have a missing or duplicate identity.');
        if (key) invalidLatestKeys.add(key);
        continue;
      }
      seenReviewIds.add(id);
      if (!key || !sequence) {
        blockers.push('One or more Phase 2 W-2 comparisons have an invalid source field or review sequence.');
        if (key) invalidLatestKeys.add(key);
        continue;
      }
      const previous = latestCandidates.get(key);
      if (previous && previous.sequence === sequence) {
        invalidLatestKeys.add(key);
        blockers.push('Phase 2 W-2 comparisons contain a duplicate sequence for one artifact field.');
        continue;
      }
      if (!previous || sequence > previous.sequence) latestCandidates.set(key, { row, sequence });
    }

    let currentComparisonCount = 0;
    let currentMatchCount = 0;
    let currentConflictCount = 0;
    let currentUnreconciledCount = 0;
    let staleComparisonCount = 0;
    const currentMatchingReviews: PersistedPhase2W2IndependentReviewSnapshot['currentMatchingReviews'][number][] = [];
    for (const [key, candidate] of latestCandidates) {
      if (invalidLatestKeys.has(key)) continue;
      const { row } = candidate;
      const w2RecordId = String(row.w2_record_id);
      const artifactId = String(row.source_artifact_id);
      const fieldName = String(row.source_field);
      const field = getReviewField(fieldName);
      const definition = PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.find((candidate) => candidate.field === field);
      const record = w2RecordsById.get(w2RecordId);
      const artifact = artifactsById.get(artifactId);
      const sequence = integerSequence(row.review_sequence);
      if (!field || !definition || (definition.taxYear !== undefined && definition.taxYear !== input.taxYear)
        || !record || !artifact || !sequence
        || row.tax_profile_id !== input.taxProfileId
        || Number(row.tax_year) !== input.taxYear
        || artifact.source_record_id !== w2RecordId
        || row.reviewed_by === input.ownerUserId
        || typeof row.reviewed_by !== 'string'
        || row.reviewer_role !== 'tax-reviewer') {
        blockers.push('One or more Phase 2 W-2 comparisons did not match the owner, year, reviewer role, W-2 row, or linked source.');
        continue;
      }

      const expectedReportedDigest = digestStoredW2Value(w2RecordId, field, record);
      const sourceDigest = artifact.sha256_at_link;
      const observedDigest = row.observed_value_sha256;
      if (!validDigest(sourceDigest)
        || sourceDigest !== artifact.document_checksum_sha256
        || row.source_document_sha256 !== sourceDigest
        || expectedReportedDigest === null
        || !validDigest(row.reported_value_sha256)) {
        blockers.push('One or more Phase 2 W-2 comparisons have an invalid value, document, or comparison digest.');
        continue;
      }
      if (row.reported_value_sha256 !== expectedReportedDigest) {
        staleComparisonCount += 1;
        blockers.push('One or more latest Phase 2 W-2 comparisons are stale because the reported W-2 box changed after review.');
        continue;
      }

      const outcome = row.review_outcome;
      const outcomeValid = isOutcome(outcome)
        && (outcome === 'reviewer_unable_to_reconcile'
          ? observedDigest === null
          : validDigest(observedDigest)
            && (outcome === 'reviewer_matches_source'
              ? observedDigest === expectedReportedDigest
              : observedDigest !== expectedReportedDigest));
      if (!outcomeValid) {
        blockers.push('One or more Phase 2 W-2 comparisons have an inconsistent outcome and observation digest.');
        continue;
      }

      currentComparisonCount += 1;
      if (outcome === 'reviewer_matches_source') {
        currentMatchCount += 1;
        currentMatchingReviews.push({
          w2RecordId,
          sourceArtifactId: artifactId,
          sourceField: field,
          reviewId: String(row.id),
        });
      }
      if (outcome === 'reviewer_conflicts_with_source') currentConflictCount += 1;
      if (outcome === 'reviewer_unable_to_reconcile') currentUnreconciledCount += 1;
    }

    if (artifactsById.size > 0 && currentComparisonCount === 0 && staleComparisonCount === 0) {
      blockers.push('Linked Phase 2 W-2 documents have no current field-level comparisons; a document link alone does not verify W-2 box facts.');
    }
    if (staleComparisonCount > 0) {
      blockers.push(`${staleComparisonCount} latest Phase 2 W-2 comparison(s) are stale and require a new review.`);
    }
    if (currentConflictCount > 0) {
      blockers.push(`${currentConflictCount} current Phase 2 W-2 comparison(s) report a conflict with the linked source.`);
    }
    if (currentUnreconciledCount > 0) {
      blockers.push(`${currentUnreconciledCount} current Phase 2 W-2 comparison(s) could not be reconciled to the linked source.`);
    }
    if (currentComparisonCount > 0) {
      blockers.push('Selected Phase 2 W-2 source-field comparisons do not verify compensation classification, tax treatment, eligibility, source completeness, or complete payroll liability.');
    }

    return {
      summary: loadedSummary({
        linkedW2SourceCount: artifactsById.size,
        currentComparisonCount,
        currentMatchCount,
        currentConflictCount,
        currentUnreconciledCount,
        staleComparisonCount,
        blockers,
      }),
      linkedW2Artifacts: [...artifactsById.values()].flatMap((artifact) => (
        typeof artifact.source_record_id === 'string' && typeof artifact.id === 'string'
          ? [{ w2RecordId: artifact.source_record_id, sourceArtifactId: artifact.id }]
          : []
      )),
      currentMatchingReviews,
    };
  } catch {
    return {
      summary: unavailableSummary([
        'The Phase 2 W-2 independent-review ledger query failed or returned an invalid page.',
      ]),
      linkedW2Artifacts: [],
      currentMatchingReviews: [],
    };
  }
}
