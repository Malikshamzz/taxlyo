import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import {
  scheduleSEOptionalMethodHistoryFactsComplete,
  scheduleSEOptionalMethodHistoryFactsDigest,
  scheduleSEOptionalMethodHistoryFactsSchema,
  type OptionalMethodTargetTaxYear,
} from '@/engines/tax/accuracy/phase3-schedule-se-optional-method-history-contract';
import {
  scheduleSEOptionalMethodHistoryReviewerQueueSchema,
  scheduleSEOptionalMethodHistoryReviewerSubmissionSchema,
} from '@/schemas/phase3-schedule-se-optional-method-history.schemas';
import {
  loadScheduleSESourceDocument,
  verifyScheduleSESourceDocumentBytes,
} from '@/services/tax-engine/phase3-schedule-se-reported-facts-service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Row = Record<string, unknown>;
type Admin = ReturnType<typeof createAdminClient>;
const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by,created_at';
const REVIEW_FIELDS = 'id,review_sequence,history_statement_id,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by,created_at';

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message, calculationPermitted: false, verifiedFactCount: 0 }, {
    status, headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function authorizeReviewer(): Promise<{ readonly actorId: string; readonly role: 'tax-reviewer' } | NextResponse> {
  try {
    const { user, role } = await requireAdminRole(['tax-reviewer']);
    return role === 'tax-reviewer' ? { actorId: user.id, role } : errorResponse('Your role is not authorized for independent tax review.', 403);
  } catch (error) {
    if (isAdminAuthorizationError(error)) return errorResponse(error.message, error.status);
    throw error;
  }
}

function isResponse(value: unknown): value is NextResponse { return value instanceof NextResponse; }

function latestStatements(rows: readonly Row[]): Row[] {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const key = `${String(row.tax_profile_id)}:${String(row.history_tax_year)}:${String(row.recipient)}`;
    const previous = latest.get(key);
    if (!previous || Number(row.statement_sequence) > Number(previous.statement_sequence)) latest.set(key, row);
  }
  return [...latest.values()].sort((a, b) => Number(a.statement_sequence) - Number(b.statement_sequence));
}

function latestReviews(rows: readonly Row[]): Map<string, Row> {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const key = String(row.history_statement_id ?? '');
    const previous = latest.get(key);
    if (!previous || Number(row.review_sequence) > Number(previous.review_sequence)) latest.set(key, row);
  }
  return latest;
}

async function loadStatement(admin: Admin, id: string): Promise<Row | null> {
  const { data, error } = await admin.from('tax_phase3_schedule_se_optional_method_history')
    .select(STATEMENT_FIELDS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as unknown as Row | null;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: scheduleSEOptionalMethodHistoryReviewerQueueSchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    const admin = createAdminClient();
    const taxYear = payload.taxYear as OptionalMethodTargetTaxYear;
    const [allStatements, allReviews] = await Promise.all([
      readPersistedRows(admin, 'tax_phase3_schedule_se_optional_method_history', STATEMENT_FIELDS,
        [{ column: 'tax_year', operator: 'eq', value: taxYear }], { orderColumn: 'statement_sequence' }),
      readPersistedRows(admin, 'tax_phase3_schedule_se_optional_method_history_reviews', REVIEW_FIELDS,
        [{ column: 'tax_year', operator: 'eq', value: taxYear }], { orderColumn: 'review_sequence' }),
    ]);
    const latest = latestStatements(allStatements as Row[]);
    const afterSequence = payload.afterSequence ?? 0;
    const candidates = latest.filter((row) => Number(row.statement_sequence) > afterSequence);
    const page = candidates.slice(0, 20);
    const reviews = latestReviews(allReviews as Row[]);
    const records: Row[] = [];
    let suppressedRecordCount = 0;
    for (const statement of page) {
      const profileResult = await admin.from('tax_profiles').select('id,user_id,tax_year')
        .eq('id', String(statement.tax_profile_id)).maybeSingle();
      if (profileResult.error) throw profileResult.error;
      const profile = profileResult.data;
      const facts = scheduleSEOptionalMethodHistoryFactsSchema.safeParse(statement.reported_facts);
      if (!profile || profile.tax_year !== taxYear || profile.user_id !== statement.created_by
        || profile.user_id === actor.actorId || statement.tax_year !== taxYear || !facts.success
        || facts.data.taxYear !== taxYear || facts.data.historyTaxYear !== Number(statement.history_tax_year)
        || facts.data.recipient !== statement.recipient
        || scheduleSEOptionalMethodHistoryFactsDigest({
          taxProfileId: String(statement.tax_profile_id), sourceDocumentSha256: String(statement.source_document_sha256),
          sourcePageStart: Number(statement.source_page_start), sourcePageEnd: Number(statement.source_page_end), facts: facts.data,
        }) !== statement.reported_facts_sha256) {
        suppressedRecordCount += 1;
        continue;
      }
      const document = await loadScheduleSESourceDocument(admin, String(statement.source_document_id), profile.user_id);
      if (!document || !await verifyScheduleSESourceDocumentBytes(admin, document, String(statement.source_document_sha256)) || !document.storage_path) {
        suppressedRecordCount += 1;
        continue;
      }
      const signed = await admin.storage.from('documents').createSignedUrl(document.storage_path, 300);
      if (signed.error || !signed.data?.signedUrl) { suppressedRecordCount += 1; continue; }
      const review = reviews.get(String(statement.id));
      records.push({
        statementId: String(statement.id), statementSequence: Number(statement.statement_sequence),
        taxProfileId: String(statement.tax_profile_id), taxYear, historyTaxYear: Number(statement.history_tax_year),
        recipient: facts.data.recipient, facts: facts.data, factsSha256: String(statement.reported_facts_sha256),
        sourcePageStart: Number(statement.source_page_start), sourcePageEnd: Number(statement.source_page_end),
        source: { documentId: document.id, fileName: document.file_name, signedUrl: signed.data.signedUrl },
        reviewOutcome: review?.review_outcome ?? 'pending',
        canReview: scheduleSEOptionalMethodHistoryFactsComplete(facts.data),
      });
    }
    const nextCursor = candidates.length > page.length && page.length > 0 ? Number(page.at(-1)?.statement_sequence) : null;
    return NextResponse.json({
      taxYear, records, nextCursor, suppressedRecordCount, draftOnly: taxYear === 2026,
      calculationPermitted: false, verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: scheduleSEOptionalMethodHistoryReviewerSubmissionSchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    const admin = createAdminClient();
    const statement = await loadStatement(admin, payload.statementId);
    if (!statement) return errorResponse('The Schedule SE optional-method history statement was not found.', 404);
    const profileResult = await admin.from('tax_profiles').select('id,user_id,tax_year')
      .eq('id', String(statement.tax_profile_id)).maybeSingle();
    if (profileResult.error) throw profileResult.error;
    const profile = profileResult.data;
    const facts = scheduleSEOptionalMethodHistoryFactsSchema.safeParse(statement.reported_facts);
    if (!profile || profile.tax_year !== statement.tax_year || profile.user_id !== statement.created_by
      || profile.user_id === actor.actorId || !facts.success || facts.data.taxYear !== statement.tax_year
      || facts.data.historyTaxYear !== Number(statement.history_tax_year) || facts.data.recipient !== statement.recipient
      || scheduleSEOptionalMethodHistoryFactsDigest({
        taxProfileId: String(statement.tax_profile_id), sourceDocumentSha256: String(statement.source_document_sha256),
        sourcePageStart: Number(statement.source_page_start), sourcePageEnd: Number(statement.source_page_end), facts: facts.data,
      }) !== statement.reported_facts_sha256) {
      return errorResponse('The owner, target year, history year, recipient, or Schedule SE history digest is no longer current.', 409);
    }
    const statementProfileId = String(statement.tax_profile_id);
    const statementTaxYear = Number(statement.tax_year) as OptionalMethodTargetTaxYear;
    const statementHistoryYear = Number(statement.history_tax_year);
    const statementRecipient = facts.data.recipient;
    const statements = await readPersistedRows(admin, 'tax_phase3_schedule_se_optional_method_history', 'id,statement_sequence,recipient', [
      { column: 'tax_profile_id', operator: 'eq', value: statementProfileId },
      { column: 'tax_year', operator: 'eq', value: statementTaxYear },
      { column: 'history_tax_year', operator: 'eq', value: statementHistoryYear },
      { column: 'recipient', operator: 'eq', value: statementRecipient },
    ], { orderColumn: 'statement_sequence' });
    const latest = (statements as Row[]).reduce<Row | null>((current, row) => !current || Number(row.statement_sequence) > Number(current.statement_sequence) ? row : current, null);
    if (latest?.id !== statement.id) return errorResponse('Only the latest history revision for this return recipient and prior year can be reviewed.', 409);
    const document = await loadScheduleSESourceDocument(admin, String(statement.source_document_id), profile.user_id);
    if (!document || !await verifyScheduleSESourceDocumentBytes(admin, document, String(statement.source_document_sha256))) {
      return errorResponse('The Schedule SE history source document is no longer current or cannot be re-hashed.', 409);
    }
    let observedDigest: string | null = null;
    if (payload.observedFacts) {
      if (payload.observedFacts.taxYear !== statement.tax_year || payload.observedFacts.historyTaxYear !== Number(statement.history_tax_year)
        || payload.observedFacts.recipient !== statement.recipient
        || payload.observedFacts.historyCoverageStartTaxYear !== facts.data.historyCoverageStartTaxYear) {
        return errorResponse('Independent Schedule SE history observations must use the statement’s target year, prior year, recipient, and coverage start.', 400);
      }
      if (!scheduleSEOptionalMethodHistoryFactsComplete(payload.observedFacts)) {
        return errorResponse('A match or conflict needs a complete independent transcription of all optional-method history lines.', 400);
      }
      observedDigest = scheduleSEOptionalMethodHistoryFactsDigest({
        taxProfileId: String(statement.tax_profile_id), sourceDocumentSha256: String(statement.source_document_sha256),
        sourcePageStart: Number(statement.source_page_start), sourcePageEnd: Number(statement.source_page_end), facts: payload.observedFacts,
      });
      if ((payload.outcome === 'reviewer_matches_source' && observedDigest !== statement.reported_facts_sha256)
        || (payload.outcome === 'reviewer_conflicts_with_source' && observedDigest === statement.reported_facts_sha256)) {
        return errorResponse('The independent history observation digest does not support the selected review outcome.', 400);
      }
      if (payload.outcome === 'reviewer_matches_source' && !scheduleSEOptionalMethodHistoryFactsComplete(facts.data)) {
        return errorResponse('A source-match review requires every relevant history line to be explicit.', 409);
      }
    }
    const { data, error } = await admin.from('tax_phase3_schedule_se_optional_method_history_reviews').insert({
      history_statement_id: String(statement.id), tax_profile_id: statementProfileId,
      tax_year: statementTaxYear, history_tax_year: statementHistoryYear, recipient: statementRecipient,
      reported_facts_sha256: String(statement.reported_facts_sha256), observed_facts_sha256: observedDigest,
      source_document_sha256: String(statement.source_document_sha256), review_outcome: payload.outcome,
      reviewer_role: actor.role, reviewed_by: actor.actorId,
    }).select('id,review_sequence,review_outcome,created_at').single();
    if (error) throw error;
    return NextResponse.json({ saved: true, review: data, calculationPermitted: false, verifiedFactCount: 0 }, {
      status: 201, headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);
