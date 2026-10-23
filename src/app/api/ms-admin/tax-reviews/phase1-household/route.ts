import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import {
  PHASE1_INDEPENDENT_REVIEW_FIELDS,
  phase1ReportedValueDigest,
  phase1ReviewValueForPresentation,
  type Phase1IndependentReviewField,
  type Phase1IndependentReviewOutcome,
} from '@/engines/tax/accuracy/phase1-independent-review-contract';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const yearSchema = z.number().int().min(2024).max(2026);
const observationSchema = z.unknown().refine((value) => {
  if (value === undefined) return false;
  if (typeof value === 'string') return value.length <= 100;
  if (typeof value === 'boolean' || value === null) return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object') return false;
  try {
    return JSON.stringify(value).length <= 32_768;
  } catch {
    return false;
  }
});
const phase1SourceFieldNames = PHASE1_INDEPENDENT_REVIEW_FIELDS.map((field) => field.field) as [
  Phase1IndependentReviewField,
  ...Phase1IndependentReviewField[],
];
const sourceFieldSchema = z.enum(phase1SourceFieldNames);
const getSchema = z.object({
  taxYear: z.coerce.number().int().min(2024).max(2026),
  afterId: z.uuid().optional(),
  householdMemberId: z.uuid().optional(),
  sourceArtifactId: z.uuid().optional(),
}).strict().superRefine((query, context) => {
  const selectingDocument = query.householdMemberId !== undefined || query.sourceArtifactId !== undefined;
  if (selectingDocument && (!query.householdMemberId || !query.sourceArtifactId || query.afterId)) {
    context.addIssue({ code: 'custom', message: 'Select a household row and its source artifact, or request the review queue.' });
  }
});

const postSchema = z.object({
  taxYear: yearSchema,
  householdMemberId: z.uuid(),
  sourceArtifactId: z.uuid(),
  sourceField: sourceFieldSchema,
  observedValue: observationSchema,
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300).nullable(),
}).strict().superRefine((payload, context) => {
  if (payload.unableToReconcile && payload.observedValue !== null) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Do not submit a value when the source field could not be reconciled.' });
  }
});

type SourceField = z.infer<typeof sourceFieldSchema>;
type ReviewOutcome = Phase1IndependentReviewOutcome;
type AdminRole = 'tax-reviewer';
type ReadClient = SupabaseClient<Database>;

interface OwnerProfile {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

interface SourceArtifact {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly document_id: string;
  readonly source_record_table: string;
  readonly source_record_id: string;
  readonly source_kind: string;
  readonly sha256_at_link: string;
  readonly evidence_status: string;
  readonly created_by: string;
}

interface PrivateDocument {
  readonly id: string;
  readonly user_id: string;
  readonly storage_path: string;
  readonly checksum_sha256: string | null;
  readonly file_size: number;
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function authorizeTaxReviewer(): Promise<{ readonly actorId: string; readonly role: AdminRole } | NextResponse> {
  try {
    const { user, role } = await requireAdminRole(['tax-reviewer']);
    if (role !== 'tax-reviewer') return jsonError('Your role is not authorized for independent tax review.', 403);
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

async function resolveLinkedDocument(
  admin: ReadClient,
  input: {
    readonly householdMemberId: string;
    readonly sourceArtifactId: string;
    readonly ownerProfile: OwnerProfile;
  },
): Promise<{ readonly artifact: SourceArtifact; readonly document: PrivateDocument } | null> {
  const { data: artifact, error: artifactError } = await admin
    .from('tax_return_source_artifacts')
    .select('id,tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,evidence_status,created_by')
    .eq('id', input.sourceArtifactId)
    .eq('tax_profile_id', input.ownerProfile.id)
    .eq('tax_year', input.ownerProfile.tax_year)
    .maybeSingle();
  if (artifactError) throw artifactError;
  if (!artifact
    || artifact.source_record_table !== 'household_members'
    || artifact.source_record_id !== input.householdMemberId
    || !['taxpayer_identity', 'other'].includes(artifact.source_kind)
    || artifact.evidence_status !== 'uploaded_needs_review'
    || artifact.created_by !== input.ownerProfile.user_id) return null;

  const { data: document, error: documentError } = await admin
    .from('documents')
    .select('id,user_id,storage_path,checksum_sha256,file_size')
    .eq('id', artifact.document_id)
    .eq('user_id', input.ownerProfile.user_id)
    .maybeSingle();
  if (documentError) throw documentError;
  if (!document
    || document.user_id !== input.ownerProfile.user_id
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

function sourceRecordLabel(memberId: string, relationship: unknown): string {
  const field = PHASE1_INDEPENDENT_REVIEW_FIELDS.find((item) => item.field === 'relationship');
  const relationshipLabel = typeof relationship === 'string' && field?.options?.includes(relationship)
    ? relationship.replaceAll('_', ' ')
    : 'relationship not established';
  return `Household entry ${memberId.slice(0, 8)} · ${relationshipLabel}`;
}

type ReviewRow = Database['public']['Tables']['tax_phase1_household_independent_reviews']['Row'];

function reviewStatus(
  row: ReviewRow,
  latest: boolean,
  currentDigest: string | null,
  artifactDigest: string | null,
): 'current' | 'stale' | 'superseded' {
  if (!latest) return 'superseded';
  return currentDigest === row.reported_value_sha256 && artifactDigest === row.source_document_sha256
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
    if (!requireServiceKey()) return jsonError('Server-side tax review is unavailable.', 503);

    const admin = createAdminClient();
    if (payload.householdMemberId && payload.sourceArtifactId) {
      const { data: member, error: memberError } = await admin
        .from('household_members')
        .select('id,tax_profile_id,relationship')
        .eq('id', payload.householdMemberId)
        .maybeSingle();
      if (memberError) throw memberError;
      if (!member) return jsonError('The selected household row is unavailable.', 404);

      const ownerProfile = await loadProfile(admin, member.tax_profile_id, payload.taxYear);
      if (!ownerProfile) return jsonError('The selected household profile is unavailable for this tax year.', 404);
      if (ownerProfile.user_id === actor.actorId) {
        return jsonError('An independent reviewer cannot access their own taxpayer source for review.', 403);
      }

      const linked = await resolveLinkedDocument(admin, {
        householdMemberId: member.id,
        sourceArtifactId: payload.sourceArtifactId,
        ownerProfile,
      });
      if (!linked) return jsonError('The selected private document is not valid for this household row and owner.', 404);
      if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
        return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
      }

      const { data: signed, error: signingError } = await admin.storage
        .from('documents')
        .createSignedUrl(linked.document.storage_path, 300);
      if (signingError || !signed?.signedUrl) return jsonError('The private source document could not be opened.', 502);

      return NextResponse.json({
        householdMemberId: member.id,
        sourceArtifactId: linked.artifact.id,
        signedUrl: signed.signedUrl,
        expiresInSeconds: 300,
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const pageSize = 50;
    let artifactsQuery = admin
      .from('tax_return_source_artifacts')
      .select('id,tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,evidence_status,created_by')
      .eq('tax_year', payload.taxYear)
      .eq('source_record_table', 'household_members')
      .in('source_kind', ['taxpayer_identity', 'other'])
      .eq('evidence_status', 'uploaded_needs_review')
      .order('id', { ascending: true })
      .limit(pageSize + 1);
    if (payload.afterId) artifactsQuery = artifactsQuery.gt('id', payload.afterId);
    const { data: artifactPage, error: artifactsError } = await artifactsQuery;
    if (artifactsError) throw artifactsError;
    const pageRows = (artifactPage ?? []).slice(0, pageSize);
    const nextCursor = artifactPage && artifactPage.length > pageSize ? pageRows.at(-1)?.id ?? null : null;
    if (pageRows.length === 0) {
      return NextResponse.json({ claims: [], nextCursor: null, calculationPermitted: false, verifiedFactCount: 0 }, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const profileIds = [...new Set(pageRows.map((row) => row.tax_profile_id))];
    const memberIds = [...new Set(pageRows.map((row) => row.source_record_id))];
    const documentIds = [...new Set(pageRows.map((row) => row.document_id))];
    const [profilesResult, membersResult, documentsResult] = await Promise.all([
      admin.from('tax_profiles').select('id,user_id,tax_year').in('id', profileIds),
      admin.from('household_members').select('*').in('id', memberIds),
      admin.from('documents').select('id,user_id,storage_path,checksum_sha256,file_size').in('id', documentIds),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (membersResult.error) throw membersResult.error;
    if (documentsResult.error) throw documentsResult.error;

    const profilesById = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
    const membersById = new Map((membersResult.data ?? []).map((member) => [member.id, member]));
    const documentsById = new Map((documentsResult.data ?? []).map((document) => [document.id, document]));
    const validArtifacts = pageRows.filter((artifact) => {
      const owner = profilesById.get(artifact.tax_profile_id);
      const member = membersById.get(artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      return !!owner && owner.tax_year === payload.taxYear && owner.user_id !== actor.actorId
        && !!member && member.tax_profile_id === owner.id
        && artifact.tax_profile_id === owner.id && artifact.created_by === owner.user_id
        && !!document && document.user_id === owner.user_id
        && document.checksum_sha256 === artifact.sha256_at_link
        && !!document.storage_path && document.file_size <= 50 * 1024 * 1024;
    });
    if (validArtifacts.length === 0) {
      return NextResponse.json({ claims: [], nextCursor, calculationPermitted: false, verifiedFactCount: 0 }, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const artifactIds = validArtifacts.map((artifact) => artifact.id);
    const { data: reviewRows, error: reviewsError } = await admin
      .from('tax_phase1_household_independent_reviews')
      .select('id,review_sequence,tax_profile_id,tax_year,household_member_id,source_artifact_id,source_field,reported_value_sha256,observed_value_sha256,source_document_sha256,source_page,review_outcome,reviewer_role,reviewed_by,created_at')
      .eq('tax_year', payload.taxYear)
      .in('source_artifact_id', artifactIds)
      .order('review_sequence', { ascending: false });
    if (reviewsError) throw reviewsError;

    const reviewRowsByMember = new Map<string, ReviewRow[]>();
    const latestReviewKeys = new Set<string>();
    const seenReviewKeys = new Set<string>();
    for (const row of reviewRows ?? []) {
      if (!artifactIds.includes(row.source_artifact_id)) continue;
      const key = `${row.source_artifact_id}:${row.source_field}`;
      const latest = !seenReviewKeys.has(key);
      seenReviewKeys.add(key);
      if (latest) latestReviewKeys.add(row.id);
      const list = reviewRowsByMember.get(row.household_member_id) ?? [];
      list.push(row);
      reviewRowsByMember.set(row.household_member_id, list);
    }

    const artifactsByMember = new Map<string, typeof validArtifacts>();
    for (const artifact of validArtifacts) {
      const list = artifactsByMember.get(artifact.source_record_id) ?? [];
      list.push(artifact);
      artifactsByMember.set(artifact.source_record_id, list);
    }
    const claims = [...artifactsByMember.entries()].flatMap(([memberId, artifacts]) => {
      const member = membersById.get(memberId);
      if (!member) return [];
      const fields = PHASE1_INDEPENDENT_REVIEW_FIELDS.flatMap((definition) => {
        const rawValue = (member as unknown as Record<string, unknown>)[definition.field] ?? null;
        const value = phase1ReviewValueForPresentation(definition.field, rawValue);
        return value !== undefined && phase1ReportedValueDigest({ householdMemberId: memberId, sourceField: definition.field, value: rawValue })
          ? [{ ...definition, value }]
          : [];
      });
      const memberReviews = (reviewRowsByMember.get(memberId) ?? []).map((row) => {
        const value = (member as unknown as Record<string, unknown>)[row.source_field];
        const currentDigest = phase1ReportedValueDigest({ householdMemberId: memberId, sourceField: row.source_field, value });
        const artifact = artifacts.find((candidate) => candidate.id === row.source_artifact_id);
        return {
          id: row.id,
          sourceArtifactId: row.source_artifact_id,
          sourceField: row.source_field,
          outcome: row.review_outcome,
          sourcePage: row.source_page,
          createdAt: row.created_at,
          reviewStatus: reviewStatus(row, latestReviewKeys.has(row.id), currentDigest, artifact?.sha256_at_link ?? null),
        };
      });
      return [{
        id: memberId,
        label: sourceRecordLabel(memberId, member.relationship),
        fields,
        sourceArtifacts: artifacts.map((artifact) => ({ id: artifact.id })),
        reviews: memberReviews,
      }];
    });

    return NextResponse.json({
      claims,
      nextCursor,
      calculationPermitted: false,
      verifiedFactCount: 0,
      reviewMeaning: 'A separately assigned reviewer transcribed one allowlisted scalar field or structured household-fact package from a linked private document. Structured values are shape-validated and stored only as digests; local claimant row IDs are redacted. This does not verify identity, dependency eligibility, legal treatment, or calculation use.',
      reviewerRole: actor.role,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: postSchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!requireServiceKey()) return jsonError('Server-side tax review is unavailable.', 503);

    const admin = createAdminClient();
    const { data: member, error: memberError } = await admin
      .from('household_members')
      .select('*')
      .eq('id', payload.householdMemberId)
      .maybeSingle();
    if (memberError) throw memberError;
    if (!member) return jsonError('The selected household row is unavailable.', 404);

    const ownerProfile = await loadProfile(admin, member.tax_profile_id, payload.taxYear);
    if (!ownerProfile) return jsonError('The selected household profile is unavailable for this tax year.', 404);
    if (ownerProfile.user_id === actor.actorId) {
      return jsonError('An independent reviewer must review a different account owner’s household facts.', 403);
    }

    const linked = await resolveLinkedDocument(admin, {
      householdMemberId: member.id,
      sourceArtifactId: payload.sourceArtifactId,
      ownerProfile,
    });
    if (!linked) return jsonError('The selected source artifact is not valid for this household row and owner.', 404);
    if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
      return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
    }

    const reportedValue = (member as unknown as Record<string, unknown>)[payload.sourceField];
    const reportedValueSha256 = phase1ReportedValueDigest({
      householdMemberId: member.id,
      sourceField: payload.sourceField,
      value: reportedValue,
    });
    if (!reportedValueSha256) return jsonError('The persisted field is malformed and cannot be source-reviewed.', 409);

    const observedValueSha256 = payload.unableToReconcile
      ? null
      : phase1ReportedValueDigest({
        householdMemberId: member.id,
        sourceField: payload.sourceField,
        value: payload.observedValue,
      });
    if (!payload.unableToReconcile && !observedValueSha256) {
      return jsonError('The reviewer observation does not match the selected field type or its allowed range.', 400);
    }

    const reviewOutcome: ReviewOutcome = payload.unableToReconcile
      ? 'reviewer_unable_to_reconcile'
      : reportedValueSha256 === observedValueSha256
        ? 'reviewer_matches_source'
        : 'reviewer_conflicts_with_source';
    const { data: savedReview, error: insertError } = await admin
      .from('tax_phase1_household_independent_reviews')
      .insert({
        tax_profile_id: ownerProfile.id,
        tax_year: payload.taxYear,
        household_member_id: member.id,
        source_artifact_id: linked.artifact.id,
        source_field: payload.sourceField as SourceField,
        reported_value_sha256: reportedValueSha256,
        observed_value_sha256: observedValueSha256,
        source_document_sha256: linked.artifact.sha256_at_link,
        source_page: payload.sourcePage,
        review_outcome: reviewOutcome,
        reviewer_role: actor.role,
        reviewed_by: actor.actorId,
      })
      .select('id,review_sequence,source_artifact_id,source_field,review_outcome,source_page,created_at')
      .single();
    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The source document, owner, year, and household row do not satisfy the independent-review contract.', 409);
    }
    if (insertError) throw insertError;

    return NextResponse.json({
      saved: true,
      review: {
        id: savedReview.id,
        sourceArtifactId: savedReview.source_artifact_id,
        sourceField: savedReview.source_field,
        outcome: savedReview.review_outcome,
        sourcePage: savedReview.source_page,
        createdAt: savedReview.created_at,
        reviewStatus: 'current',
      },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, {
      status: 201,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);
