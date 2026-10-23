import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS,
  phase3ReceiptFieldDigest,
  type Phase3ReceiptIndependentReviewField,
  type Phase3ReceiptIndependentReviewOutcome,
} from '@/engines/tax/accuracy/phase3-receipts-independent-review-contract';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ReadClient = SupabaseClient<Database>;
type AdminRole = 'tax-reviewer';
type ReceiptRow = Database['public']['Tables']['tax_business_receipts']['Row'];
type ArtifactRow = Database['public']['Tables']['tax_return_source_artifacts']['Row'];
type DocumentRow = Database['public']['Tables']['documents']['Row'];
type ReviewRow = Database['public']['Tables']['tax_phase3_receipts_independent_reviews']['Row'];

interface OwnerProfile {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

interface BusinessRow {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
}

const fieldNames = PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS.map((field) => field.field) as [
  Phase3ReceiptIndependentReviewField,
  ...Phase3ReceiptIndependentReviewField[],
];
const sourceFieldSchema = z.enum(fieldNames);
const getSchema = z.object({
  taxYear: z.coerce.number().int().min(2024).max(2026),
  afterId: z.uuid().optional(),
  receiptRecordId: z.uuid().optional(),
  sourceArtifactId: z.uuid().optional(),
}).strict().superRefine((query, context) => {
  const selectingDocument = query.receiptRecordId !== undefined || query.sourceArtifactId !== undefined;
  if (selectingDocument && (!query.receiptRecordId || !query.sourceArtifactId || query.afterId)) {
    context.addIssue({ code: 'custom', message: 'Select a Schedule C receipt record and its linked source artifact, or request the review queue.' });
  }
});

const postSchema = z.object({
  taxYear: z.number().int().min(2024).max(2026),
  receiptRecordId: z.uuid(),
  sourceArtifactId: z.uuid(),
  sourceField: sourceFieldSchema,
  observedAmountDollars: z.string().max(32).nullable().optional(),
  observedValue: z.union([z.string().max(500), z.boolean()]).nullable().optional(),
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300).nullable(),
}).strict().superRefine((payload, context) => {
  const hasLegacyObservation = payload.observedAmountDollars !== undefined;
  const hasTypedObservation = payload.observedValue !== undefined;
  if (hasLegacyObservation && hasTypedObservation) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Submit one typed source observation.' });
  }
  if (payload.unableToReconcile && ((hasLegacyObservation && payload.observedAmountDollars !== null)
    || (hasTypedObservation && payload.observedValue !== null))) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Do not submit a value when the source could not be reconciled.' });
  }
  if (!payload.unableToReconcile && (!hasLegacyObservation && !hasTypedObservation
    || (hasLegacyObservation && payload.observedAmountDollars === null)
    || (hasTypedObservation && payload.observedValue === null))) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Enter the value read from the linked Schedule C source.' });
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
    if (role !== 'tax-reviewer') return jsonError('Your role is not authorized for independent Schedule C receipt review.', 403);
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

async function loadReceiptAndBusiness(
  admin: ReadClient,
  receiptRecordId: string,
  taxYear: number,
): Promise<{ readonly receipt: ReceiptRow; readonly business: BusinessRow } | null> {
  const { data: receipt, error: receiptError } = await admin
    .from('tax_business_receipts')
    .select('*')
    .eq('id', receiptRecordId)
    .maybeSingle();
  if (receiptError) throw receiptError;
  if (!receipt) return null;

  const { data: business, error: businessError } = await admin
    .from('tax_businesses')
    .select('id,tax_profile_id,tax_year')
    .eq('id', receipt.business_id)
    .eq('tax_profile_id', receipt.tax_profile_id)
    .eq('tax_year', taxYear)
    .maybeSingle();
  if (businessError) throw businessError;
  if (!business || receipt.tax_profile_id !== business.tax_profile_id) return null;
  return { receipt, business };
}

async function isSupersededReceipt(
  admin: ReadClient,
  profileId: string,
  taxYear: number,
  receiptRecordId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from('tax_phase3_fact_intake_events')
    .select('id')
    .eq('tax_profile_id', profileId)
    .eq('tax_year', taxYear)
    .eq('supersedes_source_record_table', 'tax_business_receipts')
    .eq('supersedes_source_record_id', receiptRecordId)
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

function amountCents(valueDollars: string): number | null {
  const match = /^\d+(?:\.(\d{1,2}))?$/.exec(valueDollars.trim());
  if (!match) return null;
  const whole = valueDollars.trim().split('.')[0] ?? '';
  const fraction = match[1] ?? '';
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0') || '0');
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

function readReviewValue(
  record: ReceiptRow,
  field: Phase3ReceiptIndependentReviewField,
): { readonly valid: boolean; readonly value: string | number | boolean | null } {
  const definition = PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS.find((item) => item.field === field);
  if (!definition) return { valid: false, value: null };
  const raw: unknown = record[field];
  if (raw === null) return { valid: 'nullable' in definition && definition.nullable === true, value: null };
  if (definition.kind === 'cents') {
    const value = typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
    return Number.isSafeInteger(value) && value >= 0
      ? { valid: true, value }
      : { valid: false, value: null };
  }
  if (definition.kind === 'boolean') return typeof raw === 'boolean'
    ? { valid: true, value: raw }
    : { valid: false, value: null };
  if (definition.kind === 'choice') return typeof raw === 'string'
    && 'options' in definition && definition.options?.some((option) => option === raw)
    ? { valid: true, value: raw }
    : { valid: false, value: null };
  return typeof raw === 'string' && raw.length <= 500
    ? { valid: true, value: raw }
    : { valid: false, value: null };
}

function formatCents(value: number | null): string | null {
  if (value === null) return null;
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`;
}

function reportedDigest(
  receipt: ReceiptRow,
  profileId: string,
  taxYear: number,
  field: Phase3ReceiptIndependentReviewField,
): string | null {
  const value = readReviewValue(receipt, field);
  if (!value.valid) return null;
  return phase3ReceiptFieldDigest({
    taxProfileId: profileId,
    taxYear,
    receiptRecordId: receipt.id,
    sourceField: field,
    value: value.value,
  });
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
  input: { readonly receipt: ReceiptRow; readonly sourceArtifactId: string; readonly owner: OwnerProfile },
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
    || artifact.source_record_table !== 'tax_business_receipts'
    || artifact.source_record_id !== input.receipt.id
    || artifact.source_kind !== 'schedule_c'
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

function mapReceipt(record: ReceiptRow, taxYear: number) {
  return {
    id: record.id,
    businessId: record.business_id,
    fields: PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS
      .filter((field) => taxYear === 2025 || !('nullable' in field))
      .map((field) => {
        const value = readReviewValue(record, field.field);
        return {
          field: field.field,
          label: field.label,
          kind: field.kind,
          value: !value.valid || value.value === null
            ? null
            : field.kind === 'cents'
              ? formatCents(value.value as number)
              : value.value,
          ...('options' in field ? { options: field.options } : {}),
        };
      }),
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
    if (!requireServiceKey()) return jsonError('Server-side Schedule C receipt review is unavailable.', 503);
    const admin = createAdminClient();

    if (payload.receiptRecordId && payload.sourceArtifactId) {
      const loaded = await loadReceiptAndBusiness(admin, payload.receiptRecordId, payload.taxYear);
      if (!loaded) return jsonError('The selected Schedule C receipt record is unavailable for this tax year.', 404);
      if (await isSupersededReceipt(admin, loaded.receipt.tax_profile_id, payload.taxYear, loaded.receipt.id)) {
        return jsonError('The selected Schedule C receipt record has been superseded and is no longer reviewable.', 404);
      }
      const owner = await loadProfile(admin, loaded.receipt.tax_profile_id, payload.taxYear);
      if (!owner || owner.user_id === actor.actorId) return jsonError('A reviewer cannot open their own taxpayer source.', 403);
      const linked = await resolveLinkedDocument(admin, { receipt: loaded.receipt, sourceArtifactId: payload.sourceArtifactId, owner });
      if (!linked) return jsonError('The selected source document is not linked to this Schedule C receipt record.', 404);
      if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
        return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
      }
      const { data: signed, error: signingError } = await admin.storage
        .from('documents')
        .createSignedUrl(linked.document.storage_path, 300);
      if (signingError || !signed?.signedUrl) return jsonError('The private Schedule C source document could not be opened.', 502);
      return NextResponse.json({
        receiptRecordId: loaded.receipt.id,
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
      .eq('source_record_table', 'tax_business_receipts')
      .eq('source_kind', 'schedule_c')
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
    const receiptIds = [...new Set(artifacts.map((item) => item.source_record_id))];
    const receiptResult = receiptIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_business_receipts').select('*').in('id', receiptIds);
    const documentsResult = artifacts.length === 0
      ? { data: [], error: null }
      : await admin.from('documents').select('*').in('id', [...new Set(artifacts.map((item) => item.document_id))]);
    if (profilesResult.error) throw profilesResult.error;
    if (receiptResult.error) throw receiptResult.error;
    if (documentsResult.error) throw documentsResult.error;
    const businessIds = [...new Set((receiptResult.data ?? []).map((item) => item.business_id))];
    const businessesResult = businessIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_businesses').select('id,tax_profile_id,tax_year').in('id', businessIds);
    if (businessesResult.error) throw businessesResult.error;

    const profilesById = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
    const receiptsById = new Map((receiptResult.data ?? []).map((record) => [record.id, record]));
    const businessesById = new Map((businessesResult.data ?? []).map((record) => [record.id, record]));
    const documentsById = new Map((documentsResult.data ?? []).map((document) => [document.id, document]));
    const supersessionResult = receiptIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_phase3_fact_intake_events')
        .select('tax_profile_id,supersedes_source_record_id')
        .eq('tax_year', payload.taxYear)
        .eq('supersedes_source_record_table', 'tax_business_receipts')
        .in('supersedes_source_record_id', receiptIds);
    if (supersessionResult.error) throw supersessionResult.error;
    const supersededReceiptKeys = new Set((supersessionResult.data ?? []).flatMap((event) =>
      typeof event.tax_profile_id === 'string' && typeof event.supersedes_source_record_id === 'string'
        ? [`${event.tax_profile_id}:${event.supersedes_source_record_id}`]
        : [],
    ));
    const validArtifacts = artifacts.filter((artifact) => {
      const owner = profilesById.get(artifact.tax_profile_id);
      const receipt = receiptsById.get(artifact.source_record_id);
      const business = receipt ? businessesById.get(receipt.business_id) : undefined;
      const document = documentsById.get(artifact.document_id);
      return artifact.tax_year === payload.taxYear
        && artifact.source_record_table === 'tax_business_receipts'
        && artifact.source_kind === 'schedule_c'
        && artifact.evidence_status === 'uploaded_needs_review'
        && owner?.tax_year === payload.taxYear
        && owner.user_id !== actor.actorId
        && !supersededReceiptKeys.has(`${artifact.tax_profile_id}:${artifact.source_record_id}`)
        && receipt?.tax_profile_id === owner.id
        && business?.tax_profile_id === owner.id
        && business.tax_year === payload.taxYear
        && document?.user_id === owner.user_id
        && document.checksum_sha256 === artifact.sha256_at_link
        && Boolean(document.storage_path)
        && document.file_size <= 50 * 1024 * 1024
        && artifact.created_by === owner.user_id;
    });

    const currentReceipts = new Map<string, ReceiptRow>();
    for (const artifact of validArtifacts) {
      const record = receiptsById.get(artifact.source_record_id);
      if (record) currentReceipts.set(record.id, record);
    }
    const recordIds = [...currentReceipts.keys()];
    const reviewResult = recordIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_phase3_receipts_independent_reviews')
        .select('*')
        .eq('tax_year', payload.taxYear)
        .in('receipt_record_id', recordIds)
        .order('review_sequence', { ascending: false });
    if (reviewResult.error) throw reviewResult.error;
    const reviewsByKey = new Map<string, ReviewRow[]>();
    for (const review of reviewResult.data ?? []) {
      const key = `${review.receipt_record_id}:${review.source_artifact_id}:${review.source_field}`;
      const list = reviewsByKey.get(key) ?? [];
      list.push(review);
      reviewsByKey.set(key, list);
    }

    const queue = validArtifacts.flatMap((artifact) => {
      const record = receiptsById.get(artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      const owner = profilesById.get(artifact.tax_profile_id);
      if (!record || !document || !owner) return [];
      const reviews = PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS.flatMap((field) => {
        const rows = reviewsByKey.get(`${record.id}:${artifact.id}:${field.field}`) ?? [];
        return rows.map((row, index) => ({
          id: row.id,
          sourceArtifactId: row.source_artifact_id,
          sourceField: row.source_field,
          outcome: row.review_outcome,
          sourcePage: row.source_page,
          createdAt: row.created_at,
          reviewStatus: reviewStatus(
            row,
            index === 0,
            reportedDigest(record, owner.id, payload.taxYear, field.field),
            artifact.sha256_at_link,
          ),
        }));
      });
      return [{
        taxYear: payload.taxYear,
        record: mapReceipt(record, payload.taxYear),
        sourceArtifact: {
          id: artifact.id,
          receiptRecordId: record.id,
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
      reviewMeaning: 'Independent comparison to the linked Schedule C source only. A match does not establish gross receipts, tax classification, or calculation readiness.',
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
    if (!requireServiceKey()) return jsonError('Server-side Schedule C receipt review is unavailable.', 503);
    const admin = createAdminClient();
    const loaded = await loadReceiptAndBusiness(admin, payload.receiptRecordId, payload.taxYear);
    if (!loaded) return jsonError('The selected Schedule C receipt record is unavailable for this tax year.', 404);
    if (await isSupersededReceipt(admin, loaded.receipt.tax_profile_id, payload.taxYear, loaded.receipt.id)) {
      return jsonError('The selected Schedule C receipt record has been superseded and is no longer reviewable.', 404);
    }
    const owner = await loadProfile(admin, loaded.receipt.tax_profile_id, payload.taxYear);
    if (!owner) return jsonError('The selected Schedule C receipt profile does not match the review year.', 404);
    if (owner.user_id === actor.actorId) return jsonError('An independent reviewer cannot review their own Schedule C receipt record.', 403);
    const linked = await resolveLinkedDocument(admin, { receipt: loaded.receipt, sourceArtifactId: payload.sourceArtifactId, owner });
    if (!linked) return jsonError('The selected source document is not valid for this receipt record and owner.', 404);
    if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
      return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
    }

    const fieldDefinition = PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS.find((field) => field.field === payload.sourceField);
    if (!fieldDefinition || ('nullable' in fieldDefinition && payload.taxYear !== 2025)) {
      return jsonError('This Schedule C Part III field is available for tax year 2025 only.', 400);
    }
    const reportedValue = readReviewValue(loaded.receipt, payload.sourceField);
    if (!reportedValue.valid) return jsonError('The persisted Schedule C value is malformed and cannot be independently reviewed.', 409);
    const reportedValueSha256 = phase3ReceiptFieldDigest({
      taxProfileId: owner.id,
      taxYear: payload.taxYear,
      receiptRecordId: loaded.receipt.id,
      sourceField: payload.sourceField,
      value: reportedValue.value,
    });
    if (!reportedValueSha256) return jsonError('The persisted Schedule C value is malformed and cannot be independently reviewed.', 409);

    let observedValue: string | number | boolean | null = null;
    if (!payload.unableToReconcile) {
      if (fieldDefinition.kind === 'cents') {
        const amountInput = payload.observedAmountDollars
          ?? (typeof payload.observedValue === 'string' ? payload.observedValue : '');
        const observedCents = amountCents(amountInput);
        if (observedCents === null) {
          return jsonError('Enter a non-negative Schedule C amount with no more than two decimal places.', 400);
        }
        observedValue = observedCents;
      } else if (payload.observedValue === '__null__') {
        if (!('nullable' in fieldDefinition) || fieldDefinition.nullable !== true) {
          return jsonError('This Schedule C field cannot be recorded as not provided.', 400);
        }
        observedValue = null;
      } else if (fieldDefinition.kind === 'boolean') {
        observedValue = typeof payload.observedValue === 'boolean'
          ? payload.observedValue
          : payload.observedValue === 'true'
            ? true
            : payload.observedValue === 'false'
              ? false
              : null;
        if (observedValue === null) return jsonError('Choose yes, no, or not provided for this source field.', 400);
      } else {
        observedValue = typeof payload.observedValue === 'string' ? payload.observedValue : null;
        if (observedValue === null) return jsonError('Enter the source value or mark it as not provided.', 400);
      }
    }
    const observedValueSha256 = payload.unableToReconcile ? null : phase3ReceiptFieldDigest({
      taxProfileId: owner.id,
      taxYear: payload.taxYear,
      receiptRecordId: loaded.receipt.id,
      sourceField: payload.sourceField,
      value: observedValue,
    });
    if (!payload.unableToReconcile && !observedValueSha256) {
      return jsonError('The observed Schedule C amount is invalid.', 400);
    }
    const reviewOutcome: Phase3ReceiptIndependentReviewOutcome = payload.unableToReconcile
      ? 'reviewer_unable_to_reconcile'
      : reportedValueSha256 === observedValueSha256
        ? 'reviewer_matches_source'
        : 'reviewer_conflicts_with_source';

    const { data: savedReview, error: insertError } = await admin
      .from('tax_phase3_receipts_independent_reviews')
      .insert({
        tax_profile_id: owner.id,
        tax_year: payload.taxYear,
        receipt_record_id: loaded.receipt.id,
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
      .select('id,review_sequence,receipt_record_id,source_artifact_id,source_field,review_outcome,source_page,created_at')
      .single();
    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The receipt record, owner, tax year, source document, or observation does not satisfy the independent-review contract.', 409);
    }
    if (insertError) throw insertError;
    return NextResponse.json({
      saved: true,
      review: {
        id: savedReview.id,
        receiptRecordId: savedReview.receipt_record_id,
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
