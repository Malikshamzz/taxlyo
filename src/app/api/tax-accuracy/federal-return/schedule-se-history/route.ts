import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import { loadFullProfile } from '@/services/profile/profile.service';
import { createAdminClient } from '@/services/supabase/admin';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import {
  scheduleSEActualPriorYearEarningsCents,
  scheduleSENonfarmOptionalMethodUsed,
  scheduleSEOptionalMethodHistoryFactsComplete,
  scheduleSEOptionalMethodHistoryFactsDigest,
  scheduleSEOptionalMethodHistoryFactsSchema,
  SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR,
  type OptionalMethodTargetTaxYear,
  type ScheduleSEHistoryRecipient,
} from '@/engines/tax/accuracy/phase3-schedule-se-optional-method-history-contract';
import {
  scheduleSEOptionalMethodHistoryQuerySchema,
  saveScheduleSEOptionalMethodHistorySchema,
} from '@/schemas/phase3-schedule-se-optional-method-history.schemas';
import {
  loadScheduleSESourceDocument,
  verifyScheduleSESourceDocumentBytes,
  type ScheduleSESourceDocument,
} from '@/services/tax-engine/phase3-schedule-se-reported-facts-service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Row = Record<string, unknown>;
const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by,created_at';
const REVIEW_FIELDS = 'id,review_sequence,history_statement_id,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by,created_at';

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message, calculationPermitted: false, verifiedFactCount: 0 }, {
    status, headers: { 'Cache-Control': 'private, no-store' },
  });
}

function latestStatements(rows: readonly Row[]): Row[] {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const key = `${String(row.history_tax_year)}:${String(row.recipient)}`;
    const current = latest.get(key);
    if (!current || Number(row.statement_sequence) > Number(current.statement_sequence)) latest.set(key, row);
  }
  return [...latest.values()].sort((a, b) => Number(a.history_tax_year) - Number(b.history_tax_year));
}

function latestReviews(rows: readonly Row[]): Map<string, Row> {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const statementId = String(row.history_statement_id ?? '');
    const current = latest.get(statementId);
    if (!current || Number(row.review_sequence) > Number(current.review_sequence)) latest.set(statementId, row);
  }
  return latest;
}

function observationMatches(review: Row | undefined, digest: unknown): boolean {
  if (!review) return false;
  if (review.review_outcome === 'reviewer_matches_source') return review.observed_facts_sha256 === digest;
  if (review.review_outcome === 'reviewer_conflicts_with_source') return typeof review.observed_facts_sha256 === 'string'
    && /^[0-9a-f]{64}$/.test(review.observed_facts_sha256) && review.observed_facts_sha256 !== digest;
  return review.review_outcome === 'reviewer_unable_to_reconcile' && review.observed_facts_sha256 === null;
}

function yearList(start: number, end: number): number[] {
  return end < start ? [] : Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: scheduleSEOptionalMethodHistoryQuerySchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const taxYear = payload.taxYear as OptionalMethodTargetTaxYear;
    const profile = await loadFullProfile(supabase, req.user.id, taxYear);
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json({ taxYear, statements: [], documents: [], coverage: [], blockers: ['Private Schedule SE history documents cannot be verified because the server document service is unavailable.'], calculationPermitted: false, verifiedFactCount: 0 }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const admin = createAdminClient();
    const [statementRows, documentRows, reviewRows] = await Promise.all([
      readPersistedRows(supabase, 'tax_phase3_schedule_se_optional_method_history', STATEMENT_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], { orderColumn: 'statement_sequence' }),
      readPersistedRows(admin, 'documents', 'id,user_id,file_name,storage_path,file_size,checksum_sha256', [
        { column: 'user_id', operator: 'eq', value: req.user.id },
      ]),
      readPersistedRows(supabase, 'tax_phase3_schedule_se_optional_method_history_reviews', REVIEW_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], { orderColumn: 'review_sequence' }),
    ]);
    const current = latestStatements(statementRows as Row[]);
    const reviews = latestReviews(reviewRows as Row[]);
    const docs = new Map((documentRows as Row[]).map((row) => [String(row.id), row]));
    const statements: Row[] = [];
    const currentByRecipientYear = new Map<string, { facts: unknown; current: boolean; reviewCurrent: boolean; reviewOutcome: string }>();
    for (const row of current) {
      const parsed = scheduleSEOptionalMethodHistoryFactsSchema.safeParse(row.reported_facts);
      const factsCurrent = parsed.success && parsed.data.taxYear === taxYear
        && parsed.data.historyTaxYear === Number(row.history_tax_year)
        && parsed.data.recipient === row.recipient
        && parsed.data.historyCoverageStartTaxYear === SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR
        && scheduleSEOptionalMethodHistoryFactsDigest({
          taxProfileId: profile.taxProfileId,
          sourceDocumentSha256: String(row.source_document_sha256),
          sourcePageStart: Number(row.source_page_start),
          sourcePageEnd: Number(row.source_page_end),
          facts: parsed.data,
        }) === row.reported_facts_sha256;
      const doc = docs.get(String(row.source_document_id));
      const sourceBytesCurrent = Boolean(factsCurrent && doc && doc.user_id === req.user.id
        && doc.checksum_sha256 === row.source_document_sha256
        && await verifyScheduleSESourceDocumentBytes(admin, doc as unknown as ScheduleSESourceDocument, String(row.source_document_sha256)));
      const review = reviews.get(String(row.id));
      const reviewCurrent = Boolean(factsCurrent && sourceBytesCurrent && review
        && review.recipient === row.recipient
        && review.reported_facts_sha256 === row.reported_facts_sha256
        && review.source_document_sha256 === row.source_document_sha256
        && review.reviewer_role === 'tax-reviewer'
        && review.reviewed_by !== req.user.id
        && observationMatches(review, row.reported_facts_sha256));
      const reviewOutcome = reviewCurrent ? String(review?.review_outcome) : review ? 'stale' : 'pending';
      const recipient = String(row.recipient);
      if (recipient === 'primary' || recipient === 'spouse') {
        currentByRecipientYear.set(`${recipient}:${Number(row.history_tax_year)}`, {
          facts: parsed.success ? parsed.data : null, current: sourceBytesCurrent, reviewCurrent,
          reviewOutcome,
        });
      }
      statements.push({
        id: String(row.id), sequence: Number(row.statement_sequence), historyTaxYear: Number(row.history_tax_year),
        recipient, facts: parsed.success ? parsed.data : null,
        sourceDocumentId: String(row.source_document_id), sourceDocumentName: typeof doc?.file_name === 'string' ? doc.file_name : null,
        sourcePageStart: Number(row.source_page_start), sourcePageEnd: Number(row.source_page_end),
        sourceBytesCurrent, currentReview: reviewCurrent, reviewOutcome, createdAt: row.created_at,
      });
    }

    const coverage: Row[] = (['primary','spouse'] as const).map((recipient: ScheduleSEHistoryRecipient) => {
      const requiredYears = yearList(SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR, taxYear - 1);
      const missingHistoryYears: number[] = [];
      const staleHistoryYears: number[] = [];
      const unreviewedHistoryYears: number[] = [];
      const nonfiledYears: number[] = [];
      const verifiedPriorUseYears: number[] = [];
      for (const historyTaxYear of requiredYears) {
        const item = currentByRecipientYear.get(`${recipient}:${historyTaxYear}`);
        if (!item) { missingHistoryYears.push(historyTaxYear); continue; }
        if (!item.current) staleHistoryYears.push(historyTaxYear);
        if (!item.reviewCurrent || item.reviewOutcome !== 'reviewer_matches_source') unreviewedHistoryYears.push(historyTaxYear);
        const facts = item.facts;
        if (facts && typeof facts === 'object') {
          const filed = (facts as Record<string, unknown>).scheduleSEFiled;
          if (filed === 'not_filed') nonfiledYears.push(historyTaxYear);
          if (item.current && item.reviewCurrent && item.reviewOutcome === 'reviewer_matches_source'
            && scheduleSENonfarmOptionalMethodUsed(facts) === true) verifiedPriorUseYears.push(historyTaxYear);
        }
      }
      const immediatelyPriorYears = yearList(taxYear - 3, taxYear - 1);
      const earnings: { taxYear: number; actualNetEarningsCents: number | null; qualifiesAt400: boolean | null }[] = immediatelyPriorYears.map((year) => {
        const item = currentByRecipientYear.get(`${recipient}:${year}`);
        if (!item?.current || !item.reviewCurrent || item.reviewOutcome !== 'reviewer_matches_source') return { taxYear: year, actualNetEarningsCents: null, qualifiesAt400: null };
        const amount = scheduleSEActualPriorYearEarningsCents(item.facts);
        return { taxYear: year, actualNetEarningsCents: amount, qualifiesAt400: amount === null ? null : amount >= 40_000 };
      });
      const earningsTest = earnings.every((record) => record.qualifiesAt400 !== null)
        ? (earnings.filter((record) => record.qualifiesAt400).length >= 2 ? 'met_by_transcribed_schedule_se' : 'not_met_by_transcribed_schedule_se')
        : 'unresolved';
      return {
        recipient,
        coverageStartTaxYear: SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR,
        coverageEndTaxYear: taxYear - 1,
        requiredHistoryYearCount: requiredYears.length,
        currentSourceYearCount: requiredYears.length - missingHistoryYears.length - staleHistoryYears.length,
        currentIndependentMatchYearCount: requiredYears.length - missingHistoryYears.length - unreviewedHistoryYears.length,
        missingHistoryYears, staleHistoryYears, unreviewedHistoryYears, nonfiledYears,
        documentedNonfarmOptionalMethodYearsUsedSince1990: verifiedPriorUseYears.length,
        documentedNonfarmOptionalMethodUseTaxYearsSince1990: verifiedPriorUseYears,
        lifetimeNonfarmOptionalMethodUseCount: null,
        priorThreeYearEarningsTest: earningsTest,
        priorThreeYears: earnings,
      };
    });
    const blockers = [
      ...(current.length === 0 ? ['No source-linked Schedule SE history rows are recorded for this tax year.'] : []),
      ...(coverage.some((item) => (item.missingHistoryYears as number[]).length > 0) ? ['The nonfarm optional method has a five-year lifetime limit; missing 1990–target-year source records prevent a complete documented-use lower bound for this retained period.'] : []),
      ...(coverage.some((item) => (item.staleHistoryYears as number[]).length > 0) ? ['Some Schedule SE history source documents or owner/year fact digests are stale.'] : []),
      ...(coverage.some((item) => (item.unreviewedHistoryYears as number[]).length > 0) ? ['Every required Schedule SE history year needs a current independent source match.'] : []),
      ...(coverage.some((item) => (item.nonfiledYears as number[]).some((year) => year >= taxYear - 3)) ? ['A prior year without a filed Schedule SE does not establish actual self-employment earnings for the prior-three-year $400 test.'] : []),
      'The retained use-history ledger starts in 1990. IRS limits the nonfarm optional method to five years over a lifetime, so any pre-1990 use remains unresolved and the lifetime use count cannot be determined from this ledger.',
      ...(taxYear === 2026 ? ['2026 Schedule SE source materials are drafts; this history evidence cannot enable a 2026 calculation.'] : []),
      'History transcription and source matching do not by themselves determine optional-method eligibility or authorize calculation; Schedule SE line 4a is shown only as a source-reported actual-earnings observation.',
    ];
    return NextResponse.json({
      taxYear, coverage, statements,
      documents: (documentRows as Row[]).filter((row) => row.user_id === req.user.id && row.checksum_sha256 && row.storage_path)
        .map((row) => ({ id: String(row.id), fileName: String(row.file_name) })),
      blockers: [...new Set(blockers)], calculationPermitted: false, verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: saveScheduleSEOptionalMethodHistorySchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const taxYear = payload.taxYear as OptionalMethodTargetTaxYear;
    const profile = await loadFullProfile(supabase, req.user.id, taxYear);
    const facts = payload.facts;
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return errorResponse('Private Schedule SE history source verification is unavailable.', 503);
    if (facts.recipient === 'unresolved' || !scheduleSEOptionalMethodHistoryFactsComplete(facts)) {
      return errorResponse('Resolve the recipient and transcribe each historical Schedule SE line before saving.', 400);
    }
    const admin = createAdminClient();
    const document = await loadScheduleSESourceDocument(admin, payload.sourceDocumentId, req.user.id);
    if (!document?.checksum_sha256 || !await verifyScheduleSESourceDocumentBytes(admin, document, document.checksum_sha256)) {
      return errorResponse('The selected history source document is missing, changed, too large, or not checksummed.', 409);
    }
    const digest = scheduleSEOptionalMethodHistoryFactsDigest({
      taxProfileId: profile.taxProfileId, sourceDocumentSha256: document.checksum_sha256,
      sourcePageStart: payload.sourcePageStart, sourcePageEnd: payload.sourcePageEnd, facts,
    });
    const { data, error } = await admin.from('tax_phase3_schedule_se_optional_method_history').insert({
      tax_profile_id: profile.taxProfileId, tax_year: taxYear, history_tax_year: facts.historyTaxYear,
      recipient: facts.recipient, source_document_id: document.id, source_document_sha256: document.checksum_sha256,
      source_page_start: payload.sourcePageStart, source_page_end: payload.sourcePageEnd,
      reported_facts: facts, reported_facts_sha256: digest, created_by: req.user.id,
    }).select('id,statement_sequence,created_at').single();
    if (error) throw error;
    return NextResponse.json({
      saved: true, taxYear,
      statement: { id: data.id, sequence: data.statement_sequence, historyTaxYear: facts.historyTaxYear, factsDigest: digest, createdAt: data.created_at },
      calculationPermitted: false, verifiedFactCount: 0,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
