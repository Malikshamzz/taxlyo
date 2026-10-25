import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import {
  SCHEDULE1_FORM_AUTHORITIES,
  schedule1PartIReportedFactsDigest,
  schedule1PartIPersistedReportedFactsSchema,
  upgradeSchedule1PartIStoredFacts,
  PHASE3_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION,
  SCHEDULE1_PART_I_REPORTED_LINE_CATALOG,
  type Schedule1TaxYear,
} from '@/engines/tax/accuracy/phase3-schedule1-part-i-reported-facts-contract';
import { schedule1PartIReviewerQueueQuerySchema, schedule1PartIReviewerSubmissionSchema } from '@/schemas/phase3-schedule1-part-i-reported-facts.schemas';
import { createAdminClient } from '@/services/supabase/admin';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import {
  loadSchedule1PartISourceDocument,
  schedule1PartIReportedFactsComplete,
  verifySchedule1PartISourceDocumentBytes,
} from '@/services/tax-engine/phase3-schedule1-part-i-reported-facts-service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Row = Record<string, unknown>;
type Admin = ReturnType<typeof createAdminClient>;
interface StatementRow extends Row {
  readonly id: string;
  readonly statement_sequence: number;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly recipient: 'primary' | 'spouse' | 'unresolved';
  readonly source_document_id: string;
  readonly source_document_sha256: string;
  readonly source_page_start: number;
  readonly source_page_end: number;
  readonly reported_facts: unknown;
  readonly reported_facts_sha256: string;
  readonly created_by: string;
}

const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by,created_at';
const REVIEW_FIELDS = 'id,review_sequence,schedule1_statement_id,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by,created_at';

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message, calculationPermitted: false, verifiedFactCount: 0 }, { status, headers: { 'Cache-Control': 'private, no-store' } });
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

function isResponse(value: unknown): value is NextResponse { return value instanceof NextResponse; }

function latestStatementRows(rows: readonly Row[]): Row[] {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const key = `${String(row.tax_profile_id)}:${String(row.recipient)}`;
    const current = latest.get(key);
    if (!current || Number(row.statement_sequence) > Number(current.statement_sequence)) latest.set(key, row);
  }
  return [...latest.values()];
}

function latestReview(rows: readonly Row[], statementId: string): Row | undefined {
  return rows.reduce<Row | undefined>((latest, row) => row.schedule1_statement_id !== statementId
    ? latest
    : !latest || Number(row.review_sequence) > Number(latest.review_sequence) ? row : latest, undefined);
}

async function loadStatement(admin: Admin, statementId: string): Promise<StatementRow | null> {
  const { data, error } = await admin.from('tax_phase3_schedule1_part_i_reported_facts')
    .select(STATEMENT_FIELDS).eq('id', statementId).maybeSingle();
  if (error) throw error;
  return data as unknown as StatementRow | null;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: schedule1PartIReviewerQueueQuerySchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    const admin = createAdminClient();
    const year = payload.taxYear as Schedule1TaxYear;
    const [allStatements, allReviews] = await Promise.all([
      readPersistedRows(admin, 'tax_phase3_schedule1_part_i_reported_facts', STATEMENT_FIELDS,
        [{ column: 'tax_year', operator: 'eq', value: year }], { orderColumn: 'statement_sequence' }),
      readPersistedRows(admin, 'tax_phase3_schedule1_part_i_independent_reviews', REVIEW_FIELDS,
        [{ column: 'tax_year', operator: 'eq', value: year }], { orderColumn: 'review_sequence' }),
    ]);
    const latest = latestStatementRows(allStatements as Row[]);
    const profileIds = [...new Set(latest.map((statement) => String(statement.tax_profile_id)))].sort();
    const afterIds = payload.afterProfileId ? profileIds.filter((id) => id > payload.afterProfileId!) : profileIds;
    const pageIds = afterIds.slice(0, 10);
    const pageStatements = latest.filter((statement) => pageIds.includes(String(statement.tax_profile_id)));
    const nextCursor = afterIds.length > pageIds.length ? pageIds.at(-1) ?? null : null;
    const profilesResult = pageIds.length
      ? await admin.from('tax_profiles').select('id,user_id,tax_year').in('id', pageIds)
      : { data: [], error: null };
    if (profilesResult.error) throw profilesResult.error;
    const profiles = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
    const records: Row[] = [];
    let suppressedRecordCount = 0;
    for (const statement of pageStatements) {
      const profile = profiles.get(String(statement.tax_profile_id));
      const factsParsed = schedule1PartIPersistedReportedFactsSchema.safeParse(statement.reported_facts);
      if (!profile || profile.tax_year !== year || profile.user_id !== statement.created_by
        || profile.user_id === actor.actorId || statement.tax_year !== year || !factsParsed.success
        || factsParsed.data.taxYear !== year || factsParsed.data.recipient !== statement.recipient
        || schedule1PartIReportedFactsDigest({
          taxProfileId: String(statement.tax_profile_id),
          sourceDocumentSha256: String(statement.source_document_sha256),
          sourcePageStart: Number(statement.source_page_start),
          sourcePageEnd: Number(statement.source_page_end),
          facts: factsParsed.data,
        }) !== statement.reported_facts_sha256) {
        suppressedRecordCount += 1;
        continue;
      }
      const document = await loadSchedule1PartISourceDocument(admin, String(statement.source_document_id), profile.user_id);
      if (!document || !document.storage_path
        || !await verifySchedule1PartISourceDocumentBytes(admin, document, String(statement.source_document_sha256))) {
        suppressedRecordCount += 1;
        continue;
      }
      const signed = await admin.storage.from('documents').createSignedUrl(document.storage_path, 300);
      if (signed.error || !signed.data?.signedUrl) {
        suppressedRecordCount += 1;
        continue;
      }
      const review = latestReview(allReviews as Row[], String(statement.id));
      records.push({
        statementId: String(statement.id),
        statementSequence: Number(statement.statement_sequence),
        taxProfileId: String(statement.tax_profile_id),
        taxYear: year,
        recipient: factsParsed.data.recipient,
        facts: upgradeSchedule1PartIStoredFacts(factsParsed.data),
        factsSha256: String(statement.reported_facts_sha256),
        sourcePageStart: Number(statement.source_page_start),
        sourcePageEnd: Number(statement.source_page_end),
        source: { documentId: document.id, fileName: document.file_name, signedUrl: signed.data.signedUrl },
        reviewOutcome: review?.review_outcome ?? 'pending',
        canReview: schedule1PartIReportedFactsComplete(factsParsed.data),
      });
    }
    return NextResponse.json({
      taxYear: year,
      records,
      nextCursor,
      suppressedRecordCount,
      authority: SCHEDULE1_FORM_AUTHORITIES[year],
      lineCatalog: SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[year],
      draftOnly: year === 2026,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: schedule1PartIReviewerSubmissionSchema, rateLimit: { max: 15, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    const admin = createAdminClient();
    const statement = await loadStatement(admin, payload.statementId);
    if (!statement) return errorResponse('The Schedule 1 reported-facts statement was not found.', 404);
    const profileResult = await admin.from('tax_profiles').select('id,user_id,tax_year')
      .eq('id', statement.tax_profile_id).maybeSingle();
    if (profileResult.error) throw profileResult.error;
    const profile = profileResult.data;
    const factsParsed = schedule1PartIPersistedReportedFactsSchema.safeParse(statement.reported_facts);
    if (!profile || profile.tax_year !== statement.tax_year || profile.user_id !== statement.created_by
      || profile.user_id === actor.actorId || !factsParsed.success
      || factsParsed.data.taxYear !== statement.tax_year || factsParsed.data.recipient !== statement.recipient
      || statement.reported_facts_sha256 !== schedule1PartIReportedFactsDigest({
        taxProfileId: String(statement.tax_profile_id),
        sourceDocumentSha256: String(statement.source_document_sha256),
        sourcePageStart: Number(statement.source_page_start),
        sourcePageEnd: Number(statement.source_page_end),
        facts: factsParsed.data,
    })) return errorResponse('The owner, year, recipient, or reported Schedule 1 statement is no longer current.', 409);

    if (payload.outcome !== 'reviewer_unable_to_reconcile'
      && factsParsed.data.schemaVersion !== PHASE3_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION) {
      return errorResponse('The owner must resubmit this legacy Schedule 1 statement with the current Part I/II amounts, Form 1099-K header amount, annual line 7/14 fields, and supplemental facts before a source match or conflict can be recorded.', 409);
    }

    const latestStatements = await readPersistedRows(admin, 'tax_phase3_schedule1_part_i_reported_facts', 'id,statement_sequence,recipient', [
      { column: 'tax_profile_id', operator: 'eq', value: statement.tax_profile_id },
      { column: 'tax_year', operator: 'eq', value: statement.tax_year },
      { column: 'recipient', operator: 'eq', value: statement.recipient },
    ], { orderColumn: 'statement_sequence' });
    const current = latestStatements.reduce<Row | null>((latestRow, row) => !latestRow || Number(row.statement_sequence) > Number(latestRow.statement_sequence) ? row as Row : latestRow, null);
    if (current?.id !== statement.id) return errorResponse('Reviews may only be submitted for the latest Schedule 1 Part I revision for this recipient.', 409);
    const document = await loadSchedule1PartISourceDocument(admin, String(statement.source_document_id), profile.user_id);
    if (!document || !await verifySchedule1PartISourceDocumentBytes(admin, document, String(statement.source_document_sha256))) {
      return errorResponse('The Schedule 1 source document is no longer current or cannot be rehashed.', 409);
    }

    let observedDigest: string | null = null;
    if (payload.observedFacts) {
      if (payload.observedFacts.taxYear !== statement.tax_year || payload.observedFacts.recipient !== statement.recipient) {
        return errorResponse('Independent Schedule 1 observations must use the same tax year and recipient as the owner statement.', 400);
      }
      if (!schedule1PartIReportedFactsComplete(payload.observedFacts)) {
        return errorResponse('A match or conflict requires a complete independent transcription of every Schedule 1 Part I/II amount, Form 1099-K header amount, applicable annual checkbox, and supplemental field.', 400);
      }
      observedDigest = schedule1PartIReportedFactsDigest({
        taxProfileId: String(statement.tax_profile_id),
        sourceDocumentSha256: String(statement.source_document_sha256),
        sourcePageStart: Number(statement.source_page_start),
        sourcePageEnd: Number(statement.source_page_end),
        facts: payload.observedFacts,
      });
      if ((payload.outcome === 'reviewer_matches_source' && observedDigest !== statement.reported_facts_sha256)
        || (payload.outcome === 'reviewer_conflicts_with_source' && observedDigest === statement.reported_facts_sha256)) {
        return errorResponse('The independent Schedule 1 observation digest does not support the selected outcome.', 400);
      }
      if (payload.outcome === 'reviewer_matches_source' && !schedule1PartIReportedFactsComplete(factsParsed.data)) {
        return errorResponse('A source-match review requires every amount, date, indicator, and detail fact to be explicitly transcribed.', 409);
      }
    }
    const { data, error } = await admin.from('tax_phase3_schedule1_part_i_independent_reviews').insert({
      schedule1_statement_id: statement.id,
      tax_profile_id: statement.tax_profile_id,
      tax_year: statement.tax_year,
      recipient: statement.recipient,
      reported_facts_sha256: statement.reported_facts_sha256,
      observed_facts_sha256: observedDigest,
      source_document_sha256: statement.source_document_sha256,
      review_outcome: payload.outcome,
      reviewer_role: actor.role,
      reviewed_by: actor.actorId,
    }).select('id,review_sequence,review_outcome,created_at').single();
    if (error) throw error;
    return NextResponse.json({ saved: true, review: data, calculationPermitted: false, verifiedFactCount: 0 }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
