import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PHASE2_W2_INDEPENDENT_REVIEW_FIELDS } from '@/engines/tax/accuracy/phase2-w2-review-fields';
import {
  phase2W2ReportedValueDigest,
  type Phase2W2IndependentReviewField,
  type Phase2W2IndependentReviewOutcome,
} from '@/engines/tax/accuracy/phase2-w2-independent-review-contract';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type AdminRole = 'tax-reviewer';
type ReadClient = SupabaseClient<Database>;
type W2Row = Database['public']['Tables']['tax_w2_records']['Row'];
type ArtifactRow = Database['public']['Tables']['tax_return_source_artifacts']['Row'];
type DocumentRow = Database['public']['Tables']['documents']['Row'];
type ReviewRow = Database['public']['Tables']['tax_phase2_w2_independent_reviews']['Row'];

interface OwnerProfile {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

const fieldNames = PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.map((field) => field.field) as [
  Phase2W2IndependentReviewField,
  ...Phase2W2IndependentReviewField[],
];
const sourceFieldSchema = z.enum(fieldNames);
const getSchema = z.object({
  taxYear: z.coerce.number().int().min(2024).max(2026),
  afterId: z.uuid().optional(),
  w2RecordId: z.uuid().optional(),
  sourceArtifactId: z.uuid().optional(),
}).strict().superRefine((query, context) => {
  const selectingDocument = query.w2RecordId !== undefined || query.sourceArtifactId !== undefined;
  if (selectingDocument && (!query.w2RecordId || !query.sourceArtifactId || query.afterId)) {
    context.addIssue({ code: 'custom', message: 'Select a W-2 record and its linked source artifact, or request the review queue.' });
  }
});

const postSchema = z.object({
  taxYear: z.number().int().min(2024).max(2026),
  w2RecordId: z.uuid(),
  sourceArtifactId: z.uuid(),
  sourceField: sourceFieldSchema,
  observedAmountDollars: z.string().max(32).nullable(),
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300).nullable(),
}).strict().superRefine((payload, context) => {
  if (payload.unableToReconcile && payload.observedAmountDollars !== null) {
    context.addIssue({ code: 'custom', path: ['observedAmountDollars'], message: 'Do not submit an amount when the source value could not be reconciled.' });
  }
  if (!payload.unableToReconcile && payload.observedAmountDollars === null) {
    context.addIssue({ code: 'custom', path: ['observedAmountDollars'], message: 'Enter the amount read from the W-2 source.' });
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
    if (role !== 'tax-reviewer') return jsonError('Your role is not authorized for independent W-2 review.', 403);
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

function amountCents(valueDollars: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(valueDollars.trim());
  if (!match) return null;
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

const nullableW2ReviewFields: ReadonlySet<Phase2W2IndependentReviewField> = new Set([
  'box8_allocated_tips_cents',
  'box14_rrta_compensation_cents',
  'box14_additional_medicare_tax_withheld_cents',
]);

function reportedFieldValue(record: W2Row, field: Phase2W2IndependentReviewField): number | null {
  const rawValue: unknown = record[field];
  if (rawValue === null && nullableW2ReviewFields.has(field)) return null;
  const value = typeof rawValue === 'number'
    ? rawValue
    : typeof rawValue === 'string' && /^\d+$/.test(rawValue) ? Number(rawValue) : Number.NaN;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function reportedDigest(record: W2Row, field: Phase2W2IndependentReviewField): string | null {
  const value = reportedFieldValue(record, field);
  if (value === null && !nullableW2ReviewFields.has(field)) return null;
  return phase2W2ReportedValueDigest({ w2RecordId: record.id, sourceField: field, valueCents: value });
}

function formatCents(value: number | null): string | null {
  if (value === null) return null;
  const dollars = Math.floor(value / 100);
  const cents = String(value % 100).padStart(2, '0');
  return `${dollars}.${cents}`;
}

function reviewStatus(
  row: ReviewRow,
  latest: boolean,
  currentDigest: string | null,
  artifactDigest: string,
): 'current' | 'stale' | 'superseded' {
  if (!latest) return 'superseded';
  return currentDigest === row.reported_value_sha256 && artifactDigest === row.source_document_sha256
    ? 'current'
    : 'stale';
}

async function resolveLinkedDocument(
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
    || artifact.source_kind !== 'w2'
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

function mapRecord(record: W2Row) {
  return {
    id: record.id,
    employerId: record.employer_id,
    recipient: record.recipient,
    reportingStatus: record.reporting_status,
    boxes: PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.map((field) => ({
      field: field.field,
      label: field.label,
      amountDollars: formatCents(reportedFieldValue(record, field.field)),
    })),
  };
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
    if (!requireServiceKey()) return jsonError('Server-side W-2 review is unavailable.', 503);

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
      const linked = await resolveLinkedDocument(admin, { record, sourceArtifactId: payload.sourceArtifactId, owner });
      if (!linked) return jsonError('The selected source document is not linked to this W-2 record.', 404);
      if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
        return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
      }
      const { data: signed, error: signingError } = await admin.storage
        .from('documents')
        .createSignedUrl(linked.document.storage_path, 300);
      if (signingError || !signed?.signedUrl) return jsonError('The private W-2 source document could not be opened.', 502);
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
      .eq('source_kind', 'w2')
      .eq('evidence_status', 'uploaded_needs_review')
      .order('id', { ascending: true })
      .limit(pageSize + 1);
    if (payload.afterId) artifactQuery = artifactQuery.gt('id', payload.afterId);
    const { data: artifactPage, error: artifactsError } = await artifactQuery;
    if (artifactsError) throw artifactsError;
    const artifacts = (artifactPage ?? []).slice(0, pageSize);
    const nextCursor = artifactPage && artifactPage.length > pageSize ? artifacts.at(-1)?.id ?? null : null;
    const profilesResult = artifacts.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_profiles').select('id,user_id,tax_year').in('id', [...new Set(artifacts.map((item) => item.tax_profile_id))]);
    const recordsResult = artifacts.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_w2_records').select('*').in('id', [...new Set(artifacts.map((item) => item.source_record_id))]);
    const documentsResult = artifacts.length === 0
      ? { data: [], error: null }
      : await admin.from('documents').select('*').in('id', [...new Set(artifacts.map((item) => item.document_id))]);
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
      return artifact.tax_year === payload.taxYear
        && artifact.source_record_table === 'tax_w2_records'
        && artifact.source_kind === 'w2'
        && artifact.evidence_status === 'uploaded_needs_review'
        && owner?.tax_year === payload.taxYear
        && owner.user_id !== actor.actorId
        && record?.tax_profile_id === owner.id
        && document?.user_id === owner.user_id
        && document.checksum_sha256 === artifact.sha256_at_link
        && Boolean(document.storage_path)
        && document.file_size <= 50 * 1024 * 1024
        && artifact.created_by === owner.user_id;
    });
    const recordIds = [...new Set(validArtifacts.map((artifact) => artifact.source_record_id))];
    const reviewResult = recordIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_phase2_w2_independent_reviews')
        .select('*')
        .eq('tax_year', payload.taxYear)
        .in('w2_record_id', recordIds)
        .order('review_sequence', { ascending: false });
    if (reviewResult.error) throw reviewResult.error;
    const reviewsByKey = new Map<string, ReviewRow[]>();
    for (const review of reviewResult.data ?? []) {
      const key = `${review.w2_record_id}:${review.source_artifact_id}:${review.source_field}`;
      const list = reviewsByKey.get(key) ?? [];
      list.push(review);
      reviewsByKey.set(key, list);
    }

    const queue = validArtifacts.flatMap((artifact) => {
      const record = recordsById.get(artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      const owner = profilesById.get(artifact.tax_profile_id);
      if (!record || !document || !owner) return [];
      const reviews = PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.flatMap((field) => {
        const rows = reviewsByKey.get(`${record.id}:${artifact.id}:${field.field}`) ?? [];
        return rows.map((row, index) => ({
          id: row.id,
          sourceArtifactId: row.source_artifact_id,
          sourceField: row.source_field,
          outcome: row.review_outcome,
          sourcePage: row.source_page,
          createdAt: row.created_at,
          reviewStatus: reviewStatus(row, index === 0, reportedDigest(record, field.field), artifact.sha256_at_link),
        }));
      });
      return [{
        taxYear: payload.taxYear,
        record: mapRecord(record),
        sourceArtifact: {
          id: artifact.id,
          w2RecordId: record.id,
          documentName: document.file_name,
          pageLocator: artifact.page_locator,
        },
        reviews,
      }];
    });
    return NextResponse.json({
      records: queue,
      nextCursor,
      calculationPermitted: false,
      verifiedFactCount: 0,
      reviewMeaning: 'Independent comparison to the linked W-2 source only. A match does not verify tax treatment or authorize calculation.',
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
    if (!requireServiceKey()) return jsonError('Server-side W-2 review is unavailable.', 503);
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
    const linked = await resolveLinkedDocument(admin, { record, sourceArtifactId: payload.sourceArtifactId, owner });
    if (!linked) return jsonError('The selected source document is not valid for this W-2 record and owner.', 404);
    if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
      return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
    }

    const value = reportedFieldValue(record, payload.sourceField);
    if (value === null && payload.sourceField !== 'box8_allocated_tips_cents') {
      return jsonError('The persisted W-2 amount is malformed and cannot be independently reviewed.', 409);
    }
    const reportedValueSha256 = phase2W2ReportedValueDigest({
      w2RecordId: record.id,
      sourceField: payload.sourceField,
      valueCents: value,
    });
    if (!reportedValueSha256) return jsonError('The persisted W-2 amount is malformed and cannot be independently reviewed.', 409);

    const observedCents = payload.unableToReconcile ? null : amountCents(payload.observedAmountDollars ?? '');
    if (!payload.unableToReconcile && observedCents === null) {
      return jsonError('Enter a non-negative W-2 amount with no more than two decimal places.', 400);
    }
    const observedValueSha256 = payload.unableToReconcile ? null : phase2W2ReportedValueDigest({
      w2RecordId: record.id,
      sourceField: payload.sourceField,
      valueCents: observedCents,
    });
    if (!payload.unableToReconcile && !observedValueSha256) {
      return jsonError('The observed W-2 amount is invalid.', 400);
    }
    const reviewOutcome: Phase2W2IndependentReviewOutcome = payload.unableToReconcile
      ? 'reviewer_unable_to_reconcile'
      : reportedValueSha256 === observedValueSha256
        ? 'reviewer_matches_source'
        : 'reviewer_conflicts_with_source';
    const { data: savedReview, error: insertError } = await admin
      .from('tax_phase2_w2_independent_reviews')
      .insert({
        tax_profile_id: owner.id,
        tax_year: payload.taxYear,
        w2_record_id: record.id,
        source_artifact_id: linked.artifact.id,
        source_field: payload.sourceField,
        reported_value_sha256: reportedValueSha256,
        observed_value_sha256: observedValueSha256,
        source_document_sha256: linked.artifact.sha256_at_link,
        source_page: payload.sourcePage,
        review_outcome: reviewOutcome,
        reviewer_role: actor.role,
        reviewed_by: actor.actorId,
      })
      .select('id,review_sequence,w2_record_id,source_artifact_id,source_field,review_outcome,source_page,created_at')
      .single();
    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The W-2, owner, tax year, source document, or observation does not satisfy the independent-review contract.', 409);
    }
    if (insertError) throw insertError;
    return NextResponse.json({
      saved: true,
      review: {
        id: savedReview.id,
        w2RecordId: savedReview.w2_record_id,
        sourceArtifactId: savedReview.source_artifact_id,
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
