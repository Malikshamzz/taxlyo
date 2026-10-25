import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  assessQualifiedTipEligibility,
  phase2Form4137TipEligibilityFactDigest,
  qualifiedTipEligibilityRulePackage,
  QUALIFIED_TIP_ELIGIBILITY_CRITERIA,
  type Phase2Form4137TipEligibilityReviewSummary,
  type QualifiedTipEligibilityCriteria,
} from '@/engines/tax/accuracy/phase2-qualified-tip-eligibility-contract';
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

export interface PersistedPhase2Form4137TipEligibilitySnapshot {
  readonly summary: Phase2Form4137TipEligibilityReviewSummary;
  /** Internal exact fact bindings. Do not serialize these identifiers to taxpayer surfaces. */
  readonly currentEligibleEmployerKeys: readonly string[];
}

function unavailable(blockers: readonly string[] = []): PersistedPhase2Form4137TipEligibilitySnapshot {
  return {
    summary: {
      loadStatus: 'unavailable',
      reviewStatus: 'needs_review',
      requiredEmployerCount: null,
      currentEligibleCount: 0,
      currentIneligibleCount: 0,
      currentNeedsReviewCount: 0,
      staleReviewCount: 0,
      completeCurrentEligibleSet: false,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [
        'Separate-account qualified-tip eligibility adjudications could not be securely loaded; no eligibility decision was used.',
        ...blockers,
      ],
    },
    currentEligibleEmployerKeys: [],
  };
}

function validDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

function reviewKey(factId: string, artifactId: string, recipient: string, employerId: string): string {
  return `${factId}:${artifactId}:${recipient}:${employerId}`;
}

function currentEmployerKey(factId: string, recipient: string, employerId: string): string {
  return `${factId}:${recipient}:${employerId}`;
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
  if (Object.keys(row).length !== allowed.size || Object.keys(row).some((key) => !allowed.has(key as keyof QualifiedTipEligibilityCriteria))) return null;
  for (const key of allowed) {
    if (row[key] !== true && row[key] !== false && row[key] !== null) return null;
  }
  return row as unknown as QualifiedTipEligibilityCriteria;
}

/**
 * Revalidates an append-only eligibility adjudication against the current full
 * Form 4137 employer facts, amount-transcription match, linked source artifact,
 * tax-year rule package, and independent reviewer. It never authorizes tax
 * calculation; 2026 remains draft-only.
 */
export async function loadPersistedPhase2Form4137TipEligibilitySummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly recipientFacts: readonly Form4137FactRow[];
  readonly sourceArtifacts: { readonly loadStatus: 'loaded' | 'unavailable'; readonly records: readonly Row[] };
  readonly currentMatchingAmountEmployerKeys: readonly string[];
}): Promise<PersistedPhase2Form4137TipEligibilitySnapshot> {
  if (input.taxYear === 2024) {
    return {
      summary: {
        loadStatus: 'loaded',
        reviewStatus: 'not_applicable',
        requiredEmployerCount: 0,
        currentEligibleCount: 0,
        currentIneligibleCount: 0,
        currentNeedsReviewCount: 0,
        staleReviewCount: 0,
        completeCurrentEligibleSet: true,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: ['Section 224 qualified-tip eligibility review is not applicable to tax year 2024.'],
      },
      currentEligibleEmployerKeys: [],
    };
  }
  if (input.taxYear !== 2025 && input.taxYear !== 2026) {
    return unavailable(['Qualified-tip eligibility review is implemented only for 2025 and draft-only 2026.']);
  }
  if (input.sourceArtifacts.loadStatus !== 'loaded') {
    return unavailable(['Owner-scoped Form 4137 source artifacts are unavailable.']);
  }

  const blockers: string[] = [];
  const required = new Map<string, {
    readonly fact: Form4137FactRow;
    readonly employer: ReturnType<typeof storedFederalForm4137RecipientFactsSchema.parse>['employers'][number];
  }>();
  const seenRecipients = new Set<string>();
  for (const fact of input.recipientFacts) {
    if (!fact.id || fact.tax_profile_id !== input.taxProfileId || Number(fact.tax_year) !== input.taxYear
      || (fact.recipient !== 'primary' && fact.recipient !== 'spouse')) {
      blockers.push('A persisted Form 4137 row failed exact profile, year, recipient, or identity validation.');
      continue;
    }
    if (seenRecipients.has(fact.recipient)) {
      blockers.push(`Duplicate Form 4137 recipient rows exist for ${fact.recipient}; eligibility review is ambiguous.`);
      continue;
    }
    seenRecipients.add(fact.recipient);
    const parsed = storedFederalForm4137RecipientFactsSchema.safeParse({
      recipient: fact.recipient,
      rrtaCompensationCents: fact.rrta_compensation_cents,
      dataSource: fact.data_source,
      employers: fact.employers,
    });
    if (!parsed.success) {
      blockers.push(`Persisted Form 4137 employer facts are malformed for ${fact.recipient}.`);
      continue;
    }
    for (const employer of parsed.data.employers) {
      if (employer.qualifiedUnreportedTipsCents <= 0) continue;
      required.set(currentEmployerKey(fact.id, fact.recipient, employer.employerId), { fact, employer });
    }
  }

  const factIds = [...new Set([...required.values()].map(({ fact }) => fact.id))];
  const artifactsByFact = new Map<string, Row[]>();
  for (const artifact of input.sourceArtifacts.records) {
    if (artifact.source_record_table !== 'tax_form_4137_recipient_facts') continue;
    const factId = typeof artifact.source_record_id === 'string' ? artifact.source_record_id : '';
    if (!factIds.includes(factId)) continue;
    const rows = artifactsByFact.get(factId) ?? [];
    rows.push(artifact);
    artifactsByFact.set(factId, rows);
  }

  const currentArtifactByFact = new Map<string, Row>();
  for (const factId of factIds) {
    const fact = [...required.values()].find(({ fact: candidate }) => candidate.id === factId)?.fact;
    const candidates = (artifactsByFact.get(factId) ?? []).filter((artifact) => {
      const isCurrent = artifact.id !== null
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
      if (!isCurrent) blockers.push('A linked Form 4137 source failed owner, year, fact-row, source-kind, status, or checksum validation.');
      return isCurrent;
    });
    if (candidates.length !== 1) {
      blockers.push(candidates.length === 0
        ? 'One current checksum-matched Form 4137 source is required for every positive qualified-tip eligibility review.'
        : 'Multiple Form 4137 sources are linked to a positive qualified-tip claim; reconcile to one source before adjudication.');
      continue;
    }
    if (fact && fact.tax_profile_id === input.taxProfileId && Number(fact.tax_year) === input.taxYear) {
      currentArtifactByFact.set(factId, candidates[0]);
    }
  }

  const rulePackage = qualifiedTipEligibilityRulePackage(input.taxYear);
  if (!rulePackage || rulePackage.status === 'not_applicable') return unavailable(['No applicable qualified-tip rule package was found.']);
  let rows: Row[];
  try {
    rows = await readPersistedRows(
      input.supabase,
      'tax_phase2_form4137_tip_eligibility_adjudications',
      'id,review_sequence,tax_profile_id,tax_year,recipient_fact_id,source_artifact_id,recipient,employer_id,tip_fact_sha256,source_document_sha256,source_page,occupation_code,criteria,adjudication_status,rule_package_version,reviewer_role,reviewed_by',
      [
        { column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: input.taxYear },
      ],
      { orderColumn: 'review_sequence' },
    );
  } catch {
    return unavailable(['The append-only qualified-tip eligibility ledger could not be queried.']);
  }

  const latest = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
  const seenIds = new Set<string>();
  for (const row of rows) {
    const factId = typeof row.recipient_fact_id === 'string' ? row.recipient_fact_id : '';
    const recipient = row.recipient === 'primary' || row.recipient === 'spouse' ? row.recipient : '';
    const employerId = typeof row.employer_id === 'string' ? row.employer_id : '';
    const currentKey = currentEmployerKey(factId, recipient, employerId);
    if (!required.has(currentKey)) continue;
    const id = typeof row.id === 'string' ? row.id : '';
    const sequence = integerSequence(row.review_sequence);
    const artifactId = typeof row.source_artifact_id === 'string' ? row.source_artifact_id : '';
    if (!id || seenIds.has(id) || !sequence || !artifactId) {
      blockers.push('A qualified-tip eligibility review has an invalid identity, source, or sequence.');
      continue;
    }
    seenIds.add(id);
    const key = reviewKey(factId, artifactId, recipient, employerId);
    const previous = latest.get(key);
    if (!previous || sequence > previous.sequence) latest.set(key, { row, sequence });
  }

  let currentEligibleCount = 0;
  let currentIneligibleCount = 0;
  let currentNeedsReviewCount = 0;
  let staleReviewCount = 0;
  const currentEligibleEmployerKeys: string[] = [];
  const currentMatchingAmountKeys = new Set(input.currentMatchingAmountEmployerKeys);
  for (const [currentKey, entry] of required) {
    const artifact = currentArtifactByFact.get(entry.fact.id);
    const amountReviewExists = currentMatchingAmountKeys.has(currentKey);
    if (!amountReviewExists) {
      blockers.push(`A current independent amount transcription match is required before ${entry.fact.recipient} employer ${entry.employer.employerId} eligibility can support the deduction.`);
    }
    if (!artifact || typeof artifact.id !== 'string') continue;
    const key = reviewKey(entry.fact.id, artifact.id, entry.fact.recipient, entry.employer.employerId);
    const row = latest.get(key)?.row;
    if (!row) {
      currentNeedsReviewCount += 1;
      blockers.push(`No independent qualified-tip eligibility adjudication is recorded for ${entry.fact.recipient} employer ${entry.employer.employerId}.`);
      continue;
    }
    const criteria = criteriaObject(row.criteria);
    const assessment = criteria
      ? assessQualifiedTipEligibility({
        taxYear: input.taxYear,
        occupationCode: typeof row.occupation_code === 'string' ? row.occupation_code : null,
        criteria,
      })
      : null;
    const expectedDigest = phase2Form4137TipEligibilityFactDigest({
      taxProfileId: input.taxProfileId,
      taxYear: input.taxYear,
      recipientFactId: entry.fact.id,
      recipient: entry.fact.recipient,
      employer: entry.employer,
    });
    const structurallyValid = row.tax_profile_id === input.taxProfileId
      && Number(row.tax_year) === input.taxYear
      && row.recipient_fact_id === entry.fact.id
      && row.source_artifact_id === artifact.id
      && row.recipient === entry.fact.recipient
      && row.employer_id === entry.employer.employerId
      && row.source_document_sha256 === artifact.sha256_at_link
      && row.rule_package_version === rulePackage.packageVersion
      && row.reviewer_role === 'tax-reviewer'
      && typeof row.reviewed_by === 'string'
      && row.reviewed_by !== input.ownerUserId
      && typeof row.source_page === 'number'
      && Number.isSafeInteger(row.source_page)
      && row.source_page >= 1 && row.source_page <= 300
      && validDigest(row.tip_fact_sha256)
      && assessment !== null
      && row.adjudication_status === assessment.status;
    if (!structurallyValid || !expectedDigest || row.tip_fact_sha256 !== expectedDigest) {
      staleReviewCount += 1;
      blockers.push(`The latest qualified-tip eligibility review for ${entry.fact.recipient} employer ${entry.employer.employerId} is malformed or stale against current saved facts.`);
      continue;
    }
    if (assessment.status === 'eligible_candidate') {
      if (!amountReviewExists) {
        currentNeedsReviewCount += 1;
        continue;
      }
      currentEligibleCount += 1;
      currentEligibleEmployerKeys.push(currentKey);
    } else if (assessment.status === 'ineligible') {
      currentIneligibleCount += 1;
      blockers.push(`The current independent review finds ${entry.fact.recipient} employer ${entry.employer.employerId} tips ineligible for the qualified-tip deduction.`);
    } else {
      currentNeedsReviewCount += 1;
      blockers.push(`The current independent review leaves ${entry.fact.recipient} employer ${entry.employer.employerId} eligibility unresolved.`);
    }
  }

  const requiredEmployerCount = required.size;
  const completeCurrentEligibleSet = blockers.length === 0
    && currentEligibleCount === requiredEmployerCount
    && currentIneligibleCount === 0
    && currentNeedsReviewCount === 0
    && staleReviewCount === 0;
  const reviewStatus = input.taxYear === 2026
    ? 'draft_only'
    : requiredEmployerCount === 0
      ? 'no_claims'
      : completeCurrentEligibleSet
        ? 'current_eligible_candidate'
        : 'needs_review';
  if (input.taxYear === 2026) {
    blockers.push('A current 2026 eligibility adjudication remains a draft-only candidate and cannot authorize Form 1040 calculation.');
  }

  return {
    summary: {
      loadStatus: 'loaded',
      reviewStatus,
      requiredEmployerCount,
      currentEligibleCount,
      currentIneligibleCount,
      currentNeedsReviewCount,
      staleReviewCount,
      completeCurrentEligibleSet: input.taxYear === 2025 && completeCurrentEligibleSet,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [...new Set(blockers)],
    },
    currentEligibleEmployerKeys,
  };
}
