import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getPhase45ReviewField,
  getPhase45ReviewFields,
  PHASE45_INDEPENDENT_REVIEW_TABLES,
  phase45ReportedValueDigest,
  phase45SourceKind,
  type Phase45IndependentReviewOutcome,
  type Phase45SourceTable,
} from '@/engines/tax/accuracy/phase45-independent-review-contract';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import { readPersistedRowsForValueChunks } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ReadClient = SupabaseClient<Database>;
type Row = Record<string, unknown>;
type AdminRole = 'tax-reviewer';
type ArtifactRow = Database['public']['Tables']['tax_return_source_artifacts']['Row'];
type DocumentRow = Database['public']['Tables']['documents']['Row'];
type ReviewRow = Database['public']['Tables']['tax_phase45_independent_reviews']['Row'];

interface OwnerProfile {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

const tableNames = PHASE45_INDEPENDENT_REVIEW_TABLES as [Phase45SourceTable, ...Phase45SourceTable[]];
const sourceRecordTableSchema = z.enum(tableNames);
const fieldNames = [...new Set(PHASE45_INDEPENDENT_REVIEW_TABLES.flatMap((table) =>
  getPhase45ReviewFields(table).map((field) => field.field)))];
const sourceFieldSchema = z.enum(fieldNames as [string, ...string[]]);

const getSchema = z.object({
  taxYear: z.coerce.number().int().min(2024).max(2026),
  afterId: z.uuid().optional(),
  sourceRecordTable: sourceRecordTableSchema.optional(),
  sourceRecordId: z.uuid().optional(),
  sourceArtifactId: z.uuid().optional(),
}).strict().superRefine((query, context) => {
  const selectingDocument = query.sourceRecordTable !== undefined
    || query.sourceRecordId !== undefined || query.sourceArtifactId !== undefined;
  if (selectingDocument && (!query.sourceRecordTable || !query.sourceRecordId
    || !query.sourceArtifactId || query.afterId)) {
    context.addIssue({ code: 'custom', message: 'Select a Phase 3/4/5 source row and its linked artifact, or request the review queue.' });
  }
});

const postSchema = z.object({
  taxYear: z.number().int().min(2024).max(2026),
  sourceRecordTable: sourceRecordTableSchema,
  sourceRecordId: z.uuid(),
  sourceArtifactId: z.uuid(),
  sourceField: sourceFieldSchema,
  observedValue: z.union([z.string().max(500), z.boolean()]).nullable().optional(),
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300).nullable(),
}).strict().superRefine((payload, context) => {
  if (payload.unableToReconcile && payload.observedValue !== undefined && payload.observedValue !== null) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Do not submit a value when the source could not be reconciled.' });
  }
  if (!payload.unableToReconcile && payload.observedValue === undefined) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Enter the value read from the linked source.' });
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
    if (role !== 'tax-reviewer') return jsonError('Your role is not authorized for independent Phase 3/4/5 review.', 403);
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

async function loadFactRow(admin: ReadClient, table: Phase45SourceTable, recordId: string): Promise<Row | null> {
  const rows = await readPersistedRowsForValueChunks(admin, table, '*', [], 'id', [recordId]);
  return rows.length === 1 ? rows[0] ?? null : null;
}

async function factBusinessIsValid(admin: ReadClient, table: Phase45SourceTable, record: Row, taxYear: number): Promise<boolean> {
  if (table !== 'tax_self_employed_insurance' && table !== 'tax_self_employed_retirement') return true;
  const businessId = record.business_id;
  if (businessId === null || businessId === undefined) return true;
  if (typeof businessId !== 'string') return false;
  const { data, error } = await admin
    .from('tax_businesses')
    .select('id,tax_profile_id,tax_year')
    .eq('id', businessId)
    .maybeSingle();
  if (error) throw error;
  return data !== null
    && data.tax_profile_id === record.tax_profile_id
    && data.tax_year === taxYear;
}

async function resolveLinkedDocument(
  admin: ReadClient,
  input: {
    readonly profile: OwnerProfile;
    readonly table: Phase45SourceTable;
    readonly recordId: string;
    readonly artifactId: string;
  },
): Promise<{ readonly artifact: ArtifactRow; readonly document: DocumentRow } | null> {
  const { data: artifact, error: artifactError } = await admin
    .from('tax_return_source_artifacts')
    .select('*')
    .eq('id', input.artifactId)
    .eq('tax_profile_id', input.profile.id)
    .eq('tax_year', input.profile.tax_year)
    .maybeSingle();
  if (artifactError) throw artifactError;
  if (!artifact
    || artifact.source_record_table !== input.table
    || artifact.source_record_id !== input.recordId
    || artifact.source_kind !== phase45SourceKind(input.table)
    || artifact.evidence_status !== 'uploaded_needs_review'
    || artifact.created_by !== input.profile.user_id) return null;

  const { data: document, error: documentError } = await admin
    .from('documents')
    .select('*')
    .eq('id', artifact.document_id)
    .eq('user_id', input.profile.user_id)
    .maybeSingle();
  if (documentError) throw documentError;
  if (!document
    || document.user_id !== input.profile.user_id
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

function currentDigest(input: {
  readonly profile: OwnerProfile;
  readonly table: Phase45SourceTable;
  readonly record: Row;
  readonly field: string;
}): string | null {
  return phase45ReportedValueDigest({
    taxProfileId: input.profile.id,
    taxYear: input.profile.tax_year,
    sourceRecordTable: input.table,
    sourceRecordId: String(input.record.id ?? ''),
    sourceField: input.field,
    value: input.record[input.field],
  });
}

function parseObservedValue(table: Phase45SourceTable, fieldName: string, raw: string | boolean | null): unknown {
  const field = getPhase45ReviewField(table, fieldName);
  if (!field) return undefined;
  if (raw === null) return field.nullable === true ? null : undefined;
  if (field.kind === 'boolean') return typeof raw === 'boolean' ? raw : undefined;
  if (typeof raw !== 'string') return undefined;

  if (field.kind === 'cents') {
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw.trim());
    if (!match) return undefined;
    try {
      const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
      return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : undefined;
    } catch {
      return undefined;
    }
  }
  if (field.kind === 'integer') {
    if (!/^\d+$/.test(raw.trim())) return undefined;
    const value = Number(raw.trim());
    return Number.isSafeInteger(value) && (field.unit !== 'months' || value <= 12) ? value : undefined;
  }
  if (field.kind === 'choice') return field.options?.some((option) => option === raw) ? raw : undefined;
  if (field.kind === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : undefined;
  return raw.length <= 500 ? raw : undefined;
}

function formatStoredValue(table: Phase45SourceTable, fieldName: string, value: unknown): unknown {
  const field = getPhase45ReviewField(table, fieldName);
  if (!field || value === null || value === undefined) return null;
  if (field.kind === 'cents') {
    const cents = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : Number.NaN;
    if (!Number.isSafeInteger(cents) || cents < 0) return null;
    return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
  }
  if (field.kind === 'integer') {
    const parsed = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : Number.NaN;
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  const digest = phase45ReportedValueDigest({
    taxProfileId: 'queue-value-validation',
    taxYear: 2025,
    sourceRecordTable: table,
    sourceRecordId: 'queue-value-validation',
    sourceField: fieldName,
    value,
  });
  return digest === null ? null : value;
}

function mapFact(table: Phase45SourceTable, record: Row, taxYear: number) {
  return {
    table,
    id: String(record.id),
    fields: getPhase45ReviewFields(table).map((field) => ({
      field: field.field,
      label: field.label,
      kind: field.kind,
      value: formatStoredValue(table, field.field, record[field.field]),
      nullable: field.nullable === true,
      ...(field.unit ? { unit: field.unit } : {}),
      ...(field.options ? { options: field.options } : {}),
    })),
    taxYear,
  };
}

function reviewStatus(row: ReviewRow, latest: boolean, digest: string | null, artifactDigest: string): 'current' | 'stale' | 'superseded' {
  if (!latest) return 'superseded';
  return digest === row.reported_value_sha256 && artifactDigest === row.source_document_sha256 ? 'current' : 'stale';
}

function compareReviewSequenceDescending(left: ReviewRow, right: ReviewRow): number {
  try {
    const leftSequence = BigInt(String(left.review_sequence));
    const rightSequence = BigInt(String(right.review_sequence));
    return leftSequence > rightSequence ? -1 : leftSequence < rightSequence ? 1 : 0;
  } catch {
    return 0;
  }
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
    if (!requireServiceKey()) return jsonError('Server-side Phase 3/4/5 review is unavailable.', 503);
    const admin = createAdminClient();

    if (payload.sourceRecordTable && payload.sourceRecordId && payload.sourceArtifactId) {
      const table = payload.sourceRecordTable;
      const record = await loadFactRow(admin, table, payload.sourceRecordId);
      if (!record || record.tax_year !== payload.taxYear) return jsonError('The selected Phase 3/4/5 fact is unavailable for this tax year.', 404);
      const owner = await loadProfile(admin, String(record.tax_profile_id), payload.taxYear);
      if (!owner || owner.user_id === actor.actorId) return jsonError('A reviewer cannot open their own taxpayer source.', 403);
      if (!await factBusinessIsValid(admin, table, record, payload.taxYear)) {
        return jsonError('The business-linked adjustment does not match this owner and tax year.', 409);
      }
      const linked = await resolveLinkedDocument(admin, {
        profile: owner,
        table,
        recordId: payload.sourceRecordId,
        artifactId: payload.sourceArtifactId,
      });
      if (!linked) return jsonError('The selected document is not linked to this exact Phase 3/4/5 fact.', 404);
      if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
        return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
      }
      const { data: signed, error: signingError } = await admin.storage
        .from('documents')
        .createSignedUrl(linked.document.storage_path, 300);
      if (signingError || !signed?.signedUrl) return jsonError('The private Phase 3/4/5 source document could not be opened.', 502);
      return NextResponse.json({
        sourceRecordTable: table,
        sourceRecordId: payload.sourceRecordId,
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
      .in('source_record_table', PHASE45_INDEPENDENT_REVIEW_TABLES)
      .eq('evidence_status', 'uploaded_needs_review')
      .order('id', { ascending: true })
      .limit(pageSize + 1);
    if (payload.afterId) artifactQuery = artifactQuery.gt('id', payload.afterId);
    const { data: artifactPage, error: artifactError } = await artifactQuery;
    if (artifactError) throw artifactError;
    const artifacts = (artifactPage ?? []).slice(0, pageSize);
    const nextCursor = artifactPage && artifactPage.length > pageSize ? artifacts.at(-1)?.id ?? null : null;

    const profileIds = [...new Set(artifacts.map((item) => item.tax_profile_id))];
    const documentIds = [...new Set(artifacts.map((item) => item.document_id))];
    const profileResult = profileIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_profiles').select('id,user_id,tax_year').in('id', profileIds);
    const documentResult = documentIds.length === 0
      ? { data: [], error: null }
      : await admin.from('documents').select('*').in('id', documentIds);
    if (profileResult.error) throw profileResult.error;
    if (documentResult.error) throw documentResult.error;

    const rowsByTable = new Map<Phase45SourceTable, Map<string, Row>>();
    const groups = new Map<Phase45SourceTable, Set<string>>();
    for (const artifact of artifacts) {
      const table = artifact.source_record_table;
      if (!PHASE45_INDEPENDENT_REVIEW_TABLES.includes(table as Phase45SourceTable)) continue;
      const recordIds = groups.get(table as Phase45SourceTable) ?? new Set<string>();
      recordIds.add(artifact.source_record_id);
      groups.set(table as Phase45SourceTable, recordIds);
    }
    await Promise.all([...groups].map(async ([table, ids]) => {
      const rows = await readPersistedRowsForValueChunks(admin, table, '*', [], 'id', [...ids]);
      rowsByTable.set(table, new Map(rows.flatMap((row) => typeof row.id === 'string' ? [[row.id, row] as const] : [])));
    }));

    const allBusinessIds = [...new Set([...rowsByTable.values()].flatMap((rows) =>
      [...rows.values()].flatMap((row) => typeof row.business_id === 'string' ? [row.business_id] : [])))];
    const businessResult = allBusinessIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_businesses').select('id,tax_profile_id,tax_year').in('id', allBusinessIds);
    if (businessResult.error) throw businessResult.error;

    const profilesById = new Map((profileResult.data ?? []).map((profile) => [profile.id, profile]));
    const documentsById = new Map((documentResult.data ?? []).map((document) => [document.id, document]));
    const businessesById = new Map((businessResult.data ?? []).map((business) => [business.id, business]));
    const validArtifacts = artifacts.filter((artifact) => {
      const table = artifact.source_record_table as Phase45SourceTable;
      const expectedKind = phase45SourceKind(table);
      const owner = profilesById.get(artifact.tax_profile_id);
      const document = documentsById.get(artifact.document_id);
      const record = rowsByTable.get(table)?.get(artifact.source_record_id);
      const businessId = record?.business_id;
      const businessIsValid = businessId === null || businessId === undefined
        || (typeof businessId === 'string'
          && businessesById.get(businessId)?.tax_profile_id === owner?.id
          && businessesById.get(businessId)?.tax_year === payload.taxYear);
      return expectedKind !== null
        && artifact.tax_year === payload.taxYear
        && artifact.source_kind === expectedKind
        && artifact.evidence_status === 'uploaded_needs_review'
        && owner?.tax_year === payload.taxYear
        && owner.user_id !== actor.actorId
        && record?.tax_profile_id === owner.id
        && record.tax_year === payload.taxYear
        && businessIsValid
        && document?.user_id === owner.user_id
        && document.checksum_sha256 === artifact.sha256_at_link
        && Boolean(document.storage_path)
        && document.file_size <= 50 * 1024 * 1024
        && artifact.created_by === owner.user_id;
    });
    const artifactIds = validArtifacts.map((artifact) => artifact.id);
    const reviewRows = artifactIds.length === 0
      ? []
      : await readPersistedRowsForValueChunks(
        admin,
        'tax_phase45_independent_reviews',
        '*',
        [
          { column: 'tax_profile_id', operator: 'in', value: profileIds },
          { column: 'tax_year', operator: 'eq', value: payload.taxYear },
        ],
        'source_artifact_id',
        artifactIds,
      );
    const reviewsByKey = new Map<string, ReviewRow[]>();
    for (const row of reviewRows) {
      const typed = row as unknown as ReviewRow;
      const reviewKey = `${typed.source_record_table}:${typed.source_record_id}:${typed.source_artifact_id}:${typed.source_field}`;
      const list = reviewsByKey.get(reviewKey) ?? [];
      list.push(typed);
      reviewsByKey.set(reviewKey, list);
    }

    const queue = validArtifacts.flatMap((artifact) => {
      const table = artifact.source_record_table as Phase45SourceTable;
      const record = rowsByTable.get(table)?.get(artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      const owner = profilesById.get(artifact.tax_profile_id);
      if (!record || !document || !owner) return [];
      const fields = getPhase45ReviewFields(table);
      const reviews = fields.flatMap((field) => {
        const key = `${table}:${artifact.source_record_id}:${artifact.id}:${field.field}`;
        const rows = [...(reviewsByKey.get(key) ?? [])].sort(compareReviewSequenceDescending);
        return rows.map((row, index) => ({
          id: row.id,
          sourceField: row.source_field,
          outcome: row.review_outcome,
          sourcePage: row.source_page,
          createdAt: row.created_at,
          reviewStatus: reviewStatus(
            row,
            index === 0,
            currentDigest({ profile: owner, table, record, field: field.field }),
            artifact.sha256_at_link,
          ),
        }));
      });
      return [{
        taxYear: payload.taxYear,
        record: mapFact(table, record, payload.taxYear),
        sourceArtifact: {
          id: artifact.id,
          sourceRecordTable: table,
          sourceRecordId: artifact.source_record_id,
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
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: postSchema,
    rateLimit: { max: 40, windowMs: 60_000 },
  },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!requireServiceKey()) return jsonError('Server-side Phase 3/4/5 review is unavailable.', 503);
    const table = payload.sourceRecordTable;
    const definition = getPhase45ReviewField(table, payload.sourceField);
    if (!definition) return jsonError('The selected field is not available for this Phase 3/4/5 source row.', 400);

    const admin = createAdminClient();
    const record = await loadFactRow(admin, table, payload.sourceRecordId);
    if (!record || Number(record.tax_year) !== payload.taxYear) return jsonError('The selected Phase 3/4/5 fact is unavailable for this tax year.', 404);
    const profile = await loadProfile(admin, String(record.tax_profile_id), payload.taxYear);
    if (!profile || profile.user_id === actor.actorId) return jsonError('A reviewer cannot review their own taxpayer source.', 403);
    if (!await factBusinessIsValid(admin, table, record, payload.taxYear)) {
      return jsonError('The business-linked adjustment does not match this owner and tax year.', 409);
    }
    const linked = await resolveLinkedDocument(admin, {
      profile,
      table,
      recordId: payload.sourceRecordId,
      artifactId: payload.sourceArtifactId,
    });
    if (!linked) return jsonError('The selected document is not linked to this exact Phase 3/4/5 fact.', 404);
    if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
      return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
    }

    const reportedValueDigest = currentDigest({
      profile,
      table,
      record,
      field: payload.sourceField,
    });
    if (!reportedValueDigest) return jsonError('The saved field value is malformed and cannot be independently compared.', 409);

    let outcome: Phase45IndependentReviewOutcome;
    let observedValueDigest: string | null = null;
    if (payload.unableToReconcile) {
      outcome = 'reviewer_unable_to_reconcile';
    } else {
      const observedValue = parseObservedValue(table, payload.sourceField, payload.observedValue ?? null);
      if (observedValue === undefined) return jsonError('The source observation does not match the selected field type or allowed value.', 400);
      if (observedValue === null && definition.nullable !== true) return jsonError('The selected field does not allow a missing source value.', 400);
      observedValueDigest = phase45ReportedValueDigest({
        taxProfileId: profile.id,
        taxYear: payload.taxYear,
        sourceRecordTable: table,
        sourceRecordId: payload.sourceRecordId,
        sourceField: payload.sourceField,
        value: observedValue,
      });
      if (!observedValueDigest) return jsonError('The source observation is invalid for the selected field.', 400);
      outcome = observedValueDigest === reportedValueDigest
        ? 'reviewer_matches_source'
        : 'reviewer_conflicts_with_source';
    }

    const { data: savedReview, error: insertError } = await admin
      .from('tax_phase45_independent_reviews')
      .insert({
        tax_profile_id: profile.id,
        tax_year: payload.taxYear,
        source_record_table: table,
        source_record_id: payload.sourceRecordId,
        source_artifact_id: linked.artifact.id,
        source_field: payload.sourceField,
        reported_value_sha256: reportedValueDigest,
        observed_value_sha256: observedValueDigest,
        source_document_sha256: linked.artifact.sha256_at_link,
        source_page: payload.sourcePage,
        review_outcome: outcome,
        reviewer_role: actor.role,
        reviewed_by: actor.actorId,
      })
      .select('id,review_sequence,source_record_table,source_record_id,source_artifact_id,source_field,review_outcome,source_page,created_at')
      .single();
    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The exact source, fact, reviewer, and tax-year constraints rejected this comparison.', 409);
    }
    if (insertError) throw insertError;

    return NextResponse.json({
      saved: true,
      review: {
        id: savedReview.id,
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
