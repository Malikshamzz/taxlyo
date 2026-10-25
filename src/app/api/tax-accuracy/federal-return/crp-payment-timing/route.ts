import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import {
  bindCrpPaymentTimingSources,
  crpPaymentTimingDigest,
  crpPaymentTimingFactsSchema,
  crpPaymentTimingInputSources,
  hasCompleteCrpEventTranscription,
  assessCrpPaymentTimingAmountReconciliation,
  PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES,
  type CrpPaymentTimingTaxYear,
} from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';
import {
  crpPaymentTimingQuerySchema,
  saveCrpPaymentTimingSchema,
} from '@/schemas/phase3-crp-payment-timing.schemas';
import { loadFullProfile } from '@/services/profile/profile.service';
import { createAdminClient } from '@/services/supabase/admin';
import { loadOwnedCrpPaymentTimingDocuments } from '@/services/tax-engine/persisted-phase3-crp-payment-timing-service';
import {
  createUnavailableCrpPaymentTimingSourceOptions,
  loadCurrentCrpPaymentTimingSourceOptions,
} from '@/services/tax-engine/phase3-crp-payment-timing-source-service';
import { verifyPhase3PrivateDocumentBytes } from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import { readPersistedRows, readPersistedRowsForValueChunks } from '@/services/tax-engine/persisted-row-pagination';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Row = Record<string, unknown>;
type Year = CrpPaymentTimingTaxYear;
const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,payment_facts,payment_facts_sha256,coverage_document_sha256,created_by,created_at';
const REVIEW_FIELDS = 'id,review_sequence,payment_timing_statement_id,payment_facts_sha256,observed_payment_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by,created_at';
const DOCUMENT_FIELDS = 'id,user_id,file_name,storage_path,file_size,checksum_sha256';

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message, calculationPermitted: false, verifiedFactCount: 0 }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

function hasServiceKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function latestBySequence(rows: readonly Row[]): Row | null {
  return rows.reduce<Row | null>((latest, row) => !latest || Number(row.statement_sequence) > Number(latest.statement_sequence) ? row : latest, null);
}

function reviewObservationMatches(review: Row | null, statementDigest: unknown): boolean {
  if (!review) return false;
  if (review.review_outcome === 'reviewer_matches_source') return review.observed_payment_facts_sha256 === statementDigest;
  if (review.review_outcome === 'reviewer_conflicts_with_source') {
    return typeof review.observed_payment_facts_sha256 === 'string'
      && /^[0-9a-f]{64}$/.test(review.observed_payment_facts_sha256)
      && review.observed_payment_facts_sha256 !== statementDigest;
  }
  return review.review_outcome === 'reviewer_unable_to_reconcile' && review.observed_payment_facts_sha256 === null;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: crpPaymentTimingQuerySchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const taxYear = payload.taxYear as Year;
    const profile = await loadFullProfile(supabase, req.user.id, taxYear);
    if (!hasServiceKey()) {
      const unavailableSources = createUnavailableCrpPaymentTimingSourceOptions();
      return NextResponse.json({
        taxYear,
        sourceState: PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES[taxYear].sourceState,
        status: 'unavailable',
        statement: null,
        documents: [],
        sourceOptions: unavailableSources,
        sourceAmountReconciliation: assessCrpPaymentTimingAmountReconciliation({ facts: null, sources: unavailableSources }),
        blockers: ['Private CRP payment and Social Security source bytes cannot be checked because the server document service is unavailable.'],
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const admin = createAdminClient();
    const sourceOptions = await loadCurrentCrpPaymentTimingSourceOptions({ supabase, admin, taxProfileId: profile.taxProfileId, ownerUserId: req.user.id, taxYear });
    const [statementRows, docs] = await Promise.all([
      readPersistedRows(supabase, 'tax_phase3_crp_payment_timing_statements', STATEMENT_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], { orderColumn: 'statement_sequence' }),
      readPersistedRows(admin, 'documents', 'id,user_id,file_name,storage_path,file_size,checksum_sha256', [
        { column: 'user_id', operator: 'eq', value: req.user.id },
      ]),
    ]);
    const latest = latestBySequence(statementRows);
    let facts: ReturnType<typeof crpPaymentTimingFactsSchema.parse> | null = null;
    let sourceBytesCurrent = false;
    let digestCurrent = false;
    let latestReview: Row | null = null;
    if (latest) {
      const parsed = crpPaymentTimingFactsSchema.safeParse(latest.payment_facts);
      facts = parsed.success ? parsed.data : null;
      if (facts) sourceBytesCurrent = Boolean(await loadOwnedCrpPaymentTimingDocuments(admin, req.user.id, facts));
      digestCurrent = Boolean(facts && crpPaymentTimingDigest({ taxProfileId: profile.taxProfileId, facts }) === latest.payment_facts_sha256);
      const reviewRows = await readPersistedRows(supabase, 'tax_phase3_crp_payment_timing_reviews', REVIEW_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], { orderColumn: 'review_sequence' });
      latestReview = reviewRows.reduce<Row | null>((current, row) => row.payment_timing_statement_id !== latest.id
        ? current
        : !current || Number(row.review_sequence) > Number(current.review_sequence) ? row : current, null);
    }
    const completeTranscription = facts ? hasCompleteCrpEventTranscription(facts) : false;
    const sourceAmountReconciliation = assessCrpPaymentTimingAmountReconciliation({ facts, sources: sourceOptions });
    const currentReview = Boolean(latest && latestReview && digestCurrent && sourceBytesCurrent && completeTranscription
      && latestReview.payment_facts_sha256 === latest.payment_facts_sha256
      && latestReview.coverage_document_sha256 === latest.coverage_document_sha256
      && latestReview.reviewer_role === 'tax-reviewer'
      && latestReview.reviewed_by !== req.user.id
      && reviewObservationMatches(latestReview, latest.payment_facts_sha256));
    const reviewOutcome = currentReview ? String(latestReview?.review_outcome ?? 'pending') : latestReview ? 'stale' : 'pending';
    const blockers = [
      'These source-amount checks are review-only and do not determine Schedule SE line 1b.',
      ...sourceAmountReconciliation.blockers,
      ...(!sourceOptions.farmActivityInventoryCurrent ? ['The current farm activity inventory is unavailable or stale; Schedule F CRP events cannot yet be linked to an active farm activity.'] : []),
      ...(!sourceOptions.farmPartnershipInventoryCurrent ? ['The current farm partnership K-1 inventory is unavailable or stale; K-1 CRP events cannot yet be linked to an active box 20 code AQ entry.'] : []),
      ...(facts?.coverageStatus === 'unresolved' ? ['CRP payment source coverage is unresolved.'] : []),
      ...(latest && !sourceBytesCurrent ? ['A CRP payment or benefit source document is missing, changed, or no longer owner-accessible.'] : []),
      ...(latest && !digestCurrent ? ['The current CRP timing fact digest is invalid.'] : []),
      ...(latest && completeTranscription && !currentReview ? ['The latest complete CRP timing fact set is awaiting independent source review.'] : []),
      ...(taxYear === 2026 ? ['The 2026 Schedule SE source materials are draft-only; any captured facts remain calculation-disabled.'] : []),
      ...(!latest ? ['No CRP payment timing statement has been recorded. Confirm no payments or record each source event.'] : []),
    ];
    return NextResponse.json({
      taxYear,
      sourceState: PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES[taxYear].sourceState,
      authority: PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES[taxYear],
      status: facts?.coverageStatus ?? 'not_reported',
      statement: latest ? {
        id: String(latest.id),
        sequence: Number(latest.statement_sequence),
        facts: facts,
        sourceBytesCurrent,
        currentReview,
        reviewOutcome,
        createdAt: latest.created_at,
      } : null,
      documents: docs.filter((doc) => doc.user_id === req.user.id && doc.checksum_sha256 && doc.storage_path)
        .map((doc) => ({ id: String(doc.id), fileName: String(doc.file_name) })),
      sourceOptions,
      sourceAmountReconciliation,
      blockers: [...new Set(blockers)],
      currentMatch: currentReview && facts?.coverageStatus.startsWith('complete_') === true && reviewOutcome === 'reviewer_matches_source',
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: saveCrpPaymentTimingSchema, rateLimit: { max: 10, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const taxYear = payload.facts.taxYear as Year;
    const profile = await loadFullProfile(supabase, req.user.id, taxYear);
    if (!hasServiceKey()) return errorResponse('Private CRP payment and benefit source verification is unavailable.', 503);
    const admin = createAdminClient();
    const sourceOptions = await loadCurrentCrpPaymentTimingSourceOptions({ supabase, admin, taxProfileId: profile.taxProfileId, ownerUserId: req.user.id, taxYear });
    for (const event of payload.facts.events) {
      const linkedSource = event.sourceKind === 'schedule_f_line4b'
        ? sourceOptions.farmActivityInventoryCurrent ? sourceOptions.farmActivities.find((item) => item.sourceRecordId === event.sourceRecordId) : undefined
        : sourceOptions.farmPartnershipInventoryCurrent ? sourceOptions.farmPartnerships.find((item) => item.sourceRecordId === event.sourceRecordId) : undefined;
      if (!linkedSource) return errorResponse('Every CRP payment event must link to a current, independently matched Schedule F farm activity or farm partnership K-1 entry for this exact owner and year.', 409);
      if (event.recipient !== 'unresolved' && linkedSource.recipient !== 'unresolved' && event.recipient !== linkedSource.recipient) {
        return errorResponse('The CRP payment recipient conflicts with the primary/spouse recipient recorded on its current Schedule F or K-1 source.', 409);
      }
    }
    const documentIds = [...new Set(crpPaymentTimingInputSources(payload.facts).map((source) => source.documentId))];
    const documents = await readPersistedRowsForValueChunks(admin, 'documents', DOCUMENT_FIELDS, [
      { column: 'user_id', operator: 'eq', value: req.user.id },
    ], 'id', documentIds);
    const byId = new Map(documents.map((document) => [String(document.id), document]));
    if (byId.size !== documentIds.length) {
      return errorResponse('Every CRP coverage, payment, and Social Security evidence source must be an uploaded document owned by this taxpayer.', 409);
    }
    const checksums = new Map<string, string>();
    for (const documentId of documentIds) {
      const document = byId.get(documentId);
      if (!document?.checksum_sha256 || !await verifyPhase3PrivateDocumentBytes(admin, {
        storage_path: typeof document.storage_path === 'string' ? document.storage_path : null,
        checksum_sha256: typeof document.checksum_sha256 === 'string' ? document.checksum_sha256 : null,
        file_size: typeof document.file_size === 'number' ? document.file_size : -1,
      })) return errorResponse('A selected CRP payment or benefit evidence document is missing, changed, too large, or not checksummed.', 409);
      checksums.set(documentId, String(document.checksum_sha256));
    }
    const facts = bindCrpPaymentTimingSources(payload.facts, checksums);
    const digest = crpPaymentTimingDigest({ taxProfileId: profile.taxProfileId, facts });
    const { data, error } = await admin.from('tax_phase3_crp_payment_timing_statements').insert({
      tax_profile_id: profile.taxProfileId,
      tax_year: taxYear,
      payment_facts: facts,
      payment_facts_sha256: digest,
      coverage_document_sha256: facts.coverageSource.documentSha256,
      created_by: req.user.id,
    }).select('id,statement_sequence,created_at').single();
    if (error) throw error;
    return NextResponse.json({
      saved: true,
      status: facts.coverageStatus,
      taxYear,
      sourceState: PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES[taxYear].sourceState,
      statement: { id: data.id, sequence: data.statement_sequence, factsDigest: digest, createdAt: data.created_at },
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
