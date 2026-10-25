import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  phase2Form8919ReportedValueDigest,
  type Phase2Form8919IndependentReviewField,
  type Phase2Form8919IndependentReviewOutcome,
  type Phase2Form8919IndependentSourceReviewSummary,
  type Phase2Form8919IndependentReviewValue,
} from '@/engines/tax/accuracy/phase2-form8919-independent-review-contract';
import { isPhase2Form8919IndependentReviewField } from '@/engines/tax/accuracy/phase2-form8919-review-fields';
import { federalForm8919RecipientFactsSchema } from '@/schemas/federal-form-8919.schemas';
import type { Database } from '@/types/database';
import { readPersistedRows } from './persisted-row-pagination';

type Row = Record<string, unknown>;

function unavailableSummary(blockers: readonly string[] = []): Phase2Form8919IndependentSourceReviewSummary {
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
      'Separate-account Phase 2 Form 8919 comparison history could not be securely loaded; no independent comparison evidence was used.',
      ...blockers,
    ],
  };
}

function loadedSummary(input: {
  readonly linkedSourceCount: number;
  readonly currentComparisonCount: number;
  readonly currentMatchCount: number;
  readonly currentConflictCount: number;
  readonly currentUnreconciledCount: number;
  readonly staleComparisonCount: number;
  readonly blockers: readonly string[];
}): Phase2Form8919IndependentSourceReviewSummary {
  return {
    loadStatus: 'loaded',
    linkedSourceCount: input.linkedSourceCount,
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

function reviewKey(recordId: string, artifactId: string, page: number, line: number, field: string): string {
  return `${recordId}:${artifactId}:${page}:${line}:${field}`;
}

function employerValue(
  record: Row,
  page: number,
  line: number,
  field: Phase2Form8919IndependentReviewField,
): Phase2Form8919IndependentReviewValue | undefined {
  const parsed = federalForm8919RecipientFactsSchema.safeParse({
    recipient: record.recipient,
    filingStatus: record.filing_status,
    dataSource: record.data_source,
    employers: record.employers,
  });
  if (!parsed.success || parsed.data.filingStatus !== 'filed') return undefined;
  const employer = parsed.data.employers.find((candidate) => candidate.formPage === page && candidate.lineNumber === line);
  if (!employer) return undefined;
  switch (field) {
    case 'firm_name': return employer.firmName;
    case 'federal_identification_number': return employer.federalIdentificationNumber;
    case 'reason_code': return employer.reasonCode;
    case 'irs_correspondence_date': return employer.irsCorrespondenceDate ?? null;
    case 'received_1099_misc_or_nec': return employer.received1099MiscOrNec;
    case 'form_ss8_filed_by_return_date': return employer.formSs8FiledByReturnDate ?? null;
    case 'wages_without_fica_withholding_cents': return employer.wagesWithoutFicaWithholdingCents;
  }
}

function isOutcome(value: unknown): value is Phase2Form8919IndependentReviewOutcome {
  return value === 'reviewer_matches_source'
    || value === 'reviewer_conflicts_with_source'
    || value === 'reviewer_unable_to_reconcile';
}

/** Only counts and blockers leave this server-only function; no employer value or digest is serialized. */
export async function loadPersistedPhase2Form8919IndependentReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly recipientFacts: readonly Row[];
  readonly sourceArtifacts: { readonly loadStatus: 'loaded' | 'unavailable'; readonly records: readonly Row[] };
}): Promise<{ readonly summary: Phase2Form8919IndependentSourceReviewSummary }> {
  if (input.taxYear !== 2024 && input.taxYear !== 2025 && input.taxYear !== 2026) {
    return { summary: loadedSummary({
      linkedSourceCount: 0,
      currentComparisonCount: 0,
      currentMatchCount: 0,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      staleComparisonCount: 0,
      blockers: [],
    }) };
  }
  if (input.sourceArtifacts.loadStatus !== 'loaded') {
    return { summary: unavailableSummary(['Tax-year source artifacts are unavailable for Form 8919 comparison reconciliation.']) };
  }

  const blockers: string[] = [];
  if (input.taxYear === 2026) {
    blockers.push('2026 Form 8919 review uses early-release IRS draft forms and is provisional; this source comparison does not authorize filing or calculation.');
  }
  const recordsById = new Map<string, Row>();
  for (const record of input.recipientFacts) {
    const id = typeof record.id === 'string' ? record.id : '';
    const valid = id.length > 0
      && record.tax_profile_id === input.taxProfileId
      && Number(record.tax_year) === input.taxYear
      && !recordsById.has(id)
      && federalForm8919RecipientFactsSchema.safeParse({
        recipient: record.recipient,
        filingStatus: record.filing_status,
        employers: record.employers,
        dataSource: record.data_source,
      }).success;
    if (!valid) {
      blockers.push('The persisted Form 8919 snapshot contains an invalid owner, year, identity, or employer fact record.');
      continue;
    }
    recordsById.set(id, record);
  }

  const relevantArtifacts = input.sourceArtifacts.records.filter(
    (artifact) => artifact.source_record_table === 'tax_form_8919_recipient_facts',
  );
  const artifactsById = new Map<string, Row>();
  for (const artifact of relevantArtifacts) {
    const id = typeof artifact.id === 'string' ? artifact.id : '';
    const recordId = typeof artifact.source_record_id === 'string' ? artifact.source_record_id : '';
    const record = recordsById.get(recordId);
    const facts = record && federalForm8919RecipientFactsSchema.safeParse({
      recipient: record.recipient,
      filingStatus: record.filing_status,
      employers: record.employers,
      dataSource: record.data_source,
    });
    const valid = id.length > 0
      && !artifactsById.has(id)
      && artifact.tax_profile_id === input.taxProfileId
      && Number(artifact.tax_year) === input.taxYear
      && artifact.source_kind === 'form_8919'
      && artifact.evidence_status === 'uploaded_needs_review'
      && artifact.created_by === input.ownerUserId
      && artifact.document_owner_user_id === input.ownerUserId
      && validDigest(artifact.sha256_at_link)
      && artifact.sha256_at_link === artifact.document_checksum_sha256
      && facts?.success === true
      && facts.data.filingStatus === 'filed';
    if (!valid) {
      blockers.push(`One or more Form 8919 source links did not match the owner, ${input.taxYear} filed fact row, evidence category, or immutable document checksum.`);
      continue;
    }
    artifactsById.set(id, artifact);
  }

  const filedFactCount = [...recordsById.values()].filter((record) => record.filing_status === 'filed').length;
  if (filedFactCount > 0 && artifactsById.size === 0) {
    blockers.push('Filed Form 8919 facts have no checksum-linked source documents for independent comparison.');
  }
  if (artifactsById.size === 0) {
    return { summary: loadedSummary({
      linkedSourceCount: 0,
      currentComparisonCount: 0,
      currentMatchCount: 0,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      staleComparisonCount: 0,
      blockers,
    }) };
  }

  try {
    const reviewRows = await readPersistedRows(
      input.supabase,
      'tax_phase2_form8919_independent_reviews',
      'id,review_sequence,tax_profile_id,tax_year,recipient_fact_id,source_artifact_id,employer_page,employer_line,source_field,reported_value_sha256,observed_value_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by',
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
      const recordId = typeof row.recipient_fact_id === 'string' ? row.recipient_fact_id : '';
      const artifactId = typeof row.source_artifact_id === 'string' ? row.source_artifact_id : '';
      const page = Number(row.employer_page);
      const line = Number(row.employer_line);
      const field = isPhase2Form8919IndependentReviewField(row.source_field) ? row.source_field : null;
      const key = recordId && artifactId && Number.isInteger(page) && Number.isInteger(line) && field
        ? reviewKey(recordId, artifactId, page, line, field)
        : null;
      const sequence = integerSequence(row.review_sequence);
      if (!id || seenReviewIds.has(id)) {
        blockers.push('One or more Form 8919 comparisons have a missing or duplicate identity.');
        if (key) invalidLatestKeys.add(key);
        continue;
      }
      seenReviewIds.add(id);
      if (!key || !sequence) {
        blockers.push('One or more Form 8919 comparisons have an invalid employer field or review sequence.');
        if (key) invalidLatestKeys.add(key);
        continue;
      }
      const previous = latestCandidates.get(key);
      if (previous && previous.sequence === sequence) {
        invalidLatestKeys.add(key);
        blockers.push('Form 8919 comparisons contain a duplicate sequence for one artifact field.');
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
      const recordId = String(row.recipient_fact_id);
      const artifactId = String(row.source_artifact_id);
      const page = Number(row.employer_page);
      const line = Number(row.employer_line);
      const field = row.source_field as Phase2Form8919IndependentReviewField;
      const record = recordsById.get(recordId);
      const artifact = artifactsById.get(artifactId);
      const value = record ? employerValue(record, page, line, field) : undefined;
      const expectedDigest = value === undefined ? null : phase2Form8919ReportedValueDigest({
        recipientFactId: recordId,
        employerPage: page,
        employerLine: line,
        sourceField: field,
        value,
      });
      const sourceDigest = artifact?.sha256_at_link;
      const observedDigest = row.observed_value_sha256;
      if (!record || !artifact || !expectedDigest || !validDigest(sourceDigest)
        || sourceDigest !== artifact.document_checksum_sha256
        || row.tax_profile_id !== input.taxProfileId
        || Number(row.tax_year) !== input.taxYear
        || artifact.source_record_id !== recordId
        || row.reviewed_by === input.ownerUserId
        || typeof row.reviewed_by !== 'string'
        || row.reviewer_role !== 'tax-reviewer'
        || row.reported_value_sha256 === undefined
        || !validDigest(row.reported_value_sha256)
        || row.source_document_sha256 !== sourceDigest) {
        blockers.push('One or more Form 8919 comparisons did not match the owner, year, reviewer role, fact row, employer line, or linked source.');
        continue;
      }
      if (row.reported_value_sha256 !== expectedDigest) {
        staleComparisonCount += 1;
        blockers.push('One or more latest Form 8919 comparisons are stale because a saved employer fact changed after review.');
        continue;
      }
      const outcome = row.review_outcome;
      const outcomeValid = isOutcome(outcome)
        && (outcome === 'reviewer_unable_to_reconcile'
          ? observedDigest === null
          : validDigest(observedDigest)
            && (outcome === 'reviewer_matches_source'
              ? observedDigest === expectedDigest
              : observedDigest !== expectedDigest));
      if (!outcomeValid) {
        blockers.push('One or more Form 8919 comparisons have an inconsistent outcome and observation digest.');
        continue;
      }
      currentComparisonCount += 1;
      if (outcome === 'reviewer_matches_source') currentMatchCount += 1;
      if (outcome === 'reviewer_conflicts_with_source') currentConflictCount += 1;
      if (outcome === 'reviewer_unable_to_reconcile') currentUnreconciledCount += 1;
    }

    if (currentComparisonCount === 0 && staleComparisonCount === 0) {
      blockers.push('Linked Form 8919 documents have no current field-level comparisons; a document link alone does not verify the saved employer facts.');
    }
    if (staleComparisonCount > 0) blockers.push(`${staleComparisonCount} latest Form 8919 comparison(s) are stale and require a new review.`);
    if (currentConflictCount > 0) blockers.push(`${currentConflictCount} current Form 8919 comparison(s) report a conflict with the linked source.`);
    if (currentUnreconciledCount > 0) blockers.push(`${currentUnreconciledCount} current Form 8919 comparison(s) could not be reconciled to the linked source.`);
    if (currentComparisonCount > 0) {
      blockers.push('Selected Form 8919 comparisons verify transcription only; worker classification, IRS agreement, eligibility, tax treatment, and complete payroll liability remain unresolved.');
    }
    return { summary: loadedSummary({
      linkedSourceCount: artifactsById.size,
      currentComparisonCount,
      currentMatchCount,
      currentConflictCount,
      currentUnreconciledCount,
      staleComparisonCount,
      blockers,
    }) };
  } catch {
    return { summary: unavailableSummary(['The Phase 2 Form 8919 independent-review ledger query failed or returned an invalid page.']) };
  }
}
