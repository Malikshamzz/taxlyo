import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS,
  phase2Schedule1AMagiReportedValueDigest,
  type Phase2Schedule1AMagiIndependentReviewField,
  type Phase2Schedule1AMagiIndependentReviewOutcome,
} from '@/engines/tax/accuracy/phase2-schedule1a-magi-independent-review-contract';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ReadClient = SupabaseClient<Database>;
type AdminRole = 'tax-reviewer';
type ArtifactRow = Database['public']['Tables']['tax_return_source_artifacts']['Row'];
type DocumentRow = Database['public']['Tables']['documents']['Row'];
type ReviewRow = Database['public']['Tables']['tax_phase2_schedule1a_magi_independent_reviews']['Row'];

interface FactsRow {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly puerto_rico_excluded_income_cents: number | string | null;
  readonly form2555_line45_cents: number | string | null;
  readonly form2555_line50_cents: number | string | null;
  readonly form4563_line15_cents: number | string | null;
}

interface OwnerProfile {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

const sourceFieldNames = PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS.map(({ field }) => field) as [
  Phase2Schedule1AMagiIndependentReviewField,
  ...Phase2Schedule1AMagiIndependentReviewField[],
];
const sourceFieldSchema = z.enum(sourceFieldNames);
const supportedYearSchema = z.coerce.number().int().refine((value) => value === 2025 || value === 2026, {
  message: 'Schedule 1-A MAGI source comparisons are supported for tax years 2025 and draft-only 2026.',
});
const getSchema = z.object({
  taxYear: supportedYearSchema,
  afterId: z.uuid().optional(),
  magiFactsRecordId: z.uuid().optional(),
  sourceArtifactId: z.uuid().optional(),
}).strict().superRefine((query, context) => {
  const selectingSource = query.magiFactsRecordId !== undefined || query.sourceArtifactId !== undefined;
  if (selectingSource && (!query.magiFactsRecordId || !query.sourceArtifactId || query.afterId)) {
    context.addIssue({ code: 'custom', message: 'Select a Schedule 1-A MAGI facts row and its linked source, or request the review queue.' });
  }
});

const postSchema = z.object({
  taxYear: z.number().int().refine((value) => value === 2025 || value === 2026),
  magiFactsRecordId: z.uuid(),
  sourceArtifactId: z.uuid(),
  sourceField: sourceFieldSchema,
  observedAmountDollars: z.string().max(32).nullable(),
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300),
}).strict().superRefine((payload, context) => {
  if (payload.unableToReconcile && payload.observedAmountDollars !== null) {
    context.addIssue({ code: 'custom', path: ['observedAmountDollars'], message: 'Do not submit an amount when the source could not be reconciled.' });
  }
  if (!payload.unableToReconcile && payload.observedAmountDollars === null) {
    context.addIssue({ code: 'custom', path: ['observedAmountDollars'], message: 'Enter the whole-dollar amount read from the linked source.' });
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
    if (role !== 'tax-reviewer') return jsonError('Your role is not authorized for independent Schedule 1-A MAGI review.', 403);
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

function sourceRecordTable(taxYear: number): 'tax_phase2_schedule1a_magi_facts' | 'tax_phase2_schedule1a_2026_magi_facts' {
  return taxYear === 2025 ? 'tax_phase2_schedule1a_magi_facts' : 'tax_phase2_schedule1a_2026_magi_facts';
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

async function loadFactsRow(admin: ReadClient, factsRecordId: string, taxYear: number): Promise<FactsRow | null> {
  if (taxYear === 2025) {
    const { data, error } = await admin.from('tax_phase2_schedule1a_magi_facts')
      .select('id,tax_profile_id,tax_year,puerto_rico_excluded_income_cents,form2555_line45_cents,form2555_line50_cents,form4563_line15_cents')
      .eq('id', factsRecordId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }
  const { data, error } = await admin.from('tax_phase2_schedule1a_2026_magi_facts')
    .select('id,tax_profile_id,tax_year,puerto_rico_excluded_income_cents,form2555_line45_cents,form2555_line50_cents,form4563_line15_cents')
    .eq('id', factsRecordId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function loadFactsRows(admin: ReadClient, factsRecordIds: readonly string[], taxYear: number): Promise<FactsRow[]> {
  if (factsRecordIds.length === 0) return [];
  if (taxYear === 2025) {
    const { data, error } = await admin.from('tax_phase2_schedule1a_magi_facts')
      .select('id,tax_profile_id,tax_year,puerto_rico_excluded_income_cents,form2555_line45_cents,form2555_line50_cents,form4563_line15_cents')
      .in('id', [...factsRecordIds]);
    if (error) throw error;
    return data ?? [];
  }
  const { data, error } = await admin.from('tax_phase2_schedule1a_2026_magi_facts')
    .select('id,tax_profile_id,tax_year,puerto_rico_excluded_income_cents,form2555_line45_cents,form2555_line50_cents,form4563_line15_cents')
    .in('id', [...factsRecordIds]);
  if (error) throw error;
  return data ?? [];
}

function parseWholeDollarCents(value: unknown): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed % 100 === 0 ? parsed : null;
}

function amountCents(valueDollars: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(valueDollars.trim());
  if (!match) return null;
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) && cents % 100n === 0n ? Number(cents) : null;
}

function formatCents(value: unknown): { readonly status: 'reported' | 'unresolved' | 'malformed'; readonly amountDollars: string | null } {
  if (value === null) return { status: 'unresolved', amountDollars: null };
  const cents = parseWholeDollarCents(value);
  if (cents === null) return { status: 'malformed', amountDollars: null };
  return { status: 'reported', amountDollars: `${Math.floor(cents / 100)}.00` };
}

function reportedDigest(record: FactsRow, taxYear: number, sourceField: Phase2Schedule1AMagiIndependentReviewField): string | null {
  const value = parseWholeDollarCents(record[sourceField]);
  if (value === null) return null;
  return phase2Schedule1AMagiReportedValueDigest({
    taxProfileId: record.tax_profile_id,
    taxYear,
    sourceRecordId: record.id,
    sourceField,
    valueCents: value,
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
  input: { readonly record: FactsRow; readonly sourceArtifactId: string; readonly owner: OwnerProfile },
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
    || artifact.source_record_table !== sourceRecordTable(input.record.tax_year)
    || artifact.source_record_id !== input.record.id
    || artifact.source_kind !== 'schedule1a_magi'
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

function mapFactsRecord(record: FactsRow) {
  return {
    id: record.id,
    fields: PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS.map((field) => ({
      field: field.field,
      label: field.label,
      ...formatCents(record[field.field]),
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
    if (!requireServiceKey()) return jsonError('Server-side Schedule 1-A MAGI review is unavailable.', 503);
    const admin = createAdminClient();

    if (payload.magiFactsRecordId && payload.sourceArtifactId) {
      const record = await loadFactsRow(admin, payload.magiFactsRecordId, payload.taxYear);
      if (!record) return jsonError('The selected Schedule 1-A MAGI facts row is unavailable.', 404);
      const owner = await loadProfile(admin, record.tax_profile_id, payload.taxYear);
      if (!owner || owner.user_id === actor.actorId) return jsonError('A reviewer cannot open their own taxpayer source.', 403);
      const linked = await resolveLinkedDocument(admin, { record, sourceArtifactId: payload.sourceArtifactId, owner });
      if (!linked) return jsonError('The selected source document is not linked to this Schedule 1-A MAGI facts row.', 404);
      if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
        return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
      }
      const { data: signed, error: signingError } = await admin.storage
        .from('documents')
        .createSignedUrl(linked.document.storage_path, 300);
      if (signingError || !signed?.signedUrl) return jsonError('The private Schedule 1-A MAGI source document could not be opened.', 502);
      return NextResponse.json({
        magiFactsRecordId: record.id,
        sourceArtifactId: linked.artifact.id,
        signedUrl: signed.signedUrl,
        expiresInSeconds: 300,
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const expectedTable = sourceRecordTable(payload.taxYear);
    const pageSize = 50;
    let artifactQuery = admin.from('tax_return_source_artifacts')
      .select('*')
      .eq('tax_year', payload.taxYear)
      .eq('source_record_table', expectedTable)
      .eq('source_kind', 'schedule1a_magi')
      .eq('evidence_status', 'uploaded_needs_review')
      .order('id', { ascending: true })
      .limit(pageSize + 1);
    if (payload.afterId) artifactQuery = artifactQuery.gt('id', payload.afterId);
    const { data: artifactPage, error: artifactsError } = await artifactQuery;
    if (artifactsError) throw artifactsError;
    const artifacts = (artifactPage ?? []).slice(0, pageSize);
    const nextCursor = artifactPage && artifactPage.length > pageSize ? artifacts.at(-1)?.id ?? null : null;
    const profileIds = [...new Set(artifacts.map((artifact) => artifact.tax_profile_id))];
    const factsRecordIds = [...new Set(artifacts.map((artifact) => artifact.source_record_id))];
    const documentIds = [...new Set(artifacts.map((artifact) => artifact.document_id))];
    const [profilesResult, factsRows, documentsResult] = await Promise.all([
      profileIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : admin.from('tax_profiles').select('id,user_id,tax_year').in('id', profileIds),
      loadFactsRows(admin, factsRecordIds, payload.taxYear),
      documentIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : admin.from('documents').select('*').in('id', documentIds),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (documentsResult.error) throw documentsResult.error;
    const profilesById = new Map(profilesResult.data.map((profile) => [profile.id, profile]));
    const factsById = new Map(factsRows.map((record) => [record.id, record]));
    const documentsById = new Map((documentsResult.data ?? []).map((document) => [document.id, document]));
    const validArtifacts = artifacts.filter((artifact) => {
      const owner = profilesById.get(artifact.tax_profile_id);
      const record = factsById.get(artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      return artifact.tax_year === payload.taxYear
        && artifact.source_record_table === expectedTable
        && artifact.source_kind === 'schedule1a_magi'
        && artifact.evidence_status === 'uploaded_needs_review'
        && owner?.tax_year === payload.taxYear
        && owner.user_id !== actor.actorId
        && record?.tax_profile_id === owner.id
        && record.tax_year === payload.taxYear
        && document?.user_id === owner.user_id
        && document.checksum_sha256 === artifact.sha256_at_link
        && Boolean(document.storage_path)
        && document.file_size <= 50 * 1024 * 1024
        && artifact.created_by === owner.user_id;
    });
    const validFactsIds = [...new Set(validArtifacts.map((artifact) => artifact.source_record_id))];
    const reviewResult = validFactsIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_phase2_schedule1a_magi_independent_reviews')
        .select('*')
        .eq('tax_year', payload.taxYear)
        .eq('source_record_table', expectedTable)
        .in('source_record_id', validFactsIds)
        .order('review_sequence', { ascending: false });
    if (reviewResult.error) throw reviewResult.error;

    const reviewsByKey = new Map<string, ReviewRow[]>();
    for (const review of reviewResult.data ?? []) {
      const key = `${review.source_record_id}:${review.source_artifact_id}:${review.source_field}`;
      const rows = reviewsByKey.get(key) ?? [];
      rows.push(review);
      reviewsByKey.set(key, rows);
    }
    const queue = validArtifacts.flatMap((artifact) => {
      const record = factsById.get(artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      if (!record || !document || artifact.id.length === 0) return [];
      const reviews = PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS.flatMap((field) => {
        const rows = reviewsByKey.get(`${record.id}:${artifact.id}:${field.field}`) ?? [];
        return rows.map((review, index) => ({
          id: review.id,
          sourceArtifactId: review.source_artifact_id,
          sourceField: review.source_field,
          outcome: review.review_outcome,
          sourcePage: review.source_page,
          createdAt: review.created_at,
          reviewStatus: reviewStatus(review, index === 0, reportedDigest(record, payload.taxYear, field.field), artifact.sha256_at_link),
        }));
      });
      return [{
        taxYear: payload.taxYear,
        factsRecord: mapFactsRecord(record),
        sourceArtifact: {
          id: artifact.id,
          factsRecordId: record.id,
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
      reviewMeaning: 'Independent transcription comparison to the linked MAGI source only. A match does not establish eligibility, tax treatment, or calculation permission.',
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
    if (!requireServiceKey()) return jsonError('Server-side Schedule 1-A MAGI review is unavailable.', 503);
    const admin = createAdminClient();
    const record = await loadFactsRow(admin, payload.magiFactsRecordId, payload.taxYear);
    if (!record) return jsonError('The selected Schedule 1-A MAGI facts row is unavailable.', 404);
    const owner = await loadProfile(admin, record.tax_profile_id, payload.taxYear);
    if (!owner) return jsonError('The selected Schedule 1-A MAGI profile does not match the review year.', 404);
    if (owner.user_id === actor.actorId) return jsonError('An independent reviewer cannot review their own Schedule 1-A MAGI facts.', 403);
    const linked = await resolveLinkedDocument(admin, { record, sourceArtifactId: payload.sourceArtifactId, owner });
    if (!linked) return jsonError('The selected source document is not valid for this MAGI facts row and owner.', 404);
    if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
      return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
    }

    const field = PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS.find((candidate) => candidate.field === payload.sourceField);
    if (!field) return jsonError('This field is not available for Schedule 1-A MAGI source review.', 400);
    const reportedCents = parseWholeDollarCents(record[payload.sourceField]);
    if (reportedCents === null) {
      return jsonError('The saved MAGI value is unresolved or malformed and cannot be independently compared.', 409);
    }
    const reportedValueSha256 = phase2Schedule1AMagiReportedValueDigest({
      taxProfileId: owner.id,
      taxYear: payload.taxYear,
      sourceRecordId: record.id,
      sourceField: payload.sourceField,
      valueCents: reportedCents,
    });
    if (!reportedValueSha256) return jsonError('The saved MAGI value could not be safely fingerprinted.', 409);

    const observedCents = payload.unableToReconcile ? null : amountCents(payload.observedAmountDollars ?? '');
    if (!payload.unableToReconcile && observedCents === null) {
      return jsonError('Enter a non-negative whole-dollar amount exactly as shown in the source. Blank or unresolved source fields cannot be assumed to be zero.', 400);
    }
    const observedValueSha256 = payload.unableToReconcile
      ? null
      : phase2Schedule1AMagiReportedValueDigest({
        taxProfileId: owner.id,
        taxYear: payload.taxYear,
        sourceRecordId: record.id,
        sourceField: payload.sourceField,
        valueCents: observedCents,
      });
    if (!payload.unableToReconcile && !observedValueSha256) {
      return jsonError('The observed MAGI source amount is invalid.', 400);
    }
    const reviewOutcome: Phase2Schedule1AMagiIndependentReviewOutcome = payload.unableToReconcile
      ? 'reviewer_unable_to_reconcile'
      : reportedValueSha256 === observedValueSha256
        ? 'reviewer_matches_source'
        : 'reviewer_conflicts_with_source';
    const { data: savedReview, error: insertError } = await admin
      .from('tax_phase2_schedule1a_magi_independent_reviews')
      .insert({
        tax_profile_id: owner.id,
        tax_year: payload.taxYear,
        source_record_table: sourceRecordTable(payload.taxYear),
        source_record_id: record.id,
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
      .select('id,review_sequence,source_record_id,source_artifact_id,source_field,review_outcome,source_page,created_at')
      .single();
    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The MAGI facts row, owner, tax year, source document, or comparison does not satisfy the independent-review contract.', 409);
    }
    if (insertError) throw insertError;
    return NextResponse.json({
      saved: true,
      review: {
        id: savedReview.id,
        magiFactsRecordId: savedReview.source_record_id,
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
