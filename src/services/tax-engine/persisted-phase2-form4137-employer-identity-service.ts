import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { storedFederalForm4137RecipientFactsSchema } from '@/schemas/federal-form-4137.schemas';
import {
  isValidPhase2EmployerEin,
  phase2Form4137EmployerIdentityEinDigest,
  type Phase2Form4137EmployerIdentityReviewOutcome,
  type Phase2Form4137EmployerIdentityReviewSummary,
} from '@/engines/tax/accuracy/phase2-form4137-employer-identity-contract';
import type { Database } from '@/types/database';
import { readPersistedRows } from './persisted-row-pagination';

type Row = Record<string, unknown>;

interface RequiredEmployerRow {
  readonly fact: Row;
  readonly recipient: 'primary' | 'spouse';
  readonly employerId: string;
  readonly w2: Row;
  readonly w2Ein: string;
  readonly formArtifact: Row;
  readonly w2Artifact: Row;
  readonly key: string;
}

function blankSummary(blockers: readonly string[] = []): Phase2Form4137EmployerIdentityReviewSummary {
  return {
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
      'Form 4137 and Form W-2 employer EIN reconciliation could not be securely loaded; no identity comparison was used.',
      ...blockers,
    ],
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

function outcome(value: unknown): Phase2Form4137EmployerIdentityReviewOutcome | null {
  return value === 'reviewer_matches_source'
    || value === 'reviewer_conflicts_with_source'
    || value === 'reviewer_unable_to_reconcile'
    ? value
    : null;
}

function key(factId: string, w2RecordId: string): string {
  return `${factId}:${w2RecordId}`;
}

/**
 * Requires a current independent comparison of the EIN shown on both source
 * documents for every active Form 4137/W-2 employer row. Digests and counts
 * are returned; no EIN or reviewer-supplied observation leaves this service.
 */
export async function loadPersistedPhase2Form4137EmployerIdentitySummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly w2Rows: readonly Row[];
  readonly recipientFacts: readonly Row[];
  readonly sourceArtifacts: { readonly loadStatus: 'loaded' | 'unavailable'; readonly records: readonly Row[] };
}): Promise<Phase2Form4137EmployerIdentityReviewSummary> {
  if (![2024, 2025, 2026].includes(input.taxYear)) return blankSummary(['Employer identity reconciliation is unavailable for this tax year.']);
  if (input.sourceArtifacts.loadStatus !== 'loaded') return blankSummary(['Tax-year source documents are unavailable.']);

  const blockers: string[] = [];
  const w2ByEmployer = new Map<string, Row[]>();
  const w2ById = new Map<string, Row>();
  const einsByRecipient = new Map<string, Set<string>>();
  for (const w2 of input.w2Rows) {
    const id = typeof w2.id === 'string' ? w2.id : '';
    const recipient = w2.recipient;
    const employerId = typeof w2.employer_id === 'string' ? w2.employer_id : '';
    if (!id || (recipient !== 'primary' && recipient !== 'spouse') || !employerId || w2ById.has(id)) {
      blockers.push('An active Form W-2 row has a missing or duplicate identity.');
      continue;
    }
    w2ById.set(id, w2);
    const groupKey = `${recipient}:${employerId}`;
    const group = w2ByEmployer.get(groupKey) ?? [];
    group.push(w2);
    w2ByEmployer.set(groupKey, group);
    const ein = w2.employer_ein;
    if (!isValidPhase2EmployerEin(ein)) {
      blockers.push(`Active W-2 employer ${employerId} for ${recipient} needs a valid nine-digit EIN before Form 4137 can be reconciled.`);
      continue;
    }
    const recipientEins = einsByRecipient.get(recipient) ?? new Set<string>();
    recipientEins.add(ein.replace(/[\s-]/g, ''));
    einsByRecipient.set(recipient, recipientEins);
  }

  const formArtifactByFact = new Map<string, Row[]>();
  const w2ArtifactsByRecord = new Map<string, Row[]>();
  for (const artifact of input.sourceArtifacts.records) {
    if (artifact.source_record_table === 'tax_form_4137_recipient_facts'
      && artifact.source_kind === 'form_4137_employer_identity') {
      const factId = typeof artifact.source_record_id === 'string' ? artifact.source_record_id : '';
      const values = formArtifactByFact.get(factId) ?? [];
      values.push(artifact);
      formArtifactByFact.set(factId, values);
    }
    if (artifact.source_record_table === 'tax_w2_records' && artifact.source_kind === 'w2') {
      const w2Id = typeof artifact.source_record_id === 'string' ? artifact.source_record_id : '';
      const values = w2ArtifactsByRecord.get(w2Id) ?? [];
      values.push(artifact);
      w2ArtifactsByRecord.set(w2Id, values);
    }
  }

  const required: RequiredEmployerRow[] = [];
  const seenFactIds = new Set<string>();
  for (const fact of input.recipientFacts) {
    const factId = typeof fact.id === 'string' ? fact.id : '';
    const recipient = fact.recipient;
    if (!factId || fact.tax_profile_id !== input.taxProfileId || Number(fact.tax_year) !== input.taxYear
      || (recipient !== 'primary' && recipient !== 'spouse') || seenFactIds.has(factId)) {
      blockers.push('A Form 4137 facts row failed its exact owner, tax-year, recipient, or unique identity check.');
      continue;
    }
    seenFactIds.add(factId);
    const parsed = storedFederalForm4137RecipientFactsSchema.safeParse({
      recipient,
      rrtaCompensationCents: fact.rrta_compensation_cents,
      dataSource: fact.data_source,
      employers: fact.employers,
    });
    if (!parsed.success) {
      blockers.push(`Form 4137 employer rows for ${recipient} are malformed; their EINs cannot be reconciled.`);
      continue;
    }

    const formArtifacts = (formArtifactByFact.get(factId) ?? []).filter((artifact) => (
      artifact.id !== null
      && artifact.tax_profile_id === input.taxProfileId
      && Number(artifact.tax_year) === input.taxYear
      && artifact.source_record_table === 'tax_form_4137_recipient_facts'
      && artifact.source_record_id === factId
      && artifact.source_kind === 'form_4137_employer_identity'
      && artifact.evidence_status === 'uploaded_needs_review'
      && artifact.created_by === input.ownerUserId
      && artifact.document_owner_user_id === input.ownerUserId
      && validDigest(artifact.sha256_at_link)
      && artifact.sha256_at_link === artifact.document_checksum_sha256
    ));
    if (formArtifacts.length !== 1) {
      blockers.push(formArtifacts.length === 0
        ? `A single checksum-matched Form 4137 source document is required for ${recipient} employer identity comparisons.`
        : `Multiple Form 4137 identity source documents are linked for ${recipient}; reconcile to one source.`);
      continue;
    }

    const employerIds = new Set<string>();
    for (const employer of parsed.data.employers) {
      if (employerIds.has(employer.employerId)) {
        blockers.push(`Form 4137 contains duplicate employer rows for ${recipient}; EIN mapping is ambiguous.`);
        continue;
      }
      employerIds.add(employer.employerId);
      const w2Rows = w2ByEmployer.get(`${recipient}:${employer.employerId}`) ?? [];
      if (w2Rows.length === 0) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} has no current W-2 row.`);
        continue;
      }
      for (const w2 of w2Rows) {
        const w2Id = String(w2.id);
        const w2Ein = w2.employer_ein;
        if (!isValidPhase2EmployerEin(w2Ein)) continue;
        const w2Artifacts = (w2ArtifactsByRecord.get(w2Id) ?? []).filter((artifact) => (
          artifact.id !== null
          && artifact.tax_profile_id === input.taxProfileId
          && Number(artifact.tax_year) === input.taxYear
          && artifact.source_record_table === 'tax_w2_records'
          && artifact.source_record_id === w2Id
          && artifact.source_kind === 'w2'
          && artifact.evidence_status === 'uploaded_needs_review'
          && artifact.created_by === input.ownerUserId
          && artifact.document_owner_user_id === input.ownerUserId
          && validDigest(artifact.sha256_at_link)
          && artifact.sha256_at_link === artifact.document_checksum_sha256
        ));
        if (w2Artifacts.length !== 1) {
          blockers.push(w2Artifacts.length === 0
            ? `A single checksum-matched W-2 source is required for employer ${employer.employerId} (${recipient}).`
            : `Multiple W-2 source documents are linked to employer ${employer.employerId} (${recipient}); reconcile to one source.`);
          continue;
        }
        required.push({
          fact,
          recipient,
          employerId: employer.employerId,
          w2,
          w2Ein,
          formArtifact: formArtifacts[0],
          w2Artifact: w2Artifacts[0],
          key: key(factId, w2Id),
        });
      }
    }
  }

  for (const [recipient, eins] of einsByRecipient) {
    if (eins.size === 0) continue;
    const employerIdsByEin = new Map<string, Set<string>>();
    for (const [groupKey, rows] of w2ByEmployer) {
      if (!groupKey.startsWith(`${recipient}:`)) continue;
      const employerId = groupKey.slice(recipient.length + 1);
      for (const row of rows) {
        if (!isValidPhase2EmployerEin(row.employer_ein)) continue;
        const normalized = row.employer_ein.replace(/[\s-]/g, '');
        const ids = employerIdsByEin.get(normalized) ?? new Set<string>();
        ids.add(employerId);
        employerIdsByEin.set(normalized, ids);
      }
    }
    for (const ids of employerIdsByEin.values()) {
      if (ids.size > 1) blockers.push(`More than one saved W-2 employer key for ${recipient} has the same EIN; consolidate the employer rows before Form 4137 can be calculated.`);
    }
  }

  const requiredKeys = new Set(required.map((item) => item.key));
  let reviews: Row[];
  try {
    reviews = await readPersistedRows(
      input.supabase,
      'tax_phase2_form4137_employer_identity_reviews',
      'id,review_sequence,tax_profile_id,tax_year,recipient_fact_id,w2_record_id,form4137_source_artifact_id,w2_source_artifact_id,recipient,employer_id,reported_w2_ein_sha256,observed_w2_ein_sha256,observed_form4137_ein_sha256,form4137_source_document_sha256,w2_source_document_sha256,form4137_source_page,w2_source_page,review_outcome,reviewer_role,reviewed_by',
      [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: input.taxYear },
      ],
      { orderColumn: 'review_sequence' },
    );
  } catch {
    return blankSummary(['The append-only employer identity comparison ledger could not be queried.']);
  }

  const latest = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
  const seenIds = new Set<string>();
  const duplicateLatest = new Set<string>();
  for (const review of reviews) {
    const factId = typeof review.recipient_fact_id === 'string' ? review.recipient_fact_id : '';
    const w2Id = typeof review.w2_record_id === 'string' ? review.w2_record_id : '';
    const rowKey = key(factId, w2Id);
    if (!requiredKeys.has(rowKey)) continue;
    const id = typeof review.id === 'string' ? review.id : '';
    const seq = sequence(review.review_sequence);
    if (!id || seenIds.has(id) || !seq) {
      blockers.push('A Form 4137 employer identity review has a missing or duplicate row identity or sequence.');
      duplicateLatest.add(rowKey);
      continue;
    }
    seenIds.add(id);
    const current = latest.get(rowKey);
    if (current?.sequence === seq) duplicateLatest.add(rowKey);
    if (!current || seq > current.sequence) latest.set(rowKey, { row: review, sequence: seq });
  }

  let currentComparisonCount = 0;
  let currentMatchCount = 0;
  let currentConflictCount = 0;
  let currentUnreconciledCount = 0;
  let staleComparisonCount = 0;
  for (const item of required) {
    if (duplicateLatest.has(item.key)) {
      staleComparisonCount += 1;
      blockers.push(`Employer EIN comparison for ${item.employerId} (${item.recipient}) has an ambiguous review sequence.`);
      continue;
    }
    const review = latest.get(item.key)?.row;
    if (!review) {
      blockers.push(`No independent W-2/Form 4137 EIN comparison is recorded for employer ${item.employerId} (${item.recipient}).`);
      continue;
    }
    const factId = String(item.fact.id);
    const w2Id = String(item.w2.id);
    const expected = phase2Form4137EmployerIdentityEinDigest({
      taxProfileId: input.taxProfileId,
      taxYear: input.taxYear,
      recipientFactId: factId,
      recipient: item.recipient,
      employerId: item.employerId,
      w2RecordId: w2Id,
      ein: item.w2Ein,
    });
    const result = outcome(review.review_outcome);
    const formArtifactId = typeof item.formArtifact.id === 'string' ? item.formArtifact.id : '';
    const w2ArtifactId = typeof item.w2Artifact.id === 'string' ? item.w2Artifact.id : '';
    const structurallyValid = expected !== null
      && review.tax_profile_id === input.taxProfileId
      && Number(review.tax_year) === input.taxYear
      && review.recipient_fact_id === factId
      && review.w2_record_id === w2Id
      && review.form4137_source_artifact_id === formArtifactId
      && review.w2_source_artifact_id === w2ArtifactId
      && review.recipient === item.recipient
      && review.employer_id === item.employerId
      && review.reviewed_by !== input.ownerUserId
      && review.reviewer_role === 'tax-reviewer'
      && validDigest(review.reported_w2_ein_sha256)
      && (review.observed_w2_ein_sha256 === null || validDigest(review.observed_w2_ein_sha256))
      && (review.observed_form4137_ein_sha256 === null || validDigest(review.observed_form4137_ein_sha256))
      && validDigest(review.form4137_source_document_sha256)
      && validDigest(review.w2_source_document_sha256)
      && Number.isSafeInteger(review.form4137_source_page) && Number(review.form4137_source_page) >= 1
      && Number.isSafeInteger(review.w2_source_page) && Number(review.w2_source_page) >= 1
      && result !== null
      && (result === 'reviewer_unable_to_reconcile'
        ? review.observed_w2_ein_sha256 === null && review.observed_form4137_ein_sha256 === null
        : result === 'reviewer_matches_source'
          ? review.observed_w2_ein_sha256 === expected && review.observed_form4137_ein_sha256 === expected
          : (review.observed_w2_ein_sha256 !== null || review.observed_form4137_ein_sha256 !== null)
            && (review.observed_w2_ein_sha256 !== expected || review.observed_form4137_ein_sha256 !== expected));
    if (!structurallyValid) {
      staleComparisonCount += 1;
      blockers.push(`The latest independent EIN comparison for employer ${item.employerId} (${item.recipient}) is malformed.`);
      continue;
    }
    if (review.reported_w2_ein_sha256 !== expected
      || review.form4137_source_document_sha256 !== item.formArtifact.sha256_at_link
      || review.w2_source_document_sha256 !== item.w2Artifact.sha256_at_link) {
      staleComparisonCount += 1;
      blockers.push(`The EIN comparison for employer ${item.employerId} (${item.recipient}) is stale against its W-2 EIN or linked source document.`);
      continue;
    }
    currentComparisonCount += 1;
    if (result === 'reviewer_matches_source') currentMatchCount += 1;
    else if (result === 'reviewer_conflicts_with_source') {
      currentConflictCount += 1;
      blockers.push(`The W-2 and Form 4137 employer EINs do not both match for employer ${item.employerId} (${item.recipient}).`);
    } else {
      currentUnreconciledCount += 1;
      blockers.push(`The W-2 and Form 4137 employer EINs could not be reconciled for employer ${item.employerId} (${item.recipient}).`);
    }
  }

  const requiredEmployerRowCount = required.length;
  const completeCurrentMatchSet = blockers.length === 0
    && currentComparisonCount === requiredEmployerRowCount
    && currentMatchCount === requiredEmployerRowCount
    && currentConflictCount === 0
    && currentUnreconciledCount === 0
    && staleComparisonCount === 0;
  return {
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
  };
}
