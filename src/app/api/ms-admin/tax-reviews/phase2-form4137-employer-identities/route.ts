import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { storedFederalForm4137RecipientFactsSchema } from '@/schemas/federal-form-4137.schemas';
import { phase2Form4137EmployerIdentityEinDigest } from '@/engines/tax/accuracy/phase2-form4137-employer-identity-contract';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Admin = SupabaseClient<Database>;
type Row = Record<string, unknown>;
type IdentityOutcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
type Year = 2024 | 2025 | 2026;

const yearSchema = z.coerce.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026, {
  message: 'Form 4137 employer identity review supports tax years 2024–2026.',
});
const querySchema = z.object({
  taxYear: yearSchema,
  afterId: z.uuid().optional(),
  recipientFactId: z.uuid().optional(),
  w2RecordId: z.uuid().optional(),
}).strict().superRefine((query, context) => {
  if ((query.recipientFactId === undefined) !== (query.w2RecordId === undefined) || query.afterId) {
    context.addIssue({ code: 'custom', message: 'Select an exact Form 4137/W-2 employer pair or request the reviewer queue.' });
  }
});
const postSchema = z.object({
  taxYear: z.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026),
  recipientFactId: z.uuid(),
  w2RecordId: z.uuid(),
  form4137SourceArtifactId: z.uuid(),
  w2SourceArtifactId: z.uuid(),
  observedForm4137Ein: z.string().trim().max(16).nullable(),
  observedW2Ein: z.string().trim().max(16).nullable(),
  unableToReconcile: z.boolean(),
  form4137SourcePage: z.number().int().min(1).max(300),
  w2SourcePage: z.number().int().min(1).max(300),
}).strict().superRefine((payload, context) => {
  if (payload.unableToReconcile) {
    if (payload.observedForm4137Ein !== null || payload.observedW2Ein !== null) {
      context.addIssue({ code: 'custom', message: 'Clear both EIN observations when the source could not be reconciled.' });
    }
  } else if (!payload.observedForm4137Ein || !payload.observedW2Ein) {
    context.addIssue({ code: 'custom', message: 'Enter the EIN shown on both the Form 4137 and Form W-2 sources.' });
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
interface W2Row extends Row {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly employer_id: string;
  readonly employer_ein: string | null;
  readonly recipient: 'primary' | 'spouse';
  readonly corrects_w2_id: string | null;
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
    if (role !== 'tax-reviewer') return errorResponse('Your role is not authorized for employer identity review.', 403);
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

function normalizeEin(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/[\s-]/g, '');
  return /^\d{9}$/.test(digits) ? digits : null;
}

function factEmployers(fact: FactRow) {
  return storedFederalForm4137RecipientFactsSchema.safeParse({
    recipient: fact.recipient,
    rrtaCompensationCents: fact.rrta_compensation_cents,
    employers: fact.employers,
    dataSource: fact.data_source,
  });
}

function activeW2Rows(rows: readonly W2Row[]): W2Row[] {
  const supersededIds = new Set(rows.flatMap((row) => row.corrects_w2_id ? [row.corrects_w2_id] : []));
  return rows.filter((row) => !supersededIds.has(row.id));
}

async function isActiveW2(admin: Admin, w2RecordId: string): Promise<boolean> {
  const { data, error } = await admin.from('tax_w2_records').select('id').eq('corrects_w2_id', w2RecordId).limit(1);
  if (error) throw error;
  return (data ?? []).length === 0;
}

function reviewStatus(review: Row | undefined, expected: string | null, formSource: SourceRow, w2Source: SourceRow): string {
  if (!review) return 'not reviewed';
  if (review.form4137_source_artifact_id !== formSource.id || review.w2_source_artifact_id !== w2Source.id
    || review.reported_w2_ein_sha256 !== expected
    || review.form4137_source_document_sha256 !== formSource.sha256_at_link
    || review.w2_source_document_sha256 !== w2Source.sha256_at_link) return 'stale';
  return String(review.review_outcome).replaceAll('_', ' ');
}

async function loadPair(admin: Admin, input: {
  readonly factId: string;
  readonly w2Id: string;
  readonly taxYear: Year;
}) {
  const [{ data: fact, error: factError }, { data: w2, error: w2Error }] = await Promise.all([
    admin.from('tax_form_4137_recipient_facts').select('*').eq('id', input.factId).eq('tax_year', input.taxYear).maybeSingle(),
    admin.from('tax_w2_records').select('*').eq('id', input.w2Id).maybeSingle(),
  ]);
  if (factError) throw factError;
  if (w2Error) throw w2Error;
  if (!fact || !w2) return null;
  return { fact: fact as FactRow, w2: w2 as W2Row };
}

async function loadOwner(admin: Admin, profileId: string, taxYear: Year): Promise<OwnerRow | null> {
  const { data, error } = await admin.from('tax_profiles').select('id,user_id,tax_year')
    .eq('id', profileId).eq('tax_year', taxYear).maybeSingle();
  if (error) throw error;
  return data as OwnerRow | null;
}

async function loadSources(admin: Admin, input: {
  readonly owner: OwnerRow;
  readonly fact: FactRow;
  readonly w2: W2Row;
  readonly formArtifactId?: string;
  readonly w2ArtifactId?: string;
}): Promise<{ readonly form: SourceRow; readonly w2: SourceRow; readonly formDocument: DocumentRow; readonly w2Document: DocumentRow } | null> {
  let formQuery = admin.from('tax_return_source_artifacts').select('*')
    .eq('tax_profile_id', input.owner.id).eq('tax_year', input.owner.tax_year)
    .eq('source_record_table', 'tax_form_4137_recipient_facts').eq('source_record_id', input.fact.id)
    .eq('source_kind', 'form_4137_employer_identity').eq('evidence_status', 'uploaded_needs_review');
  let w2Query = admin.from('tax_return_source_artifacts').select('*')
    .eq('tax_profile_id', input.owner.id).eq('tax_year', input.owner.tax_year)
    .eq('source_record_table', 'tax_w2_records').eq('source_record_id', input.w2.id)
    .eq('source_kind', 'w2').eq('evidence_status', 'uploaded_needs_review');
  if (input.formArtifactId) formQuery = formQuery.eq('id', input.formArtifactId);
  if (input.w2ArtifactId) w2Query = w2Query.eq('id', input.w2ArtifactId);
  const [{ data: forms, error: formError }, { data: w2s, error: w2Error }] = await Promise.all([formQuery, w2Query]);
  if (formError) throw formError;
  if (w2Error) throw w2Error;
  if (forms?.length !== 1 || w2s?.length !== 1) return null;
  const form = forms[0] as SourceRow;
  const w2 = w2s[0] as SourceRow;
  if (form.created_by !== input.owner.user_id || w2.created_by !== input.owner.user_id
    || !/^[0-9a-f]{64}$/.test(form.sha256_at_link) || !/^[0-9a-f]{64}$/.test(w2.sha256_at_link)) return null;
  const documentIds = [form.document_id, w2.document_id];
  const { data: documents, error: documentsError } = await admin.from('documents').select('*')
    .in('id', documentIds).eq('user_id', input.owner.user_id);
  if (documentsError) throw documentsError;
  const documentsById = new Map((documents ?? []).map((document) => [document.id, document as DocumentRow]));
  const formDocument = documentsById.get(form.document_id);
  const w2Document = documentsById.get(w2.document_id);
  if (!formDocument || !w2Document
    || formDocument.checksum_sha256 !== form.sha256_at_link
    || w2Document.checksum_sha256 !== w2.sha256_at_link
    || !formDocument.storage_path || !w2Document.storage_path
    || formDocument.file_size > 50 * 1024 * 1024 || w2Document.file_size > 50 * 1024 * 1024) return null;
  return { form, w2, formDocument, w2Document };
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
    if (!hasServiceKey()) return errorResponse('Server-side Form 4137 employer identity review is unavailable.', 503);
    const admin = createAdminClient();
    const year = payload.taxYear as Year;

    if (payload.recipientFactId && payload.w2RecordId) {
      const pair = await loadPair(admin, { factId: payload.recipientFactId, w2Id: payload.w2RecordId, taxYear: year });
      if (!pair) return errorResponse('The selected Form 4137/W-2 employer pair is unavailable.', 404);
      const owner = await loadOwner(admin, pair.fact.tax_profile_id, year);
      if (!owner || owner.user_id === actor.actorId) return errorResponse('A reviewer cannot open their own taxpayer source.', 403);
      const parsed = factEmployers(pair.fact);
      if (!parsed.success || pair.w2.tax_profile_id !== owner.id || pair.w2.recipient !== pair.fact.recipient
        || !parsed.data.employers.some((employer) => employer.employerId === pair.w2.employer_id)
        || !await isActiveW2(admin, pair.w2.id)) return errorResponse('The saved employer pair is malformed or no longer active.', 409);
      const sources = await loadSources(admin, { owner, fact: pair.fact, w2: pair.w2 });
      if (!sources) return errorResponse('Exactly one checksum-matched Form 4137 identity source and W-2 source are required.', 409);
      if (!await verifyBytes(admin, sources.formDocument, sources.form.sha256_at_link)
        || !await verifyBytes(admin, sources.w2Document, sources.w2.sha256_at_link)) {
        return errorResponse('One or both linked document bytes no longer match the stored checksums.', 409);
      }
      const [formSigned, w2Signed] = await Promise.all([
        admin.storage.from('documents').createSignedUrl(sources.formDocument.storage_path!, 300),
        admin.storage.from('documents').createSignedUrl(sources.w2Document.storage_path!, 300),
      ]);
      if (formSigned.error || !formSigned.data?.signedUrl || w2Signed.error || !w2Signed.data?.signedUrl) {
        return errorResponse('The private employer identity source documents could not be opened.', 502);
      }
      return NextResponse.json({
        recipientFactId: pair.fact.id,
        w2RecordId: pair.w2.id,
        form4137SourceArtifactId: sources.form.id,
        w2SourceArtifactId: sources.w2.id,
        employerId: pair.w2.employer_id,
        recipient: pair.w2.recipient,
        form4137Source: { signedUrl: formSigned.data.signedUrl, documentName: sources.formDocument.file_name, pageLocator: sources.form.page_locator },
        w2Source: { signedUrl: w2Signed.data.signedUrl, documentName: sources.w2Document.file_name, pageLocator: sources.w2.page_locator },
        expiresInSeconds: 300,
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const pageSize = 50;
    let artifactQuery = admin.from('tax_return_source_artifacts').select('*')
      .eq('tax_year', year).eq('source_record_table', 'tax_form_4137_recipient_facts')
      .eq('source_kind', 'form_4137_employer_identity').eq('evidence_status', 'uploaded_needs_review')
      .order('id', { ascending: true }).limit(pageSize + 1);
    if (payload.afterId) artifactQuery = artifactQuery.gt('id', payload.afterId);
    const { data: artifactPage, error: artifactError } = await artifactQuery;
    if (artifactError) throw artifactError;
    const formArtifacts = (artifactPage ?? []).slice(0, pageSize) as SourceRow[];
    const profileIds = [...new Set(formArtifacts.map((artifact) => artifact.tax_profile_id))];
    const factIds = [...new Set(formArtifacts.map((artifact) => artifact.source_record_id))];
    if (profileIds.length === 0 || factIds.length === 0) {
      return NextResponse.json({ records: [], nextCursor: null, calculationPermitted: false, verifiedFactCount: 0 }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const [profilesResult, factsResult, w2Result, sourceResult, documentResult, reviewResult] = await Promise.all([
      admin.from('tax_profiles').select('id,user_id,tax_year').in('id', profileIds),
      admin.from('tax_form_4137_recipient_facts').select('*').in('id', factIds),
      admin.from('tax_w2_records').select('*').in('tax_profile_id', profileIds),
      admin.from('tax_return_source_artifacts').select('*').in('tax_profile_id', profileIds).eq('tax_year', year)
        .eq('source_record_table', 'tax_w2_records').eq('source_kind', 'w2').eq('evidence_status', 'uploaded_needs_review'),
      admin.from('documents').select('*').in('user_id', [...new Set((formArtifacts.map((artifact) => artifact.created_by))) ]),
      admin.from('tax_phase2_form4137_employer_identity_reviews').select('*').eq('tax_year', year)
        .in('recipient_fact_id', factIds).order('review_sequence', { ascending: false }),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (factsResult.error) throw factsResult.error;
    if (w2Result.error) throw w2Result.error;
    if (sourceResult.error) throw sourceResult.error;
    if (documentResult.error) throw documentResult.error;
    if (reviewResult.error) throw reviewResult.error;
    const profiles = new Map((profilesResult.data ?? []).map((row) => [row.id, row as OwnerRow]));
    const facts = new Map((factsResult.data ?? []).map((row) => [row.id, row as FactRow]));
    const w2Rows = (w2Result.data ?? []) as W2Row[];
    const sources = (sourceResult.data ?? []) as SourceRow[];
    const documents = new Map((documentResult.data ?? []).map((row) => [row.id, row as DocumentRow]));
    const reviews = reviewResult.data ?? [];
    const latestReviews = new Map<string, Row>();
    for (const review of reviews) {
      const key = `${review.recipient_fact_id}:${review.w2_record_id}`;
      if (!latestReviews.has(key)) latestReviews.set(key, review as unknown as Row);
    }
    const records = formArtifacts.flatMap((formArtifact) => {
      const fact = facts.get(formArtifact.source_record_id);
      const owner = profiles.get(formArtifact.tax_profile_id);
      const formDocument = documents.get(formArtifact.document_id);
      if (!fact || !owner || owner.user_id === actor.actorId || !formDocument
        || fact.tax_profile_id !== owner.id || fact.tax_year !== year || formArtifact.created_by !== owner.user_id
        || formDocument.user_id !== owner.user_id || formDocument.checksum_sha256 !== formArtifact.sha256_at_link) return [];
      const parsed = factEmployers(fact);
      if (!parsed.success) return [];
      return parsed.data.employers.flatMap((employer) => {
        const matchingW2s = activeW2Rows(w2Rows.filter((row) => row.tax_profile_id === owner.id
          && row.recipient === fact.recipient && row.employer_id === employer.employerId));
        return matchingW2s.map((w2) => {
          const w2Sources = sources.filter((source) => source.tax_profile_id === owner.id
            && source.source_record_id === w2.id && source.created_by === owner.user_id);
          const w2Source = w2Sources.length === 1 ? w2Sources[0] : null;
          const w2Document = w2Source ? documents.get(w2Source.document_id) : null;
          const isValidSourcePair = w2Source !== null && w2Document !== null && w2Document !== undefined
            && w2Source.evidence_status === 'uploaded_needs_review'
            && w2Document.user_id === owner.user_id
            && w2Document.checksum_sha256 === w2Source.sha256_at_link
            && /^[0-9a-f]{64}$/.test(w2Source.sha256_at_link)
            && /^[0-9]{9}$/.test(w2.employer_ein ?? '');
          const expected = phase2Form4137EmployerIdentityEinDigest({
            taxProfileId: owner.id, taxYear: year, recipientFactId: fact.id,
            recipient: fact.recipient, employerId: employer.employerId, w2RecordId: w2.id, ein: w2.employer_ein,
          });
          const prior = latestReviews.get(`${fact.id}:${w2.id}`);
          return [{
            taxYear: year,
            recipientFactId: fact.id,
            w2RecordId: w2.id,
            form4137SourceArtifactId: formArtifact.id,
            w2SourceArtifactId: w2Source?.id ?? null,
            recipient: fact.recipient,
            employerId: employer.employerId,
            form4137SourceName: formDocument.file_name,
            form4137PageLocator: formArtifact.page_locator,
            w2SourceName: w2Document?.file_name ?? null,
            w2PageLocator: w2Source?.page_locator ?? null,
            reviewStatus: w2Source ? reviewStatus(prior, expected, formArtifact, w2Source) : 'not reviewed',
            canReview: isValidSourcePair,
            blockers: [
              ...(formArtifact.evidence_status !== 'uploaded_needs_review' ? ['The Form 4137 source is not awaiting review.'] : []),
              ...(isValidSourcePair ? [] : ['A current W-2 source, owner-matched checksums, and a nine-digit W-2 EIN are required.']),
            ],
          }];
        });
      });
    });
    return NextResponse.json({
      records,
      nextCursor: artifactPage && artifactPage.length > pageSize ? formArtifacts.at(-1)?.id ?? null : null,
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
    if (!hasServiceKey()) return errorResponse('Server-side Form 4137 employer identity review is unavailable.', 503);
    const admin = createAdminClient();
    const year = payload.taxYear as Year;
    const pair = await loadPair(admin, { factId: payload.recipientFactId, w2Id: payload.w2RecordId, taxYear: year });
    if (!pair) return errorResponse('The selected Form 4137/W-2 employer pair is unavailable.', 404);
    const owner = await loadOwner(admin, pair.fact.tax_profile_id, year);
    if (!owner || owner.user_id === actor.actorId) return errorResponse('An independent reviewer cannot review their own taxpayer employer sources.', 403);
    if (pair.w2.tax_profile_id !== owner.id || pair.fact.tax_profile_id !== owner.id
      || pair.w2.recipient !== pair.fact.recipient || pair.fact.tax_year !== year
      || !await isActiveW2(admin, pair.w2.id)) return errorResponse('The selected employer facts are not current for this taxpayer and year.', 409);
    const parsed = factEmployers(pair.fact);
    if (!parsed.success) return errorResponse('Saved Form 4137 employer facts are malformed.', 409);
    const employer = parsed.data.employers.find((candidate) => candidate.employerId === pair.w2.employer_id);
    const reportedEin = normalizeEin(pair.w2.employer_ein);
    if (!employer || !reportedEin) return errorResponse('The Form 4137 employer has no current W-2 row with a valid EIN.', 409);
    const sources = await loadSources(admin, {
      owner,
      fact: pair.fact,
      w2: pair.w2,
      formArtifactId: payload.form4137SourceArtifactId,
      w2ArtifactId: payload.w2SourceArtifactId,
    });
    if (!sources) return errorResponse('The linked Form 4137 and W-2 source pair is unavailable or has changed.', 409);
    if (!await verifyBytes(admin, sources.formDocument, sources.form.sha256_at_link)
      || !await verifyBytes(admin, sources.w2Document, sources.w2.sha256_at_link)) {
      return errorResponse('One or both linked source document bytes do not match their immutable checksums.', 409);
    }
    const identity = {
      taxProfileId: owner.id,
      taxYear: year,
      recipientFactId: pair.fact.id,
      recipient: pair.fact.recipient,
      employerId: employer.employerId,
      w2RecordId: pair.w2.id,
    } as const;
    const reportedDigest = phase2Form4137EmployerIdentityEinDigest({ ...identity, ein: reportedEin });
    if (!reportedDigest) return errorResponse('The current saved W-2 EIN could not be safely digested.', 409);
    let observedW2Digest: string | null = null;
    let observedForm4137Digest: string | null = null;
    let result: IdentityOutcome;
    if (payload.unableToReconcile) {
      result = 'reviewer_unable_to_reconcile';
    } else {
      const observedW2Ein = normalizeEin(payload.observedW2Ein);
      const observedFormEin = normalizeEin(payload.observedForm4137Ein);
      if (!observedW2Ein || !observedFormEin) {
        return errorResponse('Enter nine-digit EINs from both documents, with or without the standard hyphen.', 400);
      }
      observedW2Digest = phase2Form4137EmployerIdentityEinDigest({ ...identity, ein: observedW2Ein });
      observedForm4137Digest = phase2Form4137EmployerIdentityEinDigest({ ...identity, ein: observedFormEin });
      if (!observedW2Digest || !observedForm4137Digest) return errorResponse('The observed EIN values could not be safely digested.', 400);
      result = observedW2Digest === reportedDigest && observedForm4137Digest === reportedDigest
        ? 'reviewer_matches_source'
        : 'reviewer_conflicts_with_source';
    }
    const { data: review, error } = await admin.from('tax_phase2_form4137_employer_identity_reviews').insert({
      tax_profile_id: owner.id,
      tax_year: year,
      recipient_fact_id: pair.fact.id,
      w2_record_id: pair.w2.id,
      form4137_source_artifact_id: sources.form.id,
      w2_source_artifact_id: sources.w2.id,
      recipient: pair.fact.recipient,
      employer_id: employer.employerId,
      reported_w2_ein_sha256: reportedDigest,
      observed_w2_ein_sha256: observedW2Digest,
      observed_form4137_ein_sha256: observedForm4137Digest,
      form4137_source_document_sha256: sources.form.sha256_at_link,
      w2_source_document_sha256: sources.w2.sha256_at_link,
      form4137_source_page: payload.form4137SourcePage,
      w2_source_page: payload.w2SourcePage,
      review_outcome: result,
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
