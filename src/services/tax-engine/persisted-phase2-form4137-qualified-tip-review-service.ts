import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  phase2Form4137QualifiedTipReportedValueDigest,
  type Phase2Form4137QualifiedTipReviewOutcome,
  type Phase2Form4137QualifiedTipReviewSummary,
} from '@/engines/tax/accuracy/phase2-form4137-qualified-tip-review-contract';
import { storedFederalForm4137RecipientFactsSchema } from '@/schemas/federal-form-4137.schemas';
import type { Database } from '@/types/database';
import { readPersistedRows } from './persisted-row-pagination';

type Row = Record<string, unknown>;

interface Form4137FactRow extends Row {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly recipient: 'primary' | 'spouse';
  readonly employers: unknown;
}

export interface PersistedPhase2Form4137QualifiedTipReviewSnapshot {
  readonly summary: Phase2Form4137QualifiedTipReviewSummary;
  /** Employer identifiers only; server-side callers must not serialize these as verified facts. */
  readonly currentMatchingEmployerKeys: readonly string[];
}

function unavailable(blockers: readonly string[] = []): PersistedPhase2Form4137QualifiedTipReviewSnapshot {
  return {
    summary: {
      loadStatus: 'unavailable',
      requiredEmployerCount: null,
      currentComparisonCount: null,
      currentMatchCount: null,
      currentConflictCount: null,
      currentUnreconciledCount: null,
      staleComparisonCount: null,
      completeCurrentMatchSet: false,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [
        'Separate-account Form 4137 qualified-tip source comparisons could not be securely loaded; no comparison evidence was used.',
        ...blockers,
      ],
    },
    currentMatchingEmployerKeys: [],
  };
}

function validDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

function validAmount(value: unknown): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value) ? Number(value) : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function sequence(value: unknown): bigint | null {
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

function outcome(value: unknown): Phase2Form4137QualifiedTipReviewOutcome | null {
  return value === 'reviewer_matches_source'
    || value === 'reviewer_conflicts_with_source'
    || value === 'reviewer_unable_to_reconcile'
    ? value
    : null;
}

function employerKey(factId: string, recipient: string, employerId: string): string {
  return `${factId}:${recipient}:${employerId}`;
}

/**
 * Revalidates the reported qualified Form 4137 tip subset against the exact
 * current source artifact and append-only reviewer comparison. A transcription
 * match is never treated as statutory eligibility or permission to calculate.
 */
export async function loadPersistedPhase2Form4137QualifiedTipReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly recipientFacts: readonly Form4137FactRow[];
  readonly sourceArtifacts: { readonly loadStatus: 'loaded' | 'unavailable'; readonly records: readonly Row[] };
}): Promise<PersistedPhase2Form4137QualifiedTipReviewSnapshot> {
  if (input.taxYear !== 2025 && input.taxYear !== 2026) {
    return {
      summary: {
        loadStatus: 'loaded',
        requiredEmployerCount: 0,
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        completeCurrentMatchSet: true,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: ['Qualified-tip source comparisons are not applicable to the 2024 return year.'],
      },
      currentMatchingEmployerKeys: [],
    };
  }
  if (input.sourceArtifacts.loadStatus !== 'loaded') return unavailable(['Owner-scoped Form 4137 source artifacts are unavailable.']);

  const blockers: string[] = [];
  if (input.recipientFacts.length === 0) {
    blockers.push(`No persisted ${input.taxYear} Form 4137 recipient facts are available for qualified-tip source comparison.`);
  }
  const required = new Map<string, { readonly fact: Form4137FactRow; readonly employerId: string; readonly amount: number }>();
  const seenRecipients = new Set<string>();
  for (const fact of input.recipientFacts) {
    if (!fact.id || fact.tax_profile_id !== input.taxProfileId || Number(fact.tax_year) !== input.taxYear
      || (fact.recipient !== 'primary' && fact.recipient !== 'spouse')) {
      blockers.push('A persisted Form 4137 recipient row failed exact owner, year, or identity validation.');
      continue;
    }
    if (seenRecipients.has(fact.recipient)) {
      blockers.push(`Duplicate Form 4137 recipient rows exist for ${fact.recipient}; source comparison is ambiguous.`);
      continue;
    }
    seenRecipients.add(fact.recipient);
    const parsed = storedFederalForm4137RecipientFactsSchema.safeParse({
      recipient: fact.recipient,
      rrtaCompensationCents: (fact as Row).rrta_compensation_cents,
      dataSource: (fact as Row).data_source,
      employers: fact.employers,
    });
    if (!parsed.success) {
      blockers.push(`Persisted Form 4137 employer facts are malformed for ${fact.recipient}.`);
      continue;
    }
    for (const employer of parsed.data.employers) {
      const amount = validAmount(employer.qualifiedUnreportedTipsCents);
      if (amount === null) {
        blockers.push(`The qualified-tip amount for ${fact.recipient} employer ${employer.employerId} is malformed.`);
        continue;
      }
      const key = employerKey(fact.id, fact.recipient, employer.employerId);
      required.set(key, { fact, employerId: employer.employerId, amount });
    }
  }

  const relevantFactIds = [...new Set([...required.values()].map(({ fact }) => fact.id))];
  const linkedArtifacts = input.sourceArtifacts.records.filter((artifact) => (
    artifact.source_record_table === 'tax_form_4137_recipient_facts'
    && relevantFactIds.includes(String(artifact.source_record_id ?? ''))
  ));
  const artifactsByFact = new Map<string, Row[]>();
  for (const artifact of linkedArtifacts) {
    const factId = typeof artifact.source_record_id === 'string' ? artifact.source_record_id : '';
    const rows = artifactsByFact.get(factId) ?? [];
    rows.push(artifact);
    artifactsByFact.set(factId, rows);
  }
  const validArtifactByFact = new Map<string, Row>();
  for (const factId of relevantFactIds) {
    const { fact } = [...required.values()].find((entry) => entry.fact.id === factId)!;
    const candidates = (artifactsByFact.get(factId) ?? []).filter((artifact) => {
      const valid = artifact.id !== null
        && artifact.tax_profile_id === input.taxProfileId
        && Number(artifact.tax_year) === input.taxYear
        && artifact.source_record_table === 'tax_form_4137_recipient_facts'
        && artifact.source_record_id === factId
        && artifact.source_kind === 'form_4137_qualified_tip'
        && artifact.evidence_status === 'uploaded_needs_review'
        && artifact.created_by === input.ownerUserId
        && artifact.document_owner_user_id === input.ownerUserId
        && validDigest(artifact.sha256_at_link)
        && artifact.sha256_at_link === artifact.document_checksum_sha256;
      if (!valid) blockers.push('A linked Form 4137 source failed owner, year, fact-row, source-kind, status, or checksum validation.');
      return valid;
    });
    if (candidates.length !== 1) {
      blockers.push(candidates.length === 0
        ? 'One current checksum-matched Form 4137 source document is required for each positive qualified-tip claim.'
        : 'Multiple Form 4137 source documents are linked to a positive qualified-tip claim; reconcile to one source before review.');
      continue;
    }
    if (fact.tax_profile_id === input.taxProfileId && fact.tax_year === input.taxYear) validArtifactByFact.set(factId, candidates[0]);
  }

  let reviews: Row[];
  try {
    reviews = await readPersistedRows(
      input.supabase,
      'tax_phase2_form4137_qualified_tip_independent_reviews',
      'id,review_sequence,tax_profile_id,tax_year,recipient_fact_id,source_artifact_id,recipient,employer_id,reported_value_sha256,observed_value_sha256,source_document_sha256,source_page,review_outcome,reviewer_role,reviewed_by',
      [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: input.taxYear },
      ],
      { orderColumn: 'review_sequence' },
    );
  } catch {
    return unavailable(['The append-only Form 4137 comparison ledger could not be queried.']);
  }

  const latest = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
  const seenIds = new Set<string>();
  for (const review of reviews) {
    const factId = typeof review.recipient_fact_id === 'string' ? review.recipient_fact_id : '';
    const recipient = review.recipient;
    const employerId = typeof review.employer_id === 'string' ? review.employer_id : '';
    const key = employerKey(factId, String(recipient), employerId);
    if (!required.has(key)) continue;
    const id = typeof review.id === 'string' ? review.id : '';
    const seq = sequence(review.review_sequence);
    const artifactId = typeof review.source_artifact_id === 'string' ? review.source_artifact_id : '';
    if (!id || seenIds.has(id) || !seq || !artifactId) {
      blockers.push('A Form 4137 independent comparison has an invalid identity, source, or sequence.');
      continue;
    }
    seenIds.add(id);
    const current = latest.get(key);
    if (!current || seq > current.sequence) latest.set(key, { row: review, sequence: seq });
  }

  let currentComparisonCount = 0;
  let currentMatchCount = 0;
  let currentConflictCount = 0;
  let currentUnreconciledCount = 0;
  let staleComparisonCount = 0;
  const currentMatchingEmployerKeys: string[] = [];
  for (const [key, value] of required) {
    const artifact = validArtifactByFact.get(value.fact.id);
    if (!artifact || typeof artifact.id !== 'string') continue;
    const review = latest.get(key)?.row;
    if (!review) {
      blockers.push(`No independent source comparison is recorded for ${value.fact.recipient} employer ${value.employerId}.`);
      continue;
    }
    const reported = phase2Form4137QualifiedTipReportedValueDigest({
      taxProfileId: input.taxProfileId,
      taxYear: input.taxYear,
      recipientFactId: value.fact.id,
      recipient: value.fact.recipient,
      employerId: value.employerId,
      valueCents: value.amount,
    });
    const observed = review.observed_value_sha256;
    const result = outcome(review.review_outcome);
    const structurallyValid = review.tax_profile_id === input.taxProfileId
      && Number(review.tax_year) === input.taxYear
      && review.recipient_fact_id === value.fact.id
      && review.recipient === value.fact.recipient
      && review.employer_id === value.employerId
      && review.source_artifact_id === artifact.id
      && review.reviewer_role === 'tax-reviewer'
      && review.reviewed_by !== input.ownerUserId
      && typeof review.source_page === 'number'
      && Number.isSafeInteger(review.source_page)
      && review.source_page >= 1 && review.source_page <= 300
      && validDigest(review.reported_value_sha256)
      && validDigest(review.source_document_sha256)
      && (observed === null || validDigest(observed))
      && result !== null
      && (result === 'reviewer_unable_to_reconcile'
        ? observed === null
        : result === 'reviewer_matches_source'
          ? observed === review.reported_value_sha256
          : observed !== null && observed !== review.reported_value_sha256);
    if (!structurallyValid || !reported) {
      staleComparisonCount += 1;
      blockers.push(`The latest independent comparison for ${value.fact.recipient} employer ${value.employerId} is malformed.`);
      continue;
    }
    if (review.reported_value_sha256 !== reported || review.source_document_sha256 !== artifact.sha256_at_link) {
      staleComparisonCount += 1;
      blockers.push(`The independent comparison for ${value.fact.recipient} employer ${value.employerId} is stale against the saved amount or source document.`);
      continue;
    }
    currentComparisonCount += 1;
    if (result === 'reviewer_matches_source') {
      currentMatchCount += 1;
      currentMatchingEmployerKeys.push(key);
    } else if (result === 'reviewer_conflicts_with_source') {
      currentConflictCount += 1;
      blockers.push(`The source comparison conflicts with the qualified-tip amount for ${value.fact.recipient} employer ${value.employerId}.`);
    } else {
      currentUnreconciledCount += 1;
      blockers.push(`The qualified-tip source for ${value.fact.recipient} employer ${value.employerId} could not be reconciled.`);
    }
  }

  const requiredEmployerCount = required.size;
  const completeCurrentMatchSet = blockers.length === 0
    && currentComparisonCount === requiredEmployerCount
    && currentMatchCount === requiredEmployerCount
    && currentConflictCount === 0
    && currentUnreconciledCount === 0
    && staleComparisonCount === 0;
  return {
    summary: {
      loadStatus: 'loaded',
      requiredEmployerCount,
      currentComparisonCount,
      currentMatchCount,
      currentConflictCount,
      currentUnreconciledCount,
      staleComparisonCount,
      completeCurrentMatchSet,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [...new Set(blockers)],
    },
    currentMatchingEmployerKeys,
  };
}
