import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withApiSecurity } from '@/lib/api-security';
import { loadFullProfile } from '@/services/profile/profile.service';
import { createAdminClient } from '@/services/supabase/admin';
import {
  phase6Form1095AReportedFactsSchema,
} from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';
import {
  isPhase6IndependentReviewSourceField,
  phase6ReportSourceFieldValue,
  type Phase6IndependentReviewSourceField,
} from '@/engines/tax/accuracy/phase6-independent-review-contract';
import type { Database, Json } from '@/types/database';
import {
  readPersistedRows,
  readPersistedRowsForValueChunks,
} from '@/services/tax-engine/persisted-row-pagination';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const yearQuerySchema = z.object({
  taxYear: z.coerce.number().int().refine((year) => year === 2025, {
    message: 'Form 1095-A source review is currently source-locked to tax year 2025.',
  }),
  page: z.coerce.number().int().min(0).max(1000).default(0),
});

const sourceFieldSchema = z.union([
  z.literal('supersedes_statement'),
  z.string().refine(isPhase6IndependentReviewSourceField).transform((field) => field as Phase6IndependentReviewSourceField),
]);
const reviewOutcomeSchema = z.enum([
  'taxpayer_matches_source',
  'taxpayer_conflicts_with_source',
  'taxpayer_unable_to_reconcile',
]);
const createReviewSchema = z.object({
  taxYear: z.literal(2025),
  claimId: z.uuid(),
  sourceArtifactId: z.uuid(),
  statementRecordKey: z.uuid(),
  sourceField: sourceFieldSchema,
  month: z.number().int().min(1).max(12).nullable(),
  reviewOutcome: reviewOutcomeSchema,
}).strict().superRefine((payload, context) => {
  const monthly = payload.sourceField.startsWith('monthly_');
  if (monthly !== (payload.month !== null)) {
    context.addIssue({
      code: 'custom',
      path: ['month'],
      message: monthly
        ? 'A month from 1 through 12 is required for a monthly Form 1095-A line.'
        : 'A month must be null for an annual or statement-level Form 1095-A field.',
    });
  }
});

type SourceField = z.infer<typeof sourceFieldSchema>;
type ReportedStatement = z.infer<typeof phase6Form1095AReportedFactsSchema>['statements'][number];
type Phase6Row = Record<string, unknown>;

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parsedReport(value: unknown) {
  if (!isRecord(value)) return null;
  const parsed = phase6Form1095AReportedFactsSchema.safeParse(value.form1095AReportedFacts);
  return parsed.success ? parsed.data : null;
}

function reportFieldValue(statement: ReportedStatement, field: SourceField, month: number | null): unknown {
  return field === 'supersedes_statement'
    ? statement.supersedesStatementRecordKey
    : phase6ReportSourceFieldValue(statement, field, month);
}

function reportedValueDigest(input: {
  readonly claimId: string;
  readonly statementRecordKey: string;
  readonly sourceField: SourceField;
  readonly month: number | null;
  readonly value: unknown;
}): string {
  return createHash('sha256')
    .update(JSON.stringify({
      claimId: input.claimId,
      statementRecordKey: input.statementRecordKey,
      sourceField: input.sourceField,
      month: input.month,
      value: input.value,
    }))
    .digest('hex');
}

function factKey(input: {
  readonly claimId: string;
  readonly statementRecordKey: string;
  readonly sourceField: string;
  readonly month: number | null;
}): string {
  return [input.claimId, input.statementRecordKey, input.sourceField, input.month ?? 'annual'].join(':');
}

function sequenceKey(value: unknown): string {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) return value;
  return '';
}

function reviewStatus(input: {
  readonly row: Phase6Row;
  readonly claimsById: ReadonlyMap<string, Phase6Row>;
  readonly reportsByClaim: ReadonlyMap<string, readonly ReportedStatement[]>;
  readonly supersededClaimIds: ReadonlySet<string>;
  readonly latestReviewByFact: ReadonlyMap<string, string>;
}): 'current' | 'stale' | 'superseded' {
  const review = input.row;
  const claimId = typeof review.claim_id === 'string' ? review.claim_id : '';
  const claim = input.claimsById.get(claimId);
  const statementKey = typeof review.statement_record_key === 'string' ? review.statement_record_key : '';
  const field = typeof review.source_field === 'string' ? review.source_field as SourceField : null;
  const month = typeof review.month === 'number' ? review.month : null;
  const reviewSequence = sequenceKey(review.review_sequence);
  if (!claim || !field || !reviewSequence) return 'stale';
  const statement = input.reportsByClaim.get(claimId)?.find((item) => item.statementRecordKey === statementKey);
  if (!statement) return 'stale';
  const currentDigest = reportedValueDigest({
    claimId,
    statementRecordKey: statementKey,
    sourceField: field,
    month,
    value: reportFieldValue(statement, field, month),
  });
  if (review.reported_value_sha256 !== currentDigest) return 'stale';
  if (input.supersededClaimIds.has(claimId)) return 'superseded';
  return input.latestReviewByFact.get(factKey({
    claimId,
    statementRecordKey: statementKey,
    sourceField: field,
    month,
  })) === reviewSequence ? 'current' : 'superseded';
}

/**
 * Lists owner-scoped 2025 Form 1095-A claim revisions and taxpayer comparisons.
 * It returns only the bounded reported lines and review metadata; comparison
 * outcomes never promote a fact to verified or authorize tax arithmetic.
 */
export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: yearQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const client = supabase as SupabaseClient<Database>;
    const claimRows = await readPersistedRows(
      client,
      'tax_federal_credit_claim_inventory',
      'id,claim_key,supersedes_id,credit_family,reported_facts,created_at',
      [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: payload.taxYear },
        { column: 'credit_family', operator: 'eq', value: 'premium_tax_credit' },
      ],
    );
    const claimsById = new Map(claimRows.flatMap((row) =>
      typeof row.id === 'string' ? [[row.id, row] as const] : [],
    ));
    const supersededClaimIds = new Set(claimRows.flatMap((row) =>
      typeof row.supersedes_id === 'string' ? [row.supersedes_id] : [],
    ));
    const reportsByClaim = new Map<string, readonly ReportedStatement[]>();
    const reportBlockers: string[] = [];
    const reportClaims = claimRows.flatMap((row) => {
      const id = typeof row.id === 'string' ? row.id : null;
      if (!id) return [];
      if (row.credit_family !== 'premium_tax_credit') {
        reportBlockers.push('A Phase 6 source-review candidate is not a premium tax credit claim.');
        return [];
      }
      const report = parsedReport(row.reported_facts);
      if (!report) {
        reportBlockers.push('A persisted PTC claim has no valid structured 2025 Form 1095-A report and cannot be source-reviewed here.');
        return [];
      }
      reportsByClaim.set(id, report.statements);
      return [{
        id,
        claimKey: row.claim_key,
        supersedesId: row.supersedes_id,
        createdAt: row.created_at,
        isCurrentRevision: !supersededClaimIds.has(id),
        statements: report.statements,
      }];
    });

    const pageSize = 50;
    const start = payload.page * pageSize;
    const claimPage = reportClaims.slice(start, start + pageSize);
    const claimIds = claimPage.map((claim) => claim.id);
    const reviewRows = claimIds.length === 0
      ? []
      : await readPersistedRowsForValueChunks(
        client,
        'tax_phase6_claim_source_reviews',
        'id,review_sequence,claim_id,source_artifact_id,statement_record_key,source_field,month,reported_value_sha256,review_outcome,created_at',
        [
          { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
          { column: 'tax_year', operator: 'eq', value: payload.taxYear },
        ],
        'claim_id',
        claimIds,
      );
    const latestReviewByFact = new Map<string, string>();
    for (const row of reviewRows) {
      if (typeof row.claim_id !== 'string'
        || typeof row.statement_record_key !== 'string'
        || typeof row.source_field !== 'string') continue;
      const reviewSequence = sequenceKey(row.review_sequence);
      if (!reviewSequence) continue;
      latestReviewByFact.set(factKey({
        claimId: row.claim_id,
        statementRecordKey: row.statement_record_key,
        sourceField: row.source_field,
        month: typeof row.month === 'number' ? row.month : null,
      }), reviewSequence);
    }
    const serializedReviews = reviewRows.map((row) => ({
      id: row.id,
      claimId: row.claim_id,
      sourceArtifactId: row.source_artifact_id,
      statementRecordKey: row.statement_record_key,
      sourceField: row.source_field,
      month: row.month,
      outcome: row.review_outcome,
      createdAt: row.created_at,
      reviewStatus: reviewStatus({ row, claimsById, reportsByClaim, supersededClaimIds, latestReviewByFact }),
    }));

    return NextResponse.json({
      claims: claimPage,
      reviews: serializedReviews,
      page: payload.page,
      nextPage: start + pageSize < reportClaims.length ? payload.page + 1 : null,
      blockers: [...new Set(reportBlockers)],
      calculationPermitted: false,
      verifiedFactCount: 0,
      reviewMeaning: 'Owner comparison history only. A match is not independent review, fact verification, tax treatment approval, or calculation permission.',
    }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);

/**
 * Appends an owner-authored comparison for one reported Form 1095-A field.
 * Exact claim and uploaded bytes are checked before storage; no Form 8962
 * amount is calculated and no fact becomes verified.
 */
export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: createReviewSchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const client = supabase as SupabaseClient<Database>;
    const { data: claim, error: claimError } = await client
      .from('tax_federal_credit_claim_inventory')
      .select('id,tax_profile_id,tax_year,claim_key,supersedes_id,credit_family,reported_facts')
      .eq('id', payload.claimId)
      .eq('tax_profile_id', profile.taxProfileId)
      .eq('tax_year', payload.taxYear)
      .maybeSingle();
    if (claimError) throw claimError;
    if (!claim || claim.credit_family !== 'premium_tax_credit') {
      return jsonError('The selected 2025 PTC claim is unavailable for this owner or tax year.', 404);
    }

    const report = parsedReport(claim.reported_facts as Json);
    if (!report) return jsonError('The selected claim does not contain a valid structured 2025 Form 1095-A report.', 409);
    const statement = report.statements.find((item) => item.statementRecordKey === payload.statementRecordKey);
    if (!statement) return jsonError('The selected Form 1095-A statement is not part of this immutable claim revision.', 404);
    const reportedValue = reportFieldValue(statement, payload.sourceField, payload.month);
    if (reportedValue === undefined) {
      return jsonError('The selected Form 1095-A field and month are not present in this claim report.', 409);
    }

    const artifactResponse = await readOne(
      client,
      'tax_return_source_artifacts',
      'id,tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,evidence_status,created_by',
      [
        { column: 'id', value: payload.sourceArtifactId },
        { column: 'tax_profile_id', value: profile.taxProfileId },
        { column: 'tax_year', value: payload.taxYear },
      ],
    );
    if (artifactResponse.error) throw artifactResponse.error;
    const artifact = artifactResponse.data;
    if (!artifact
      || artifact.source_record_table !== 'tax_federal_credit_claim_inventory'
      || artifact.source_record_id !== payload.claimId
      || artifact.source_kind !== 'federal_credit'
      || artifact.evidence_status !== 'uploaded_needs_review'
      || artifact.created_by !== req.user.id
      || typeof artifact.document_id !== 'string'
      || typeof artifact.sha256_at_link !== 'string') {
      return jsonError('The selected source artifact is unavailable for this owner, claim, or tax year.', 404);
    }

    const documentResponse = await readOne(
      client,
      'documents',
      'id,user_id,storage_path,checksum_sha256',
      [
        { column: 'id', value: artifact.document_id },
        { column: 'user_id', value: req.user.id },
      ],
    );
    if (documentResponse.error) throw documentResponse.error;
    const document = documentResponse.data;
    if (!document
      || document.user_id !== req.user.id
      || document.checksum_sha256 !== artifact.sha256_at_link) {
      return jsonError('The selected source artifact no longer matches this owner’s immutable document digest.', 409);
    }

    const storagePath = document.storage_path;
    if (typeof storagePath !== 'string' || storagePath.length === 0) {
      return jsonError('The selected source document has no verifiable storage object.', 409);
    }
    const { data: storedFile, error: storageError } = await client.storage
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

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return jsonError('Server-side Phase 6 source-review persistence is unavailable.', 503);
    }
    const digest = reportedValueDigest({
      claimId: payload.claimId,
      statementRecordKey: payload.statementRecordKey,
      sourceField: payload.sourceField,
      month: payload.month,
      value: reportedValue,
    });
    const admin = createAdminClient();
    const { data: review, error: insertError } = await admin
      .from('tax_phase6_claim_source_reviews')
      .insert({
        tax_profile_id: profile.taxProfileId,
        tax_year: payload.taxYear,
        claim_id: payload.claimId,
        source_artifact_id: payload.sourceArtifactId,
        statement_record_key: payload.statementRecordKey,
        source_field: payload.sourceField,
        month: payload.month,
        reported_value_sha256: digest,
        review_outcome: payload.reviewOutcome,
        reviewed_by: req.user.id,
      })
      .select('id,review_sequence,claim_id,source_artifact_id,statement_record_key,source_field,month,review_outcome,created_at')
      .single();

    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The selected claim, statement, source artifact, or field does not satisfy the Phase 6 owner/year review contract.', 409);
    }
    if (insertError) throw insertError;

    return NextResponse.json({
      saved: true,
      review: {
        id: review.id,
        claimId: review.claim_id,
        sourceArtifactId: review.source_artifact_id,
        statementRecordKey: review.statement_record_key,
        sourceField: review.source_field,
        month: review.month,
        outcome: review.review_outcome,
        createdAt: review.created_at,
        reviewStatus: 'current',
      },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, {
      status: 201,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);

