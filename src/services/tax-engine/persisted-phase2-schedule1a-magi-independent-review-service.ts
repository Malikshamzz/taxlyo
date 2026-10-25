import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Phase2Schedule1AMagiIndependentReviewField,
  Phase2Schedule1AMagiIndependentReviewOutcome,
  Phase2Schedule1AMagiIndependentReviewSummary,
} from '@/engines/tax/accuracy/phase2-schedule1a-magi-independent-review-contract';
import { PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS, phase2Schedule1AMagiReportedValueDigest } from '@/engines/tax/accuracy/phase2-schedule1a-magi-independent-review-contract';
import type { Database } from '@/types/database';
import { readPersistedRows } from './persisted-row-pagination';

type Row = Record<string, unknown>;

export interface PersistedPhase2Schedule1AMagiFactsRow {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly puerto_rico_excluded_income_cents: unknown;
  readonly form2555_line45_cents: unknown;
  readonly form2555_line50_cents: unknown;
  readonly form4563_line15_cents: unknown;
}

export interface PersistedPhase2Schedule1AMagiIndependentReviewSnapshot {
  readonly summary: Phase2Schedule1AMagiIndependentReviewSummary;
  /** Internal source binding, for server-side callers only. */
  readonly linkedSourceArtifactIds: readonly string[];
  /** Current matches are field names only; review IDs and digests never leave this service. */
  readonly currentMatchingFields: readonly Phase2Schedule1AMagiIndependentReviewField[];
}

function unavailableSummary(blockers: readonly string[] = []): Phase2Schedule1AMagiIndependentReviewSummary {
  return {
    loadStatus: 'unavailable',
    requiredFieldCount: 4,
    currentComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    staleComparisonCount: null,
    currentLinkedSourceCount: null,
    completeCurrentMatchSet: false,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [
      'Separate-account Schedule 1-A MAGI source comparisons could not be securely loaded; no independent comparison evidence was used.',
      ...blockers,
    ],
  };
}

function loadedSummary(input: {
  readonly currentComparisonCount: number;
  readonly currentMatchCount: number;
  readonly currentConflictCount: number;
  readonly currentUnreconciledCount: number;
  readonly staleComparisonCount: number;
  readonly currentLinkedSourceCount: number;
  readonly completeCurrentMatchSet: boolean;
  readonly blockers: readonly string[];
}): Phase2Schedule1AMagiIndependentReviewSummary {
  return {
    loadStatus: 'loaded',
    requiredFieldCount: 4,
    ...input,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [...new Set(input.blockers)],
  };
}

function parseSequence(value: unknown): bigint | null {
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

function validAmountCents(value: unknown): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed % 100 === 0 ? parsed : null;
}

function parseOutcome(value: unknown): Phase2Schedule1AMagiIndependentReviewOutcome | null {
  return value === 'reviewer_matches_source'
    || value === 'reviewer_conflicts_with_source'
    || value === 'reviewer_unable_to_reconcile'
    ? value
    : null;
}

function reviewKey(field: string, artifactId: string): string {
  return `${field}:${artifactId}`;
}

/**
 * Revalidates append-only MAGI comparisons against the current facts row and
 * checksum-matched source link. Source transcription matches remain reported
 * evidence: this function never authorizes tax calculation.
 */
export async function loadPersistedPhase2Schedule1AMagiIndependentReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly row: PersistedPhase2Schedule1AMagiFactsRow | null;
  readonly rowLoadStatus: 'loaded' | 'unavailable';
  readonly sourceArtifacts: {
    readonly loadStatus: 'loaded' | 'unavailable';
    readonly records: readonly Row[];
  };
}): Promise<PersistedPhase2Schedule1AMagiIndependentReviewSnapshot> {
  if (input.taxYear !== 2025 && input.taxYear !== 2026) {
    return {
      summary: unavailableSummary(['Independent Schedule 1-A MAGI comparisons exist only for the separate 2025 or 2026 facts paths.']),
      linkedSourceArtifactIds: [],
      currentMatchingFields: [],
    };
  }
  if (input.rowLoadStatus !== 'loaded' || input.sourceArtifacts.loadStatus !== 'loaded') {
    return {
      summary: unavailableSummary(['The current Schedule 1-A MAGI facts row or its source artifacts are unavailable.']),
      linkedSourceArtifactIds: [],
      currentMatchingFields: [],
    };
  }

  const expectedSourceTable = input.taxYear === 2025
    ? 'tax_phase2_schedule1a_magi_facts'
    : 'tax_phase2_schedule1a_2026_magi_facts';
  const blockers: string[] = [];
  const row = input.row;
  if (!row) {
    return {
      summary: loadedSummary({
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        currentLinkedSourceCount: 0,
        completeCurrentMatchSet: false,
        blockers: ['No persisted Schedule 1-A Part I MAGI facts row is available for independent source comparison.'],
      }),
      linkedSourceArtifactIds: [],
      currentMatchingFields: [],
    };
  }
  if (!row.id || row.tax_profile_id !== input.taxProfileId || Number(row.tax_year) !== input.taxYear) {
    return {
      summary: unavailableSummary(['The Schedule 1-A MAGI facts row did not match the authenticated profile and exact tax year.']),
      linkedSourceArtifactIds: [],
      currentMatchingFields: [],
    };
  }

  const fieldDigests = new Map<Phase2Schedule1AMagiIndependentReviewField, string>();
  for (const field of PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS) {
    const amount = validAmountCents(row[field.field]);
    if (amount === null) {
      blockers.push(row[field.field] === null
        ? `${field.label} is unresolved and cannot be counted as an independent source comparison.`
        : `${field.label} is malformed and cannot be independently compared.`);
      continue;
    }
    const digest = phase2Schedule1AMagiReportedValueDigest({
      taxProfileId: input.taxProfileId,
      taxYear: input.taxYear,
      sourceRecordId: row.id,
      sourceField: field.field,
      valueCents: amount,
    });
    if (!digest) {
      blockers.push(`${field.label} could not be safely fingerprinted for independent comparison.`);
      continue;
    }
    fieldDigests.set(field.field, digest);
  }

  const linkedArtifacts = input.sourceArtifacts.records.filter((artifact) => (
    artifact.source_record_table === expectedSourceTable && artifact.source_record_id === row.id
  ));
  const validArtifacts = linkedArtifacts.filter((artifact) => {
    const valid = artifact.id !== null
      && artifact.tax_profile_id === input.taxProfileId
      && Number(artifact.tax_year) === input.taxYear
      && artifact.source_record_table === expectedSourceTable
      && artifact.source_record_id === row.id
      && artifact.source_kind === 'schedule1a_magi'
      && artifact.evidence_status === 'uploaded_needs_review'
      && artifact.created_by === input.ownerUserId
      && artifact.document_owner_user_id === input.ownerUserId
      && validDigest(artifact.sha256_at_link)
      && artifact.sha256_at_link === artifact.document_checksum_sha256;
    if (!valid) blockers.push('A linked MAGI source artifact failed owner, year, facts-row, source-kind, status, or checksum validation.');
    return valid;
  });
  if (validArtifacts.length !== 1) {
    blockers.push(validArtifacts.length === 0
      ? 'One current checksum-matched Schedule 1-A MAGI source document is required.'
      : 'Multiple Schedule 1-A MAGI source documents require reconciliation before comparisons can be current.');
  }
  const currentArtifact = validArtifacts.length === 1 ? validArtifacts[0] : null;
  if (!currentArtifact || typeof currentArtifact.id !== 'string') {
    return {
      summary: loadedSummary({
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        currentLinkedSourceCount: validArtifacts.length,
        completeCurrentMatchSet: false,
        blockers,
      }),
      linkedSourceArtifactIds: validArtifacts.flatMap((artifact) => typeof artifact.id === 'string' ? [artifact.id] : []),
      currentMatchingFields: [],
    };
  }

  let reviewRows: Row[];
  try {
    reviewRows = await readPersistedRows(
      input.supabase,
      'tax_phase2_schedule1a_magi_independent_reviews',
      'id,review_sequence,tax_profile_id,tax_year,source_record_table,source_record_id,source_artifact_id,source_field,reported_value_sha256,observed_value_sha256,source_document_sha256,source_page,review_outcome,reviewer_role,reviewed_by',
      [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: input.taxYear },
      ],
      { orderColumn: 'review_sequence' },
    );
  } catch {
    return {
      summary: unavailableSummary(['The separate-account MAGI comparison ledger could not be queried.']),
      linkedSourceArtifactIds: [currentArtifact.id],
      currentMatchingFields: [],
    };
  }

  const latestByKey = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
  const seenIds = new Set<string>();
  for (const review of reviewRows) {
    if (review.source_record_id !== row.id || review.source_record_table !== expectedSourceTable) continue;
    const id = typeof review.id === 'string' ? review.id : '';
    const field = typeof review.source_field === 'string'
      && PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS.some((item) => item.field === review.source_field)
      ? review.source_field as Phase2Schedule1AMagiIndependentReviewField
      : null;
    const artifactId = typeof review.source_artifact_id === 'string' ? review.source_artifact_id : '';
    const sequence = parseSequence(review.review_sequence);
    if (!id || seenIds.has(id) || !field || !artifactId || !sequence) {
      blockers.push('One or more MAGI source comparisons have a missing or duplicate identity, field, source, or sequence.');
      continue;
    }
    seenIds.add(id);
    const key = reviewKey(field, artifactId);
    const previous = latestByKey.get(key);
    if (!previous || sequence > previous.sequence) latestByKey.set(key, { row: review, sequence });
  }

  let currentComparisonCount = 0;
  let currentMatchCount = 0;
  let currentConflictCount = 0;
  let currentUnreconciledCount = 0;
  let staleComparisonCount = 0;
  const currentMatchingFields: Phase2Schedule1AMagiIndependentReviewField[] = [];
  for (const field of PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS) {
    const latest = latestByKey.get(reviewKey(field.field, currentArtifact.id));
    if (!latest) {
      blockers.push(`No independent source comparison is recorded for ${field.label}.`);
      continue;
    }
    const review = latest.row;
    const outcome = parseOutcome(review.review_outcome);
    const observedDigest = review.observed_value_sha256;
    const reportedDigest = fieldDigests.get(field.field);
    const structurallyValid = review.tax_profile_id === input.taxProfileId
      && Number(review.tax_year) === input.taxYear
      && review.source_record_id === row.id
      && review.source_record_table === expectedSourceTable
      && review.source_artifact_id === currentArtifact.id
      && review.reviewer_role === 'tax-reviewer'
      && review.reviewed_by !== input.ownerUserId
      && typeof review.source_page === 'number'
      && Number.isSafeInteger(review.source_page)
      && review.source_page >= 1
      && review.source_page <= 300
      && validDigest(review.reported_value_sha256)
      && validDigest(review.source_document_sha256)
      && (observedDigest === null || validDigest(observedDigest))
      && outcome !== null
      && (outcome === 'reviewer_unable_to_reconcile'
        ? observedDigest === null
        : outcome === 'reviewer_matches_source'
          ? observedDigest === review.reported_value_sha256
          : observedDigest !== null && observedDigest !== review.reported_value_sha256);
    if (!structurallyValid || !reportedDigest) {
      blockers.push(`The latest independent comparison for ${field.label} is malformed.`);
      staleComparisonCount += 1;
      continue;
    }
    if (review.reported_value_sha256 !== reportedDigest
      || review.source_document_sha256 !== currentArtifact.sha256_at_link) {
      staleComparisonCount += 1;
      blockers.push(`The independent comparison for ${field.label} is stale against the current MAGI value or source document.`);
      continue;
    }
    currentComparisonCount += 1;
    if (outcome === 'reviewer_matches_source') {
      currentMatchCount += 1;
      currentMatchingFields.push(field.field);
    } else if (outcome === 'reviewer_conflicts_with_source') {
      currentConflictCount += 1;
      blockers.push(`The source comparison conflicts with the reported value for ${field.label}.`);
    } else {
      currentUnreconciledCount += 1;
      blockers.push(`The source comparison for ${field.label} could not be reconciled.`);
    }
  }

  const completeCurrentMatchSet = currentArtifact !== null
    && fieldDigests.size === 4
    && currentComparisonCount === 4
    && currentMatchCount === 4
    && currentConflictCount === 0
    && currentUnreconciledCount === 0
    && staleComparisonCount === 0;
  return {
    summary: loadedSummary({
      currentComparisonCount,
      currentMatchCount,
      currentConflictCount,
      currentUnreconciledCount,
      staleComparisonCount,
      currentLinkedSourceCount: validArtifacts.length,
      completeCurrentMatchSet,
      blockers,
    }),
    linkedSourceArtifactIds: [currentArtifact.id],
    currentMatchingFields,
  };
}
