import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import {
  bindCrpPaymentTimingSources,
  crpPaymentTimingDigest,
  crpPaymentTimingFactsSchema,
  hasCompleteCrpEventTranscription,
  PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES,
  type CrpPaymentTimingTaxYear,
} from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';
import {
  crpPaymentTimingReviewerQueueQuerySchema,
  crpPaymentTimingReviewerSubmissionSchema,
} from '@/schemas/phase3-crp-payment-timing.schemas';
import { createAdminClient } from '@/services/supabase/admin';
import { loadOwnedCrpPaymentTimingDocuments } from '@/services/tax-engine/persisted-phase3-crp-payment-timing-service';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Row = Record<string, unknown>;
type Year = CrpPaymentTimingTaxYear;
const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,payment_facts,payment_facts_sha256,coverage_document_sha256,created_by,created_at';
const REVIEW_FIELDS = 'id,review_sequence,payment_timing_statement_id,payment_facts_sha256,observed_payment_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by,created_at';

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message, calculationPermitted: false, verifiedFactCount: 0 }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

function isResponse(value: unknown): value is NextResponse {
  return value instanceof NextResponse;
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

function latestStatementsByProfile(rows: readonly Row[]): Row[] {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    const profileId = String(row.tax_profile_id ?? '');
    const current = latest.get(profileId);
    if (!current || Number(row.statement_sequence) > Number(current.statement_sequence)) latest.set(profileId, row);
  }
  return [...latest.values()];
}

function latestReviewForStatement(rows: readonly Row[], statementId: string): Row | null {
  return rows.reduce<Row | null>((current, row) => row.payment_timing_statement_id !== statementId
    ? current
    : !current || Number(row.review_sequence) > Number(current.review_sequence) ? row : current, null);
}

function sourceBindings(facts: ReturnType<typeof crpPaymentTimingFactsSchema.parse>) {
  return [
    { key: 'coverage', sourceKind: 'coverage', sourceRecordId: '', documentId: facts.coverageSource.documentId, pageStart: facts.coverageSource.pageStart, pageEnd: facts.coverageSource.pageEnd },
    ...facts.events.flatMap((event) => [
      { key: `${event.eventId}:payment`, sourceKind: event.sourceKind, sourceRecordId: event.sourceRecordId, documentId: event.paymentSource.documentId, pageStart: event.paymentSource.pageStart, pageEnd: event.paymentSource.pageEnd },
      ...(event.benefitStatusSource ? [{ key: `${event.eventId}:benefit`, sourceKind: event.sourceKind, sourceRecordId: event.sourceRecordId, documentId: event.benefitStatusSource.documentId, pageStart: event.benefitStatusSource.pageStart, pageEnd: event.benefitStatusSource.pageEnd }] : []),
    ]),
  ].sort((left, right) => left.key.localeCompare(right.key));
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: crpPaymentTimingReviewerQueueQuerySchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    const admin = createAdminClient();
    const year = payload.taxYear as Year;
    const [allStatements, allReviews] = await Promise.all([
      readPersistedRows(admin, 'tax_phase3_crp_payment_timing_statements', STATEMENT_FIELDS,
        [{ column: 'tax_year', operator: 'eq', value: year }], { orderColumn: 'statement_sequence' }),
      readPersistedRows(admin, 'tax_phase3_crp_payment_timing_reviews', REVIEW_FIELDS,
        [{ column: 'tax_year', operator: 'eq', value: year }], { orderColumn: 'review_sequence' }),
    ]);
    const latest = latestStatementsByProfile(allStatements);
    const profileIds = [...new Set(latest.map((statement) => String(statement.tax_profile_id)))].sort();
    const afterIds = payload.afterProfileId ? profileIds.filter((id) => id > payload.afterProfileId!) : profileIds;
    const pageIds = afterIds.slice(0, 10);
    const pageRows = latest.filter((statement) => pageIds.includes(String(statement.tax_profile_id)));
    const nextCursor = afterIds.length > pageIds.length ? pageIds.at(-1) ?? null : null;
    const profilesResult = pageIds.length
      ? await admin.from('tax_profiles').select('id,user_id,tax_year').in('id', pageIds)
      : { data: [], error: null };
    if (profilesResult.error) throw profilesResult.error;
    const profiles = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
    const records: Row[] = [];
    let suppressedRecordCount = 0;
    for (const statement of pageRows) {
      const profile = profiles.get(String(statement.tax_profile_id));
      const factsParsed = crpPaymentTimingFactsSchema.safeParse(statement.payment_facts);
      if (!profile || profile.tax_year !== year || profile.user_id !== statement.created_by
        || profile.user_id === actor.actorId || statement.tax_year !== year || !factsParsed.success
        || crpPaymentTimingDigest({ taxProfileId: String(statement.tax_profile_id), facts: factsParsed.data }) !== statement.payment_facts_sha256
        || factsParsed.data.coverageSource.documentSha256 !== statement.coverage_document_sha256) {
        suppressedRecordCount += 1;
        continue;
      }
      const documents = await loadOwnedCrpPaymentTimingDocuments(admin, profile.user_id, factsParsed.data);
      if (!documents) { suppressedRecordCount += 1; continue; }
      const signedSources: Row[] = [];
      for (const [documentId, document] of documents) {
        if (typeof document.storage_path !== 'string') { signedSources.length = 0; break; }
        const signed = await admin.storage.from('documents').createSignedUrl(document.storage_path, 300);
        if (signed.error || !signed.data?.signedUrl) { signedSources.length = 0; break; }
        signedSources.push({ documentId, fileName: document.file_name, signedUrl: signed.data.signedUrl });
      }
      if (signedSources.length !== documents.size) { suppressedRecordCount += 1; continue; }
      const review = latestReviewForStatement(allReviews, String(statement.id));
      records.push({
        statementId: statement.id,
        statementSequence: statement.statement_sequence,
        taxProfileId: statement.tax_profile_id,
        taxYear: year,
        facts: factsParsed.data,
        factsSha256: statement.payment_facts_sha256,
        sources: signedSources,
        reviewOutcome: review?.review_outcome ?? 'pending',
        canReview: hasCompleteCrpEventTranscription(factsParsed.data),
      });
    }
    return NextResponse.json({
      taxYear: year,
      records,
      nextCursor,
      suppressedRecordCount,
      authority: PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES[year],
      draftOnly: year === 2026,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: crpPaymentTimingReviewerSubmissionSchema, rateLimit: { max: 15, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    const admin = createAdminClient();
    const statementResult = await admin.from('tax_phase3_crp_payment_timing_statements')
      .select(STATEMENT_FIELDS).eq('id', payload.statementId).maybeSingle();
    if (statementResult.error) throw statementResult.error;
    const statement = statementResult.data;
    if (!statement) return errorResponse('The CRP payment timing statement was not found.', 404);
    const profileResult = await admin.from('tax_profiles').select('id,user_id,tax_year').eq('id', statement.tax_profile_id).maybeSingle();
    if (profileResult.error) throw profileResult.error;
    const profile = profileResult.data;
    const factsParsed = crpPaymentTimingFactsSchema.safeParse(statement.payment_facts);
    if (!profile || profile.tax_year !== statement.tax_year || profile.user_id !== statement.created_by
      || profile.user_id === actor.actorId || !factsParsed.success
      || statement.payment_facts_sha256 !== crpPaymentTimingDigest({ taxProfileId: statement.tax_profile_id, facts: factsParsed.data })
      || statement.coverage_document_sha256 !== factsParsed.data.coverageSource.documentSha256) {
      return errorResponse('The owner, year, or reported CRP payment timing statement is no longer current.', 409);
    }
    const currentRows = await readPersistedRows(admin, 'tax_phase3_crp_payment_timing_statements', 'id,statement_sequence', [
      { column: 'tax_profile_id', operator: 'eq', value: statement.tax_profile_id },
      { column: 'tax_year', operator: 'eq', value: statement.tax_year },
    ], { orderColumn: 'statement_sequence' });
    const current = currentRows.reduce<Row | null>((latest, row) => !latest || Number(row.statement_sequence) > Number(latest.statement_sequence) ? row : latest, null);
    if (current?.id !== statement.id) return errorResponse('Reviews may only be submitted for the latest CRP payment timing revision.', 409);
    const documents = await loadOwnedCrpPaymentTimingDocuments(admin, profile.user_id, factsParsed.data);
    if (!documents) return errorResponse('A CRP payment or Social Security evidence source is no longer current or cannot be re-hashed.', 409);

    let observedDigest: string | null = null;
    if (payload.observedFacts) {
      if (payload.observedFacts.taxYear !== statement.tax_year) return errorResponse('Independent CRP payment timing observations must use the same tax year as the owner statement.', 400);
      const checksums = new Map([...documents].map(([id, document]) => [id, String(document.checksum_sha256)]));
      const observedFacts = bindCrpPaymentTimingSources(payload.observedFacts, checksums);
      if (JSON.stringify(sourceBindings(factsParsed.data)) !== JSON.stringify(sourceBindings(observedFacts))) {
        return errorResponse('Independent CRP observations must use the exact event identities and source documents and page ranges attached to the current owner statement.', 400);
      }
      observedDigest = crpPaymentTimingDigest({ taxProfileId: statement.tax_profile_id, facts: observedFacts });
      if ((payload.outcome === 'reviewer_matches_source' && observedDigest !== statement.payment_facts_sha256)
        || (payload.outcome === 'reviewer_conflicts_with_source' && observedDigest === statement.payment_facts_sha256)) {
        return errorResponse('The independent CRP payment timing observation digest does not support the selected review outcome.', 400);
      }
      if (payload.outcome === 'reviewer_matches_source' && !hasCompleteCrpEventTranscription(factsParsed.data)) {
        return errorResponse('A source-match review requires complete payment dates, amounts, recipient attribution, and evidence-backed benefit status for every event.', 409);
      }
    }
    const { data, error } = await admin.from('tax_phase3_crp_payment_timing_reviews').insert({
      payment_timing_statement_id: statement.id,
      tax_profile_id: statement.tax_profile_id,
      tax_year: statement.tax_year,
      payment_facts_sha256: statement.payment_facts_sha256,
      observed_payment_facts_sha256: observedDigest,
      coverage_document_sha256: statement.coverage_document_sha256,
      review_outcome: payload.outcome,
      reviewer_role: actor.role,
      reviewed_by: actor.actorId,
    }).select('id,review_sequence,review_outcome,created_at').single();
    if (error) throw error;
    return NextResponse.json({
      saved: true,
      review: data,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
