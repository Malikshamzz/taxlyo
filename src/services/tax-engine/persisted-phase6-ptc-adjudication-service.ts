import 'server-only';

import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  PersistedReturnSourceArtifactSnapshot,
} from './persisted-return-source-artifact-service';
import type {
  PersistedPhase6IndependentReviewSnapshot,
} from './persisted-phase6-source-review-service';
import {
  PHASE6_FORM_1095A_REPORTED_FACTS_VERSION,
  phase6Form1095AReportedFactsSchema,
} from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';
import {
  validatePhase6PtcAdjudicationSourceAmounts,
  validatePhase6PtcReviewAdjudication,
  type Phase6PtcAdjudicationReadinessSummary,
} from '@/engines/tax/accuracy/phase6-ptc-review-adjudication-contract';
import type { Database } from '@/types/database';
import { readPersistedRowsForValueChunks } from './persisted-row-pagination';

type Row = Record<string, unknown>;
type AdminClient = SupabaseClient<Database>;

interface TaxProfileOwner {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

export type Phase6PtcSourceEvidenceResult = {
  readonly ok: true;
  readonly digest: string;
  readonly currentClaims: readonly Row[];
} | {
  readonly ok: false;
  readonly error: string;
  readonly status: number;
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Row)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, canonicalize(entry)]));
  }
  return value;
}

export function phase6PtcAdjudicationDigest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(canonicalize(value)), 'utf8').digest('hex');
}

function validDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

function isRecord(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPhase6SourceEvidenceReady(input: {
  readonly sourceReview: PersistedPhase6IndependentReviewSnapshot;
  readonly currentClaimCount: number;
}): boolean {
  const summary = input.sourceReview.summary;
  return summary.loadStatus === 'loaded'
    && summary.currentStructuredClaimCount === input.currentClaimCount
    && summary.requiredComparisonCount !== null
    && summary.requiredComparisonCount > 0
    && summary.currentComparisonCount === summary.requiredComparisonCount
    && summary.pendingComparisonCount === 0
    && summary.currentMatchCount === summary.requiredComparisonCount
    && summary.currentConflictCount === 0
    && summary.currentUnreconciledCount === 0
    && validDigest(input.sourceReview.sourceReviewDigest)
    && input.sourceReview.sourceArtifactIds.length > 0;
}

/**
 * Revalidates the exact 2025 PTC report, source-comparison digest, linked
 * artifact metadata, and private document bytes used by a reviewer decision.
 * The result is server-only and never includes source contents or tax amounts.
 */
export async function validateCurrentPhase6PtcSourceEvidence(input: {
  readonly admin: AdminClient;
  readonly owner: TaxProfileOwner;
  readonly claims: readonly Row[];
  readonly artifacts: PersistedReturnSourceArtifactSnapshot;
  readonly sourceReview: PersistedPhase6IndependentReviewSnapshot;
}): Promise<Phase6PtcSourceEvidenceResult> {
  if (input.owner.tax_year !== 2025) {
    return { ok: false, error: 'PTC adjudication evidence is scoped to the 2025 tax profile.', status: 409 };
  }
  const ptcClaims = input.claims.filter((claim) => claim.credit_family === 'premium_tax_credit');
  const supersededIds = new Set(ptcClaims.flatMap((claim) =>
    typeof claim.supersedes_id === 'string' ? [claim.supersedes_id] : [],
  ));
  const currentClaims = ptcClaims.filter((claim) =>
    typeof claim.id === 'string' && !supersededIds.has(claim.id),
  );
  if (currentClaims.length === 0) {
    return { ok: false, error: 'A current structured Form 1095-A report is required before PTC adjudication.', status: 409 };
  }

  for (const claim of currentClaims) {
    if (claim.tax_profile_id !== input.owner.id || Number(claim.tax_year) !== 2025
      || claim.fact_status !== 'reported_needs_review'
      || !isRecord(claim.reported_facts)) {
      return { ok: false, error: 'A current PTC claim is malformed or outside the selected owner and tax year.', status: 409 };
    }
    const report = phase6Form1095AReportedFactsSchema.safeParse(claim.reported_facts.form1095AReportedFacts);
    if (!report.success || report.data.schemaVersion !== PHASE6_FORM_1095A_REPORTED_FACTS_VERSION) {
      return { ok: false, error: 'Every current PTC claim must contain a valid 2025 Form 1095-A V4 report before adjudication.', status: 409 };
    }
  }

  if (input.artifacts.loadStatus !== 'loaded'
    || !isPhase6SourceEvidenceReady({ sourceReview: input.sourceReview, currentClaimCount: currentClaims.length })) {
    return {
      ok: false,
      error: 'Current independent Form 1095-A field comparisons must all match the exact current report and linked source documents before PTC adjudication.',
      status: input.artifacts.loadStatus === 'unavailable' || input.sourceReview.summary.loadStatus === 'unavailable' ? 503 : 409,
    };
  }

  const digest = input.sourceReview.sourceReviewDigest;
  if (!digest) {
    return { ok: false, error: 'Current PTC source evidence could not be bound to a digest.', status: 409 };
  }

  const artifactById = new Map(input.artifacts.records.flatMap((artifact) =>
    typeof artifact.id === 'string' ? [[artifact.id, artifact] as const] : [],
  ));
  const selectedArtifacts = input.sourceReview.sourceArtifactIds.map((id) => artifactById.get(id));
  if (selectedArtifacts.length === 0 || selectedArtifacts.some((artifact) => !artifact
    || artifact.tax_profile_id !== input.owner.id
    || Number(artifact.tax_year) !== 2025
    || artifact.source_record_table !== 'tax_federal_credit_claim_inventory'
    || artifact.source_kind !== 'federal_credit'
    || artifact.evidence_status !== 'uploaded_needs_review'
    || artifact.created_by !== input.owner.user_id
    || artifact.document_owner_user_id !== input.owner.user_id
    || !validDigest(artifact.sha256_at_link)
    || artifact.sha256_at_link !== artifact.document_checksum_sha256)) {
    return { ok: false, error: 'A source artifact changed or no longer matches the current PTC claim evidence.', status: 409 };
  }

  const documentIds = [...new Set(selectedArtifacts.flatMap((artifact) =>
    artifact && typeof artifact.document_id === 'string' ? [artifact.document_id] : [],
  ))];
  if (documentIds.length === 0) {
    return { ok: false, error: 'No current source document is linked to the compared Form 1095-A reports.', status: 409 };
  }
  const documents = await readPersistedRowsForValueChunks(
    input.admin,
    'documents',
    'id,user_id,storage_path,checksum_sha256,file_size',
    [{ column: 'user_id', operator: 'eq', value: input.owner.user_id }],
    'id',
    documentIds,
  );
  const documentsById = new Map(documents.flatMap((document) =>
    typeof document.id === 'string' && documentIds.includes(document.id)
      ? [[document.id, document] as const]
      : [],
  ));

  let totalSourceBytes = 0;
  for (const artifact of selectedArtifacts) {
    if (!artifact || typeof artifact.document_id !== 'string') {
      return { ok: false, error: 'A linked Form 1095-A source document could not be loaded.', status: 409 };
    }
    const document = documentsById.get(artifact.document_id);
    if (!document || document.user_id !== input.owner.user_id
      || document.checksum_sha256 !== artifact.sha256_at_link
      || typeof document.storage_path !== 'string'
      || typeof document.file_size !== 'number'
      || !Number.isSafeInteger(document.file_size)
      || document.file_size < 0
      || document.file_size > 50 * 1024 * 1024) {
      return { ok: false, error: 'A linked Form 1095-A source document is unavailable or its digest metadata changed.', status: 409 };
    }
    totalSourceBytes += document.file_size;
    if (!Number.isSafeInteger(totalSourceBytes) || totalSourceBytes > 100 * 1024 * 1024) {
      return { ok: false, error: 'The current PTC source document inventory exceeds the bounded review limit.', status: 413 };
    }
  }

  const verifiedDocuments = new Set<string>();
  for (const artifact of selectedArtifacts) {
    if (!artifact || typeof artifact.document_id !== 'string' || verifiedDocuments.has(artifact.document_id)) continue;
    const document = documentsById.get(artifact.document_id);
    if (!document || typeof document.storage_path !== 'string') {
      return { ok: false, error: 'A linked Form 1095-A source document could not be securely re-read.', status: 409 };
    }
    const { data, error } = await input.admin.storage.from('documents').download(document.storage_path);
    if (error || !data || data.size > 50 * 1024 * 1024) {
      return { ok: false, error: 'A linked Form 1095-A source document could not be securely re-read.', status: 409 };
    }
    const sourceDigest = createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex');
    if (sourceDigest !== artifact.sha256_at_link) {
      return { ok: false, error: 'Linked Form 1095-A source bytes no longer match their immutable digest.', status: 409 };
    }
    verifiedDocuments.add(artifact.document_id);
  }

  return { ok: true, digest, currentClaims };
}

/** Shared currentness check for the reviewer API and return-readiness summary. */
export function isCurrentPhase6PtcAdjudication(input: {
  readonly row: Row;
  readonly sourceReviewDigest: string;
  readonly currentClaims: readonly Row[];
  readonly ownerUserId: string;
}): boolean {
  const adjudication = validatePhase6PtcReviewAdjudication(input.row.adjudicated_facts);
  if (!adjudication.success) return false;
  const sourceAmountBlockers = validatePhase6PtcAdjudicationSourceAmounts({
    adjudication: adjudication.data,
    currentClaims: input.currentClaims,
  });
  return input.row.source_review_digest === input.sourceReviewDigest
    && validDigest(input.row.adjudicated_facts_sha256)
    && input.row.adjudicated_facts_sha256 === phase6PtcAdjudicationDigest(input.row.adjudicated_facts)
    && input.row.reviewer_role === 'tax-reviewer'
    && typeof input.row.reviewed_by === 'string'
    && input.row.reviewed_by.length > 0
    && input.row.reviewed_by !== input.ownerUserId
    && Number(input.row.tax_year) === 2025
    && sourceAmountBlockers.length === 0;
}

function readinessSummary(
  reviewStatus: Phase6PtcAdjudicationReadinessSummary['reviewStatus'],
  blockers: readonly string[],
): Phase6PtcAdjudicationReadinessSummary {
  return {
    taxYear: 2025,
    loadStatus: reviewStatus === 'unavailable' ? 'unavailable' : 'loaded',
    reviewStatus,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers,
  };
}

/**
 * Loads the latest service-role-only reviewer row for the dashboard summary.
 * It exposes only the review state and always keeps tax amounts private.
 */
export async function loadPersistedPhase6PtcAdjudicationReadiness(input: {
  readonly admin: AdminClient | null;
  readonly owner: TaxProfileOwner;
  readonly claims: readonly Row[];
  readonly artifacts: PersistedReturnSourceArtifactSnapshot;
  readonly sourceReview: PersistedPhase6IndependentReviewSnapshot;
}): Promise<Phase6PtcAdjudicationReadinessSummary> {
  if (input.owner.tax_year !== 2025) {
    return readinessSummary('not_applicable', []);
  }
  if (!input.admin || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return readinessSummary('unavailable', ['The 2025 Form 8962 reviewer-adjudication ledger is unavailable.']);
  }

  let latestRow: Row | null;
  try {
    const { data, error } = await input.admin
      .from('tax_phase6_ptc_reviewer_adjudications')
      .select('tax_year,source_review_digest,adjudicated_facts,adjudicated_facts_sha256,reviewer_role,reviewed_by')
      .eq('tax_profile_id', input.owner.id)
      .eq('tax_year', 2025)
      .order('review_sequence', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      return readinessSummary('unavailable', ['The 2025 Form 8962 reviewer-adjudication ledger could not be loaded.']);
    }
    latestRow = data as unknown as Row | null;
  } catch {
    return readinessSummary('unavailable', ['The 2025 Form 8962 reviewer-adjudication ledger could not be loaded.']);
  }
  if (!latestRow) {
    return readinessSummary('not_recorded', ['No independently recorded 2025 Form 8962 reviewer adjudication exists for this tax profile.']);
  }

  let evidence: Phase6PtcSourceEvidenceResult;
  try {
    evidence = await validateCurrentPhase6PtcSourceEvidence({
      admin: input.admin,
      owner: input.owner,
      claims: input.claims,
      artifacts: input.artifacts,
      sourceReview: input.sourceReview,
    });
  } catch {
    return readinessSummary('unavailable', ['Current 2025 Form 1095-A source evidence could not be revalidated for the stored Form 8962 review.']);
  }
  if (!evidence.ok) {
    return readinessSummary(evidence.status === 503 ? 'unavailable' : 'stale', [
      evidence.status === 503
        ? 'Current 2025 Form 1095-A source evidence could not be revalidated for the stored Form 8962 review.'
        : 'The stored Form 8962 review no longer matches the current 2025 Form 1095-A report and source evidence.',
    ]);
  }

  if (!isCurrentPhase6PtcAdjudication({
    row: latestRow,
    sourceReviewDigest: evidence.digest,
    currentClaims: evidence.currentClaims,
    ownerUserId: input.owner.user_id,
  })) {
    return readinessSummary('stale', ['The latest 2025 Form 8962 reviewer adjudication is invalid or no longer matches current source evidence.']);
  }

  return readinessSummary('current', [
    'The current 2025 Form 8962 adjudication is reviewer evidence only and is not released into Form 1040 calculation lines.',
  ]);
}
