import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  assessW2QualifiedTipEligibility,
  phase2W2QualifiedTipAmountDigest,
  phase2W2QualifiedTipFactDigest,
  readW2QualifiedTipClaim,
  QUALIFIED_TIP_ELIGIBILITY_CRITERIA,
} from '@/engines/tax/accuracy/phase2-w2-qualified-tip-contract';
import type { QualifiedTipEligibilityCriteria } from '@/engines/tax/accuracy/phase2-qualified-tip-eligibility-contract';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ReadClient = SupabaseClient<Database>;
type W2Row = Database['public']['Tables']['tax_w2_records']['Row'];
type ArtifactRow = Database['public']['Tables']['tax_return_source_artifacts']['Row'];
type DocumentRow = Database['public']['Tables']['documents']['Row'];
type ReviewRow = Database['public']['Tables']['tax_phase2_w2_tip_eligibility_adjudications']['Row'];
type AdminRole = 'tax-reviewer';

interface OwnerProfile {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

const getSchema = z.object({
  taxYear: z.coerce.number().int().min(2025).max(2026),
  afterId: z.uuid().optional(),
  w2RecordId: z.uuid().optional(),
  sourceArtifactId: z.uuid().optional(),
}).strict().superRefine((query, context) => {
  const selectingDocument = query.w2RecordId !== undefined || query.sourceArtifactId !== undefined;
  if (selectingDocument && (!query.w2RecordId || !query.sourceArtifactId || query.afterId)) {
    context.addIssue({ code: 'custom', message: 'Select a W-2 and linked tip-support source, or request the review queue.' });
  }
});

const criterionKeys = QUALIFIED_TIP_ELIGIBILITY_CRITERIA.map(({ key }) => key) as [
  keyof QualifiedTipEligibilityCriteria,
  ...(keyof QualifiedTipEligibilityCriteria)[],
];
const criteriaSchema = z.object(Object.fromEntries(criterionKeys.map((key) => [key, z.boolean().nullable()])) as Record<
  keyof QualifiedTipEligibilityCriteria,
  z.ZodNullable<z.ZodBoolean>
>).strict();

const postSchema = z.object({
  taxYear: z.number().int().min(2025).max(2026),
  w2RecordId: z.uuid(),
  sourceArtifactId: z.uuid(),
  occupationCode: z.string().regex(/^\d{3}$/).nullable(),
  criteria: criteriaSchema,
  observedAmountDollars: z.string().max(32).nullable(),
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300),
}).strict().superRefine((payload, context) => {
  if (payload.unableToReconcile && payload.observedAmountDollars !== null) {
    context.addIssue({ code: 'custom', path: ['observedAmountDollars'], message: 'Leave the amount blank when the source cannot be reconciled.' });
  }
  if (!payload.unableToReconcile && payload.observedAmountDollars === null) {
    context.addIssue({ code: 'custom', path: ['observedAmountDollars'], message: 'Enter the qualified-tip amount read from the source.' });
  }
});

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function authorizeTaxReviewer(): Promise<{ readonly actorId: string; readonly role: AdminRole } | NextResponse> {
  try {
    const { user, role } = await requireAdminRole(['tax-reviewer']);
    if (role !== 'tax-reviewer') return jsonError('Your role is not authorized for independent W-2 tip review.', 403);
    return { actorId: user.id, role };
  } catch (error) {
    if (isAdminAuthorizationError(error)) return jsonError(error.message, error.status);
    throw error;
  }
}

function isNextResponse(value: unknown): value is NextResponse {
  return value instanceof NextResponse;
}

function requireServiceKey() {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function loadProfile(admin: ReadClient, profileId: string, taxYear: number): Promise<OwnerProfile | null> {
  const { data, error } = await admin
    .from('tax_profiles')
    .select('id,user_id,tax_year')
    .eq('id', profileId)
    .eq('tax_year', taxYear)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function centsFromDollars(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

function dollarsFromCents(value: number): string {
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`;
}

async function resolveTipSupportDocument(
  admin: ReadClient,
  input: { readonly record: W2Row; readonly sourceArtifactId: string; readonly owner: OwnerProfile },
): Promise<{ readonly artifact: ArtifactRow; readonly document: DocumentRow } | null> {
  const { data: artifact, error: artifactError } = await admin
    .from('tax_return_source_artifacts')
    .select('*')
    .eq('id', input.sourceArtifactId)
    .eq('tax_profile_id', input.owner.id)
    .eq('tax_year', input.owner.tax_year)
    .maybeSingle();
  if (artifactError) throw artifactError;
  if (!artifact
    || artifact.source_record_table !== 'tax_w2_records'
    || artifact.source_record_id !== input.record.id
    || artifact.source_kind !== 'w2_qualified_tip'
    || artifact.evidence_status !== 'uploaded_needs_review'
    || artifact.created_by !== input.owner.user_id) return null;

  const { data: document, error: documentError } = await admin
    .from('documents')
    .select('*')
    .eq('id', artifact.document_id)
    .eq('user_id', input.owner.user_id)
    .maybeSingle();
  if (documentError) throw documentError;
  if (!document
    || document.user_id !== input.owner.user_id
    || document.checksum_sha256 !== artifact.sha256_at_link
    || !document.storage_path
    || document.file_size > 50 * 1024 * 1024) return null;
  return { artifact, document };
}

async function verifyLinkedBytes(admin: ReadClient, path: string, expectedDigest: string): Promise<boolean> {
  const { data, error } = await admin.storage.from('documents').download(path);
  if (error || !data || data.size > 50 * 1024 * 1024) return false;
  return createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex') === expectedDigest;
}

function reviewStatus(input: {
  readonly review: ReviewRow;
  readonly currentFactDigest: string | null;
  readonly currentAmountDigest: string | null;
  readonly artifactDigest: string;
  readonly latest: boolean;
}): 'current' | 'stale' | 'superseded' {
  if (!input.latest) return 'superseded';
  return input.currentFactDigest === input.review.tip_fact_sha256
    && input.currentAmountDigest === input.review.reported_amount_sha256
    && input.review.source_document_sha256 === input.artifactDigest
    ? 'current'
    : 'stale';
}

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: getSchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!requireServiceKey()) return jsonError('Server-side W-2 tip review is unavailable.', 503);
    const admin = createAdminClient();

    if (payload.w2RecordId && payload.sourceArtifactId) {
      const { data: record, error: recordError } = await admin
        .from('tax_w2_records')
        .select('*')
        .eq('id', payload.w2RecordId)
        .maybeSingle();
      if (recordError) throw recordError;
      if (!record) return jsonError('The selected W-2 record is unavailable.', 404);
      const owner = await loadProfile(admin, record.tax_profile_id, payload.taxYear);
      if (!owner || owner.user_id === actor.actorId) return jsonError('A reviewer cannot open their own taxpayer source.', 403);
      const linked = await resolveTipSupportDocument(admin, { record, sourceArtifactId: payload.sourceArtifactId, owner });
      if (!linked) return jsonError('The selected tip-support source is not linked to this W-2 record.', 404);
      if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
        return jsonError('The linked tip-support bytes no longer match the immutable source digest.', 409);
      }
      const { data: signed, error: signingError } = await admin.storage
        .from('documents')
        .createSignedUrl(linked.document.storage_path, 300);
      if (signingError || !signed?.signedUrl) return jsonError('The private tip-support source could not be opened.', 502);
      return NextResponse.json({
        w2RecordId: record.id,
        sourceArtifactId: linked.artifact.id,
        signedUrl: signed.signedUrl,
        expiresInSeconds: 300,
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const pageSize = 50;
    let artifactQuery = admin
      .from('tax_return_source_artifacts')
      .select('*')
      .eq('tax_year', payload.taxYear)
      .eq('source_record_table', 'tax_w2_records')
      .eq('source_kind', 'w2_qualified_tip')
      .eq('evidence_status', 'uploaded_needs_review')
      .order('id', { ascending: true })
      .limit(pageSize + 1);
    if (payload.afterId) artifactQuery = artifactQuery.gt('id', payload.afterId);
    const { data: artifactPage, error: artifactsError } = await artifactQuery;
    if (artifactsError) throw artifactsError;
    const artifacts = (artifactPage ?? []).slice(0, pageSize);
    const nextCursor = artifactPage && artifactPage.length > pageSize ? artifacts.at(-1)?.id ?? null : null;
    const profileIds = [...new Set(artifacts.map((item) => item.tax_profile_id))];
    const recordIds = [...new Set(artifacts.map((item) => item.source_record_id))];
    const documentIds = [...new Set(artifacts.map((item) => item.document_id))];
    const [profilesResult, recordsResult, documentsResult] = await Promise.all([
      profileIds.length === 0 ? Promise.resolve({ data: [], error: null }) : admin.from('tax_profiles').select('id,user_id,tax_year').in('id', profileIds),
      recordIds.length === 0 ? Promise.resolve({ data: [], error: null }) : admin.from('tax_w2_records').select('*').in('id', recordIds),
      documentIds.length === 0 ? Promise.resolve({ data: [], error: null }) : admin.from('documents').select('*').in('id', documentIds),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (recordsResult.error) throw recordsResult.error;
    if (documentsResult.error) throw documentsResult.error;
    const profilesById = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
    const recordsById = new Map((recordsResult.data ?? []).map((record) => [record.id, record]));
    const documentsById = new Map((documentsResult.data ?? []).map((document) => [document.id, document]));
    const validArtifacts = artifacts.filter((artifact) => {
      const owner = profilesById.get(artifact.tax_profile_id);
      const record = recordsById.get(artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      const claim = record ? readW2QualifiedTipClaim(record.compensation_lines) : null;
      return artifact.tax_year === payload.taxYear
        && artifact.source_record_table === 'tax_w2_records'
        && artifact.source_kind === 'w2_qualified_tip'
        && artifact.evidence_status === 'uploaded_needs_review'
        && owner?.tax_year === payload.taxYear
        && owner.user_id !== actor.actorId
        && record?.tax_profile_id === owner.id
        && document?.user_id === owner.user_id
        && document.checksum_sha256 === artifact.sha256_at_link
        && Boolean(document.storage_path)
        && document.file_size <= 50 * 1024 * 1024
        && artifact.created_by === owner.user_id
        && claim !== null && claim.amountCents > 0;
    });
    const validRecordIds = [...new Set(validArtifacts.map((artifact) => artifact.source_record_id))];
    const reviewsResult = validRecordIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_phase2_w2_tip_eligibility_adjudications')
        .select('*')
        .eq('tax_year', payload.taxYear)
        .in('w2_record_id', validRecordIds)
        .order('review_sequence', { ascending: false });
    if (reviewsResult.error) throw reviewsResult.error;
    const reviewsByKey = new Map<string, ReviewRow[]>();
    for (const review of reviewsResult.data ?? []) {
      const key = `${review.w2_record_id}:${review.source_artifact_id}`;
      const reviews = reviewsByKey.get(key) ?? [];
      reviews.push(review);
      reviewsByKey.set(key, reviews);
    }

    const queue = validArtifacts.flatMap((artifact) => {
      const record = recordsById.get(artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      const owner = profilesById.get(artifact.tax_profile_id);
      const claim = record ? readW2QualifiedTipClaim(record.compensation_lines) : null;
      if (!record || !document || !owner || !claim || claim.amountCents <= 0) return [];
      const factDigest = phase2W2QualifiedTipFactDigest({ taxProfileId: owner.id, taxYear: payload.taxYear, record });
      const amountDigest = phase2W2QualifiedTipAmountDigest({ w2RecordId: record.id, amountCents: claim.amountCents });
      const reviews = reviewsByKey.get(`${record.id}:${artifact.id}`) ?? [];
      return [{
        taxYear: payload.taxYear,
        record: {
          id: record.id,
          employerId: record.employer_id,
          recipient: record.recipient,
          reportingStatus: record.reporting_status,
          box7Dollars: dollarsFromCents(Number(record.box7_social_security_tips_cents)),
          qualifiedTipDollars: dollarsFromCents(claim.amountCents),
          correctsW2Id: record.corrects_w2_id,
          compensationLineCount: claim.lines.length,
        },
        sourceArtifact: {
          id: artifact.id,
          w2RecordId: record.id,
          documentName: document.file_name,
          pageLocator: artifact.page_locator,
        },
        reviews: reviews.map((review, index) => ({
          id: review.id,
          sourceArtifactId: review.source_artifact_id,
          amountOutcome: review.amount_review_outcome,
          adjudicationStatus: review.adjudication_status,
          sourcePage: review.source_page,
          occupationCode: review.occupation_code,
          criteria: review.criteria,
          createdAt: review.created_at,
          reviewStatus: reviewStatus({
            review,
            currentFactDigest: factDigest,
            currentAmountDigest: amountDigest,
            artifactDigest: artifact.sha256_at_link,
            latest: index === 0,
          }),
        })),
      }];
    });
    return NextResponse.json({
      records: queue,
      nextCursor,
      calculationPermitted: false,
      verifiedFactCount: 0,
      reviewMeaning: 'The reviewer compares the exact saved W-2 qualified-tip amount with one checksum-linked payroll source and independently assesses its statutory criteria. A match is evidence only and does not authorize return calculation or filing.',
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: postSchema,
    rateLimit: { max: 20, windowMs: 60_000 },
  },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!requireServiceKey()) return jsonError('Server-side W-2 tip review is unavailable.', 503);
    const admin = createAdminClient();
    const { data: record, error: recordError } = await admin
      .from('tax_w2_records')
      .select('*')
      .eq('id', payload.w2RecordId)
      .maybeSingle();
    if (recordError) throw recordError;
    if (!record) return jsonError('The selected W-2 record is unavailable.', 404);
    const owner = await loadProfile(admin, record.tax_profile_id, payload.taxYear);
    if (!owner) return jsonError('The selected W-2 profile does not match the review year.', 404);
    if (owner.user_id === actor.actorId) return jsonError('An independent reviewer cannot review their own Form W-2.', 403);
    const linked = await resolveTipSupportDocument(admin, { record, sourceArtifactId: payload.sourceArtifactId, owner });
    if (!linked) return jsonError('The selected tip-support document is not valid for this W-2 record and owner.', 404);
    if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
      return jsonError('The linked tip-support bytes no longer match the immutable source digest.', 409);
    }
    const claim = readW2QualifiedTipClaim(record.compensation_lines);
    if (!claim || claim.amountCents <= 0) return jsonError('The saved W-2 has no valid positive qualified-tip amount to review.', 409);
    const factDigest = phase2W2QualifiedTipFactDigest({ taxProfileId: owner.id, taxYear: payload.taxYear, record });
    const reportedAmountDigest = phase2W2QualifiedTipAmountDigest({ w2RecordId: record.id, amountCents: claim.amountCents });
    if (!factDigest || !reportedAmountDigest) return jsonError('The saved W-2 qualified-tip facts are malformed and cannot be reviewed.', 409);

    const observedCents = payload.unableToReconcile ? null : centsFromDollars(payload.observedAmountDollars ?? '');
    if (!payload.unableToReconcile && observedCents === null) {
      return jsonError('Enter a non-negative tip amount with no more than two decimal places.', 400);
    }
    const observedAmountDigest = observedCents === null
      ? null
      : phase2W2QualifiedTipAmountDigest({ w2RecordId: record.id, amountCents: observedCents });
    const amountReviewOutcome = payload.unableToReconcile
      ? 'reviewer_unable_to_reconcile' as const
      : observedAmountDigest === reportedAmountDigest
        ? 'reviewer_matches_source' as const
        : 'reviewer_conflicts_with_source' as const;
    const criteria = payload.criteria as QualifiedTipEligibilityCriteria;
    const assessment = assessW2QualifiedTipEligibility({
      taxYear: payload.taxYear,
      occupationCode: payload.occupationCode,
      criteria,
    });
    const assessmentStatus = assessment.status;
    const rulePackageVersion = payload.taxYear === 2025
      ? '2025-section224-final-v1' as const
      : '2026-section224-draft-v1' as const;
    if (!assessment.rulePackage
      || assessment.rulePackage.packageVersion !== rulePackageVersion
      || (assessmentStatus !== 'needs_review'
        && assessmentStatus !== 'ineligible'
        && assessmentStatus !== 'eligible_candidate')) {
      return jsonError('The W-2 qualified-tip review could not resolve a supported year-specific eligibility package.', 409);
    }
    const { data: savedReview, error: insertError } = await admin
      .from('tax_phase2_w2_tip_eligibility_adjudications')
      .insert({
        tax_profile_id: owner.id,
        tax_year: payload.taxYear,
        w2_record_id: record.id,
        source_artifact_id: linked.artifact.id,
        tip_fact_sha256: factDigest,
        reported_amount_sha256: reportedAmountDigest,
        observed_amount_sha256: observedAmountDigest,
        source_document_sha256: linked.artifact.sha256_at_link,
        source_page: payload.sourcePage,
        occupation_code: payload.occupationCode,
        criteria,
        amount_review_outcome: amountReviewOutcome,
        adjudication_status: assessmentStatus,
        rule_package_version: rulePackageVersion,
        reviewer_role: actor.role,
        reviewed_by: actor.actorId,
      })
      .select('id,review_sequence,w2_record_id,source_artifact_id,amount_review_outcome,adjudication_status,source_page,created_at')
      .single();
    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The W-2, owner, year, tip-support source, or review criteria do not satisfy the independent-review contract.', 409);
    }
    if (insertError) throw insertError;
    return NextResponse.json({
      saved: true,
      review: {
        id: savedReview.id,
        reviewSequence: savedReview.review_sequence,
        w2RecordId: savedReview.w2_record_id,
        sourceArtifactId: savedReview.source_artifact_id,
        amountOutcome: savedReview.amount_review_outcome,
        adjudicationStatus: savedReview.adjudication_status,
        sourcePage: savedReview.source_page,
        createdAt: savedReview.created_at,
      },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
