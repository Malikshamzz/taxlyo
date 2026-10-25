import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { deriveFederalForm4137EmployerLine1ColumnCCents, type FederalForm4137EmployerInput } from '@/engines/tax/accuracy/federal-form-4137';
import {
  phase2Form4137Line1CValueDigest,
  type Phase2Form4137Line1CReviewOutcome,
  type Phase2Form4137Line1CReviewSummary,
} from '@/engines/tax/accuracy/phase2-form4137-line1c-review-contract';
import { storedFederalForm4137RecipientFactsSchema } from '@/schemas/federal-form-4137.schemas';
import type { Database } from '@/types/database';
import { readPersistedRows } from './persisted-row-pagination';

type Row = Record<string, unknown>;

interface Form4137FactRow extends Row {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly recipient: 'primary' | 'spouse';
  readonly rrta_compensation_cents: number | string;
  readonly employers: unknown;
  readonly data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported';
}

export interface PersistedPhase2Form4137Line1CReviewSnapshot {
  readonly summary: Phase2Form4137Line1CReviewSummary;
}

function unavailable(blockers: readonly string[] = []): PersistedPhase2Form4137Line1CReviewSnapshot {
  return {
    summary: {
      loadStatus: 'unavailable',
      requiredEmployerRowCount: null,
      currentComparisonCount: null,
      currentMatchCount: null,
      currentConflictCount: null,
      currentUnreconciledCount: null,
      staleComparisonCount: null,
      completeCurrentMatchSet: false,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [
        'Form 4137 line 1(c) source comparisons could not be securely loaded; no comparison evidence was used.',
        ...blockers,
      ],
    },
  };
}

function validDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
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

function reviewOutcome(value: unknown): Phase2Form4137Line1CReviewOutcome | null {
  return value === 'reviewer_matches_source'
    || value === 'reviewer_conflicts_with_source'
    || value === 'reviewer_unable_to_reconcile'
    ? value
    : null;
}

function rowKey(factId: string, recipient: string, employerId: string): string {
  return `${factId}:${recipient}:${employerId}`;
}

/** Revalidates every saved employer line 1(c), including explicit zero amounts. */
export async function loadPersistedPhase2Form4137Line1CReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly recipientFacts: readonly Form4137FactRow[];
  readonly sourceArtifacts: { readonly loadStatus: 'loaded' | 'unavailable'; readonly records: readonly Row[] };
}): Promise<PersistedPhase2Form4137Line1CReviewSnapshot> {
  if (![2024, 2025, 2026].includes(input.taxYear)) return unavailable(['The selected year is outside the Form 4137 source-review contract.']);
  if (input.sourceArtifacts.loadStatus !== 'loaded') return unavailable(['Owner-scoped Form 4137 source artifacts are unavailable.']);

  const blockers: string[] = [];
  const required = new Map<string, {
    readonly fact: Form4137FactRow;
    readonly employerId: string;
    readonly amountCents: number;
  }>();
  const factsById = new Map<string, Form4137FactRow>();
  const seenRecipients = new Set<string>();
  for (const fact of input.recipientFacts) {
    if (!fact.id || fact.tax_profile_id !== input.taxProfileId || Number(fact.tax_year) !== input.taxYear
      || (fact.recipient !== 'primary' && fact.recipient !== 'spouse')) {
      blockers.push('A persisted Form 4137 recipient row failed exact owner, year, or identity validation.');
      continue;
    }
    if (seenRecipients.has(fact.recipient)) {
      blockers.push(`Duplicate Form 4137 recipient rows exist for ${fact.recipient}; line 1(c) review is ambiguous.`);
      continue;
    }
    seenRecipients.add(fact.recipient);
    factsById.set(fact.id, fact);
    const parsed = storedFederalForm4137RecipientFactsSchema.safeParse({
      recipient: fact.recipient,
      rrtaCompensationCents: fact.rrta_compensation_cents,
      employers: fact.employers,
      dataSource: fact.data_source,
    });
    if (!parsed.success) {
      blockers.push(`Persisted Form 4137 employer facts are malformed for ${fact.recipient}.`);
      continue;
    }
    for (const employer of parsed.data.employers) {
      const amountCents = deriveFederalForm4137EmployerLine1ColumnCCents(employer as FederalForm4137EmployerInput);
      if (amountCents === null) {
        blockers.push(`Form 4137 line 1(c) cannot be safely derived for ${fact.recipient} employer ${employer.employerId}.`);
        continue;
      }
      const key = rowKey(fact.id, fact.recipient, employer.employerId);
      if (required.has(key)) {
        blockers.push(`Duplicate Form 4137 employer rows exist for ${fact.recipient}; line 1(c) review is ambiguous.`);
        continue;
      }
      required.set(key, { fact, employerId: employer.employerId, amountCents });
    }
  }

  const artifactRowsByFact = new Map<string, Row[]>();
  for (const artifact of input.sourceArtifacts.records) {
    const factId = typeof artifact.source_record_id === 'string' ? artifact.source_record_id : '';
    if (!factsById.has(factId) || artifact.source_record_table !== 'tax_form_4137_recipient_facts') continue;
    const rows = artifactRowsByFact.get(factId) ?? [];
    rows.push(artifact);
    artifactRowsByFact.set(factId, rows);
  }
  const sourceByFact = new Map<string, Row>();
  for (const fact of factsById.values()) {
    const linkedIdentitySources = (artifactRowsByFact.get(fact.id) ?? []).filter((artifact) =>
      artifact.source_kind === 'form_4137_employer_identity');
    const candidates = linkedIdentitySources.filter((artifact) => {
      const valid = artifact.id !== null
        && artifact.tax_profile_id === input.taxProfileId
        && Number(artifact.tax_year) === input.taxYear
        && artifact.source_record_table === 'tax_form_4137_recipient_facts'
        && artifact.source_record_id === fact.id
        && artifact.evidence_status === 'uploaded_needs_review'
        && artifact.created_by === input.ownerUserId
        && artifact.document_owner_user_id === input.ownerUserId
        && validDigest(artifact.sha256_at_link)
        && artifact.sha256_at_link === artifact.document_checksum_sha256;
      if (!valid) blockers.push('A Form 4137 source failed owner, year, fact-row, status, or checksum validation.');
      return valid;
    });
    if (fact.employers && Array.isArray(fact.employers) && fact.employers.length > 0 && candidates.length !== 1) {
      blockers.push(candidates.length === 0
        ? `One current checksum-matched Form 4137 source is required to review every line 1(c) employer amount for ${fact.recipient}.`
        : `Multiple Form 4137 sources are linked to ${fact.recipient}; line 1(c) amounts require one unambiguous source.`);
      continue;
    }
    if (candidates.length === 1) sourceByFact.set(fact.id, candidates[0]);
  }

  let reviews: Row[];
  try {
    reviews = await readPersistedRows(
      input.supabase,
      'tax_phase2_form4137_line1c_independent_reviews',
      'id,review_sequence,tax_profile_id,tax_year,recipient_fact_id,source_artifact_id,recipient,employer_id,reported_value_sha256,observed_value_sha256,source_document_sha256,source_page,review_outcome,reviewer_role,reviewed_by',
      [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: input.taxYear },
      ],
      { orderColumn: 'review_sequence' },
    );
  } catch {
    return unavailable(['The append-only Form 4137 line 1(c) comparison ledger could not be queried.']);
  }

  const latest = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
  const seenIds = new Set<string>();
  for (const review of reviews) {
    const factId = typeof review.recipient_fact_id === 'string' ? review.recipient_fact_id : '';
    const employerId = typeof review.employer_id === 'string' ? review.employer_id : '';
    const key = rowKey(factId, String(review.recipient), employerId);
    if (!required.has(key)) continue;
    const id = typeof review.id === 'string' ? review.id : '';
    const seq = sequence(review.review_sequence);
    if (!id || seenIds.has(id) || !seq || typeof review.source_artifact_id !== 'string') {
      blockers.push('A Form 4137 line 1(c) comparison has an invalid identity, source, or sequence.');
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
  for (const [key, value] of required) {
    const source = sourceByFact.get(value.fact.id);
    if (!source || typeof source.id !== 'string') continue;
    const review = latest.get(key)?.row;
    if (!review) {
      blockers.push(`No independent line 1(c) source comparison is recorded for ${value.fact.recipient} employer ${value.employerId}; zero amounts also require review.`);
      continue;
    }
    const reportedDigest = phase2Form4137Line1CValueDigest({
      taxProfileId: input.taxProfileId,
      taxYear: input.taxYear,
      recipientFactId: value.fact.id,
      recipient: value.fact.recipient,
      employerId: value.employerId,
      valueCents: value.amountCents,
    });
    const result = reviewOutcome(review.review_outcome);
    const structurallyValid = review.tax_profile_id === input.taxProfileId
      && Number(review.tax_year) === input.taxYear
      && review.recipient_fact_id === value.fact.id
      && review.source_artifact_id === source.id
      && review.recipient === value.fact.recipient
      && review.employer_id === value.employerId
      && review.reviewer_role === 'tax-reviewer'
      && typeof review.reviewed_by === 'string'
      && review.reviewed_by !== input.ownerUserId
      && validDigest(reportedDigest)
      && validDigest(review.reported_value_sha256)
      && validDigest(review.source_document_sha256)
      && review.source_document_sha256 === source.sha256_at_link
      && result !== null;
    if (!structurallyValid) {
      staleComparisonCount += 1;
      blockers.push(`The latest line 1(c) review for ${value.fact.recipient} employer ${value.employerId} is stale or malformed.`);
      continue;
    }
    if (review.reported_value_sha256 !== reportedDigest) {
      staleComparisonCount += 1;
      blockers.push(`The saved Form 4137 line 1(c) amount changed after ${value.fact.recipient} employer ${value.employerId} was reviewed.`);
      continue;
    }
    if (result === 'reviewer_matches_source' && review.observed_value_sha256 === reportedDigest) {
      currentComparisonCount += 1;
      currentMatchCount += 1;
    } else if (result === 'reviewer_conflicts_with_source' && validDigest(review.observed_value_sha256)
      && review.observed_value_sha256 !== reportedDigest) {
      currentComparisonCount += 1;
      currentConflictCount += 1;
      blockers.push(`The current Form 4137 line 1(c) source amount conflicts with saved facts for ${value.fact.recipient} employer ${value.employerId}.`);
    } else if (result === 'reviewer_unable_to_reconcile' && review.observed_value_sha256 === null) {
      currentComparisonCount += 1;
      currentUnreconciledCount += 1;
      blockers.push(`The reviewer could not reconcile Form 4137 line 1(c) for ${value.fact.recipient} employer ${value.employerId}.`);
    } else {
      staleComparisonCount += 1;
      blockers.push(`The latest Form 4137 line 1(c) outcome for ${value.fact.recipient} employer ${value.employerId} has an invalid observation.`);
    }
  }

  const requiredEmployerRowCount = required.size;
  const completeCurrentMatchSet = blockers.length === 0 && currentMatchCount === requiredEmployerRowCount;
  if (requiredEmployerRowCount > 0 && !completeCurrentMatchSet) {
    blockers.push('Every saved Form 4137 employer line 1(c) amount, including zero, requires a current independent source match.');
  }
  return {
    summary: {
      loadStatus: 'loaded',
      requiredEmployerRowCount,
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
  };
}
