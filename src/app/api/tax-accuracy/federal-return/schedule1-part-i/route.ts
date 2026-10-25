import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import {
  SCHEDULE1_FORM_AUTHORITIES,
  SCHEDULE1_PART_I_REPORTED_LINE_CATALOG,
  schedule1PartIReportedFactsDigest,
  schedule1PartIPersistedReportedFactsSchema,
  upgradeSchedule1PartIStoredFacts,
  type Schedule1TaxYear,
} from '@/engines/tax/accuracy/phase3-schedule1-part-i-reported-facts-contract';
import { schedule1PartIReportedFactsQuerySchema, saveSchedule1PartIReportedFactsSchema } from '@/schemas/phase3-schedule1-part-i-reported-facts.schemas';
import { loadFullProfile } from '@/services/profile/profile.service';
import { createAdminClient } from '@/services/supabase/admin';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import {
  loadSchedule1PartISourceDocument,
  schedule1PartIReportedFactsComplete,
  verifySchedule1PartISourceDocumentBytes,
  type Schedule1PartISourceDocument,
} from '@/services/tax-engine/phase3-schedule1-part-i-reported-facts-service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Row = Record<string, unknown>;
const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by,created_at';
const REVIEW_FIELDS = 'id,review_sequence,schedule1_statement_id,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by,created_at';

function hasServiceKey(): boolean { return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY); }
function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message, calculationPermitted: false, verifiedFactCount: 0 }, { status, headers: { 'Cache-Control': 'private, no-store' } });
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

function latestReviews(rows: readonly Row[]): Map<string, Row> {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const statementId = String(row.schedule1_statement_id ?? '');
    const current = latest.get(statementId);
    if (!current || Number(row.review_sequence) > Number(current.review_sequence)) latest.set(statementId, row);
  }
  return latest;
}

function reviewMatches(review: Row | undefined, digest: unknown, factsComplete: boolean): boolean {
  if (!review || !factsComplete) return false;
  if (review.review_outcome === 'reviewer_matches_source') return review.observed_facts_sha256 === digest;
  if (review.review_outcome === 'reviewer_conflicts_with_source') return typeof review.observed_facts_sha256 === 'string' && review.observed_facts_sha256 !== digest;
  return review.review_outcome === 'reviewer_unable_to_reconcile' && review.observed_facts_sha256 === null;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: schedule1PartIReportedFactsQuerySchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const taxYear = payload.taxYear as Schedule1TaxYear;
    const profile = await loadFullProfile(supabase, req.user.id, taxYear);
    const authority = SCHEDULE1_FORM_AUTHORITIES[taxYear];
    if (!hasServiceKey()) {
      return NextResponse.json({ taxYear, sourceState: authority.sourceState, statements: [], documents: [], blockers: ['Private Schedule 1 source bytes cannot be rehashed because the server document service is unavailable.'], calculationPermitted: false, verifiedFactCount: 0 }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const admin = createAdminClient();
    const [statementRows, documents, reviewRows] = await Promise.all([
      readPersistedRows(supabase, 'tax_phase3_schedule1_part_i_reported_facts', STATEMENT_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], { orderColumn: 'statement_sequence' }),
      readPersistedRows(admin, 'documents', 'id,user_id,file_name,storage_path,file_size,checksum_sha256', [
        { column: 'user_id', operator: 'eq', value: req.user.id },
      ]),
      readPersistedRows(supabase, 'tax_phase3_schedule1_part_i_independent_reviews', REVIEW_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], { orderColumn: 'review_sequence' }),
    ]);
    const currentStatements = latestPerRecipient(statementRows as Row[]);
    const documentsById = new Map((documents as Row[]).map((document) => [String(document.id), document]));
    const reviewsByStatement = latestReviews(reviewRows as Row[]);
    const statements: Row[] = [];
    for (const statement of currentStatements) {
      const parsed = schedule1PartIPersistedReportedFactsSchema.safeParse(statement.reported_facts);
      const factsCurrent = parsed.success && parsed.data.taxYear === taxYear && parsed.data.recipient === statement.recipient
        && schedule1PartIReportedFactsDigest({
          taxProfileId: profile.taxProfileId,
          sourceDocumentSha256: String(statement.source_document_sha256),
          sourcePageStart: Number(statement.source_page_start),
          sourcePageEnd: Number(statement.source_page_end),
        facts: parsed.data,
        }) === statement.reported_facts_sha256;
      const document = documentsById.get(String(statement.source_document_id));
      const sourceBytesCurrent = Boolean(factsCurrent && document && document.user_id === req.user.id
        && document.checksum_sha256 === statement.source_document_sha256
        && await verifySchedule1PartISourceDocumentBytes(admin, document as unknown as Schedule1PartISourceDocument, String(statement.source_document_sha256)));
      const review = reviewsByStatement.get(String(statement.id));
      const currentReview = Boolean(sourceBytesCurrent && review
        && review.recipient === statement.recipient
        && review.reported_facts_sha256 === statement.reported_facts_sha256
        && review.source_document_sha256 === statement.source_document_sha256
        && review.reviewer_role === 'tax-reviewer'
        && review.reviewed_by !== req.user.id
        && reviewMatches(review, statement.reported_facts_sha256, parsed.success && schedule1PartIReportedFactsComplete(parsed.data)));
      statements.push({
        id: String(statement.id),
        sequence: Number(statement.statement_sequence),
        recipient: String(statement.recipient),
        facts: parsed.success ? upgradeSchedule1PartIStoredFacts(parsed.data) : null,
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
      ...(!statements.length ? ['No Schedule 1 Part I/II reported-facts statement is recorded for this tax year.'] : []),
      ...(statements.some((statement) => !statement.sourceBytesCurrent) ? ['A current Schedule 1 source document is missing, changed, or no longer owner-accessible.'] : []),
      ...(statements.some((statement) => statement.sourceBytesCurrent && !statement.currentReview) ? ['The latest Schedule 1 Part I/II transcription is awaiting a current independent source comparison.'] : []),
      ...(taxYear === 2026 ? ['The retained 2026 Schedule 1 is an IRS draft; captured facts remain calculation-disabled.'] : []),
      ['Schedule 1 transcription includes the Form 1099-K header amount and annual form fields but does not establish eligibility, complete source coverage, income classification, or tax treatment. Line 19b SSN values are not stored, so exact SSN correctness is not checked.'],
    ];
    return NextResponse.json({
      taxYear,
      sourceState: authority.sourceState,
      authority,
      lineCatalog: SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear],
      statements,
      documents: (documents as Row[]).filter((document) => document.user_id === req.user.id && document.checksum_sha256 && document.storage_path)
        .map((document) => ({ id: String(document.id), fileName: String(document.file_name) })),
      blockers,
      calculationPermitted: false,
      verifiedFactCount: 0,
      additionalIncomeCents: null,
      adjustedGrossIncomeCents: null,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: saveSchedule1PartIReportedFactsSchema, rateLimit: { max: 10, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const taxYear = payload.taxYear as Schedule1TaxYear;
    const profile = await loadFullProfile(supabase, req.user.id, taxYear);
    if (!hasServiceKey()) return errorResponse('Private Schedule 1 source verification is unavailable.', 503);
    const admin = createAdminClient();
    const document = await loadSchedule1PartISourceDocument(admin, payload.sourceDocumentId, req.user.id);
    if (!document?.checksum_sha256 || !await verifySchedule1PartISourceDocumentBytes(admin, document, document.checksum_sha256)) {
      return errorResponse('The selected Schedule 1 source document is missing, changed, too large, or not checksummed.', 409);
    }
    const facts = payload.facts;
    const digest = schedule1PartIReportedFactsDigest({
      taxProfileId: profile.taxProfileId,
      sourceDocumentSha256: document.checksum_sha256,
      sourcePageStart: payload.sourcePageStart,
      sourcePageEnd: payload.sourcePageEnd,
      facts,
    });
    const { data, error } = await admin.from('tax_phase3_schedule1_part_i_reported_facts').insert({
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
    return NextResponse.json({ saved: true, taxYear, sourceState: SCHEDULE1_FORM_AUTHORITIES[taxYear].sourceState, statement: { id: data.id, sequence: data.statement_sequence, factsDigest: digest, createdAt: data.created_at }, calculationPermitted: false, verifiedFactCount: 0, additionalIncomeCents: null, adjustedGrossIncomeCents: null }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
