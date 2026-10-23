import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withApiSecurity } from '@/lib/api-security';
import { loadFullProfile } from '@/services/profile/profile.service';
import { createAdminClient } from '@/services/supabase/admin';
import type { Database } from '@/types/database';
import {
  createPhase3FactValueDigest,
  isPhase3ReviewableField,
  PHASE3_REVIEWABLE_FIELDS,
  type Phase3ReviewableTable,
} from '@/services/tax-engine/phase3-source-review-contract';
import { loadPersistedPhase345FactSnapshot } from '@/services/tax-engine/persisted-phase345-review-service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const phase3TableSchema = z.enum([
  'tax_businesses',
  'tax_1099_forms',
  'tax_business_receipts',
  'tax_business_expenses',
  'tax_business_vehicles',
  'tax_business_home_offices',
  'tax_business_assets',
]);
const reviewOutcomeSchema = z.enum([
  'taxpayer_matches_source',
  'taxpayer_conflicts_with_source',
  'taxpayer_unable_to_reconcile',
]);
const yearQuerySchema = z.object({
  taxYear: z.coerce.number().int().min(2024).max(2026),
  sourceRecordTable: phase3TableSchema,
  page: z.coerce.number().int().min(0).max(500).default(0),
});
const createReviewSchema = z.object({
  taxYear: z.number().int().min(2024).max(2026),
  sourceArtifactId: z.uuid(),
  sourceRecordTable: phase3TableSchema,
  sourceRecordId: z.uuid(),
  sourceField: z.string().trim().min(1).max(80),
  reviewOutcome: reviewOutcomeSchema,
}).strict();

interface ReadResponse {
  readonly data: Record<string, unknown> | null;
  readonly error: { readonly message: string; readonly code?: string } | null;
}

interface ReadQuery extends PromiseLike<ReadResponse> {
  eq(column: string, value: string | number): ReadQuery;
  maybeSingle(): PromiseLike<ReadResponse>;
}

interface ReadOnlyClient {
  from(table: string): { select(columns: string): ReadQuery };
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

function sourceFieldLabel(field: string): string {
  return field.replaceAll('_', ' ');
}

function sourceRecordLabel(
  table: Phase3ReviewableTable,
  row: Readonly<Record<string, unknown>>,
  businessNames: ReadonlyMap<string, string>,
): string {
  const businessName = typeof row.business_id === 'string'
    ? businessNames.get(row.business_id)
    : undefined;
  const ownLabel = table === 'tax_businesses'
    ? row.business_name
    : table === 'tax_1099_forms'
      ? [row.payer_name, row.form_type].filter((value): value is string => typeof value === 'string').join(' · ')
      : table === 'tax_business_expenses'
        ? row.description || row.category
        : table === 'tax_business_vehicles'
          ? row.vehicle_description
          : table === 'tax_business_assets'
            ? row.asset_description
            : table === 'tax_business_home_offices'
              ? 'Home office'
              : 'Receipts reconciliation';
  const label = typeof ownLabel === 'string' && ownLabel.trim().length > 0
    ? ownLabel.trim()
    : 'Phase 3 fact';
  return businessName && table !== 'tax_businesses'
    ? `${businessName} · ${label}`.slice(0, 320)
    : label.slice(0, 320);
}

async function readOne(
  supabase: SupabaseClient<Database>,
  table: string,
  columns: string,
  filters: readonly { readonly column: string; readonly value: string | number }[],
): Promise<ReadResponse> {
  const reader = supabase as unknown as ReadOnlyClient;
  let query = reader.from(table).select(columns);
  for (const filter of filters) query = query.eq(filter.column, filter.value);
  return Promise.resolve(query.maybeSingle());
}

/** Lists only the caller's field-level source-review claims and stale state. */
export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: yearQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const snapshot = await loadPersistedPhase345FactSnapshot(supabase, profile.taxProfileId, payload.taxYear);
    const table = payload.sourceRecordTable;
    const businessNames = new Map(snapshot.recordsByTable.tax_businesses.flatMap((business) =>
      typeof business.id === 'string' && typeof business.business_name === 'string'
        ? [[business.id, business.business_name] as const]
        : [],
    ));
    const candidateRows = table
      ? snapshot.recordsByTable[table].flatMap((row) => {
        if (typeof row.id !== 'string') return [];
        const fields = PHASE3_REVIEWABLE_FIELDS[table].flatMap((field) => {
          const value = row[field];
          return createPhase3FactValueDigest({ table, recordId: row.id as string, field, value }) === null
            ? []
            : [{ field, label: sourceFieldLabel(field), value }];
        });
        return fields.length > 0 ? [{
          table,
          recordId: row.id,
          label: sourceRecordLabel(table, row, businessNames),
          fields,
        }] : [];
      })
      : [];
    const pageSize = 100;
    const start = payload.page * pageSize;
    const candidatePage = candidateRows.slice(start, start + pageSize);
    const candidateIds = new Set(candidatePage.map((candidate) => candidate.recordId));
    return NextResponse.json({
      reviews: snapshot.phase3SourceReviews.map((review) => ({
        id: review.id,
        sourceRecordTable: review.sourceRecordTable,
        sourceRecordId: review.sourceRecordId,
        sourceArtifactId: review.sourceArtifactId,
        sourceField: review.sourceField,
        outcome: review.outcome,
        createdAt: review.createdAt,
        reviewStatus: review.reviewStatus,
        isCurrent: review.isCurrent,
      })).filter((review) => (!table || review.sourceRecordTable === table)
        && (!table || candidateIds.has(review.sourceRecordId))),
      candidateRecords: candidatePage,
      page: payload.page,
      nextPage: start + pageSize < candidateRows.length ? payload.page + 1 : null,
      dataQualityBlockers: snapshot.review.dataQualityBlockers,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);

/**
 * Appends an owner-authored field/source comparison. It stores a value digest,
 * not the value; a later fact edit makes the review stale. The outcome remains
 * a taxpayer claim and can never authorize calculation.
 */
export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: createReviewSchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const table = payload.sourceRecordTable as Phase3ReviewableTable;
    if (!isPhase3ReviewableField(table, payload.sourceField)) {
      return jsonError('The selected Phase 3 field is not reviewable under this contract.', 400);
    }

    const artifactResponse = await readOne(
      supabase,
      'tax_return_source_artifacts',
      'id,tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,evidence_status',
      [
        { column: 'id', value: payload.sourceArtifactId },
        { column: 'tax_profile_id', value: profile.taxProfileId },
        { column: 'tax_year', value: payload.taxYear },
      ],
    );
    if (artifactResponse.error) throw artifactResponse.error;
    const artifact = artifactResponse.data;
    if (!artifact
      || artifact.source_record_table !== table
      || artifact.source_record_id !== payload.sourceRecordId
      || artifact.evidence_status !== 'uploaded_needs_review'
      || typeof artifact.document_id !== 'string'
      || typeof artifact.sha256_at_link !== 'string') {
      return jsonError('The selected source artifact is unavailable for this fact, owner, or tax year.', 404);
    }
    const expectedSourceKind = table === 'tax_1099_forms'
      ? artifact.source_kind === '1099' || artifact.source_kind === 'schedule_c'
      : artifact.source_kind === 'schedule_c';
    if (!expectedSourceKind) return jsonError('The selected source artifact kind does not match this Phase 3 fact.', 400);

    const documentResponse = await readOne(
      supabase,
      'documents',
      'id,user_id,storage_path,checksum_sha256',
      [
        { column: 'id', value: artifact.document_id },
        { column: 'user_id', value: req.user.id },
      ],
    );
    if (documentResponse.error) throw documentResponse.error;
    if (!documentResponse.data
      || documentResponse.data.user_id !== req.user.id
      || documentResponse.data.checksum_sha256 !== artifact.sha256_at_link) {
      return jsonError('The selected source artifact no longer matches this owner’s immutable document digest.', 409);
    }

    const storagePath = documentResponse.data.storage_path;
    if (typeof storagePath !== 'string' || storagePath.length === 0) {
      return jsonError('The selected source document has no verifiable storage object.', 409);
    }
    const { data: storedFile, error: storageError } = await supabase.storage
      .from('documents')
      .download(storagePath);
    if (storageError || !storedFile) {
      return jsonError('The selected source document bytes could not be verified.', 502);
    }
    const storedBytesSha256 = createHash('sha256')
      .update(Buffer.from(await storedFile.arrayBuffer()))
      .digest('hex');
    if (storedBytesSha256 !== artifact.sha256_at_link) {
      return jsonError('The selected source document bytes no longer match the linked immutable digest.', 409);
    }

    const factColumns = table === 'tax_businesses'
      ? ['id', 'tax_profile_id', 'tax_year', payload.sourceField]
      : ['id', 'tax_profile_id', 'business_id', payload.sourceField];
    const columns = [...new Set(factColumns)].join(',');
    const factResponse = await readOne(
      supabase,
      table,
      columns,
      [
        { column: 'id', value: payload.sourceRecordId },
        { column: 'tax_profile_id', value: profile.taxProfileId },
      ],
    );
    if (factResponse.error) throw factResponse.error;
    const factRow = factResponse.data;
    if (!factRow || !(payload.sourceField in factRow)) {
      return jsonError('The selected persisted fact field is unavailable for this owner.', 404);
    }

    let factTaxYear: number | null = typeof factRow.tax_year === 'number' ? factRow.tax_year : null;
    if (table !== 'tax_businesses') {
      if (typeof factRow.business_id !== 'string') {
        return jsonError('The selected fact has no business relationship for tax-year validation.', 409);
      }
      const businessResponse = await readOne(
        supabase,
        'tax_businesses',
        'id,tax_profile_id,tax_year',
        [
          { column: 'id', value: factRow.business_id },
          { column: 'tax_profile_id', value: profile.taxProfileId },
        ],
      );
      if (businessResponse.error) throw businessResponse.error;
      const business = businessResponse.data;
      factTaxYear = business && typeof business.tax_year === 'number' ? business.tax_year : null;
    }
    if (factTaxYear !== payload.taxYear) {
      return jsonError('The selected persisted fact does not belong to the requested tax year.', 409);
    }

    const factValueSha256 = createPhase3FactValueDigest({
      table,
      recordId: payload.sourceRecordId,
      field: payload.sourceField,
      value: factRow[payload.sourceField],
    });
    if (factValueSha256 === null) {
      return jsonError('The selected persisted value is malformed and cannot be source-reviewed.', 409);
    }

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return jsonError('Server-side source-review persistence is unavailable.', 503);
    }
    const admin = createAdminClient();
    const { data: review, error: insertError } = await admin
      .from('tax_phase3_fact_source_reviews')
      .insert({
        tax_profile_id: profile.taxProfileId,
        tax_year: payload.taxYear,
        source_record_table: table,
        source_record_id: payload.sourceRecordId,
        source_artifact_id: payload.sourceArtifactId,
        source_field: payload.sourceField,
        fact_value_sha256: factValueSha256,
        review_outcome: payload.reviewOutcome,
        reviewed_by: req.user.id,
      })
      .select('id,review_sequence,tax_profile_id,tax_year,source_record_table,source_record_id,source_artifact_id,source_field,fact_value_sha256,review_outcome,reviewed_by,created_at')
      .single();

    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The selected source artifact and fact do not satisfy the owner/year/source review contract.', 409);
    }
    if (insertError) throw insertError;

    return NextResponse.json({
      saved: true,
      review: {
        id: review.id,
        sourceRecordTable: review.source_record_table,
        sourceRecordId: review.source_record_id,
        sourceArtifactId: review.source_artifact_id,
        sourceField: review.source_field,
        outcome: review.review_outcome,
        createdAt: review.created_at,
        reviewStatus: 'current',
        isCurrent: true,
      },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, {
      status: 201,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);
