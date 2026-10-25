import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  PHASE2_FORM8919_INDEPENDENT_REVIEW_FIELDS,
  phase2Form8919ReportedValueDigest,
  type Phase2Form8919IndependentReviewField,
  type Phase2Form8919IndependentReviewOutcome,
  type Phase2Form8919IndependentReviewValue,
} from '@/engines/tax/accuracy/phase2-form8919-independent-review-contract';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import { federalForm8919RecipientFactsSchema } from '@/schemas/federal-form-8919.schemas';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ReadClient = SupabaseClient<Database>;
type AdminRole = 'tax-reviewer';
type FactRow = Database['public']['Tables']['tax_form_8919_recipient_facts']['Row'];
type ArtifactRow = Database['public']['Tables']['tax_return_source_artifacts']['Row'];
type DocumentRow = Database['public']['Tables']['documents']['Row'];
type ReviewRow = Database['public']['Tables']['tax_phase2_form8919_independent_reviews']['Row'];
type EmployerFact = ReturnType<typeof federalForm8919RecipientFactsSchema.parse>['employers'][number];

interface OwnerProfile {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

const fieldNames = PHASE2_FORM8919_INDEPENDENT_REVIEW_FIELDS.map(({ field }) => field) as [
  Phase2Form8919IndependentReviewField,
  ...Phase2Form8919IndependentReviewField[],
];
const sourceFieldSchema = z.enum(fieldNames);
const getSchema = z.object({
  taxYear: z.coerce.number().int().refine((value) => value === 2024 || value === 2025 || value === 2026),
  afterId: z.uuid().optional(),
  recipientFactId: z.uuid().optional(),
  sourceArtifactId: z.uuid().optional(),
}).strict().superRefine((query, context) => {
  const selectingSource = query.recipientFactId !== undefined || query.sourceArtifactId !== undefined;
  if (selectingSource && (!query.recipientFactId || !query.sourceArtifactId || query.afterId)) {
    context.addIssue({ code: 'custom', message: 'Select a Form 8919 recipient fact and its linked source, or request the review queue.' });
  }
});

const postSchema = z.object({
  taxYear: z.number().int().refine((value) => value === 2024 || value === 2025 || value === 2026),
  recipientFactId: z.uuid(),
  sourceArtifactId: z.uuid(),
  employerPage: z.number().int().min(1).max(50),
  employerLine: z.number().int().min(1).max(5),
  sourceField: sourceFieldSchema,
  observedValue: z.string().max(240).nullable(),
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300).nullable(),
}).strict().superRefine((payload, context) => {
  if (payload.unableToReconcile && payload.observedValue !== null) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Do not submit a value when the source field could not be reconciled.' });
  }
  if (!payload.unableToReconcile && payload.observedValue === null) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Enter the value read from the linked source, or leave it blank only for an optional source field.' });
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
    if (role !== 'tax-reviewer') return jsonError('Your role is not authorized for independent Form 8919 review.', 403);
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

function parseFactRow(row: FactRow) {
  return federalForm8919RecipientFactsSchema.safeParse({
    recipient: row.recipient,
    filingStatus: row.filing_status,
    employers: row.employers,
    dataSource: row.data_source,
  });
}

async function resolveLinkedDocument(
  admin: ReadClient,
  input: { readonly record: FactRow; readonly sourceArtifactId: string; readonly owner: OwnerProfile },
): Promise<{ readonly artifact: ArtifactRow; readonly document: DocumentRow } | null> {
  const { data: artifact, error: artifactError } = await admin
    .from('tax_return_source_artifacts')
    .select('*')
    .eq('id', input.sourceArtifactId)
    .eq('tax_profile_id', input.owner.id)
    .eq('tax_year', input.record.tax_year)
    .maybeSingle();
  if (artifactError) throw artifactError;
  if (!artifact
    || artifact.source_record_table !== 'tax_form_8919_recipient_facts'
    || artifact.source_record_id !== input.record.id
    || artifact.source_kind !== 'form_8919'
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

function fieldValue(employer: EmployerFact, field: Phase2Form8919IndependentReviewField): Phase2Form8919IndependentReviewValue {
  switch (field) {
    case 'firm_name': return employer.firmName;
    case 'federal_identification_number': return employer.federalIdentificationNumber;
    case 'reason_code': return employer.reasonCode;
    case 'irs_correspondence_date': return employer.irsCorrespondenceDate ?? null;
    case 'received_1099_misc_or_nec': return employer.received1099MiscOrNec;
    case 'form_ss8_filed_by_return_date': return employer.formSs8FiledByReturnDate ?? null;
    case 'wages_without_fica_withholding_cents': return employer.wagesWithoutFicaWithholdingCents;
  }
}

function digestForEmployer(recordId: string, employer: EmployerFact, field: Phase2Form8919IndependentReviewField): string | null {
  return phase2Form8919ReportedValueDigest({
    recipientFactId: recordId,
    employerPage: employer.formPage,
    employerLine: employer.lineNumber,
    sourceField: field,
    value: fieldValue(employer, field),
  });
}

function formatCents(value: number): string {
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`;
}

function amountCents(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

function isRealIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function parseObservedValue(field: Phase2Form8919IndependentReviewField, raw: string): Phase2Form8919IndependentReviewValue | undefined {
  if (field === 'firm_name') return raw.trim().length > 0 && raw.trim().length <= 180 ? raw.trim() : undefined;
  if (field === 'federal_identification_number') {
    return /^(?:\d{2}-\d{7}|\d{3}-\d{2}-\d{4}|\d{9})$/.test(raw.trim()) ? raw.trim() : undefined;
  }
  if (field === 'reason_code') return ['A', 'C', 'G', 'H'].includes(raw) ? raw : undefined;
  if (field === 'irs_correspondence_date') return raw === '' ? null : isRealIsoDate(raw) ? raw : undefined;
  if (field === 'received_1099_misc_or_nec') return raw === 'true' ? true : raw === 'false' ? false : undefined;
  if (field === 'form_ss8_filed_by_return_date') return raw === '' ? null : raw === 'true' ? true : raw === 'false' ? false : undefined;
  return amountCents(raw) ?? undefined;
}

function employerMasked(employer: EmployerFact) {
  const digits = employer.federalIdentificationNumber.replaceAll('-', '');
  return {
    page: employer.formPage,
    line: employer.lineNumber,
    firmName: employer.firmName,
    federalIdentificationNumberLastFour: digits.slice(-4),
    reasonCode: employer.reasonCode,
    irsCorrespondenceDate: employer.irsCorrespondenceDate ?? null,
    received1099MiscOrNec: employer.received1099MiscOrNec,
    formSs8FiledByReturnDate: employer.formSs8FiledByReturnDate ?? null,
    wagesDollars: formatCents(employer.wagesWithoutFicaWithholdingCents),
  };
}

function reviewStatus(
  row: ReviewRow,
  latest: boolean,
  currentDigest: string | null,
  artifactDigest: string,
): 'current' | 'stale' | 'superseded' {
  if (!latest) return 'superseded';
  return currentDigest === row.reported_value_sha256 && artifactDigest === row.source_document_sha256 ? 'current' : 'stale';
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: getSchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!requireServiceKey()) return jsonError('Server-side Form 8919 review is unavailable.', 503);
    const admin = createAdminClient();

    if (payload.recipientFactId && payload.sourceArtifactId) {
      const { data: record, error: recordError } = await admin
        .from('tax_form_8919_recipient_facts').select('*').eq('id', payload.recipientFactId).maybeSingle();
      if (recordError) throw recordError;
      if (!record || record.tax_year !== payload.taxYear || record.filing_status !== 'filed') return jsonError('The selected filed Form 8919 fact is unavailable.', 404);
      const owner = await loadProfile(admin, record.tax_profile_id, payload.taxYear);
      if (!owner || owner.user_id === actor.actorId) return jsonError('A reviewer cannot open their own taxpayer source.', 403);
      const linked = await resolveLinkedDocument(admin, { record, sourceArtifactId: payload.sourceArtifactId, owner });
      if (!linked) return jsonError('The selected source document is not linked to this Form 8919 fact.', 404);
      if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
        return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
      }
      const { data: signed, error: signingError } = await admin.storage.from('documents').createSignedUrl(linked.document.storage_path, 300);
      if (signingError || !signed?.signedUrl) return jsonError('The private Form 8919 source document could not be opened.', 502);
      return NextResponse.json({
        recipientFactId: record.id,
        sourceArtifactId: linked.artifact.id,
        signedUrl: signed.signedUrl,
        expiresInSeconds: 300,
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const pageSize = 50;
    let artifactQuery = admin.from('tax_return_source_artifacts').select('*')
      .eq('tax_year', payload.taxYear)
      .eq('source_record_table', 'tax_form_8919_recipient_facts')
      .eq('source_kind', 'form_8919')
      .eq('evidence_status', 'uploaded_needs_review')
      .order('id', { ascending: true })
      .limit(pageSize + 1);
    if (payload.afterId) artifactQuery = artifactQuery.gt('id', payload.afterId);
    const { data: artifactPage, error: artifactError } = await artifactQuery;
    if (artifactError) throw artifactError;
    const artifacts = (artifactPage ?? []).slice(0, pageSize);
    const nextCursor = artifactPage && artifactPage.length > pageSize ? artifacts.at(-1)?.id ?? null : null;
    const profileIds = [...new Set(artifacts.map((artifact) => artifact.tax_profile_id))];
    const recordIds = [...new Set(artifacts.map((artifact) => artifact.source_record_id))];
    const documentIds = [...new Set(artifacts.map((artifact) => artifact.document_id))];
    const [profilesResult, recordsResult, documentsResult] = await Promise.all([
      profileIds.length === 0 ? Promise.resolve({ data: [], error: null }) : admin.from('tax_profiles').select('id,user_id,tax_year').in('id', profileIds),
      recordIds.length === 0 ? Promise.resolve({ data: [], error: null }) : admin.from('tax_form_8919_recipient_facts').select('*').in('id', recordIds),
      documentIds.length === 0 ? Promise.resolve({ data: [], error: null }) : admin.from('documents').select('*').in('id', documentIds),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (recordsResult.error) throw recordsResult.error;
    if (documentsResult.error) throw documentsResult.error;
    const profilesById = new Map(profilesResult.data.map((profile) => [profile.id, profile]));
    const recordsById = new Map(recordsResult.data.map((record) => [record.id, record]));
    const documentsById = new Map(documentsResult.data.map((document) => [document.id, document]));
    const validArtifacts = artifacts.filter((artifact) => {
      const owner = profilesById.get(artifact.tax_profile_id);
      const record = recordsById.get(artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      return owner?.tax_year === payload.taxYear
        && owner.user_id !== actor.actorId
        && record?.tax_profile_id === owner.id
        && record.tax_year === payload.taxYear
        && record.filing_status === 'filed'
        && parseFactRow(record).success
        && document?.user_id === owner.user_id
        && document.checksum_sha256 === artifact.sha256_at_link
        && Boolean(document.storage_path)
        && document.file_size <= 50 * 1024 * 1024
        && artifact.created_by === owner.user_id;
    });
    const validRecordIds = [...new Set(validArtifacts.map((artifact) => artifact.source_record_id))];
    const reviewsResult = validRecordIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_phase2_form8919_independent_reviews').select('*')
        .eq('tax_year', payload.taxYear).in('recipient_fact_id', validRecordIds).order('review_sequence', { ascending: false });
    if (reviewsResult.error) throw reviewsResult.error;
    const reviewsByKey = new Map<string, ReviewRow[]>();
    for (const review of reviewsResult.data ?? []) {
      const key = `${review.recipient_fact_id}:${review.source_artifact_id}:${review.employer_page}:${review.employer_line}:${review.source_field}`;
      const list = reviewsByKey.get(key) ?? [];
      list.push(review);
      reviewsByKey.set(key, list);
    }
    const queue = validArtifacts.flatMap((artifact) => {
      const record = recordsById.get(artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      const owner = profilesById.get(artifact.tax_profile_id);
      if (!record || !document || !owner) return [];
      const parsed = parseFactRow(record);
      if (!parsed.success) return [];
      const employerLines = parsed.data.employers.map((employer) => ({
        ...employerMasked(employer),
        comparisons: PHASE2_FORM8919_INDEPENDENT_REVIEW_FIELDS.map(({ field }) => {
          const rows = reviewsByKey.get(`${record.id}:${artifact.id}:${employer.formPage}:${employer.lineNumber}:${field}`) ?? [];
          const currentDigest = digestForEmployer(record.id, employer, field);
          return {
            field,
            reviews: rows.map((row, index) => ({
              id: row.id,
              outcome: row.review_outcome,
              sourcePage: row.source_page,
              createdAt: row.created_at,
              reviewStatus: reviewStatus(row, index === 0, currentDigest, artifact.sha256_at_link),
            })),
          };
        }),
      }));
      return [{
        taxYear: record.tax_year,
        recipientFact: { id: record.id, recipient: record.recipient, employers: employerLines },
        sourceArtifact: { id: artifact.id, recipientFactId: record.id, documentName: document.file_name, pageLocator: artifact.page_locator },
      }];
    });
    return NextResponse.json({
      records: queue,
      nextCursor,
      calculationPermitted: false,
      verifiedFactCount: 0,
      reviewMeaning: 'Independent comparison of transcribed Form 8919 employer facts only. A match does not establish worker status, IRS agreement, tax treatment, or calculation readiness.',
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: postSchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!requireServiceKey()) return jsonError('Server-side Form 8919 review is unavailable.', 503);
    const admin = createAdminClient();
    const { data: record, error: recordError } = await admin.from('tax_form_8919_recipient_facts')
      .select('*').eq('id', payload.recipientFactId).maybeSingle();
    if (recordError) throw recordError;
    if (!record || record.tax_year !== payload.taxYear || record.filing_status !== 'filed') return jsonError('The filed Form 8919 fact is unavailable.', 404);
    const owner = await loadProfile(admin, record.tax_profile_id, payload.taxYear);
    if (!owner) return jsonError(`The selected Form 8919 profile does not match tax year ${payload.taxYear}.`, 404);
    if (owner.user_id === actor.actorId) return jsonError('An independent reviewer cannot review their own Form 8919 source.', 403);
    const parsed = parseFactRow(record);
    if (!parsed.success) return jsonError('The saved Form 8919 employer facts are malformed and cannot be independently reviewed.', 409);
    const employer = parsed.data.employers.find((candidate) => candidate.formPage === payload.employerPage && candidate.lineNumber === payload.employerLine);
    if (!employer) return jsonError('The selected Form 8919 employer line is unavailable.', 404);
    const linked = await resolveLinkedDocument(admin, { record, sourceArtifactId: payload.sourceArtifactId, owner });
    if (!linked) return jsonError('The source document is not valid for this Form 8919 fact and owner.', 404);
    if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
      return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
    }

    const reportedValueSha256 = digestForEmployer(record.id, employer, payload.sourceField);
    if (!reportedValueSha256) return jsonError('The saved Form 8919 field is malformed and cannot be independently reviewed.', 409);
    const observedValue = payload.unableToReconcile ? null : parseObservedValue(payload.sourceField, payload.observedValue ?? '');
    if (!payload.unableToReconcile && observedValue === undefined) return jsonError('The observed Form 8919 source value is invalid for the selected field.', 400);
    const observedValueSha256 = observedValue === null || observedValue === undefined
      ? (payload.unableToReconcile ? null : phase2Form8919ReportedValueDigest({
        recipientFactId: record.id,
        employerPage: employer.formPage,
        employerLine: employer.lineNumber,
        sourceField: payload.sourceField,
        value: null,
      }))
      : phase2Form8919ReportedValueDigest({
        recipientFactId: record.id,
        employerPage: employer.formPage,
        employerLine: employer.lineNumber,
        sourceField: payload.sourceField,
        value: observedValue,
      });
    if (!payload.unableToReconcile && !observedValueSha256) return jsonError('The observed Form 8919 value could not be securely compared.', 400);
    const reviewOutcome: Phase2Form8919IndependentReviewOutcome = payload.unableToReconcile
      ? 'reviewer_unable_to_reconcile'
      : reportedValueSha256 === observedValueSha256
        ? 'reviewer_matches_source'
        : 'reviewer_conflicts_with_source';
    const { data: savedReview, error: insertError } = await admin.from('tax_phase2_form8919_independent_reviews').insert({
      tax_profile_id: owner.id,
      tax_year: payload.taxYear,
      recipient_fact_id: record.id,
      source_artifact_id: linked.artifact.id,
      employer_page: employer.formPage,
      employer_line: employer.lineNumber,
      source_field: payload.sourceField,
      reported_value_sha256: reportedValueSha256,
      observed_value_sha256: observedValueSha256,
      source_document_sha256: linked.artifact.sha256_at_link,
      source_page: payload.sourcePage,
      review_outcome: reviewOutcome,
      reviewer_role: actor.role,
      reviewed_by: actor.actorId,
    }).select('id,review_sequence,recipient_fact_id,source_artifact_id,employer_page,employer_line,source_field,review_outcome,source_page,created_at').single();
    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The Form 8919 row, owner, tax year, source document, or comparison does not satisfy the independent-review contract.', 409);
    }
    if (insertError) throw insertError;
    return NextResponse.json({
      saved: true,
      review: {
        id: savedReview.id,
        recipientFactId: savedReview.recipient_fact_id,
        sourceArtifactId: savedReview.source_artifact_id,
        employerPage: savedReview.employer_page,
        employerLine: savedReview.employer_line,
        sourceField: savedReview.source_field,
        outcome: savedReview.review_outcome,
        sourcePage: savedReview.source_page,
        createdAt: savedReview.created_at,
      },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
