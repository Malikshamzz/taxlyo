import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import { loadFullProfile } from '@/services/profile/profile.service';
import { adaptTaxIntelligenceProfileToFederalFamilyFacts } from '@/engines/tax/accuracy/family-profile-adapter';
import { phase1KidnappingStatusReviewFactsDigest } from '@/engines/tax/accuracy/phase1-kidnapping-status-review-contract';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const yearSchema = z.number().int().min(2024).max(2026);
const statusKindSchema = z.enum(['head_of_household', 'qualifying_surviving_spouse']);
const findingSchema = z.enum(['would_have_qualified', 'would_not_have_qualified', 'unable_to_determine']);
const getSchema = z.object({
  taxYear: z.coerce.number().int().min(2024).max(2026),
  householdMemberId: z.uuid(),
}).strict();
const postSchema = z.object({
  taxYear: yearSchema,
  householdMemberId: z.uuid(),
  sourceArtifactId: z.uuid(),
  statusKind: statusKindSchema,
  finding: findingSchema,
  kidnappingEvidenceReviewed: z.boolean(),
  sourcePage: z.number().int().min(1).max(300).nullable(),
}).strict();

type AdminRole = 'tax-reviewer';
type ReadClient = SupabaseClient<Database>;
type ReviewRow = Database['public']['Tables']['tax_phase1_kidnapping_status_reviews']['Row'];

interface OwnerProfile {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

interface LinkedArtifact {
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

async function loadMemberAndOwner(
  admin: ReadClient,
  householdMemberId: string,
  taxYear: number,
): Promise<{ readonly memberId: string; readonly profile: OwnerProfile } | null> {
  const { data: member, error: memberError } = await admin
    .from('household_members')
    .select('id,tax_profile_id,qualifying_child_residency_exception,qualifying_child_kidnapping_facts')
    .eq('id', householdMemberId)
    .maybeSingle();
  if (memberError) throw memberError;
  if (!member || member.qualifying_child_residency_exception !== 'kidnapping'
    || !member.qualifying_child_kidnapping_facts || typeof member.qualifying_child_kidnapping_facts !== 'object'
    || Array.isArray(member.qualifying_child_kidnapping_facts)) return null;

  const { data: profile, error: profileError } = await admin
    .from('tax_profiles')
    .select('id,user_id,tax_year')
    .eq('id', member.tax_profile_id)
    .eq('tax_year', taxYear)
    .maybeSingle();
  if (profileError) throw profileError;
  return profile ? { memberId: member.id, profile } : null;
}

async function loadLinkedArtifact(
  admin: ReadClient,
  input: { readonly memberId: string; readonly profile: OwnerProfile; readonly sourceArtifactId: string },
): Promise<{ readonly artifact: LinkedArtifact; readonly document: PrivateDocument } | null> {
  const { data: artifact, error: artifactError } = await admin
    .from('tax_return_source_artifacts')
    .select('id,tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,evidence_status,created_by')
    .eq('id', input.sourceArtifactId)
    .eq('tax_profile_id', input.profile.id)
    .eq('tax_year', input.profile.tax_year)
    .maybeSingle();
  if (artifactError) throw artifactError;
  if (!artifact || artifact.source_record_table !== 'household_members'
    || artifact.source_record_id !== input.memberId
    || !['taxpayer_identity', 'other'].includes(artifact.source_kind)
    || artifact.evidence_status !== 'uploaded_needs_review'
    || artifact.created_by !== input.profile.user_id
    || !/^[0-9a-f]{64}$/.test(artifact.sha256_at_link)) return null;

  const { data: document, error: documentError } = await admin
    .from('documents')
    .select('id,user_id,storage_path,checksum_sha256,file_size')
    .eq('id', artifact.document_id)
    .eq('user_id', input.profile.user_id)
    .maybeSingle();
  if (documentError) throw documentError;
  if (!document || document.user_id !== input.profile.user_id
    || document.checksum_sha256 !== artifact.sha256_at_link
    || !document.storage_path || document.file_size > 50 * 1024 * 1024) return null;
  return { artifact, document };
}

async function verifyLinkedBytes(admin: ReadClient, path: string, expectedDigest: string): Promise<boolean> {
  const { data, error } = await admin.storage.from('documents').download(path);
  if (error || !data || data.size > 50 * 1024 * 1024) return false;
  return createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex') === expectedDigest;
}

async function currentFactsDigest(admin: ReadClient, owner: OwnerProfile): Promise<string | null> {
  const profile = await loadFullProfile(admin, owner.user_id, owner.tax_year);
  if (profile.taxProfileId !== owner.id) return null;
  return phase1KidnappingStatusReviewFactsDigest(adaptTaxIntelligenceProfileToFederalFamilyFacts(profile));
}

function latestByStatus(rows: readonly ReviewRow[]): ReviewRow[] {
  const latest = new Map<string, ReviewRow>();
  for (const row of rows) {
    const previous = latest.get(row.status_kind);
    if (!previous || row.review_sequence > previous.review_sequence) latest.set(row.status_kind, row);
  }
  return [...latest.values()];
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: getSchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!requireServiceKey()) return jsonError('Server-side tax review is unavailable.', 503);
    const admin = createAdminClient();
    const selected = await loadMemberAndOwner(admin, payload.householdMemberId, payload.taxYear);
    if (!selected) return jsonError('The selected kidnapping household row is unavailable for this tax year.', 404);
    if (selected.profile.user_id === actor.actorId) {
      return jsonError('An independent reviewer cannot review their own taxpayer source.', 403);
    }
    const { data, error } = await admin
      .from('tax_phase1_kidnapping_status_reviews')
      .select('*')
      .eq('tax_profile_id', selected.profile.id)
      .eq('tax_year', payload.taxYear)
      .eq('household_member_id', selected.memberId)
      .order('review_sequence', { ascending: false });
    if (error) throw error;
    const digest = await currentFactsDigest(admin, selected.profile);
    const reviews: Array<{
      readonly statusKind: ReviewRow['status_kind'];
      readonly finding: ReviewRow['finding'];
      readonly kidnappingEvidenceReviewed: ReviewRow['kidnapping_facts_evidence_reviewed'];
      readonly sourcePage: number | null;
      readonly createdAt: string;
      readonly reviewStatus: 'current' | 'stale';
    }> = [];
    for (const row of latestByStatus((data ?? []) as ReviewRow[])) {
      const linked = await loadLinkedArtifact(admin, {
        memberId: selected.memberId,
        profile: selected.profile,
        sourceArtifactId: row.source_artifact_id,
      });
      const sourceBytesMatch = linked
        ? await verifyLinkedBytes(admin, linked.document.storage_path, row.source_document_sha256)
        : false;
      reviews.push({
        statusKind: row.status_kind,
        finding: row.finding,
        kidnappingEvidenceReviewed: row.kidnapping_facts_evidence_reviewed,
        sourcePage: row.source_page,
        createdAt: row.created_at,
        reviewStatus: digest && digest === row.facts_sha256 && sourceBytesMatch ? 'current' as const : 'stale' as const,
      });
    }
    return NextResponse.json({
      householdMemberId: selected.memberId,
      reviews,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: postSchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!requireServiceKey()) return jsonError('Server-side tax review is unavailable.', 503);
    const admin = createAdminClient();
    const selected = await loadMemberAndOwner(admin, payload.householdMemberId, payload.taxYear);
    if (!selected) return jsonError('The selected kidnapping household row is unavailable for this tax year.', 404);
    if (selected.profile.user_id === actor.actorId) {
      return jsonError('An independent reviewer cannot review their own taxpayer source.', 403);
    }
    const linked = await loadLinkedArtifact(admin, {
      memberId: selected.memberId,
      profile: selected.profile,
      sourceArtifactId: payload.sourceArtifactId,
    });
    if (!linked) return jsonError('The selected private source is not linked to this owner, household row, and tax year.', 404);
    if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
      return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
    }
    const factsDigest = await currentFactsDigest(admin, selected.profile);
    if (!factsDigest) return jsonError('The current Phase 1 family facts could not be securely fingerprinted.', 503);

    const { data, error } = await admin
      .from('tax_phase1_kidnapping_status_reviews')
      .insert({
        tax_profile_id: selected.profile.id,
        tax_year: payload.taxYear,
        household_member_id: selected.memberId,
        source_artifact_id: linked.artifact.id,
        status_kind: payload.statusKind,
        finding: payload.finding,
        kidnapping_facts_evidence_reviewed: payload.kidnappingEvidenceReviewed,
        facts_sha256: factsDigest,
        source_document_sha256: linked.artifact.sha256_at_link,
        source_page: payload.sourcePage,
        reviewer_role: actor.role,
        reviewed_by: actor.actorId,
      })
      .select('status_kind,finding,kidnapping_facts_evidence_reviewed,review_sequence')
      .single();
    if (error || !data) return jsonError('The kidnapping status finding could not be safely recorded.', 500);
    return NextResponse.json({
      review: {
        statusKind: data.status_kind,
        finding: data.finding,
        kidnappingEvidenceReviewed: data.kidnapping_facts_evidence_reviewed,
        reviewSequence: data.review_sequence,
        reviewStatus: 'current',
      },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);
