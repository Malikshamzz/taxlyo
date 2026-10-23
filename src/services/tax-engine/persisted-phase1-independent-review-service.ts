import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getPhase1IndependentReviewField,
  PHASE1_INDEPENDENT_REVIEW_FIELDS,
  phase1ReportedValueDigest,
  type Phase1IndependentReviewOutcome,
  type Phase1IndependentSourceReviewSummary,
} from '@/engines/tax/accuracy/phase1-independent-review-contract';
import type { Database } from '@/types/database';
import {
  readPersistedRows,
  readPersistedRowsForValueChunks,
} from './persisted-row-pagination';

type Row = Record<string, unknown>;

export interface PersistedPhase1IndependentReviewSnapshot {
  readonly summary: Phase1IndependentSourceReviewSummary;
}

function unavailableSummary(input: {
  readonly householdMemberCount: number;
  readonly blockers?: readonly string[];
}): Phase1IndependentSourceReviewSummary {
  return {
    loadStatus: 'unavailable',
    currentHouseholdMemberCount: input.householdMemberCount,
    linkedHouseholdSourceCount: null,
    currentComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    staleComparisonCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [
      'Separate-account Phase 1 household comparison history could not be securely loaded; no independent comparison evidence was used.',
      ...(input.blockers ?? []),
    ],
  };
}

function loadedSummary(input: {
  readonly householdMemberCount: number;
  readonly linkedHouseholdSourceCount: number;
  readonly currentComparisonCount: number;
  readonly currentMatchCount: number;
  readonly currentConflictCount: number;
  readonly currentUnreconciledCount: number;
  readonly staleComparisonCount: number;
  readonly blockers: readonly string[];
}): Phase1IndependentSourceReviewSummary {
  return {
    loadStatus: 'loaded',
    currentHouseholdMemberCount: input.householdMemberCount,
    linkedHouseholdSourceCount: input.linkedHouseholdSourceCount,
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

function sourceKey(artifactId: string, field: string): string {
  return `${artifactId}:${field}`;
}

function isReviewOutcome(value: unknown): value is Phase1IndependentReviewOutcome {
  return value === 'reviewer_matches_source'
    || value === 'reviewer_conflicts_with_source'
    || value === 'reviewer_unable_to_reconcile';
}

/**
 * Evaluates current separate-account household comparisons for owner readiness.
 * Only counts and blockers leave this server-only function; no field value,
 * digest, or review result is promoted into family facts or calculation input.
 */
export async function loadPersistedPhase1IndependentReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly householdMemberCount: number;
  readonly sourceArtifacts: {
    readonly loadStatus: 'loaded' | 'unavailable';
    readonly records: readonly Row[];
  };
}): Promise<PersistedPhase1IndependentReviewSnapshot> {
  if (input.sourceArtifacts.loadStatus !== 'loaded') {
    return { summary: unavailableSummary({
      householdMemberCount: input.householdMemberCount,
      blockers: ['Tax-year source artifacts are unavailable for independent household comparison reconciliation.'],
    }) };
  }

  const householdArtifacts = input.sourceArtifacts.records.filter((artifact) => artifact.source_record_table === 'household_members');
  if (householdArtifacts.length === 0) {
    return { summary: loadedSummary({
      householdMemberCount: input.householdMemberCount,
      linkedHouseholdSourceCount: 0,
      currentComparisonCount: 0,
      currentMatchCount: 0,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      staleComparisonCount: 0,
      blockers: [],
    }) };
  }

  const blockers: string[] = [];
  const artifactsById = new Map<string, Row>();
  for (const artifact of householdArtifacts) {
    const id = typeof artifact.id === 'string' ? artifact.id : '';
    const structurallyValid = id.length > 0
      && artifact.tax_profile_id === input.taxProfileId
      && Number(artifact.tax_year) === input.taxYear
      && artifact.source_record_table === 'household_members'
      && typeof artifact.source_record_id === 'string'
      && (artifact.source_kind === 'taxpayer_identity' || artifact.source_kind === 'other')
      && artifact.evidence_status === 'uploaded_needs_review'
      && artifact.created_by === input.ownerUserId
      && artifact.document_owner_user_id === input.ownerUserId
      && validDigest(artifact.sha256_at_link)
      && artifact.sha256_at_link === artifact.document_checksum_sha256;
    if (!structurallyValid) {
      blockers.push('One or more Phase 1 household source links did not match the owner, year, household row, or immutable document checksum.');
      continue;
    }
    if (artifactsById.has(id)) {
      blockers.push('The Phase 1 household source-artifact snapshot contains duplicate identifiers.');
      continue;
    }
    artifactsById.set(id, artifact);
  }

  if (artifactsById.size === 0) {
    return { summary: loadedSummary({
      householdMemberCount: input.householdMemberCount,
      linkedHouseholdSourceCount: 0,
      currentComparisonCount: 0,
      currentMatchCount: 0,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      staleComparisonCount: 0,
      blockers,
    }) };
  }

  const memberIds = [...new Set([...artifactsById.values()].map((artifact) => artifact.source_record_id as string))];
  // Select the contract allowlist only; names, taxpayer IDs, and freeform metadata never enter this review envelope.
  const selectedColumns = [
    'id',
    'tax_profile_id',
    ...PHASE1_INDEPENDENT_REVIEW_FIELDS.map((definition) => definition.field),
  ].join(',');

  try {
    const [memberRows, reviewRows] = await Promise.all([
      readPersistedRowsForValueChunks(
        input.supabase,
        'household_members',
        selectedColumns,
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }],
        'id',
        memberIds,
      ),
      readPersistedRows(
        input.supabase,
        'tax_phase1_household_independent_reviews',
        'id,review_sequence,tax_profile_id,tax_year,household_member_id,source_artifact_id,source_field,reported_value_sha256,observed_value_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by',
        [
          { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
          { column: 'tax_year', operator: 'eq', value: input.taxYear },
        ],
        { orderColumn: 'review_sequence' },
      ),
    ]);

    const membersById = new Map(memberRows
      .filter((member) => typeof member.id === 'string')
      .map((member) => [String(member.id), member]));
    const latestCandidates = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
    const invalidLatestKeys = new Set<string>();
    const seenReviewIds = new Set<string>();

    for (const row of reviewRows) {
      const id = typeof row.id === 'string' ? row.id : '';
      const artifactId = typeof row.source_artifact_id === 'string' ? row.source_artifact_id : '';
      const fieldName = typeof row.source_field === 'string' ? row.source_field : '';
      const field = getPhase1IndependentReviewField(fieldName);
      const key = artifactId && field ? sourceKey(artifactId, fieldName) : null;
      const sequence = integerSequence(row.review_sequence);
      if (!id || seenReviewIds.has(id)) {
        blockers.push('One or more Phase 1 household comparisons have a missing or duplicate identity.');
        if (key) invalidLatestKeys.add(key);
        continue;
      }
      seenReviewIds.add(id);
      if (!key || !sequence) {
        blockers.push('One or more Phase 1 household comparisons have an invalid source field or review sequence.');
        if (key) invalidLatestKeys.add(key);
        continue;
      }
      const previous = latestCandidates.get(key);
      if (previous && previous.sequence === sequence) {
        invalidLatestKeys.add(key);
        blockers.push('Phase 1 household comparisons contain a duplicate sequence for one artifact field.');
        continue;
      }
      if (!previous || sequence > previous.sequence) latestCandidates.set(key, { row, sequence });
    }

    let currentComparisonCount = 0;
    let currentMatchCount = 0;
    let currentConflictCount = 0;
    let currentUnreconciledCount = 0;
    let staleComparisonCount = 0;
    for (const [key, candidate] of latestCandidates) {
      if (invalidLatestKeys.has(key)) continue;
      const { row } = candidate;
      const artifactId = String(row.source_artifact_id);
      const fieldName = String(row.source_field);
      const field = getPhase1IndependentReviewField(fieldName);
      const memberId = typeof row.household_member_id === 'string' ? row.household_member_id : '';
      const member = membersById.get(memberId);
      const artifact = artifactsById.get(artifactId);
      const sequence = integerSequence(row.review_sequence);
      if (!field || !member || !artifact || !sequence
        || member.tax_profile_id !== input.taxProfileId
        || artifact.source_record_id !== memberId
        || row.tax_profile_id !== input.taxProfileId
        || Number(row.tax_year) !== input.taxYear
        || row.reviewed_by === input.ownerUserId
        || typeof row.reviewed_by !== 'string'
        || row.reviewer_role !== 'tax-reviewer') {
        blockers.push('One or more Phase 1 household comparisons did not match the owner, year, reviewer role, household row, or linked source.');
        continue;
      }

      const reportedValue = member[fieldName];
      const expectedReportedDigest = phase1ReportedValueDigest({
        householdMemberId: memberId,
        sourceField: fieldName,
        value: reportedValue,
      });
      const sourceDigest = artifact.sha256_at_link;
      const observedDigest = row.observed_value_sha256;
      const reportedDigestValid = validDigest(row.reported_value_sha256);
      const structurallyValid = validDigest(sourceDigest)
        && sourceDigest === artifact.document_checksum_sha256
        && row.source_document_sha256 === sourceDigest
        && expectedReportedDigest !== null
        && reportedDigestValid;
      if (!structurallyValid) {
        blockers.push('One or more Phase 1 household comparisons have an invalid value, document, or comparison digest.');
        continue;
      }
      if (row.reported_value_sha256 !== expectedReportedDigest) {
        staleComparisonCount += 1;
        blockers.push('One or more latest Phase 1 household comparisons are stale because the reported field changed after review.');
        continue;
      }

      const outcome = row.review_outcome;
      const outcomeValid = isReviewOutcome(outcome)
        && (outcome === 'reviewer_unable_to_reconcile'
          ? observedDigest === null
          : validDigest(observedDigest)
            && (outcome === 'reviewer_matches_source'
              ? observedDigest === expectedReportedDigest
              : observedDigest !== expectedReportedDigest));
      if (!outcomeValid) {
        blockers.push('One or more Phase 1 household comparisons have an inconsistent outcome and observation digest.');
        continue;
      }

      currentComparisonCount += 1;
      if (outcome === 'reviewer_matches_source') currentMatchCount += 1;
      if (outcome === 'reviewer_conflicts_with_source') currentConflictCount += 1;
      if (outcome === 'reviewer_unable_to_reconcile') currentUnreconciledCount += 1;
    }

    if (artifactsById.size > 0 && currentComparisonCount === 0 && staleComparisonCount === 0) {
      blockers.push('Linked Phase 1 household documents have no current field-level comparisons; a row-level source link does not verify household facts.');
    }
    if (staleComparisonCount > 0) {
      blockers.push(`${staleComparisonCount} latest Phase 1 household comparison(s) are stale and require a new review.`);
    }
    if (currentConflictCount > 0) {
      blockers.push(`${currentConflictCount} current Phase 1 household comparison(s) report a conflict with the linked source.`);
    }
    if (currentUnreconciledCount > 0) {
      blockers.push(`${currentUnreconciledCount} current Phase 1 household comparison(s) could not be reconciled to the linked source.`);
    }
    if (currentComparisonCount > 0) {
      blockers.push('Selected Phase 1 scalar comparisons do not verify identity or establish complete dependency, filing-status, or household evidence.');
    }

    return { summary: loadedSummary({
      householdMemberCount: input.householdMemberCount,
      linkedHouseholdSourceCount: artifactsById.size,
      currentComparisonCount,
      currentMatchCount,
      currentConflictCount,
      currentUnreconciledCount,
      staleComparisonCount,
      blockers,
    }) };
  } catch {
    return { summary: unavailableSummary({
      householdMemberCount: input.householdMemberCount,
      blockers: ['The Phase 1 independent-review ledger or household fact query failed or returned an invalid page.'],
    }) };
  }
}
