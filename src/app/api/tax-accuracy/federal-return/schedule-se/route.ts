import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import {
  SCHEDULE_SE_FORM_AUTHORITIES,
  SCHEDULE_SE_REPORTED_LINE_CATALOG,
  scheduleSEReportedFactsDigest,
  scheduleSEReportedFactsSchema,
  type ScheduleSETaxYear,
} from '@/engines/tax/accuracy/phase3-schedule-se-reported-facts-contract';
import { scheduleSEReportedFactsQuerySchema, saveScheduleSEReportedFactsSchema } from '@/schemas/phase3-schedule-se-reported-facts.schemas';
import { loadFullProfile } from '@/services/profile/profile.service';
import { createAdminClient } from '@/services/supabase/admin';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import {
  loadScheduleSESourceDocument,
  verifyScheduleSESourceDocumentBytes,
  type ScheduleSESourceDocument,
} from '@/services/tax-engine/phase3-schedule-se-reported-facts-service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Row = Record<string, unknown>;

const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by,created_at';
const REVIEW_FIELDS = 'id,review_sequence,schedule_se_statement_id,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by,created_at';

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message, calculationPermitted: false, verifiedFactCount: 0 }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

function hasServiceKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function latestPerRecipient(rows: readonly Row[]): Row[] {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const recipient = String(row.recipient ?? '');
    const current = latest.get(recipient);
    if (!current || Number(row.statement_sequence) > Number(current.statement_sequence)) latest.set(recipient, row);
  }
  return [...latest.values()];
}

function latestReviewByStatement(rows: readonly Row[]): Map<string, Row> {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const statementId = String(row.schedule_se_statement_id ?? '');
    const current = latest.get(statementId);
    if (!current || Number(row.review_sequence) > Number(current.review_sequence)) latest.set(statementId, row);
  }
  return latest;
}

function observationMatches(review: Row | undefined, statementDigest: unknown): boolean {
  if (!review) return false;
  if (review.review_outcome === 'reviewer_matches_source') return review.observed_facts_sha256 === statementDigest;
  if (review.review_outcome === 'reviewer_conflicts_with_source') {
    return typeof review.observed_facts_sha256 === 'string'
      && /^[0-9a-f]{64}$/.test(review.observed_facts_sha256)
      && review.observed_facts_sha256 !== statementDigest;
  }
  return review.review_outcome === 'reviewer_unable_to_reconcile' && review.observed_facts_sha256 === null;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: scheduleSEReportedFactsQuerySchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const taxYear = payload.taxYear as ScheduleSETaxYear;
    const profile = await loadFullProfile(supabase, req.user.id, taxYear);
    if (!hasServiceKey()) {
      return NextResponse.json({
        taxYear,
        sourceState: SCHEDULE_SE_FORM_AUTHORITIES[taxYear].sourceState,
        statements: [],
        documents: [],
        blockers: ['Private Schedule SE source-document bytes cannot be verified because the server document service is unavailable.'],
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const admin = createAdminClient();
    const [statementRows, documents, reviewRows] = await Promise.all([
      readPersistedRows(supabase, 'tax_phase3_schedule_se_reported_facts', STATEMENT_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], { orderColumn: 'statement_sequence' }),
      readPersistedRows(admin, 'documents', 'id,user_id,file_name,storage_path,file_size,checksum_sha256', [
        { column: 'user_id', operator: 'eq', value: req.user.id },
      ]),
      readPersistedRows(supabase, 'tax_phase3_schedule_se_independent_reviews', REVIEW_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], { orderColumn: 'review_sequence' }),
    ]);
    const currentStatements = latestPerRecipient(statementRows as Row[]);
    const reviews = latestReviewByStatement(reviewRows as Row[]);
    const documentsById = new Map((documents as Row[]).map((document) => [String(document.id), document]));
    const statements: Row[] = [];
    for (const statement of currentStatements) {
      const parsed = scheduleSEReportedFactsSchema.safeParse(statement.reported_facts);
      const factsCurrent = parsed.success && parsed.data.taxYear === taxYear && parsed.data.recipient === statement.recipient
        && scheduleSEReportedFactsDigest({
          taxProfileId: profile.taxProfileId,
          sourceDocumentSha256: String(statement.source_document_sha256),
          sourcePageStart: Number(statement.source_page_start),
          sourcePageEnd: Number(statement.source_page_end),
          facts: parsed.data,
        }) === statement.reported_facts_sha256;
      const document = documentsById.get(String(statement.source_document_id));
      const sourceBytesCurrent = Boolean(factsCurrent && document && document.user_id === req.user.id
        && document.checksum_sha256 === statement.source_document_sha256
        && await verifyScheduleSESourceDocumentBytes(admin, document as unknown as ScheduleSESourceDocument, String(statement.source_document_sha256)));
      const review = reviews.get(String(statement.id));
      const currentReview = Boolean(factsCurrent && sourceBytesCurrent && review
        && review.recipient === statement.recipient
        && review.reported_facts_sha256 === statement.reported_facts_sha256
        && review.source_document_sha256 === statement.source_document_sha256
        && review.reviewer_role === 'tax-reviewer'
        && review.reviewed_by !== req.user.id
        && observationMatches(review, statement.reported_facts_sha256));
      statements.push({
        id: String(statement.id),
        sequence: Number(statement.statement_sequence),
        recipient: String(statement.recipient),
        facts: parsed.success ? parsed.data : null,
        sourceDocumentId: String(statement.source_document_id),
        sourceDocumentName: typeof document?.file_name === 'string' ? document.file_name : null,
        sourcePageStart: Number(statement.source_page_start),
        sourcePageEnd: Number(statement.source_page_end),
        sourceBytesCurrent,
        currentReview,
        reviewOutcome: currentReview ? String(review?.review_outcome) : review ? 'stale' : 'pending',
        createdAt: statement.created_at,
      });
    }
    const blockers = [
      ...(!statements.length ? ['No Schedule SE reported-facts statement has been recorded for this tax year.'] : []),
      ...(statements.some((statement) => !statement.sourceBytesCurrent) ? ['A current Schedule SE source document is missing, changed, or no longer owner-accessible.'] : []),
      ...(statements.some((statement) => statement.sourceBytesCurrent && !statement.currentReview) ? ['The latest Schedule SE reported facts are awaiting a current independent source comparison.'] : []),
      ...(taxYear === 2026 ? ['The retained 2026 Schedule SE form and instructions are drafts; captured facts remain calculation-disabled.'] : []),
      ['Independent transcription does not establish Schedule SE eligibility, optional-method eligibility, income classification, or tax calculation.'],
    ];
    return NextResponse.json({
      taxYear,
      sourceState: SCHEDULE_SE_FORM_AUTHORITIES[taxYear].sourceState,
      authority: SCHEDULE_SE_FORM_AUTHORITIES[taxYear],
      lineCatalog: SCHEDULE_SE_REPORTED_LINE_CATALOG[taxYear],
      statements,
      documents: (documents as Row[]).filter((document) => document.user_id === req.user.id && document.checksum_sha256 && document.storage_path)
        .map((document) => ({ id: String(document.id), fileName: String(document.file_name) })),
      blockers,
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: saveScheduleSEReportedFactsSchema, rateLimit: { max: 10, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const taxYear = payload.taxYear as ScheduleSETaxYear;
    const profile = await loadFullProfile(supabase, req.user.id, taxYear);
    if (!hasServiceKey()) return errorResponse('Private Schedule SE source verification is unavailable.', 503);
    const admin = createAdminClient();
    const document = await loadScheduleSESourceDocument(admin, payload.sourceDocumentId, req.user.id);
    if (!document?.checksum_sha256 || !await verifyScheduleSESourceDocumentBytes(admin, document, document.checksum_sha256)) {
      return errorResponse('The selected Schedule SE source document is missing, changed, too large, or not checksummed.', 409);
    }
    const facts = payload.facts;
    const digest = scheduleSEReportedFactsDigest({
      taxProfileId: profile.taxProfileId,
      sourceDocumentSha256: document.checksum_sha256,
      sourcePageStart: payload.sourcePageStart,
      sourcePageEnd: payload.sourcePageEnd,
      facts,
    });
    const { data, error } = await admin.from('tax_phase3_schedule_se_reported_facts').insert({
      tax_profile_id: profile.taxProfileId,
      tax_year: taxYear,
      recipient: facts.recipient,
      source_document_id: document.id,
      source_document_sha256: document.checksum_sha256,
      source_page_start: payload.sourcePageStart,
      source_page_end: payload.sourcePageEnd,
      reported_facts: facts,
      reported_facts_sha256: digest,
      created_by: req.user.id,
    }).select('id,statement_sequence,created_at').single();
    if (error) throw error;
    return NextResponse.json({
      saved: true,
      taxYear,
      sourceState: SCHEDULE_SE_FORM_AUTHORITIES[taxYear].sourceState,
      statement: { id: data.id, sequence: data.statement_sequence, factsDigest: digest, createdAt: data.created_at },
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
