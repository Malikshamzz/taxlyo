import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { deriveFederalForm4137EmployerLine1ColumnCCents, type FederalForm4137EmployerInput } from '@/engines/tax/accuracy/federal-form-4137';
import { phase2Form4137Line1CValueDigest, type Phase2Form4137Line1CReviewOutcome } from '@/engines/tax/accuracy/phase2-form4137-line1c-review-contract';
import { storedFederalForm4137RecipientFactsSchema } from '@/schemas/federal-form-4137.schemas';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Admin = SupabaseClient<Database>;
type Row = Record<string, unknown>;
type Year = 2024 | 2025 | 2026;

const yearSchema = z.coerce.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026, {
  message: 'Form 4137 line 1(c) source review supports tax years 2024–2026.',
});
const querySchema = z.object({ taxYear: yearSchema, afterId: z.uuid().optional() }).strict();
const postSchema = z.object({
  taxYear: z.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026),
  recipientFactId: z.uuid(),
  sourceArtifactId: z.uuid(),
  recipient: z.enum(['primary', 'spouse']),
  employerId: z.string().trim().min(1).max(180),
  observedAmountDollars: z.string().trim().max(32).nullable(),
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300),
}).strict().superRefine((payload, context) => {
  if (payload.unableToReconcile && payload.observedAmountDollars !== null) {
    context.addIssue({ code: 'custom', path: ['observedAmountDollars'], message: 'Clear the observed amount when the source could not be reconciled.' });
  }
  if (!payload.unableToReconcile && payload.observedAmountDollars === null) {
    context.addIssue({ code: 'custom', path: ['observedAmountDollars'], message: 'Enter the Form 4137 line 1(c) amount read from the source. Enter 0.00 for a reviewed zero.' });
  }
});

interface FactRow extends Row {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly recipient: 'primary' | 'spouse';
  readonly rrta_compensation_cents: number | string;
  readonly employers: unknown;
  readonly data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported';
}
interface OwnerRow extends Row {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}
interface SourceRow extends Row {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly document_id: string;
  readonly source_record_table: string;
  readonly source_record_id: string;
  readonly source_kind: string;
  readonly evidence_status: string;
  readonly created_by: string;
  readonly sha256_at_link: string;
  readonly page_locator: string | null;
}
interface DocumentRow extends Row {
  readonly id: string;
  readonly user_id: string;
  readonly file_name: string;
  readonly storage_path: string | null;
  readonly file_size: number;
  readonly checksum_sha256: string | null;
}

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function authorizeReviewer(): Promise<{ readonly actorId: string; readonly role: 'tax-reviewer' } | NextResponse> {
  try {
    const { user, role } = await requireAdminRole(['tax-reviewer']);
    if (role !== 'tax-reviewer') return errorResponse('Your role is not authorized for independent tax review.', 403);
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

function parseFacts(fact: FactRow) {
  return storedFederalForm4137RecipientFactsSchema.safeParse({
    recipient: fact.recipient,
    rrtaCompensationCents: fact.rrta_compensation_cents,
    employers: fact.employers,
    dataSource: fact.data_source,
  });
}

function parseDollars(value: string): number | null {
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return null;
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

function reportStatus(review: Row | undefined, reportedDigest: string | null, source: SourceRow): string {
  if (!review) return 'not reviewed';
  if (review.source_artifact_id !== source.id
    || review.reported_value_sha256 !== reportedDigest
    || review.source_document_sha256 !== source.sha256_at_link) return 'stale';
  return String(review.review_outcome).replaceAll('_', ' ');
}

async function loadOwner(admin: Admin, profileId: string, taxYear: Year): Promise<OwnerRow | null> {
  const { data, error } = await admin.from('tax_profiles').select('id,user_id,tax_year')
    .eq('id', profileId).eq('tax_year', taxYear).maybeSingle();
  if (error) throw error;
  return data as OwnerRow | null;
}

async function loadSource(admin: Admin, input: {
  readonly owner: OwnerRow;
  readonly fact: FactRow;
  readonly sourceArtifactId?: string;
}) {
  let query = admin.from('tax_return_source_artifacts').select('*')
    .eq('tax_profile_id', input.owner.id).eq('tax_year', input.owner.tax_year)
    .eq('source_record_table', 'tax_form_4137_recipient_facts').eq('source_record_id', input.fact.id)
    .eq('source_kind', 'form_4137_employer_identity').eq('evidence_status', 'uploaded_needs_review');
  if (input.sourceArtifactId) query = query.eq('id', input.sourceArtifactId);
  const { data, error } = await query;
  if (error) throw error;
  if (data?.length !== 1) return null;
  const source = data[0] as SourceRow;
  if (source.created_by !== input.owner.user_id || !/^[0-9a-f]{64}$/.test(source.sha256_at_link)) return null;
  const { data: document, error: documentError } = await admin.from('documents').select('*')
    .eq('id', source.document_id).eq('user_id', input.owner.user_id).maybeSingle();
  if (documentError) throw documentError;
  const typedDocument = document as DocumentRow | null;
  if (!typedDocument || typedDocument.user_id !== input.owner.user_id
    || typedDocument.checksum_sha256 !== source.sha256_at_link
    || !typedDocument.storage_path || typedDocument.file_size > 50 * 1024 * 1024) return null;
  return { source, document: typedDocument };
}

async function verifyBytes(admin: Admin, document: DocumentRow, expected: string): Promise<boolean> {
  const { data, error } = await admin.storage.from('documents').download(document.storage_path!);
  if (error || !data || data.size > 50 * 1024 * 1024) return false;
  return createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex') === expected;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: querySchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!hasServiceKey()) return errorResponse('Server-side Form 4137 line 1(c) review is unavailable.', 503);
    const admin = createAdminClient();
    const year = payload.taxYear as Year;
    const pageSize = 50;
    let artifactQuery = admin.from('tax_return_source_artifacts').select('*')
      .eq('tax_year', year).eq('source_record_table', 'tax_form_4137_recipient_facts')
      .eq('source_kind', 'form_4137_employer_identity').eq('evidence_status', 'uploaded_needs_review')
      .order('id', { ascending: true }).limit(pageSize + 1);
    if (payload.afterId) artifactQuery = artifactQuery.gt('id', payload.afterId);
    const { data: artifactPage, error: artifactError } = await artifactQuery;
    if (artifactError) throw artifactError;
    const sources = (artifactPage ?? []).slice(0, pageSize) as SourceRow[];
    if (sources.length === 0) {
      return NextResponse.json({ records: [], nextCursor: null, calculationPermitted: false, verifiedFactCount: 0 }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const profileIds = [...new Set(sources.map((source) => source.tax_profile_id))];
    const factIds = [...new Set(sources.map((source) => source.source_record_id))];
    const ownerIds = [...new Set(sources.map((source) => source.created_by))];
    const [profilesResult, factsResult, documentsResult, reviewsResult] = await Promise.all([
      admin.from('tax_profiles').select('id,user_id,tax_year').in('id', profileIds),
      admin.from('tax_form_4137_recipient_facts').select('*').in('id', factIds),
      admin.from('documents').select('*').in('user_id', ownerIds),
      admin.from('tax_phase2_form4137_line1c_independent_reviews').select('*').eq('tax_year', year)
        .in('recipient_fact_id', factIds).order('review_sequence', { ascending: false }),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (factsResult.error) throw factsResult.error;
    if (documentsResult.error) throw documentsResult.error;
    if (reviewsResult.error) throw reviewsResult.error;
    const profiles = new Map((profilesResult.data ?? []).map((row) => [row.id, row as OwnerRow]));
    const facts = new Map((factsResult.data ?? []).map((row) => [row.id, row as FactRow]));
    const documents = new Map((documentsResult.data ?? []).map((row) => [row.id, row as DocumentRow]));
    const latest = new Map<string, Row>();
    for (const review of reviewsResult.data ?? []) {
      const key = `${review.recipient_fact_id}:${review.recipient}:${review.employer_id}`;
      if (!latest.has(key)) latest.set(key, review as unknown as Row);
    }
    const records = [];
    for (const source of sources) {
      const fact = facts.get(source.source_record_id);
      const owner = profiles.get(source.tax_profile_id);
      const document = documents.get(source.document_id);
      if (!fact || !owner || owner.user_id === actor.actorId || !document
        || owner.tax_year !== year || fact.tax_profile_id !== owner.id || fact.tax_year !== year
        || source.created_by !== owner.user_id || document.user_id !== owner.user_id
        || document.checksum_sha256 !== source.sha256_at_link || !document.storage_path
        || document.file_size > 50 * 1024 * 1024 || !await verifyBytes(admin, document, source.sha256_at_link)) continue;
      const parsed = parseFacts(fact);
      if (!parsed.success) continue;
      const signed = await admin.storage.from('documents').createSignedUrl(document.storage_path, 300);
      if (signed.error || !signed.data?.signedUrl) continue;
      for (const employer of parsed.data.employers) {
        const amountCents = deriveFederalForm4137EmployerLine1ColumnCCents(employer as FederalForm4137EmployerInput);
        const reportedDigest = phase2Form4137Line1CValueDigest({
          taxProfileId: owner.id, taxYear: year, recipientFactId: fact.id,
          recipient: fact.recipient, employerId: employer.employerId, valueCents: amountCents,
        });
        const prior = latest.get(`${fact.id}:${fact.recipient}:${employer.employerId}`);
        records.push({
          taxYear: year,
          recipientFactId: fact.id,
          sourceArtifactId: source.id,
          recipient: fact.recipient,
          employerId: employer.employerId,
          sourceName: document.file_name,
          sourcePageLocator: source.page_locator,
          signedSourceUrl: signed.data.signedUrl,
          reviewStatus: reportStatus(prior, reportedDigest, source),
          canReview: amountCents !== null,
        });
      }
    }
    return NextResponse.json({
      records,
      nextCursor: artifactPage && artifactPage.length > pageSize ? sources.at(-1)?.id ?? null : null,
      expiresInSeconds: 300,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: postSchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!hasServiceKey()) return errorResponse('Server-side Form 4137 line 1(c) review is unavailable.', 503);
    const admin = createAdminClient();
    const year = payload.taxYear as Year;
    const { data: factData, error: factError } = await admin.from('tax_form_4137_recipient_facts').select('*')
      .eq('id', payload.recipientFactId).eq('tax_year', year).maybeSingle();
    if (factError) throw factError;
    if (!factData) return errorResponse('The selected Form 4137 facts are unavailable.', 404);
    const fact = factData as FactRow;
    const owner = await loadOwner(admin, fact.tax_profile_id, year);
    if (!owner || owner.user_id === actor.actorId) return errorResponse('A reviewer cannot review their own taxpayer source.', 403);
    if (fact.tax_profile_id !== owner.id || fact.tax_year !== year || fact.recipient !== payload.recipient) {
      return errorResponse('The selected Form 4137 facts are not current for this owner and year.', 409);
    }
    const parsed = parseFacts(fact);
    if (!parsed.success) return errorResponse('Saved Form 4137 employer facts are malformed.', 409);
    const employer = parsed.data.employers.find((row) => row.employerId === payload.employerId);
    if (!employer) return errorResponse('The selected employer is not present in the saved Form 4137 facts.', 409);
    const amountCents = deriveFederalForm4137EmployerLine1ColumnCCents(employer as FederalForm4137EmployerInput);
    if (amountCents === null) return errorResponse('The saved monthly facts do not produce a valid Form 4137 line 1(c) amount.', 409);
    const sources = await loadSource(admin, { owner, fact, sourceArtifactId: payload.sourceArtifactId });
    if (!sources) return errorResponse('The linked Form 4137 source is missing, ambiguous, or stale.', 409);
    if (!await verifyBytes(admin, sources.document, sources.source.sha256_at_link)) {
      return errorResponse('The linked source bytes do not match the immutable checksum.', 409);
    }
    const digestInput = {
      taxProfileId: owner.id,
      taxYear: year,
      recipientFactId: fact.id,
      recipient: fact.recipient,
      employerId: employer.employerId,
    } as const;
    const reportedDigest = phase2Form4137Line1CValueDigest({ ...digestInput, valueCents: amountCents });
    if (!reportedDigest) return errorResponse('The saved Form 4137 amount could not be safely fingerprinted.', 409);
    let observedDigest: string | null = null;
    let outcome: Phase2Form4137Line1CReviewOutcome;
    if (payload.unableToReconcile) {
      outcome = 'reviewer_unable_to_reconcile';
    } else {
      const observedCents = parseDollars(payload.observedAmountDollars!);
      if (observedCents === null) return errorResponse('Enter a non-negative amount with no more than two decimal places.', 400);
      observedDigest = phase2Form4137Line1CValueDigest({ ...digestInput, valueCents: observedCents });
      if (!observedDigest) return errorResponse('The observed source amount could not be safely fingerprinted.', 400);
      outcome = observedDigest === reportedDigest ? 'reviewer_matches_source' : 'reviewer_conflicts_with_source';
    }
    const { data: review, error } = await admin.from('tax_phase2_form4137_line1c_independent_reviews').insert({
      tax_profile_id: owner.id,
      tax_year: year,
      recipient_fact_id: fact.id,
      source_artifact_id: sources.source.id,
      recipient: fact.recipient,
      employer_id: employer.employerId,
      reported_value_sha256: reportedDigest,
      observed_value_sha256: observedDigest,
      source_document_sha256: sources.source.sha256_at_link,
      source_page: payload.sourcePage,
      review_outcome: outcome,
      reviewer_role: actor.role,
      reviewed_by: actor.actorId,
    }).select('id,review_sequence,review_outcome,created_at').single();
    if (error) throw error;
    return NextResponse.json({
      review: { id: review.id, sequence: review.review_sequence, outcome: review.review_outcome, createdAt: review.created_at },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
