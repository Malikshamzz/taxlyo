import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { phase2Form4137QualifiedTipReportedValueDigest, type Phase2Form4137QualifiedTipReviewOutcome } from '@/engines/tax/accuracy/phase2-form4137-qualified-tip-review-contract';
import {
  assessQualifiedTipEligibility,
  phase2Form4137TipEligibilityFactDigest,
  qualifiedTipEligibilityRulePackage,
} from '@/engines/tax/accuracy/phase2-qualified-tip-eligibility-contract';
import { isRecognized2026TippedOccupationCode } from '@/engines/tax/accuracy/treasury-tipped-occupation-codes-2026';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import { storedFederalForm4137RecipientFactsSchema } from '@/schemas/federal-form-4137.schemas';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Admin = SupabaseClient<Database>;
type AdminRole = 'tax-reviewer';

interface FactRow {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly recipient: 'primary' | 'spouse';
  readonly rrta_compensation_cents: number | string;
  readonly employers: unknown;
  readonly data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported';
}

interface OwnerRow {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

const yearSchema = z.coerce.number().int().refine((year) => year === 2025 || year === 2026, {
  message: 'Form 4137 qualified-tip source review supports 2025 and draft-only 2026.',
});
const getSchema = z.object({
  taxYear: yearSchema,
  afterId: z.uuid().optional(),
  recipientFactId: z.uuid().optional(),
  sourceArtifactId: z.uuid().optional(),
}).strict().superRefine((query, context) => {
  const selectingSource = query.recipientFactId !== undefined || query.sourceArtifactId !== undefined;
  if (selectingSource && (!query.recipientFactId || !query.sourceArtifactId || query.afterId)) {
    context.addIssue({ code: 'custom', message: 'Select an exact Form 4137 fact row and linked source, or request the reviewer queue.' });
  }
});
const amountPostSchema = z.object({
  reviewType: z.literal('amount').optional(),
  taxYear: z.number().int().refine((year) => year === 2025 || year === 2026),
  recipientFactId: z.uuid(),
  sourceArtifactId: z.uuid(),
  employerId: z.string().trim().min(1).max(180),
  observedAmountDollars: z.string().max(32).nullable(),
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300),
}).strict().superRefine((payload, context) => {
  if (payload.unableToReconcile && payload.observedAmountDollars !== null) {
    context.addIssue({ code: 'custom', path: ['observedAmountDollars'], message: 'Do not submit an amount when the source could not be reconciled.' });
  }
  if (!payload.unableToReconcile && payload.observedAmountDollars === null) {
    context.addIssue({ code: 'custom', path: ['observedAmountDollars'], message: 'Enter the amount read from the linked source.' });
  }
});
const eligibilityCriteriaSchema = z.object({
  occupationOnIrsList: z.boolean().nullable(),
  cashOrCashEquivalent: z.boolean().nullable(),
  receivedFromCustomerOrTipSharing: z.boolean().nullable(),
  voluntaryWithoutNonpaymentConsequence: z.boolean().nullable(),
  notSubjectToNegotiation: z.boolean().nullable(),
  customerOrPayorDeterminedAmount: z.boolean().nullable(),
  serviceChargeRuleSatisfied: z.boolean().nullable(),
  reportedOnPermittedStatementOrForm4137: z.boolean().nullable(),
  notFromProhibitedService: z.boolean().nullable(),
}).strict();
const eligibilityPostSchema = z.object({
  reviewType: z.literal('eligibility'),
  taxYear: z.number().int().refine((year) => year === 2025 || year === 2026),
  recipientFactId: z.uuid(),
  sourceArtifactId: z.uuid(),
  employerId: z.string().trim().min(1).max(180),
  sourcePage: z.number().int().min(1).max(300),
  occupationCode: z.string().regex(/^[0-9]{3}$/).nullable(),
  criteria: eligibilityCriteriaSchema,
}).strict().superRefine((payload, context) => {
  if (payload.criteria.occupationOnIrsList === true
    && (!payload.occupationCode
      || !isRecognized2026TippedOccupationCode(payload.occupationCode)
      || payload.occupationCode === '000')) {
    context.addIssue({ code: 'custom', path: ['occupationCode'], message: 'A listed occupation finding requires a current Treasury Tipped Occupation Code from the IRS list.' });
  }
  if (payload.criteria.occupationOnIrsList !== true && payload.occupationCode !== null) {
    context.addIssue({ code: 'custom', path: ['occupationCode'], message: 'Only a source-matched listed occupation may carry a Treasury Tipped Occupation Code.' });
  }
});
const postSchema = z.union([amountPostSchema, eligibilityPostSchema]);

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function authorizeReviewer(): Promise<{ readonly actorId: string; readonly role: AdminRole } | NextResponse> {
  try {
    const { user, role } = await requireAdminRole(['tax-reviewer']);
    if (role !== 'tax-reviewer') return errorResponse('Your role is not authorized for independent Form 4137 review.', 403);
    return { actorId: user.id, role };
  } catch (error) {
    if (isAdminAuthorizationError(error)) return errorResponse(error.message, error.status);
    throw error;
  }
}

function isResponse(value: unknown): value is NextResponse {
  return value instanceof NextResponse;
}

function hasServiceKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function loadFact(admin: Admin, id: string, taxYear: number): Promise<FactRow | null> {
  const { data, error } = await admin.from('tax_form_4137_recipient_facts')
    .select('id,tax_profile_id,tax_year,recipient,rrta_compensation_cents,employers,data_source')
    .eq('id', id)
    .eq('tax_year', taxYear)
    .maybeSingle();
  if (error) throw error;
  return data as FactRow | null;
}

async function loadOwner(admin: Admin, profileId: string, taxYear: number): Promise<OwnerRow | null> {
  const { data, error } = await admin.from('tax_profiles')
    .select('id,user_id,tax_year')
    .eq('id', profileId)
    .eq('tax_year', taxYear)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function parseFact(row: FactRow) {
  return storedFederalForm4137RecipientFactsSchema.safeParse({
    recipient: row.recipient,
    rrtaCompensationCents: row.rrta_compensation_cents,
    employers: row.employers,
    dataSource: row.data_source,
  });
}

function moneyCents(value: string): number | null {
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

async function resolveSource(admin: Admin, input: {
  readonly fact: FactRow;
  readonly owner: OwnerRow;
  readonly sourceArtifactId: string;
}) {
  const { data: artifact, error: artifactError } = await admin.from('tax_return_source_artifacts')
    .select('*')
    .eq('id', input.sourceArtifactId)
    .eq('tax_profile_id', input.owner.id)
    .eq('tax_year', input.fact.tax_year)
    .maybeSingle();
  if (artifactError) throw artifactError;
  if (!artifact
    || artifact.source_record_table !== 'tax_form_4137_recipient_facts'
    || artifact.source_record_id !== input.fact.id
    || artifact.source_kind !== 'form_4137_qualified_tip'
    || artifact.evidence_status !== 'uploaded_needs_review'
    || artifact.created_by !== input.owner.user_id) return null;
  const { data: document, error: documentError } = await admin.from('documents')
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

async function verifyBytes(admin: Admin, path: string, expected: string): Promise<boolean> {
  const { data, error } = await admin.storage.from('documents').download(path);
  if (error || !data || data.size > 50 * 1024 * 1024) return false;
  return createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex') === expected;
}

function reviewStatus(row: Record<string, unknown>, latest: boolean, reported: string | null, sourceDigest: string): 'current' | 'stale' | 'superseded' {
  if (!latest) return 'superseded';
  return row.reported_value_sha256 === reported && row.source_document_sha256 === sourceDigest ? 'current' : 'stale';
}

function eligibilityReviewStatus(row: Record<string, unknown>, latest: boolean, factDigest: string | null, sourceDigest: string): 'current' | 'stale' | 'superseded' {
  if (!latest) return 'superseded';
  const expectedPackage = row.tax_year === 2025 ? '2025-section224-final-v1' : '2026-section224-draft-v1';
  return factDigest !== null
    && row.tip_fact_sha256 === factDigest
    && row.source_document_sha256 === sourceDigest
    && row.rule_package_version === expectedPackage
    ? 'current'
    : 'stale';
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: getSchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!hasServiceKey()) return errorResponse('Server-side Form 4137 source review is unavailable.', 503);
    const admin = createAdminClient();
    if (payload.recipientFactId && payload.sourceArtifactId) {
      const fact = await loadFact(admin, payload.recipientFactId, payload.taxYear);
      if (!fact) return errorResponse('The selected Form 4137 fact row is unavailable.', 404);
      const owner = await loadOwner(admin, fact.tax_profile_id, payload.taxYear);
      if (!owner || owner.user_id === actor.actorId) return errorResponse('A reviewer cannot open their own taxpayer source.', 403);
      const linked = await resolveSource(admin, { fact, owner, sourceArtifactId: payload.sourceArtifactId });
      if (!linked) return errorResponse('The selected source document is not linked to this Form 4137 fact row.', 404);
      if (!await verifyBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
        return errorResponse('The linked document bytes no longer match the immutable source digest.', 409);
      }
      const { data: signed, error } = await admin.storage.from('documents')
        .createSignedUrl(linked.document.storage_path, 300);
      if (error || !signed?.signedUrl) return errorResponse('The private Form 4137 source could not be opened.', 502);
      return NextResponse.json({
        recipientFactId: fact.id,
        sourceArtifactId: linked.artifact.id,
        signedUrl: signed.signedUrl,
        expiresInSeconds: 300,
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const pageSize = 50;
    let query = admin.from('tax_return_source_artifacts').select('*')
      .eq('tax_year', payload.taxYear)
      .eq('source_record_table', 'tax_form_4137_recipient_facts')
      .eq('source_kind', 'form_4137_qualified_tip')
      .eq('evidence_status', 'uploaded_needs_review')
      .order('id', { ascending: true })
      .limit(pageSize + 1);
    if (payload.afterId) query = query.gt('id', payload.afterId);
    const { data: artifactPage, error: artifactError } = await query;
    if (artifactError) throw artifactError;
    const artifacts = (artifactPage ?? []).slice(0, pageSize);
    const nextCursor = artifactPage && artifactPage.length > pageSize ? artifacts.at(-1)?.id ?? null : null;
    const profileIds = [...new Set(artifacts.map((row) => row.tax_profile_id))];
    const factIds = [...new Set(artifacts.map((row) => row.source_record_id))];
    const documentIds = [...new Set(artifacts.map((row) => row.document_id))];
    const [profilesResult, factsResult, documentsResult] = await Promise.all([
      profileIds.length === 0 ? Promise.resolve({ data: [], error: null }) : admin.from('tax_profiles').select('id,user_id,tax_year').in('id', profileIds),
      factIds.length === 0 ? Promise.resolve({ data: [], error: null }) : admin.from('tax_form_4137_recipient_facts')
        .select('id,tax_profile_id,tax_year,recipient,rrta_compensation_cents,employers,data_source').in('id', factIds),
      documentIds.length === 0 ? Promise.resolve({ data: [], error: null }) : admin.from('documents').select('*').in('id', documentIds),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (factsResult.error) throw factsResult.error;
    if (documentsResult.error) throw documentsResult.error;
    const profiles = new Map(profilesResult.data.map((row) => [row.id, row]));
    const facts = new Map((factsResult.data ?? []).map((row) => [row.id, row as FactRow]));
    const documents = new Map((documentsResult.data ?? []).map((row) => [row.id, row]));
    const validArtifacts = artifacts.filter((artifact) => {
      const owner = profiles.get(artifact.tax_profile_id);
      const fact = facts.get(artifact.source_record_id);
      const document = documents.get(artifact.document_id);
      const parsed = fact ? parseFact(fact) : null;
      return owner?.tax_year === payload.taxYear
        && owner.user_id !== actor.actorId
        && fact?.tax_profile_id === owner.id
        && fact.tax_year === payload.taxYear
        && parsed?.success === true
        && document?.user_id === owner.user_id
        && document.checksum_sha256 === artifact.sha256_at_link
        && Boolean(document.storage_path)
        && document.file_size <= 50 * 1024 * 1024
        && artifact.created_by === owner.user_id;
    });
    const validFactIds = [...new Set(validArtifacts.map((artifact) => artifact.source_record_id))];
    const [amountReviewsResult, eligibilityReviewsResult] = await Promise.all([
      validFactIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : admin.from('tax_phase2_form4137_qualified_tip_independent_reviews')
          .select('*').eq('tax_year', payload.taxYear).in('recipient_fact_id', validFactIds)
          .order('review_sequence', { ascending: false }),
      validFactIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : admin.from('tax_phase2_form4137_tip_eligibility_adjudications')
          .select('*').eq('tax_year', payload.taxYear).in('recipient_fact_id', validFactIds)
          .order('review_sequence', { ascending: false }),
    ]);
    if (amountReviewsResult.error) throw amountReviewsResult.error;
    if (eligibilityReviewsResult.error) throw eligibilityReviewsResult.error;
    const reviewRows = amountReviewsResult.data;
    const eligibilityRows = eligibilityReviewsResult.data;
    const reviewsByKey = new Map<string, typeof reviewRows>();
    for (const review of reviewRows ?? []) {
      const key = `${review.recipient_fact_id}:${review.source_artifact_id}:${review.recipient}:${review.employer_id}`;
      const rows = reviewsByKey.get(key) ?? [];
      rows.push(review);
      reviewsByKey.set(key, rows);
    }
    const eligibilityReviewsByKey = new Map<string, typeof eligibilityRows>();
    for (const review of eligibilityRows ?? []) {
      const key = `${review.recipient_fact_id}:${review.source_artifact_id}:${review.recipient}:${review.employer_id}`;
      const rows = eligibilityReviewsByKey.get(key) ?? [];
      rows.push(review);
      eligibilityReviewsByKey.set(key, rows);
    }
    const records = validArtifacts.flatMap((artifact) => {
      const fact = facts.get(artifact.source_record_id);
      const owner = profiles.get(artifact.tax_profile_id);
      const document = documents.get(artifact.document_id);
      if (!fact || !owner || !document) return [];
      const parsed = parseFact(fact);
      if (!parsed.success) return [];
      const employers = parsed.data.employers.flatMap((employer) => {
        const key = `${fact.id}:${artifact.id}:${fact.recipient}:${employer.employerId}`;
        const rows = reviewsByKey.get(key) ?? [];
        const reportedDigest = phase2Form4137QualifiedTipReportedValueDigest({
          taxProfileId: owner.id,
          taxYear: payload.taxYear,
          recipientFactId: fact.id,
          recipient: fact.recipient,
          employerId: employer.employerId,
          valueCents: employer.qualifiedUnreportedTipsCents,
        });
        const currentEligibilityDigest = phase2Form4137TipEligibilityFactDigest({
          taxProfileId: owner.id,
          taxYear: payload.taxYear,
          recipientFactId: fact.id,
          recipient: fact.recipient,
          employer,
        });
        const eligibilityHistory = eligibilityReviewsByKey.get(key) ?? [];
        return [{
          employerId: employer.employerId,
          hasPositiveTipClaim: employer.qualifiedUnreportedTipsCents > 0,
          reviews: rows.map((review, index) => ({
            id: review.id,
            outcome: review.review_outcome,
            sourcePage: review.source_page,
            createdAt: review.created_at,
            reviewStatus: reviewStatus(review, index === 0, reportedDigest, artifact.sha256_at_link),
          })),
          eligibilityReviews: eligibilityHistory.map((review, index) => ({
            id: review.id,
            adjudicationStatus: review.adjudication_status,
            occupationCode: review.occupation_code,
            sourcePage: review.source_page,
            createdAt: review.created_at,
            reviewStatus: eligibilityReviewStatus(review, index === 0, currentEligibilityDigest, artifact.sha256_at_link),
          })),
        }];
      });
      if (employers.length === 0) return [];
      return [{
        taxYear: payload.taxYear,
        recipientFact: { id: fact.id, recipient: fact.recipient, employers },
        sourceArtifact: { id: artifact.id, documentName: document.file_name, pageLocator: artifact.page_locator },
      }];
    });
    return NextResponse.json({
      records,
      nextCursor,
      calculationPermitted: false,
      verifiedFactCount: 0,
      reviewMeaning: 'The amount comparison checks transcription only. The separate eligibility adjudication records each applicable statutory criterion and a source-matched occupation. Neither review grants calculation permission; 2026 remains draft-only.',
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: postSchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!hasServiceKey()) return errorResponse('Server-side Form 4137 source review is unavailable.', 503);
    const admin = createAdminClient();
    const fact = await loadFact(admin, payload.recipientFactId, payload.taxYear);
    if (!fact) return errorResponse('The selected Form 4137 fact row is unavailable.', 404);
    const owner = await loadOwner(admin, fact.tax_profile_id, payload.taxYear);
    if (!owner) return errorResponse('The taxpayer profile does not match the Form 4137 review year.', 404);
    if (owner.user_id === actor.actorId) return errorResponse('An independent reviewer cannot review their own Form 4137 facts.', 403);
    const linked = await resolveSource(admin, { fact, owner, sourceArtifactId: payload.sourceArtifactId });
    if (!linked) return errorResponse('The selected source document is not valid for this Form 4137 fact row and taxpayer.', 404);
    if (!await verifyBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
      return errorResponse('The linked document bytes no longer match the immutable source digest.', 409);
    }
    const parsed = parseFact(fact);
    if (!parsed.success) return errorResponse('The saved Form 4137 employer facts are malformed and cannot be compared.', 409);
    const employer = parsed.data.employers.find((candidate) => candidate.employerId === payload.employerId);
    if (!employer) return errorResponse('The selected employer is not present in the saved Form 4137 facts.', 409);
    if (payload.reviewType === 'eligibility' && employer.qualifiedUnreportedTipsCents <= 0) {
      return errorResponse('Eligibility review applies only to a positive qualified-tip amount. An explicit zero requires amount source review only.', 409);
    }

    if (payload.reviewType === 'eligibility') {
      const packageForYear = qualifiedTipEligibilityRulePackage(payload.taxYear);
      const assessment = assessQualifiedTipEligibility({
        taxYear: payload.taxYear,
        occupationCode: payload.occupationCode,
        criteria: payload.criteria,
      });
      const tipFactSha256 = phase2Form4137TipEligibilityFactDigest({
        taxProfileId: owner.id,
        taxYear: payload.taxYear,
        recipientFactId: fact.id,
        recipient: fact.recipient,
        employer,
      });
      const reportedAmountSha256 = phase2Form4137QualifiedTipReportedValueDigest({
        taxProfileId: owner.id,
        taxYear: payload.taxYear,
        recipientFactId: fact.id,
        recipient: fact.recipient,
        employerId: employer.employerId,
        valueCents: employer.qualifiedUnreportedTipsCents,
      });
      if (!packageForYear || !tipFactSha256 || !reportedAmountSha256) {
        return errorResponse('The current year-specific eligibility facts could not be safely fingerprinted.', 409);
      }
      const rulePackageVersion = payload.taxYear === 2025
        ? '2025-section224-final-v1'
        : '2026-section224-draft-v1';
      if (packageForYear.packageVersion !== rulePackageVersion) {
        return errorResponse('The eligibility ruleset does not match the selected tax year.', 409);
      }
      const { data: amountReview, error: amountReviewError } = await admin.from('tax_phase2_form4137_qualified_tip_independent_reviews')
        .select('tax_profile_id,tax_year,recipient_fact_id,source_artifact_id,recipient,employer_id,reported_value_sha256,observed_value_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by')
        .eq('tax_profile_id', owner.id)
        .eq('tax_year', payload.taxYear)
        .eq('recipient_fact_id', fact.id)
        .eq('source_artifact_id', linked.artifact.id)
        .eq('recipient', fact.recipient)
        .eq('employer_id', employer.employerId)
        .order('review_sequence', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (amountReviewError) throw amountReviewError;
      if (!amountReview) {
        return errorResponse('A current independent amount match on this exact source is required before eligibility can be adjudicated.', 409);
      }
      const amountCurrent = amountReview.tax_profile_id === owner.id
        && Number(amountReview.tax_year) === payload.taxYear
        && amountReview.recipient_fact_id === fact.id
        && amountReview.source_artifact_id === linked.artifact.id
        && amountReview.recipient === fact.recipient
        && amountReview.employer_id === employer.employerId
        && amountReview.reported_value_sha256 === reportedAmountSha256
        && amountReview.observed_value_sha256 === reportedAmountSha256
        && amountReview.source_document_sha256 === linked.artifact.sha256_at_link
        && amountReview.review_outcome === 'reviewer_matches_source'
        && amountReview.reviewer_role === 'tax-reviewer'
        && amountReview.reviewed_by !== owner.user_id;
      if (!amountCurrent) {
        return errorResponse('A current independent amount match on this exact source is required before eligibility can be adjudicated.', 409);
      }
      if (assessment.status === 'unsupported_tax_year' || assessment.status === 'not_applicable') {
        return errorResponse('The selected tax year does not have an applicable qualified-tip eligibility rule package.', 409);
      }
      const { data: adjudication, error } = await admin.from('tax_phase2_form4137_tip_eligibility_adjudications').insert({
        tax_profile_id: owner.id,
        tax_year: payload.taxYear,
        recipient_fact_id: fact.id,
        source_artifact_id: linked.artifact.id,
        recipient: fact.recipient,
        employer_id: employer.employerId,
        tip_fact_sha256: tipFactSha256,
        source_document_sha256: linked.artifact.sha256_at_link,
        source_page: payload.sourcePage,
        occupation_code: assessment.occupationCode,
        criteria: payload.criteria as unknown as Database['public']['Tables']['tax_phase2_form4137_tip_eligibility_adjudications']['Insert']['criteria'],
        adjudication_status: assessment.status,
        rule_package_version: rulePackageVersion,
        reviewer_role: actor.role,
        reviewed_by: actor.actorId,
      }).select('id,adjudication_status,source_page,review_sequence,created_at,rule_package_version').single();
      if (error) throw error;
      return NextResponse.json({
        adjudication: {
          id: adjudication.id,
          status: adjudication.adjudication_status,
          sourcePage: adjudication.source_page,
          sequence: adjudication.review_sequence,
          createdAt: adjudication.created_at,
          rulePackageVersion: adjudication.rule_package_version,
        },
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
    }

    const reportedValueSha256 = phase2Form4137QualifiedTipReportedValueDigest({
      taxProfileId: owner.id,
      taxYear: payload.taxYear,
      recipientFactId: fact.id,
      recipient: fact.recipient,
      employerId: employer.employerId,
      valueCents: employer.qualifiedUnreportedTipsCents,
    });
    if (!reportedValueSha256) return errorResponse('The saved qualified-tip amount could not be safely fingerprinted.', 409);
    const observedCents = payload.unableToReconcile ? null : moneyCents(payload.observedAmountDollars ?? '');
    if (!payload.unableToReconcile && observedCents === null) return errorResponse('Enter a valid non-negative dollar amount from the source page.', 400);
    const observedValueSha256 = payload.unableToReconcile
      ? null
      : phase2Form4137QualifiedTipReportedValueDigest({
        taxProfileId: owner.id,
        taxYear: payload.taxYear,
        recipientFactId: fact.id,
        recipient: fact.recipient,
        employerId: employer.employerId,
        valueCents: observedCents,
      });
    if (!payload.unableToReconcile && !observedValueSha256) return errorResponse('The observed source amount is invalid.', 400);
    const reviewOutcome: Phase2Form4137QualifiedTipReviewOutcome = payload.unableToReconcile
      ? 'reviewer_unable_to_reconcile'
      : reportedValueSha256 === observedValueSha256
        ? 'reviewer_matches_source'
        : 'reviewer_conflicts_with_source';
    const { data: review, error } = await admin.from('tax_phase2_form4137_qualified_tip_independent_reviews').insert({
      tax_profile_id: owner.id,
      tax_year: payload.taxYear,
      recipient_fact_id: fact.id,
      source_artifact_id: linked.artifact.id,
      recipient: fact.recipient,
      employer_id: employer.employerId,
      reported_value_sha256: reportedValueSha256,
      observed_value_sha256: observedValueSha256,
      source_document_sha256: linked.artifact.sha256_at_link,
      source_page: payload.sourcePage,
      review_outcome: reviewOutcome,
      reviewer_role: actor.role,
      reviewed_by: actor.actorId,
    }).select('id,review_outcome,source_page,review_sequence,created_at').single();
    if (error) throw error;
    return NextResponse.json({
      review: { id: review.id, outcome: review.review_outcome, sourcePage: review.source_page, sequence: review.review_sequence, createdAt: review.created_at },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
