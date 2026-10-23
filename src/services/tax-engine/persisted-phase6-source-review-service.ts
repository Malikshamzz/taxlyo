import 'server-only';

import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { infer as Infer } from 'zod';
import {
  inspectPhase6Form1095AReport,
  phase6Form1095AReportedFactsSchema,
} from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';
import {
  isPhase6IndependentReviewSourceField,
  phase6ReportSourceFieldValue,
  phase6RequiredSourceComparisonsForStatement,
  phase6ReportedValueDigest,
  type Phase6IndependentReviewSourceField,
  type Phase6IndependentSourceReviewSummary,
} from '@/engines/tax/accuracy/phase6-independent-review-contract';
import type { Database } from '@/types/database';
import { readPersistedRowsForValueChunks } from './persisted-row-pagination';

type Row = Record<string, unknown>;
type ReportedFacts = Infer<typeof phase6Form1095AReportedFactsSchema>;

export interface PersistedPhase6IndependentReviewSnapshot {
  readonly summary: Phase6IndependentSourceReviewSummary;
  /** Internal binding digest for a future tax adjudication; never serialize it to an owner response. */
  readonly sourceReviewDigest: string | null;
  /** Private source artifacts used by the current comparisons; never serialize identifiers to a client. */
  readonly sourceArtifactIds: readonly string[];
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Row)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, canonicalize(entry)]));
  }
  return value;
}

function sourceReviewDigest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(canonicalize(value)), 'utf8').digest('hex');
}

function currentPtcClaimInventoryDigestInput(claims: readonly Row[], taxProfileId: string, taxYear: number) {
  return claims
    .filter((claim) => claim.tax_profile_id === taxProfileId
      && Number(claim.tax_year) === taxYear
      && claim.credit_family === 'premium_tax_credit')
    .map((claim) => ({
      id: claim.id,
      supersedesId: claim.supersedes_id,
      reportedFacts: claim.reported_facts,
    }))
    .sort((left, right) => String(left.id ?? '').localeCompare(String(right.id ?? '')));
}

function unavailableSummary(blockers: readonly string[] = []): Phase6IndependentSourceReviewSummary {
  return {
    loadStatus: 'unavailable',
    currentStructuredClaimCount: null,
    requiredComparisonCount: null,
    currentComparisonCount: null,
    pendingComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [
      'Separate-account Phase 6 source-comparison history could not be securely loaded; no independent comparison evidence was used.',
      ...blockers,
    ],
  };
}

function loadedSummary(input: {
  readonly currentStructuredClaimCount: number;
  readonly requiredComparisonCount: number;
  readonly currentComparisonCount: number;
  readonly pendingComparisonCount: number;
  readonly currentMatchCount: number;
  readonly currentConflictCount: number;
  readonly currentUnreconciledCount: number;
  readonly blockers: readonly string[];
}): Phase6IndependentSourceReviewSummary {
  return {
    loadStatus: 'loaded',
    currentStructuredClaimCount: input.currentStructuredClaimCount,
    requiredComparisonCount: input.requiredComparisonCount,
    currentComparisonCount: input.currentComparisonCount,
    pendingComparisonCount: input.pendingComparisonCount,
    currentMatchCount: input.currentMatchCount,
    currentConflictCount: input.currentConflictCount,
    currentUnreconciledCount: input.currentUnreconciledCount,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [...new Set(input.blockers)],
  };
}

function isRecord(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parsedReport(value: unknown): ReportedFacts | null {
  if (!isRecord(value)) return null;
  const inspection = inspectPhase6Form1095AReport(value, 2025);
  if (!inspection.present || !inspection.valid) return null;
  const parsed = phase6Form1095AReportedFactsSchema.safeParse(value.form1095AReportedFacts);
  return parsed.success ? parsed.data : null;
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

function reviewFactKey(input: {
  readonly claimId: string;
  readonly statementRecordKey: string;
  readonly sourceField: string;
  readonly month: number | null;
}): string {
  return [input.claimId, input.statementRecordKey, input.sourceField, input.month ?? 'annual'].join(':');
}

function reportMapForCurrentClaims(input: {
  readonly claims: readonly Row[];
  readonly taxProfileId: string;
  readonly taxYear: number;
}): {
  readonly reports: ReadonlyMap<string, ReportedFacts>;
  readonly supersededClaimIds: ReadonlySet<string>;
  readonly blockers: readonly string[];
} {
  const reports = new Map<string, ReportedFacts>();
  const supersededClaimIds = new Set<string>();
  const blockers: string[] = [];
  const ids = new Set(input.claims.flatMap((claim) => typeof claim.id === 'string' ? [claim.id] : []));

  for (const claim of input.claims) {
    if (typeof claim.supersedes_id === 'string') supersededClaimIds.add(claim.supersedes_id);
    if (claim.tax_profile_id !== input.taxProfileId || Number(claim.tax_year) !== input.taxYear) {
      blockers.push('A Phase 6 claim did not match the requested owner-scoped profile and tax year.');
    }
  }

  for (const claim of input.claims) {
    if (claim.credit_family !== 'premium_tax_credit' || Number(claim.tax_year) !== 2025) continue;
    const id = typeof claim.id === 'string' ? claim.id : null;
    if (!id || !ids.has(id)) {
      blockers.push('A persisted PTC claim is missing a stable identity and cannot be independently compared.');
      continue;
    }
    const inspection = inspectPhase6Form1095AReport(claim.reported_facts, 2025);
    if (inspection.present && !inspection.valid) {
      blockers.push('A persisted Form 1095-A report is malformed and its comparison status cannot be evaluated.');
      continue;
    }
    if (!inspection.present) continue;
    const report = parsedReport(claim.reported_facts);
    if (!report) {
      blockers.push('A structured Form 1095-A report could not be reconstructed for current comparison review.');
      continue;
    }
    if (report.schemaVersion === 'phase6-form-1095-a-reported-v1') {
      blockers.push('A legacy Form 1095-A report does not include the Part II covered-person roster and dates; enter a current report before assessing complete source coverage.');
    } else if (report.schemaVersion === 'phase6-form-1095-a-reported-v2') {
      blockers.push('Part I Marketplace and policy identifiers and additional Part II continuation forms are not modeled in this legacy report; the submitted statements cannot establish complete Marketplace coverage or policy reconciliation.');
    }
    if (!supersededClaimIds.has(id)) reports.set(id, report);
  }

  return { reports, supersededClaimIds, blockers };
}

/**
 * Evaluates a privacy-preserving summary of current human comparisons. It
 * checks claim/field/artifact identity and comparison digests but never
 * returns or promotes taxpayer values into a calculation contract.
 */
export async function loadPersistedPhase6IndependentReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly claims: readonly Row[];
  readonly sourceArtifacts: {
    readonly loadStatus: 'loaded' | 'unavailable';
    readonly records: readonly Row[];
  };
}): Promise<PersistedPhase6IndependentReviewSnapshot> {
  if (input.taxYear !== 2025) {
    const blockers: string[] = [];
    const hasClaimScopeMismatch = input.claims.some((claim) =>
      typeof claim.id !== 'string'
      || claim.tax_profile_id !== input.taxProfileId
      || Number(claim.tax_year) !== input.taxYear);
    if (hasClaimScopeMismatch) {
      blockers.push('A Phase 6 claim did not match the requested owner-scoped profile and tax year.');
    }
    const hasCurrentPremiumTaxCreditClaim = input.claims.some((claim) =>
      claim.tax_profile_id === input.taxProfileId
      && Number(claim.tax_year) === input.taxYear
      && claim.credit_family === 'premium_tax_credit');
    if (hasCurrentPremiumTaxCreditClaim) {
      blockers.push(`A persisted PTC claim exists for tax year ${input.taxYear}, but independent Form 1095-A source comparisons are supported only for 2025; keep the claim review-only.`);
    }

    return {
      summary: loadedSummary({
        currentStructuredClaimCount: 0,
        requiredComparisonCount: 0,
        currentComparisonCount: 0,
        pendingComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        blockers,
      }),
      sourceReviewDigest: null,
      sourceArtifactIds: [],
    };
  }
  if (input.sourceArtifacts.loadStatus !== 'loaded') {
    return {
      summary: unavailableSummary(['Tax-year source artifacts are unavailable for independent-comparison reconciliation.']),
      sourceReviewDigest: null,
      sourceArtifactIds: [],
    };
  }

  const claimState = reportMapForCurrentClaims({
    claims: input.claims,
    taxProfileId: input.taxProfileId,
    taxYear: input.taxYear,
  });
  const currentClaimIds = [...claimState.reports.keys()];
  const requiredComparisonCount = [...claimState.reports.values()].reduce(
    (total, report) => total + report.statements.reduce(
      (statementTotal, statement) => statementTotal + phase6RequiredSourceComparisonsForStatement(statement),
      0,
    ),
    0,
  );
  if (!Number.isSafeInteger(requiredComparisonCount)) {
    return {
      summary: unavailableSummary(['The current Form 1095-A comparison requirement exceeded the safe count range.']),
      sourceReviewDigest: null,
      sourceArtifactIds: [],
    };
  }
  const artifactsById = new Map<string, Row>();
  for (const artifact of input.sourceArtifacts.records) {
    if (typeof artifact.id === 'string') artifactsById.set(artifact.id, artifact);
  }
  if (currentClaimIds.length === 0) {
    return {
      summary: loadedSummary({
        currentStructuredClaimCount: 0,
        requiredComparisonCount: 0,
        currentComparisonCount: 0,
        pendingComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        blockers: claimState.blockers,
      }),
      sourceReviewDigest: null,
      sourceArtifactIds: [],
    };
  }

  try {
    const rows = await readPersistedRowsForValueChunks(
      input.supabase,
      'tax_phase6_claim_independent_reviews',
      'id,review_sequence,tax_profile_id,tax_year,claim_id,source_artifact_id,statement_record_key,source_field,month,reported_value_sha256,observed_value_sha256,source_document_sha256,source_page,review_outcome,reviewer_role,reviewed_by',
      [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: input.taxYear },
      ],
      'claim_id',
      currentClaimIds,
    );
    const blockers = [...claimState.blockers];
    const latestCandidates = new Map<string, {
      readonly row: Row;
      readonly sequence: bigint;
      readonly claimId: string;
      readonly statementKey: string;
      readonly field: Phase6IndependentReviewSourceField;
      readonly month: number | null;
    }>();
    const unorderableFactKeys = new Set<string>();
    const seenIds = new Set<string>();

    for (const row of rows) {
      const id = typeof row.id === 'string' ? row.id : '';
      const claimId = typeof row.claim_id === 'string' ? row.claim_id : '';
      const statementKey = typeof row.statement_record_key === 'string' ? row.statement_record_key : '';
      const field = typeof row.source_field === 'string' && isPhase6IndependentReviewSourceField(row.source_field)
        ? row.source_field as Phase6IndependentReviewSourceField
        : null;
      const month = row.month === null ? null : typeof row.month === 'number' && Number.isInteger(row.month) ? row.month : Number.NaN;
      const report = claimState.reports.get(claimId);
      const statement = report?.statements.find((item) => item.statementRecordKey === statementKey);
      const sequence = integerSequence(row.review_sequence);
      const isMonthlyField = field?.startsWith('monthly_') ?? false;
      const fieldMonthValid = field !== null
        && (isMonthlyField ? typeof month === 'number' && Number.isInteger(month) && month >= 1 && month <= 12 : month === null);
      if (!id || seenIds.has(id)) {
        blockers.push('One or more independent Phase 6 comparisons did not match the current owner, claim, source artifact, statement, field, or report digest.');
        continue;
      }
      seenIds.add(id);

      if (!claimState.reports.has(claimId)
        || claimState.supersededClaimIds.has(claimId)
        || !statement
        || !field
        || !fieldMonthValid) {
        blockers.push('One or more independent Phase 6 comparisons did not match the current owner, claim, source artifact, statement, field, or report digest.');
        continue;
      }

      const key = reviewFactKey({ claimId, statementRecordKey: statementKey, sourceField: field, month });
      if (sequence === null) {
        unorderableFactKeys.add(key);
        blockers.push('One or more independent Phase 6 comparisons do not have a valid review sequence, so the latest comparison cannot be selected.');
        continue;
      }
      const previousCandidate = latestCandidates.get(key);
      if (previousCandidate && sequence === previousCandidate.sequence) {
        unorderableFactKeys.add(key);
        blockers.push('Independent Phase 6 comparisons contain a duplicate review sequence for one reported field.');
        continue;
      }
      if (!previousCandidate || sequence > previousCandidate.sequence) {
        latestCandidates.set(key, { row, sequence, claimId, statementKey, field, month });
      }
    }

    const latest = new Map<string, string>();
    const latestEvidence = new Map<string, Row>();
    for (const [key, candidate] of latestCandidates) {
      if (unorderableFactKeys.has(key)) continue;
      const { row, claimId, statementKey, field, month } = candidate;
      const report = claimState.reports.get(claimId);
      const statement = report?.statements.find((item) => item.statementRecordKey === statementKey);
      const artifact = typeof row.source_artifact_id === 'string' ? artifactsById.get(row.source_artifact_id) : undefined;
      const reportedValue = statement ? phase6ReportSourceFieldValue(statement, field, month) : undefined;
      const expectedReportedDigest = reportedValue === undefined
        ? null
        : phase6ReportedValueDigest({
          claimId,
          statementRecordKey: statementKey,
          sourceField: field,
          month,
          value: reportedValue,
        });
      const sourceDigest = artifact?.sha256_at_link;
      const documentDigest = artifact?.document_checksum_sha256;
      const structurallyValid = row.tax_profile_id === input.taxProfileId
        && Number(row.tax_year) === input.taxYear
        && typeof row.reviewed_by === 'string'
        && row.reviewed_by.length > 0
        && row.reviewed_by !== input.ownerUserId
        && row.reviewer_role === 'tax-reviewer'
        && !!statement
        && !!artifact
        && artifact.tax_profile_id === input.taxProfileId
        && Number(artifact.tax_year) === input.taxYear
        && artifact.source_record_table === 'tax_federal_credit_claim_inventory'
        && artifact.source_record_id === claimId
        && artifact.source_kind === 'federal_credit'
        && artifact.evidence_status === 'uploaded_needs_review'
        && artifact.created_by === input.ownerUserId
        && artifact.document_owner_user_id === input.ownerUserId
        && validDigest(sourceDigest)
        && sourceDigest === documentDigest
        && row.source_document_sha256 === sourceDigest
        && expectedReportedDigest !== null
        && row.reported_value_sha256 === expectedReportedDigest;
      if (!structurallyValid) {
        blockers.push('One or more independent Phase 6 comparisons did not match the current owner, claim, source artifact, statement, field, or report digest.');
        continue;
      }

      const outcome = row.review_outcome;
      const observedDigest = row.observed_value_sha256;
      const outcomeValid = outcome === 'reviewer_unable_to_reconcile'
        ? observedDigest === null
        : validDigest(observedDigest)
          && (outcome === 'reviewer_matches_source'
            ? observedDigest === expectedReportedDigest
            : outcome === 'reviewer_conflicts_with_source' && observedDigest !== expectedReportedDigest);
      if (!outcomeValid) {
        blockers.push('One or more independent Phase 6 comparisons have an inconsistent recorded outcome and digest.');
        continue;
      }

      latest.set(key, String(outcome));
      latestEvidence.set(key, {
        reviewId: row.id,
        reviewSequence: candidate.sequence.toString(),
        taxProfileId: row.tax_profile_id,
        taxYear: Number(row.tax_year),
        claimId,
        statementRecordKey: statementKey,
        sourceField: field,
        month,
        sourceArtifactId: row.source_artifact_id,
        reportedValueSha256: row.reported_value_sha256,
        observedValueSha256: row.observed_value_sha256,
        sourceDocumentSha256: row.source_document_sha256,
        reviewOutcome: outcome,
        reviewerRole: row.reviewer_role,
        reviewedBy: row.reviewed_by,
      });
    }

    const outcomes = [...latest.values()];
    const matchCount = outcomes.filter((outcome) => outcome === 'reviewer_matches_source').length;
    const conflictCount = outcomes.filter((outcome) => outcome === 'reviewer_conflicts_with_source').length;
    const unreconciledCount = outcomes.filter((outcome) => outcome === 'reviewer_unable_to_reconcile').length;
    const pendingComparisonCount = Math.max(0, requiredComparisonCount - latest.size);
    if (pendingComparisonCount > 0) {
      blockers.push(`${pendingComparisonCount} required Form 1095-A field comparison(s) are still pending for the current structured reports.`);
    }
    if (currentClaimIds.length > 0 && latest.size === 0) {
      blockers.push('No current separate-account Form 1095-A field comparisons are recorded; zero comparisons does not establish that no marketplace coverage or advance credit occurred.');
    }
    if (conflictCount > 0) {
      blockers.push(`${conflictCount} current Form 1095-A field comparison(s) report a conflict that must be resolved before source facts can be assessed.`);
    }
    if (unreconciledCount > 0) {
      blockers.push(`${unreconciledCount} current Form 1095-A field comparison(s) could not be reconciled to the source.`);
    }
    if (latest.size > 0) {
      blockers.push('Selected Form 1095-A field comparisons do not establish a complete report, correction chain, coverage family, eligible SLCSP amount, or tax treatment.');
    }

    const currentSourceArtifacts = [...new Set([...latestEvidence.values()]
      .map((evidence) => evidence.sourceArtifactId)
      .filter((id): id is string => typeof id === 'string'))]
      .sort()
      .map((id) => {
        const artifact = artifactsById.get(id);
        return artifact ? {
          id: artifact.id,
          taxProfileId: artifact.tax_profile_id,
          taxYear: Number(artifact.tax_year),
          documentId: artifact.document_id,
          sourceRecordTable: artifact.source_record_table,
          sourceRecordId: artifact.source_record_id,
          sourceKind: artifact.source_kind,
          sha256AtLink: artifact.sha256_at_link,
          documentChecksumSha256: artifact.document_checksum_sha256,
          evidenceStatus: artifact.evidence_status,
          createdBy: artifact.created_by,
          documentOwnerUserId: artifact.document_owner_user_id,
        } : { id, unavailable: true };
      });
    const evidenceDigest = latestEvidence.size > 0
      ? sourceReviewDigest({
        contract: 'phase6-form-1095-a-independent-source-review-v1',
        taxProfileId: input.taxProfileId,
        taxYear: input.taxYear,
        ownerUserId: input.ownerUserId,
        currentPtcClaimInventory: currentPtcClaimInventoryDigestInput(input.claims, input.taxProfileId, input.taxYear),
        latestComparisons: [...latestEvidence.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([, evidence]) => evidence),
        sourceArtifacts: currentSourceArtifacts,
      })
      : null;

    return {
      summary: loadedSummary({
        currentStructuredClaimCount: currentClaimIds.length,
        requiredComparisonCount,
        currentComparisonCount: latest.size,
        pendingComparisonCount,
        currentMatchCount: matchCount,
        currentConflictCount: conflictCount,
        currentUnreconciledCount: unreconciledCount,
        blockers,
      }),
      sourceReviewDigest: evidenceDigest,
      sourceArtifactIds: currentSourceArtifacts.flatMap((artifact) =>
        typeof artifact.id === 'string' && artifact.unavailable !== true ? [artifact.id] : [],
      ),
    };
  } catch {
    return {
      summary: unavailableSummary(['The independent-review ledger query failed or returned an invalid page.']),
      sourceReviewDigest: null,
      sourceArtifactIds: [],
    };
  }
}
