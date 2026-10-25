import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  assessW2QualifiedTipEligibility,
  phase2W2QualifiedTipAmountDigest,
  phase2W2QualifiedTipFactDigest,
  readW2QualifiedTipClaim,
  type Phase2W2QualifiedTipEligibilityReviewSummary,
  type PersistedW2QualifiedTipClaimRecord,
  type QualifiedTipEligibilityCriteria,
} from '@/engines/tax/accuracy/phase2-w2-qualified-tip-contract';
import {
  QUALIFIED_TIP_ELIGIBILITY_CRITERIA,
  qualifiedTipEligibilityRulePackage,
} from '@/engines/tax/accuracy/phase2-qualified-tip-eligibility-contract';
import type { Database } from '@/types/database';
import { readPersistedRows } from './persisted-row-pagination';

type Row = Record<string, unknown>;

export interface PersistedPhase2W2QualifiedTipSnapshot {
  readonly summary: Phase2W2QualifiedTipEligibilityReviewSummary;
  /** Internal exact W-2 bindings; callers must not serialize the identifiers. */
  readonly currentEligibleW2RecordIds: readonly string[];
}

function unavailable(blockers: readonly string[] = []): PersistedPhase2W2QualifiedTipSnapshot {
  return {
    summary: {
      loadStatus: 'unavailable',
      reviewStatus: 'needs_review',
      requiredW2Count: null,
      currentEligibleCount: 0,
      currentIneligibleCount: 0,
      currentNeedsReviewCount: 0,
      staleReviewCount: 0,
      completeCurrentEligibleSet: false,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [
        'Separate-account W-2 qualified-tip source and eligibility adjudications could not be securely loaded; no eligibility decision was used.',
        ...blockers,
      ],
    },
    currentEligibleW2RecordIds: [],
  };
}

function validDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

function integerSequence(value: unknown): bigint | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return BigInt(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    try {
      const parsed = BigInt(value);
      return parsed > 0n ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function criteriaObject(value: unknown): QualifiedTipEligibilityCriteria | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const allowed = new Set(QUALIFIED_TIP_ELIGIBILITY_CRITERIA.map(({ key }) => key));
  if (Object.keys(row).length !== allowed.size
    || Object.keys(row).some((key) => !allowed.has(key as keyof QualifiedTipEligibilityCriteria))) return null;
  for (const key of allowed) {
    if (row[key] !== true && row[key] !== false && row[key] !== null) return null;
  }
  return row as unknown as QualifiedTipEligibilityCriteria;
}

function artifactKey(w2RecordId: string, sourceArtifactId: string): string {
  return `${w2RecordId}:${sourceArtifactId}`;
}

function reviewKey(row: Row): string | null {
  return typeof row.w2_record_id === 'string' && typeof row.source_artifact_id === 'string'
    ? artifactKey(row.w2_record_id, row.source_artifact_id)
    : null;
}

/**
 * Revalidates the current saved W-2 tip amount, supporting source, exact
 * statutory-criteria findings, year-specific rule package, and independent
 * reviewer. A current eligible candidate may pass the 2025 eligibility gate;
 * this review never grants filing or release permission and 2026 stays draft.
 */
export async function loadPersistedPhase2W2QualifiedTipEligibilitySummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly w2Records: readonly PersistedW2QualifiedTipClaimRecord[];
  readonly sourceArtifacts: { readonly loadStatus: 'loaded' | 'unavailable'; readonly records: readonly Row[] };
}): Promise<PersistedPhase2W2QualifiedTipSnapshot> {
  if (input.taxYear === 2024) {
    return {
      summary: {
        loadStatus: 'loaded',
        reviewStatus: 'not_applicable',
        requiredW2Count: 0,
        currentEligibleCount: 0,
        currentIneligibleCount: 0,
        currentNeedsReviewCount: 0,
        staleReviewCount: 0,
        completeCurrentEligibleSet: true,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: ['Section 224 qualified-tip eligibility review is not applicable to tax year 2024.'],
      },
      currentEligibleW2RecordIds: [],
    };
  }
  if (input.taxYear !== 2025 && input.taxYear !== 2026) {
    return unavailable(['W-2 qualified-tip adjudication is implemented only for 2025 and draft-only 2026.']);
  }
  if (input.sourceArtifacts.loadStatus !== 'loaded') {
    return unavailable(['Owner-scoped W-2 qualified-tip support documents are unavailable.']);
  }

  const blockers: string[] = [];
  const required = new Map<string, { readonly record: PersistedW2QualifiedTipClaimRecord; readonly amountCents: number }>();
  const seenRecordIds = new Set<string>();
  for (const record of input.w2Records) {
    const claim = readW2QualifiedTipClaim(record.compensation_lines);
    if (!record.id || record.tax_profile_id !== input.taxProfileId
      || (record.tax_year !== undefined && Number(record.tax_year) !== input.taxYear)
      || seenRecordIds.has(record.id)) {
      if (claim?.amountCents || (Array.isArray(record.compensation_lines) && record.compensation_lines.some((line) => (
        typeof line === 'object' && line !== null && !Array.isArray(line)
        && (line as Record<string, unknown>).kind === 'qualified_tip'
        && typeof (line as Record<string, unknown>).amountCents === 'number'
        && Number.isSafeInteger((line as Record<string, unknown>).amountCents)
        && Number((line as Record<string, unknown>).amountCents) > 0
      )))) blockers.push('A positive W-2 qualified-tip claim has a missing, duplicate, or mismatched persisted record identity.');
      if (record.id) seenRecordIds.add(record.id);
      continue;
    }
    seenRecordIds.add(record.id);
    if (!claim) {
      const hasPositiveClaim = Array.isArray(record.compensation_lines) && record.compensation_lines.some((line) => (
        typeof line === 'object' && line !== null && !Array.isArray(line)
        && (line as Record<string, unknown>).kind === 'qualified_tip'
        && typeof (line as Record<string, unknown>).amountCents === 'number'
        && Number.isSafeInteger((line as Record<string, unknown>).amountCents)
        && Number((line as Record<string, unknown>).amountCents) > 0
      ));
      if (hasPositiveClaim) blockers.push(`W-2 ${record.id} has a malformed positive qualified-tip claim that cannot be adjudicated.`);
      continue;
    }
    if (claim.amountCents > 0) required.set(record.id, { record, amountCents: claim.amountCents });
  }

  const requiredW2Count = required.size;
  if (requiredW2Count === 0) {
    return {
      summary: {
        loadStatus: 'loaded',
        reviewStatus: input.taxYear === 2026 ? 'draft_only' : 'no_claims',
        requiredW2Count: 0,
        currentEligibleCount: 0,
        currentIneligibleCount: 0,
        currentNeedsReviewCount: 0,
        staleReviewCount: 0,
        completeCurrentEligibleSet: blockers.length === 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers,
      },
      currentEligibleW2RecordIds: [],
    };
  }

  const artifactsByW2 = new Map<string, Row[]>();
  for (const artifact of input.sourceArtifacts.records) {
    if (artifact.source_record_table !== 'tax_w2_records'
      || artifact.source_kind !== 'w2_qualified_tip'
      || typeof artifact.source_record_id !== 'string'
      || !required.has(artifact.source_record_id)) continue;
    const artifacts = artifactsByW2.get(artifact.source_record_id) ?? [];
    artifacts.push(artifact);
    artifactsByW2.set(artifact.source_record_id, artifacts);
  }

  const artifactByW2 = new Map<string, Row>();
  for (const [w2RecordId, { record }] of required) {
    const candidates = artifactsByW2.get(w2RecordId) ?? [];
    const valid = candidates.filter((artifact) => {
      const structurallyValid = typeof artifact.id === 'string'
        && artifact.tax_profile_id === input.taxProfileId
        && Number(artifact.tax_year) === input.taxYear
        && artifact.source_record_table === 'tax_w2_records'
        && artifact.source_record_id === record.id
        && artifact.source_kind === 'w2_qualified_tip'
        && artifact.evidence_status === 'uploaded_needs_review'
        && artifact.created_by === input.ownerUserId
        && artifact.document_owner_user_id === input.ownerUserId
        && validDigest(artifact.sha256_at_link)
        && artifact.sha256_at_link === artifact.document_checksum_sha256;
      if (!structurallyValid) blockers.push(`A W-2 ${w2RecordId} tip-support source failed owner, year, record, status, or checksum validation.`);
      return structurallyValid;
    });
    if (candidates.length !== 1 || valid.length !== 1) {
      blockers.push(candidates.length === 0
        ? `One current checksum-matched tip-support document is required for positive W-2 ${w2RecordId}.`
        : `W-2 ${w2RecordId} has an ambiguous tip-support source; reconcile it before adjudication.`);
      continue;
    }
    artifactByW2.set(w2RecordId, valid[0]);
  }

  let rows: Row[];
  try {
    rows = await readPersistedRows(
      input.supabase,
      'tax_phase2_w2_tip_eligibility_adjudications',
      'id,review_sequence,tax_profile_id,tax_year,w2_record_id,source_artifact_id,tip_fact_sha256,reported_amount_sha256,observed_amount_sha256,source_document_sha256,source_page,occupation_code,criteria,amount_review_outcome,adjudication_status,rule_package_version,reviewer_role,reviewed_by',
      [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: input.taxYear },
      ],
      { orderColumn: 'review_sequence' },
    );
  } catch {
    return unavailable(['The append-only W-2 qualified-tip adjudication ledger could not be queried.']);
  }

  const latest = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
  const invalidLatestKeys = new Set<string>();
  const expectedReviewKeys = new Set([...artifactByW2].map(([recordId, artifact]) => artifactKey(recordId, String(artifact.id))));
  const seenReviewIds = new Set<string>();
  for (const row of rows) {
    const key = reviewKey(row);
    if (!key || !expectedReviewKeys.has(key)) continue;
    const id = typeof row.id === 'string' ? row.id : '';
    const sequence = integerSequence(row.review_sequence);
    if (!id || seenReviewIds.has(id) || !sequence) {
      blockers.push('A W-2 qualified-tip adjudication has an invalid identity or review sequence.');
      invalidLatestKeys.add(key);
      continue;
    }
    seenReviewIds.add(id);
    const previous = latest.get(key);
    if (previous && previous.sequence === sequence) {
      blockers.push('W-2 qualified-tip adjudications contain a duplicate review sequence for one source.');
      invalidLatestKeys.add(key);
      continue;
    }
    if (!previous || sequence > previous.sequence) latest.set(key, { row, sequence });
  }

  const rulePackage = qualifiedTipEligibilityRulePackage(input.taxYear);
  if (!rulePackage || rulePackage.status === 'not_applicable') return unavailable(['No applicable W-2 qualified-tip rule package was found.']);
  let currentEligibleCount = 0;
  let currentIneligibleCount = 0;
  let currentNeedsReviewCount = 0;
  let staleReviewCount = 0;
  const currentEligibleW2RecordIds: string[] = [];

  for (const [w2RecordId, entry] of required) {
    const artifact = artifactByW2.get(w2RecordId);
    if (!artifact || typeof artifact.id !== 'string') {
      currentNeedsReviewCount += 1;
      continue;
    }
    const key = artifactKey(w2RecordId, artifact.id);
    if (invalidLatestKeys.has(key)) {
      staleReviewCount += 1;
      continue;
    }
    const row = latest.get(key)?.row;
    if (!row) {
      currentNeedsReviewCount += 1;
      blockers.push(`No independent W-2 qualified-tip amount and eligibility adjudication exists for W-2 ${w2RecordId}.`);
      continue;
    }

    const factDigest = phase2W2QualifiedTipFactDigest({
      taxProfileId: input.taxProfileId,
      taxYear: input.taxYear,
      record: entry.record,
    });
    const amountDigest = phase2W2QualifiedTipAmountDigest({ w2RecordId, amountCents: entry.amountCents });
    const criteria = criteriaObject(row.criteria);
    const assessment = criteria
      ? assessW2QualifiedTipEligibility({
        taxYear: input.taxYear,
        occupationCode: typeof row.occupation_code === 'string' ? row.occupation_code : null,
        criteria,
      })
      : null;
    const structurallyValid = row.tax_profile_id === input.taxProfileId
      && Number(row.tax_year) === input.taxYear
      && row.w2_record_id === w2RecordId
      && row.source_artifact_id === artifact.id
      && validDigest(row.tip_fact_sha256)
      && row.tip_fact_sha256 === factDigest
      && validDigest(row.reported_amount_sha256)
      && row.reported_amount_sha256 === amountDigest
      && row.source_document_sha256 === artifact.sha256_at_link
      && Number.isSafeInteger(row.source_page)
      && Number(row.source_page) >= 1 && Number(row.source_page) <= 300
      && row.rule_package_version === rulePackage.packageVersion
      && row.reviewer_role === 'tax-reviewer'
      && typeof row.reviewed_by === 'string'
      && row.reviewed_by !== input.ownerUserId
      && assessment !== null
      && row.adjudication_status === assessment.status;
    if (!structurallyValid || !factDigest || !amountDigest || !assessment) {
      staleReviewCount += 1;
      blockers.push(`The latest W-2 qualified-tip adjudication for ${w2RecordId} is malformed or stale against current saved facts.`);
      continue;
    }

    if (row.amount_review_outcome !== 'reviewer_matches_source'
      || row.observed_amount_sha256 !== amountDigest) {
      currentNeedsReviewCount += 1;
      blockers.push(`The qualified-tip amount for W-2 ${w2RecordId} does not have a current independent source match.`);
      continue;
    }
    if (assessment.status === 'eligible_candidate') {
      if (input.taxYear === 2025) {
        currentEligibleCount += 1;
        currentEligibleW2RecordIds.push(w2RecordId);
      } else {
        currentEligibleCount += 1;
      }
    } else if (assessment.status === 'ineligible') {
      currentIneligibleCount += 1;
      blockers.push(`The current independent review finds the qualified tips on W-2 ${w2RecordId} ineligible for the deduction.`);
    } else {
      currentNeedsReviewCount += 1;
      blockers.push(`The current independent review leaves qualified-tip eligibility unresolved for W-2 ${w2RecordId}.`);
    }
  }

  if (staleReviewCount > 0) blockers.push(`${staleReviewCount} W-2 qualified-tip adjudication(s) are stale and require a new review.`);
  const completeCurrentEligibleSet = blockers.length === 0 && currentEligibleCount === requiredW2Count;
  return {
    summary: {
      loadStatus: 'loaded',
      reviewStatus: input.taxYear === 2026
        ? 'draft_only'
        : completeCurrentEligibleSet
          ? 'current_eligible_candidate'
          : 'needs_review',
      requiredW2Count,
      currentEligibleCount,
      currentIneligibleCount,
      currentNeedsReviewCount,
      staleReviewCount,
      completeCurrentEligibleSet,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers,
    },
    currentEligibleW2RecordIds,
  };
}

