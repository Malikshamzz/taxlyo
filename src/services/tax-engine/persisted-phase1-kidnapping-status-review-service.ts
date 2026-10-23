import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { FederalFamilyFacts } from '@/engines/tax/accuracy/family-status';
import {
  phase1KidnappingStatusReviewFactsDigest,
  phase1KidnappingStatusReviewFlags,
  type Phase1KidnappingStatusAdjudication,
  type Phase1KidnappingStatusReviewFlags,
} from '@/engines/tax/accuracy/phase1-kidnapping-status-review-contract';
import type { Database } from '@/types/database';
import { readPersistedRows, readPersistedRowsForValueChunks } from './persisted-row-pagination';

type Row = Record<string, unknown>;

function validDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

function sequenceNumber(value: unknown): bigint | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1) return BigInt(value);
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  try {
    const sequence = BigInt(value);
    return sequence >= 1n ? sequence : null;
  } catch {
    return null;
  }
}

function reviewKey(memberId: string, statusKind: string): string {
  return `${memberId}:${statusKind}`;
}

/**
 * Loads only current, separately reviewed kidnapping-status findings and the
 * evidence attestation required by the family-status resolver. Any bad, stale,
 * missing, or unavailable review remains null and therefore fail-closed.
 */
export async function loadPersistedPhase1KidnappingStatusReviewFlags(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly facts: FederalFamilyFacts;
}): Promise<ReadonlyMap<string, Phase1KidnappingStatusReviewFlags>> {
  const currentFactsDigest = phase1KidnappingStatusReviewFactsDigest(input.facts);
  if (!currentFactsDigest) return new Map();

  const reviewRows = await readPersistedRows(
    input.supabase,
    'tax_phase1_kidnapping_status_reviews',
    'id,review_sequence,tax_profile_id,tax_year,household_member_id,source_artifact_id,status_kind,finding,kidnapping_facts_evidence_reviewed,facts_sha256,source_document_sha256,reviewer_role,reviewed_by',
    [
      { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
      { column: 'tax_year', operator: 'eq', value: input.taxYear },
    ],
    { orderColumn: 'review_sequence' },
  );
  if (reviewRows.length === 0) return new Map();

  const householdMemberIds = [...new Set(input.facts.dependents
    .filter((dependent) => dependent.qualifyingChildResidencyException === 'kidnapping'
      && dependent.qualifyingChildKidnappingFacts != null)
    .map((dependent) => dependent.id))];
  if (householdMemberIds.length === 0) return new Map();

  const artifactIds = [...new Set(reviewRows
    .map((row) => row.source_artifact_id)
    .filter((value): value is string => typeof value === 'string' && value.length > 0))];

  const [memberRows, artifactRows] = await Promise.all([
    readPersistedRowsForValueChunks(input.supabase, 'household_members',
      'id,tax_profile_id,qualifying_child_residency_exception,qualifying_child_kidnapping_facts', [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
      ], 'id', householdMemberIds),
    readPersistedRowsForValueChunks(input.supabase, 'tax_return_source_artifacts',
      'id,tax_profile_id,tax_year,source_record_table,source_record_id,source_kind,sha256_at_link,evidence_status,created_by', [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: input.taxYear },
      ], 'id', artifactIds),
  ]);
  const membersById = new Map(memberRows
    .filter((row) => typeof row.id === 'string' && householdMemberIds.includes(row.id))
    .map((row) => [String(row.id), row]));
  const artifactsById = new Map(artifactRows
    .filter((row) => typeof row.id === 'string')
    .map((row) => [String(row.id), row]));

  const latest = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
  const invalidLatestKeys = new Set<string>();
  for (const row of reviewRows) {
    const memberId = typeof row.household_member_id === 'string' ? row.household_member_id : '';
    const statusKind = row.status_kind;
    const sequence = sequenceNumber(row.review_sequence);
    if (!memberId || (statusKind !== 'head_of_household' && statusKind !== 'qualifying_surviving_spouse') || !sequence) continue;
    const key = reviewKey(memberId, statusKind);
    const previous = latest.get(key);
    if (previous && previous.sequence === sequence) {
      invalidLatestKeys.add(key);
      continue;
    }
    if (!previous || sequence > previous.sequence) latest.set(key, { row, sequence });
  }

  const current: Phase1KidnappingStatusAdjudication[] = [];
  for (const [key, candidate] of latest) {
    if (invalidLatestKeys.has(key)) continue;
    const row = candidate.row;
    const memberId = String(row.household_member_id);
    const statusKind = row.status_kind;
    const artifactId = typeof row.source_artifact_id === 'string' ? row.source_artifact_id : '';
    const member = membersById.get(memberId);
    const artifact = artifactsById.get(artifactId);
    const structurallyValid = !!member && !!artifact
      && row.tax_profile_id === input.taxProfileId
      && Number(row.tax_year) === input.taxYear
      && row.reviewed_by !== input.ownerUserId
      && typeof row.reviewed_by === 'string'
      && row.reviewer_role === 'tax-reviewer'
      && member.tax_profile_id === input.taxProfileId
      && member.qualifying_child_residency_exception === 'kidnapping'
      && member.qualifying_child_kidnapping_facts != null
      && artifact.tax_profile_id === input.taxProfileId
      && Number(artifact.tax_year) === input.taxYear
      && artifact.source_record_table === 'household_members'
      && artifact.source_record_id === memberId
      && (artifact.source_kind === 'taxpayer_identity' || artifact.source_kind === 'other')
      && artifact.evidence_status === 'uploaded_needs_review'
      && artifact.created_by === input.ownerUserId
      && validDigest(artifact.sha256_at_link)
      && row.source_document_sha256 === artifact.sha256_at_link
      && validDigest(row.facts_sha256)
      && row.facts_sha256 === currentFactsDigest
      && validDigest(row.source_document_sha256)
      && typeof row.kidnapping_facts_evidence_reviewed === 'boolean'
      && (row.finding === 'would_have_qualified'
        || row.finding === 'would_not_have_qualified'
        || row.finding === 'unable_to_determine');
    if (!structurallyValid) continue;
    current.push({
      householdMemberId: memberId,
      statusKind: statusKind as Phase1KidnappingStatusAdjudication['statusKind'],
      finding: row.finding as Phase1KidnappingStatusAdjudication['finding'],
      kidnappingEvidenceReviewed: row.kidnapping_facts_evidence_reviewed as boolean,
      reviewSequence: candidate.sequence,
    });
  }

  return phase1KidnappingStatusReviewFlags(current);
}
