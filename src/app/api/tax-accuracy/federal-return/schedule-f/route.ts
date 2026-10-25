import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import {
  SCHEDULE_F_FORM_AUTHORITIES,
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
  SCHEDULE_F_REPORTED_LINE_CATALOG,
  scheduleFReportedFactsDigest,
  scheduleFReportedFactsSchema,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';
import { scheduleFReportedFactsQuerySchema, saveScheduleFReportedFactsSchema } from '@/schemas/phase3-schedule-f-reported-facts.schemas';
import { loadFullProfile } from '@/services/profile/profile.service';
import { createAdminClient } from '@/services/supabase/admin';
import { loadCurrentScheduleFFarmInventory, verifyPhase3PrivateDocumentBytes } from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Row = Record<string, unknown>;

const FACT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,inventory_attestation_id,inventory_sha256,reported_facts,reported_facts_sha256,created_by,created_at';

function responseError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function hasServiceKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: scheduleFReportedFactsQuerySchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    if (!hasServiceKey()) {
      return NextResponse.json({
        taxYear: payload.taxYear,
        status: 'needs_review',
        statements: [],
        documents: [],
        farmActivities: [],
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: ['Private source-document bytes cannot be verified because the server document service is unavailable.'],
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const admin = createAdminClient();
    const [statementRows, documents, inventory] = await Promise.all([
      readPersistedRows(supabase, 'tax_phase3_schedule_f_reported_facts', FACT_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: payload.taxYear },
      ], { orderColumn: 'statement_sequence' }),
      readPersistedRows(admin, 'documents', 'id,file_name,storage_path,file_size,checksum_sha256', [
        { column: 'user_id', operator: 'eq', value: req.user.id },
      ]),
      loadCurrentScheduleFFarmInventory(supabase, profile.taxProfileId, payload.taxYear),
    ]);

    const statements = statementRows as unknown as Row[];
    const reviewResult = statements.length > 0
      ? await readPersistedRows(supabase, 'tax_phase3_schedule_f_independent_reviews',
        'id,review_sequence,schedule_f_statement_id,reported_facts_sha256,observed_facts_sha256,source_document_sha256,inventory_attestation_id,inventory_sha256,review_outcome,reviewer_role,reviewed_by,created_at', [
          { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
          { column: 'tax_year', operator: 'eq', value: payload.taxYear },
        ], { orderColumn: 'review_sequence' })
      : [];

    const docs = documents as Array<{
      id: string; file_name: string; storage_path: string | null; file_size: number; checksum_sha256: string | null;
    }>;
    const documentsById = new Map(docs.map((document) => [document.id, document]));
    const documentCurrentById = new Map<string, boolean>();
    const latestReviewByStatement = new Map<string, Row>();
    for (const review of reviewResult as unknown as Row[]) {
      const statementId = String(review.schedule_f_statement_id);
      const current = latestReviewByStatement.get(statementId);
      if (!current || Number(review.review_sequence) > Number(current.review_sequence)) latestReviewByStatement.set(statementId, review);
    }
    const latestStatementByActivity = new Map<string, Row>();
    for (const statement of statements) {
      const activityKey = String(statement.farm_activity_id);
      const current = latestStatementByActivity.get(activityKey);
      if (!current || Number(statement.statement_sequence) > Number(current.statement_sequence)) latestStatementByActivity.set(activityKey, statement);
    }

    const responseStatements = await Promise.all(statements.map(async (statement) => {
      const parsedFacts = scheduleFReportedFactsSchema.safeParse(statement.reported_facts);
      const document = documentsById.get(String(statement.source_document_id));
      let documentBytesCurrent = false;
      if (document) {
        const cached = documentCurrentById.get(document.id);
        documentBytesCurrent = cached ?? await verifyPhase3PrivateDocumentBytes(admin, document);
        documentCurrentById.set(document.id, documentBytesCurrent);
      }
      const digestCurrent = parsedFacts.success && scheduleFReportedFactsDigest({
        taxProfileId: profile.taxProfileId,
        sourceDocumentSha256: String(statement.source_document_sha256),
        sourcePageStart: Number(statement.source_page_start),
        sourcePageEnd: Number(statement.source_page_end),
        facts: parsedFacts.data,
      }) === statement.reported_facts_sha256;
      const activityInventoryCurrent = Boolean(inventory
        && inventory.crosswalkCurrent
        && inventory.id === statement.inventory_attestation_id
        && inventory.sha256 === statement.inventory_sha256
        && inventory.farmActivities.some((activity) => activity.activityId === statement.farm_activity_id));
      const isLatestRevision = latestStatementByActivity.get(String(statement.farm_activity_id))?.id === statement.id;
      const latestReview = latestReviewByStatement.get(String(statement.id));
      const reviewCurrent = Boolean(latestReview && digestCurrent && documentBytesCurrent && activityInventoryCurrent
        && isLatestRevision
        && latestReview.reported_facts_sha256 === statement.reported_facts_sha256
        && latestReview.source_document_sha256 === statement.source_document_sha256
        && latestReview.inventory_attestation_id === statement.inventory_attestation_id
        && latestReview.inventory_sha256 === statement.inventory_sha256
        && latestReview.reviewer_role === 'tax-reviewer'
        && latestReview.reviewed_by !== req.user.id);
      return {
        id: statement.id,
        sequence: statement.statement_sequence,
        farmActivityId: statement.farm_activity_id,
        facts: parsedFacts.success ? parsedFacts.data : null,
        sourceDocumentId: statement.source_document_id,
        sourceDocumentName: document?.file_name ?? null,
        sourceDocumentChecksumCurrent: documentBytesCurrent && document?.checksum_sha256 === statement.source_document_sha256,
        sourcePageStart: statement.source_page_start,
        sourcePageEnd: statement.source_page_end,
        sourceFactsDigestCurrent: digestCurrent,
        activityInventoryCurrent,
        currentRevision: isLatestRevision,
        reviewOutcome: reviewCurrent ? latestReview?.review_outcome : (latestReview ? 'stale' : 'pending'),
        createdAt: statement.created_at,
      };
    }));

    return NextResponse.json({
      taxYear: payload.taxYear,
      sourceState: payload.taxYear === 2026 ? 'draft_only' : 'final_form',
      authority: SCHEDULE_F_FORM_AUTHORITIES[payload.taxYear],
      lineCatalog: SCHEDULE_F_REPORTED_LINE_CATALOG[payload.taxYear],
      status: responseStatements.length > 0 ? 'reported_needs_review' : 'not_reported',
      statements: responseStatements,
      documents: docs.filter((document) => document.checksum_sha256 && document.storage_path).map((document) => ({ id: document.id, fileName: document.file_name })),
      farmActivities: inventory?.farmActivities ?? [],
      inventoryCurrent: Boolean(inventory?.crosswalkCurrent),
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
      blockers: [
        'Schedule F amounts are reported facts awaiting independent source review and are not used in tax calculations.',
        ...(payload.taxYear === 2026 ? ['The 2026 IRS Schedule F form and instructions are draft-only.'] : []),
        ...(!inventory?.crosswalkCurrent ? ['A current v3 Schedule C/E/F activity inventory is required for 2024–2026 before Schedule F facts can be recorded or treated as current.'] : []),
      ],
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: saveScheduleFReportedFactsSchema, rateLimit: { max: 15, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    if (payload.facts.schemaVersion !== SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION) {
      return responseError('New Schedule F statements must use the current v2 facts contract, including an explicit accrual inventory method or unresolved status.', 400);
    }
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    if (!hasServiceKey()) return responseError('Private source-document verification is unavailable.', 503);
    const admin = createAdminClient();
    const { data: document, error: documentError } = await admin.from('documents')
      .select('id,user_id,storage_path,file_size,checksum_sha256')
      .eq('id', payload.sourceDocumentId).eq('user_id', req.user.id).maybeSingle();
    if (documentError) throw documentError;
    if (!document || !document.checksum_sha256 || !await verifyPhase3PrivateDocumentBytes(admin, document)) return responseError('Selected Schedule F source document is missing, changed, too large, or not owned by this taxpayer.', 409);

    const inventory = await loadCurrentScheduleFFarmInventory(supabase, profile.taxProfileId, payload.taxYear);
    const activity = inventory.farmActivities.find((candidate) => candidate.activityId === payload.facts.farmActivityId);
    if (!inventory.id || !inventory.sha256 || !inventory.crosswalkCurrent || !activity
      || activity.activityName !== payload.facts.farmActivityName || activity.recipient !== payload.facts.recipient) {
      return responseError('Schedule F facts for 2024–2026 must match a farm activity in the current complete v3 inventory. Resolve inventory source changes and save a new inventory first.', 409);
    }

    const digest = scheduleFReportedFactsDigest({
      taxProfileId: profile.taxProfileId,
      sourceDocumentSha256: document.checksum_sha256,
      sourcePageStart: payload.sourcePageStart,
      sourcePageEnd: payload.sourcePageEnd,
      facts: payload.facts,
    });
    const { data, error } = await admin.from('tax_phase3_schedule_f_reported_facts').insert({
      tax_profile_id: profile.taxProfileId,
      tax_year: payload.taxYear,
      farm_activity_id: payload.facts.farmActivityId,
      source_document_id: document.id,
      source_document_sha256: document.checksum_sha256,
      source_page_start: payload.sourcePageStart,
      source_page_end: payload.sourcePageEnd,
      inventory_attestation_id: inventory.id,
      inventory_sha256: inventory.sha256,
      reported_facts: payload.facts,
      reported_facts_sha256: digest,
      created_by: req.user.id,
    }).select('id,statement_sequence,created_at').single();
    if (error) throw error;

    return NextResponse.json({
      saved: true,
      status: 'reported_needs_review',
      taxYear: payload.taxYear,
      statement: { id: data.id, sequence: data.statement_sequence, factsSha256: digest, createdAt: data.created_at },
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
      sourceState: payload.taxYear === 2026 ? 'draft_only' : 'final_form',
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
