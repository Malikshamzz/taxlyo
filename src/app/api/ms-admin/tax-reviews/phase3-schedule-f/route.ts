import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  SCHEDULE_F_FORM_AUTHORITIES,
  SCHEDULE_F_REPORTED_LINE_CATALOG,
  scheduleFReportedFactsDigest,
  scheduleFReportedFactsSchema,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';
import {
  scheduleFReviewerQueueQuerySchema,
  scheduleFReviewerSubmissionSchema,
} from '@/schemas/phase3-schedule-f-reported-facts.schemas';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import {
  loadCurrentScheduleFFarmInventory,
  verifyPhase3PrivateDocumentBytes,
} from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import { readPersistedRows, readPersistedRowsForValueChunks } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Admin = SupabaseClient<Database>;
type Row = Record<string, unknown>;
type Year = 2024 | 2025 | 2026;

const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,inventory_attestation_id,inventory_sha256,reported_facts,reported_facts_sha256,created_by,created_at';

interface OwnerRow extends Row {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

interface StatementRow extends Row {
  readonly id: string;
  readonly statement_sequence: number;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly farm_activity_id: string;
  readonly source_document_id: string;
  readonly source_document_sha256: string;
  readonly source_page_start: number;
  readonly source_page_end: number;
  readonly inventory_attestation_id: string | null;
  readonly inventory_sha256: string | null;
  readonly reported_facts: unknown;
  readonly reported_facts_sha256: string;
  readonly created_by: string;
  readonly created_at: string;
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
  return NextResponse.json({
    error: message,
    calculationPermitted: false,
    verifiedFactCount: 0,
  }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function hasServiceKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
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

async function loadOwner(admin: Admin, profileId: string, year: Year): Promise<OwnerRow | null> {
  const { data, error } = await admin.from('tax_profiles').select('id,user_id,tax_year')
    .eq('id', profileId).maybeSingle();
  if (error) throw error;
  return data?.tax_year === year ? data as OwnerRow : null;
}

async function loadStatement(admin: Admin, statementId: string): Promise<StatementRow | null> {
  const { data, error } = await admin.from('tax_phase3_schedule_f_reported_facts').select(STATEMENT_FIELDS)
    .eq('id', statementId).maybeSingle();
  if (error) throw error;
  return data as unknown as StatementRow | null;
}

async function loadDocument(admin: Admin, documentId: string, ownerUserId: string): Promise<DocumentRow | null> {
  const { data, error } = await admin.from('documents').select('id,user_id,file_name,storage_path,file_size,checksum_sha256')
    .eq('id', documentId).eq('user_id', ownerUserId).maybeSingle();
  if (error) throw error;
  return data as DocumentRow | null;
}

function latestStatements(rows: readonly Row[]): StatementRow[] {
  const latest = new Map<string, StatementRow>();
  for (const raw of rows) {
    const row = raw as unknown as StatementRow;
    if (typeof row.tax_profile_id !== 'string' || typeof row.farm_activity_id !== 'string'
      || typeof row.statement_sequence !== 'number') continue;
    const key = `${row.tax_profile_id}:${row.farm_activity_id}`;
    const current = latest.get(key);
    if (!current || row.statement_sequence > current.statement_sequence) latest.set(key, row);
  }
  return [...latest.values()];
}

function reviewStatus(statement: StatementRow, latestReview: Row | undefined): string {
  if (!latestReview) return 'pending';
  return latestReview.reported_facts_sha256 === statement.reported_facts_sha256
    && latestReview.source_document_sha256 === statement.source_document_sha256
    && latestReview.inventory_attestation_id === statement.inventory_attestation_id
    && latestReview.inventory_sha256 === statement.inventory_sha256
    && latestReview.reviewer_role === 'tax-reviewer'
    && latestReview.reviewed_by !== statement.created_by
    ? String(latestReview.review_outcome)
    : 'stale';
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: scheduleFReviewerQueueQuerySchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!hasServiceKey()) return errorResponse('Server-side Schedule F review is unavailable.', 503);
    const admin = createAdminClient();
    const year = payload.taxYear as Year;
    const rows = await readPersistedRows(admin, 'tax_phase3_schedule_f_reported_facts', STATEMENT_FIELDS,
      [{ column: 'tax_year', operator: 'eq', value: year }], { orderColumn: 'statement_sequence' });
    const currentStatements = latestStatements(rows);
    const profileIds = [...new Set(currentStatements.map((statement) => statement.tax_profile_id))].sort();
    const cursorProfileIds = payload.afterProfileId
      ? profileIds.filter((profileId) => profileId > payload.afterProfileId!)
      : profileIds;
    const pageProfileIds = cursorProfileIds.slice(0, 10);
    const nextCursor = cursorProfileIds.length > pageProfileIds.length ? pageProfileIds.at(-1) ?? null : null;
    const pageStatements = currentStatements.filter((statement) => pageProfileIds.includes(statement.tax_profile_id));
    if (pageStatements.length === 0) {
      return NextResponse.json({ records: [], nextCursor: null, suppressedRecordCount: 0, taxYear: year,
        draftOnly: year === 2026, authority: SCHEDULE_F_FORM_AUTHORITIES[year], lineCatalog: SCHEDULE_F_REPORTED_LINE_CATALOG[year],
        calculationPermitted: false, verifiedFactCount: 0 }, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const [profilesResult, reviews] = await Promise.all([
      admin.from('tax_profiles').select('id,user_id,tax_year').in('id', pageProfileIds),
      readPersistedRowsForValueChunks(admin, 'tax_phase3_schedule_f_independent_reviews',
        'id,review_sequence,schedule_f_statement_id,reported_facts_sha256,observed_facts_sha256,source_document_sha256,inventory_attestation_id,inventory_sha256,review_outcome,reviewer_role,reviewed_by,created_at',
        [{ column: 'tax_year', operator: 'eq', value: year }], 'schedule_f_statement_id', pageStatements.map((statement) => statement.id)),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    const owners = new Map((profilesResult.data ?? []).map((row) => [row.id, row as OwnerRow]));
    const latestReviewByStatement = new Map<string, Row>();
    for (const review of reviews) {
      const id = typeof review.schedule_f_statement_id === 'string' ? review.schedule_f_statement_id : '';
      const current = latestReviewByStatement.get(id);
      if (!current || Number(review.review_sequence) > Number(current.review_sequence)) latestReviewByStatement.set(id, review);
    }

    const inventoryByProfile = new Map<string, Awaited<ReturnType<typeof loadCurrentScheduleFFarmInventory>>>();
    const records: Row[] = [];
    let suppressedRecordCount = 0;
    for (const statement of pageStatements) {
      const owner = owners.get(statement.tax_profile_id);
      if (!owner || owner.tax_year !== year || owner.user_id !== statement.created_by || owner.user_id === actor.actorId) {
        suppressedRecordCount += 1;
        continue;
      }
      const document = await loadDocument(admin, statement.source_document_id, owner.user_id);
      const facts = scheduleFReportedFactsSchema.safeParse(statement.reported_facts);
      if (!document || !facts.success || document.checksum_sha256 !== statement.source_document_sha256
        || !await verifyPhase3PrivateDocumentBytes(admin, document, statement.source_document_sha256)
        || scheduleFReportedFactsDigest({
          taxProfileId: statement.tax_profile_id,
          sourceDocumentSha256: statement.source_document_sha256,
          sourcePageStart: statement.source_page_start,
          sourcePageEnd: statement.source_page_end,
          facts: facts.data,
        }) !== statement.reported_facts_sha256) {
        suppressedRecordCount += 1;
        continue;
      }
      const currentInventory = inventoryByProfile.get(owner.id)
        ?? await loadCurrentScheduleFFarmInventory(admin, owner.id, year);
      inventoryByProfile.set(owner.id, currentInventory);
      const inventoryCurrent = currentInventory.crosswalkCurrent
        && currentInventory.id === statement.inventory_attestation_id
        && currentInventory.sha256 === statement.inventory_sha256
        && currentInventory.farmActivities.some((activity) => activity.activityId === statement.farm_activity_id
          && activity.activityName === facts.data.farmActivityName && activity.recipient === facts.data.recipient);
      if (!inventoryCurrent || !document.storage_path) {
        suppressedRecordCount += 1;
        continue;
      }
      const signed = await admin.storage.from('documents').createSignedUrl(document.storage_path, 300);
      if (signed.error || !signed.data?.signedUrl) {
        suppressedRecordCount += 1;
        continue;
      }
      const latestReview = latestReviewByStatement.get(statement.id);
      records.push({
        statementId: statement.id,
        statementSequence: statement.statement_sequence,
        taxProfileId: owner.id,
        taxYear: year,
        farmActivityId: statement.farm_activity_id,
        facts: facts.data,
        sourceName: document.file_name,
        sourceDocumentSha256: statement.source_document_sha256,
        sourcePageStart: statement.source_page_start,
        sourcePageEnd: statement.source_page_end,
        signedSourceUrl: signed.data.signedUrl,
        reviewOutcome: reviewStatus(statement, latestReview),
        canReview: true,
      });
    }

    return NextResponse.json({ records, nextCursor, suppressedRecordCount, taxYear: year,
      draftOnly: year === 2026, authority: SCHEDULE_F_FORM_AUTHORITIES[year], lineCatalog: SCHEDULE_F_REPORTED_LINE_CATALOG[year],
      expiresInSeconds: 300, calculationPermitted: false, verifiedFactCount: 0 }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: scheduleFReviewerSubmissionSchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!hasServiceKey()) return errorResponse('Server-side Schedule F review is unavailable.', 503);
    const admin = createAdminClient();
    const statement = await loadStatement(admin, payload.statementId);
    if (!statement || ![2024, 2025, 2026].includes(statement.tax_year)) return errorResponse('The selected Schedule F statement is unavailable.', 404);
    return saveReview(admin, actor, statement, payload);
  },
);

async function saveReview(
  admin: Admin,
  actor: { readonly actorId: string; readonly role: 'tax-reviewer' },
  statement: StatementRow,
  payload: { readonly statementId: string; readonly outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'; readonly observedFacts?: unknown },
) {
  const year = statement.tax_year as Year;
  const owner = await loadOwner(admin, statement.tax_profile_id, year);
  if (!owner || owner.user_id !== statement.created_by) return errorResponse('The Schedule F owner and year could not be verified.', 409);
  if (owner.user_id === actor.actorId) return errorResponse('A reviewer cannot review their own taxpayer source.', 403);
  const { data: latest, error: latestError } = await admin.from('tax_phase3_schedule_f_reported_facts')
    .select('id').eq('tax_profile_id', owner.id).eq('tax_year', year).eq('farm_activity_id', statement.farm_activity_id)
    .order('statement_sequence', { ascending: false }).limit(1).maybeSingle();
  if (latestError) throw latestError;
  if (latest?.id !== statement.id) return errorResponse('A newer Schedule F statement has replaced this record.', 409);

  const document = await loadDocument(admin, statement.source_document_id, owner.user_id);
  const facts = scheduleFReportedFactsSchema.safeParse(statement.reported_facts);
  if (!document || !facts.success || document.checksum_sha256 !== statement.source_document_sha256
    || !await verifyPhase3PrivateDocumentBytes(admin, document, statement.source_document_sha256)) {
    return errorResponse('The private Schedule F source document is missing, changed, or not owned by this taxpayer.', 409);
  }
  const reportedDigest = scheduleFReportedFactsDigest({
    taxProfileId: owner.id,
    sourceDocumentSha256: statement.source_document_sha256,
    sourcePageStart: statement.source_page_start,
    sourcePageEnd: statement.source_page_end,
    facts: facts.data,
  });
  if (reportedDigest !== statement.reported_facts_sha256) return errorResponse('The submitted Schedule F facts do not match their stored digest.', 409);

  const inventory = await loadCurrentScheduleFFarmInventory(admin, owner.id, year);
  const activityCurrent = inventory.farmActivities.some((activity) => activity.activityId === statement.farm_activity_id
    && activity.activityName === facts.data.farmActivityName && activity.recipient === facts.data.recipient);
  if (!inventory.crosswalkCurrent || inventory.id !== statement.inventory_attestation_id
    || inventory.sha256 !== statement.inventory_sha256 || !activityCurrent) {
    return errorResponse('The Schedule F activity inventory or one of its source rows changed. The owner must record a new current inventory and statement before review.', 409);
  }

  let observedDigest: string | null = null;
  if (payload.outcome !== 'reviewer_unable_to_reconcile') {
    const observed = scheduleFReportedFactsSchema.safeParse(payload.observedFacts);
    if (!observed.success || observed.data.taxYear !== year || observed.data.farmActivityId !== statement.farm_activity_id) {
      return errorResponse('The independent transcription must use the statement tax year and farm activity ID and include every annual form line.', 400);
    }
    observedDigest = scheduleFReportedFactsDigest({
      taxProfileId: owner.id,
      sourceDocumentSha256: statement.source_document_sha256,
      sourcePageStart: statement.source_page_start,
      sourcePageEnd: statement.source_page_end,
      facts: observed.data,
    });
    if (payload.outcome === 'reviewer_matches_source' && observedDigest !== reportedDigest) {
      return errorResponse('The independently transcribed facts differ from the taxpayer statement; record a conflict instead of a match.', 409);
    }
    if (payload.outcome === 'reviewer_conflicts_with_source' && observedDigest === reportedDigest) {
      return errorResponse('The independent transcription matches the taxpayer statement; record a match instead of a conflict.', 409);
    }
  }

  const { data: review, error } = await admin.from('tax_phase3_schedule_f_independent_reviews').insert({
    schedule_f_statement_id: statement.id,
    tax_profile_id: owner.id,
    tax_year: year,
    farm_activity_id: statement.farm_activity_id,
    reported_facts_sha256: reportedDigest,
    observed_facts_sha256: observedDigest,
    source_document_sha256: statement.source_document_sha256,
    inventory_attestation_id: statement.inventory_attestation_id,
    inventory_sha256: statement.inventory_sha256,
    source_page_start: statement.source_page_start,
    source_page_end: statement.source_page_end,
    review_outcome: payload.outcome,
    reviewer_role: actor.role,
    reviewed_by: actor.actorId,
  }).select('id,review_sequence,review_outcome,created_at').single();
  if (error) throw error;
  return NextResponse.json({ saved: true, review, calculationPermitted: false, verifiedFactCount: 0,
    taxCents: null, refundCents: null, balanceDueCents: null }, {
    status: 201, headers: { 'Cache-Control': 'private, no-store' },
  });
}
