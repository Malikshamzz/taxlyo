import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getPhase6PtcAllocationSourceStatements,
  validatePhase6PtcAdjudicationSourceAmounts,
  validatePhase6PtcReviewAdjudication,
} from '@/engines/tax/accuracy/phase6-ptc-review-adjudication-contract';
import {
  isCurrentPhase6PtcAdjudication,
  phase6PtcAdjudicationDigest,
  validateCurrentPhase6PtcSourceEvidence,
} from '@/services/tax-engine/persisted-phase6-ptc-adjudication-service';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import { loadPersistedReturnSourceArtifacts } from '@/services/tax-engine/persisted-return-source-artifact-service';
import { loadPersistedPhase6IndependentReviewSummary } from '@/services/tax-engine/persisted-phase6-source-review-service';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import type { Database, Json } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const taxYearSchema = z.literal(2025);
const getSchema = z.object({
  claimId: z.uuid(),
  taxYear: z.coerce.number().int().pipe(taxYearSchema),
}).strict();
const postSchema = z.object({
  claimId: z.uuid(),
  taxYear: taxYearSchema,
  adjudication: z.unknown(),
}).strict();

type Row = Record<string, unknown>;
type AdminClient = SupabaseClient<Database>;
type AdminRole = 'tax-reviewer';

interface TaxProfileOwner {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

function jsonError(message: string, status: number) {
  return NextResponse.json({
    error: message,
    calculationPermitted: false,
    verifiedFactCount: 0,
  }, {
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

function serviceRoleAvailable(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function loadTaxProfileOwner(admin: AdminClient, taxProfileId: string, taxYear: number): Promise<TaxProfileOwner | null> {
  const { data, error } = await admin
    .from('tax_profiles')
    .select('id,user_id,tax_year')
    .eq('id', taxProfileId)
    .eq('tax_year', taxYear)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function validateCurrentSourceEvidence(input: {
  readonly admin: AdminClient;
  readonly owner: TaxProfileOwner;
}): Promise<{ readonly digest: string; readonly currentClaims: readonly Row[] } | { readonly error: string; readonly status: number }> {
  const claims = await readPersistedRows(
    input.admin,
    'tax_federal_credit_claim_inventory',
    'id,tax_profile_id,tax_year,supersedes_id,credit_family,reported_facts,fact_status',
    [
      { column: 'tax_profile_id', operator: 'eq', value: input.owner.id },
      { column: 'tax_year', operator: 'eq', value: 2025 },
    ],
  );
  const artifacts = await loadPersistedReturnSourceArtifacts(
    input.admin,
    input.owner.id,
    2025,
    input.owner.user_id,
  );
  const sourceReview = await loadPersistedPhase6IndependentReviewSummary({
    supabase: input.admin,
    taxProfileId: input.owner.id,
    taxYear: 2025,
    ownerUserId: input.owner.user_id,
    claims,
    sourceArtifacts: artifacts,
  });
  const result = await validateCurrentPhase6PtcSourceEvidence({
    admin: input.admin,
    owner: input.owner,
    claims,
    artifacts,
    sourceReview,
  });
  if (!result.ok) return { error: result.error, status: result.status };
  return { digest: result.digest, currentClaims: result.currentClaims };
}

async function getCurrentContext(input: {
  readonly admin: AdminClient;
  readonly actorId: string;
  readonly claimId: string;
}): Promise<{ readonly owner: TaxProfileOwner; readonly digest: string; readonly currentClaims: readonly Row[] } | NextResponse> {
  if (!serviceRoleAvailable()) return jsonError('Server-side tax review is unavailable.', 503);
  const { data: claim, error: claimError } = await input.admin
    .from('tax_federal_credit_claim_inventory')
    .select('id,tax_profile_id,tax_year,credit_family')
    .eq('id', input.claimId)
    .eq('tax_year', 2025)
    .eq('credit_family', 'premium_tax_credit')
    .maybeSingle();
  if (claimError) throw claimError;
  if (!claim) return jsonError('The selected current 2025 PTC claim is unavailable.', 404);

  const { data: successor, error: successorError } = await input.admin
    .from('tax_federal_credit_claim_inventory')
    .select('id')
    .eq('supersedes_id', input.claimId)
    .maybeSingle();
  if (successorError) throw successorError;
  if (successor) return jsonError('Only a current PTC claim revision can be adjudicated.', 409);

  const owner = await loadTaxProfileOwner(input.admin, String(claim.tax_profile_id), 2025);
  if (!owner) return jsonError('The selected taxpayer profile is unavailable for tax year 2025.', 404);
  if (owner.user_id === input.actorId) return jsonError('An independent reviewer cannot adjudicate their own taxpayer records.', 403);
  const evidence = await validateCurrentSourceEvidence({ admin: input.admin, owner });
  if ('error' in evidence) return jsonError(evidence.error, evidence.status);
  return { owner, digest: evidence.digest, currentClaims: evidence.currentClaims };
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: getSchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!serviceRoleAvailable()) return jsonError('Server-side tax review is unavailable.', 503);
    const admin = createAdminClient();
    const context = await getCurrentContext({ admin, actorId: actor.actorId, claimId: payload.claimId });
    if (isNextResponse(context)) return context;
    const { data, error } = await admin
      .from('tax_phase6_ptc_reviewer_adjudications')
      .select('review_sequence,source_review_digest,adjudicated_facts,adjudicated_facts_sha256,reviewer_role,reviewed_by,created_at')
      .eq('tax_profile_id', context.owner.id)
      .eq('tax_year', 2025)
      .order('review_sequence', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return NextResponse.json({
        reviewStatus: 'not_recorded',
        allocationSources: getPhase6PtcAllocationSourceStatements(context.currentClaims),
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const adjudication = validatePhase6PtcReviewAdjudication(data.adjudicated_facts);
    const current = adjudication.success && isCurrentPhase6PtcAdjudication({
      row: data as unknown as Row,
      sourceReviewDigest: context.digest,
      currentClaims: context.currentClaims,
      ownerUserId: context.owner.user_id,
    });
    return NextResponse.json({
      reviewSequence: String(data.review_sequence),
      reviewStatus: current ? 'current' : 'stale',
      allocationSources: getPhase6PtcAllocationSourceStatements(context.currentClaims),
      ...(current && adjudication.success ? { adjudication: adjudication.data } : {}),
      createdAt: data.created_at,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: postSchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!serviceRoleAvailable()) return jsonError('Server-side tax review is unavailable.', 503);
    const admin = createAdminClient();
    const context = await getCurrentContext({ admin, actorId: actor.actorId, claimId: payload.claimId });
    if (isNextResponse(context)) return context;

    const adjudication = validatePhase6PtcReviewAdjudication(payload.adjudication);
    if (!adjudication.success) {
      return NextResponse.json({
        error: 'The 2025 Form 8962 adjudication facts are incomplete, malformed, or outside the reviewed calculation scope.',
        blockers: adjudication.blockers,
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { status: 422, headers: { 'Cache-Control': 'private, no-store' } });
    }

    const sourceAmountBlockers = validatePhase6PtcAdjudicationSourceAmounts({
      adjudication: adjudication.data,
      currentClaims: context.currentClaims,
    });
    if (sourceAmountBlockers.length > 0) {
      return NextResponse.json({
        error: 'The reviewed monthly Form 8962 amounts do not match the supported current Form 1095-A source scope.',
        blockers: sourceAmountBlockers,
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { status: 422, headers: { 'Cache-Control': 'private, no-store' } });
    }

    const jsonFacts = adjudication.data as unknown as Json;
    const { data, error } = await admin
      .from('tax_phase6_ptc_reviewer_adjudications')
      .insert({
        tax_profile_id: context.owner.id,
        tax_year: 2025,
        source_review_digest: context.digest,
        adjudicated_facts: jsonFacts,
        adjudicated_facts_sha256: phase6PtcAdjudicationDigest(jsonFacts),
        reviewer_role: actor.role,
        reviewed_by: actor.actorId,
      })
      .select('review_sequence,created_at')
      .single();
    if (error) throw error;
    return NextResponse.json({
      reviewSequence: String(data.review_sequence),
      createdAt: data.created_at,
      reviewStatus: 'current',
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
