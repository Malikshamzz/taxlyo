import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import {
  bindFarmPartnershipK1InventorySources,
  farmK1Box20CodeAQTranscriptionComplete,
  farmPartnershipK1InventoryDigest,
  farmPartnershipK1InventorySchema,
  PHASE3_FARM_K1_AUTHORITIES,
  type FarmK1TaxYear,
} from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';
import {
  farmPartnershipK1InventoryQuerySchema,
  saveFarmPartnershipK1InventorySchema,
} from '@/schemas/phase3-farm-partnership-k1-inventory.schemas';
import { loadFullProfile } from '@/services/profile/profile.service';
import { createAdminClient } from '@/services/supabase/admin';
import { verifyPhase3PrivateDocumentBytes } from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Row = Record<string, unknown>;
const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by,created_at';
const REVIEW_FIELDS = 'id,review_sequence,inventory_statement_id,inventory_facts_sha256,observed_inventory_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by,created_at';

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

export const GET = withApiSecurity(
  { requireAuth: true, schema: farmPartnershipK1InventoryQuerySchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const taxYear = payload.taxYear as FarmK1TaxYear;
    const profile = await loadFullProfile(supabase, req.user.id, taxYear);
    if (!hasServiceKey()) {
      return NextResponse.json({
        taxYear,
        sourceState: PHASE3_FARM_K1_AUTHORITIES[taxYear].sourceState,
        authority: PHASE3_FARM_K1_AUTHORITIES[taxYear],
        status: 'unavailable',
        statement: null,
        documents: [],
        blockers: ['Private K-1 source bytes could not be checked because the server document service is unavailable.'],
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const admin = createAdminClient();
    const [statementRows, docs] = await Promise.all([
      readPersistedRows(supabase, 'tax_phase3_farm_k1_inventory_statements', STATEMENT_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], { orderColumn: 'statement_sequence' }),
      readPersistedRows(admin, 'documents', 'id,user_id,file_name,storage_path,file_size,checksum_sha256', [
        { column: 'user_id', operator: 'eq', value: req.user.id },
      ]),
    ]);
    const latest = latestBySequence(statementRows);
    const documentsById = new Map(docs.map((doc) => [String(doc.id), doc]));
    let facts: ReturnType<typeof farmPartnershipK1InventorySchema.parse> | null = null;
    let sourceBytesCurrent = false;
    let digestCurrent = false;
    let latestReview: Row | null = null;
    if (latest) {
      const parsed = farmPartnershipK1InventorySchema.safeParse(latest.inventory_facts);
      facts = parsed.success ? parsed.data : null;
      const expectedHashes = new Map<string, string>();
      let conflictingSourceChecksums = false;
      if (facts) {
        for (const source of [facts.coverageSource, ...facts.entries.map((entry) => entry.source)]) {
          const priorHash = expectedHashes.get(source.documentId);
          if (priorHash !== undefined && priorHash !== source.documentSha256) conflictingSourceChecksums = true;
          expectedHashes.set(source.documentId, source.documentSha256);
        }
      }
      const documentIds = [...expectedHashes.keys()];
      sourceBytesCurrent = Boolean(facts && !conflictingSourceChecksums && documentIds.length > 0 && documentIds.every((documentId) => {
        const document = documentsById.get(documentId) as Row | undefined;
        return document && document.user_id === req.user.id
          && document.checksum_sha256 === expectedHashes.get(documentId);
      }));
      if (sourceBytesCurrent && facts) {
        const checks = await Promise.all(documentIds.map(async (documentId) => {
          const document = documentsById.get(documentId) as Row | undefined;
          if (!document) return false;
          return verifyPhase3PrivateDocumentBytes(admin, {
            storage_path: typeof document.storage_path === 'string' ? document.storage_path : null,
            checksum_sha256: typeof document.checksum_sha256 === 'string' ? document.checksum_sha256 : null,
            file_size: typeof document.file_size === 'number' ? document.file_size : -1,
          }, expectedHashes.get(documentId));
        }));
        sourceBytesCurrent = checks.every(Boolean);
      }
      digestCurrent = Boolean(facts && farmPartnershipK1InventoryDigest({
        taxProfileId: profile.taxProfileId,
        facts,
      }) === latest.inventory_facts_sha256);
      const reviewRows = await readPersistedRows(supabase, 'tax_phase3_farm_k1_inventory_reviews', REVIEW_FIELDS, [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], { orderColumn: 'review_sequence' });
      latestReview = reviewRows.reduce<Row | null>((current, row) => row.inventory_statement_id !== latest.id
        ? current
        : !current || Number(row.review_sequence) > Number(current.review_sequence) ? row : current, null);
    }
    const code20AQComplete = facts ? farmK1Box20CodeAQTranscriptionComplete(facts) : false;
    const currentReview = Boolean(latest && latestReview && digestCurrent && sourceBytesCurrent && code20AQComplete
      && latestReview.inventory_facts_sha256 === latest.inventory_facts_sha256
      && latestReview.coverage_document_sha256 === latest.coverage_document_sha256
      && latestReview.reviewer_role === 'tax-reviewer'
      && latestReview.reviewed_by !== req.user.id);
    const reviewOutcome = currentReview ? latestReview?.review_outcome : latestReview ? 'stale' : 'pending';
    const blockers = [
      ...(!latest ? ['No farm partnership Schedule K-1 inventory is recorded; absence of records does not establish that no K-1 was received.'] : []),
      ...(latest && !facts ? ['The stored farm K-1 inventory does not match its strict year-specific contract.'] : []),
      ...(latest && facts?.coverageStatus === 'unresolved' ? ['The owner has not attested to complete farm partnership Schedule K-1 coverage.'] : []),
      ...(facts && facts.schemaVersion === 'phase3-farm-k1-inventory-v1' ? ['This saved inventory uses v1. Save a v2 inventory, which includes box 20 code AQ for each listed K-1, and obtain a new independent review.'] : []),
      ...(facts && facts.schemaVersion !== 'phase3-farm-k1-inventory-v1' && facts.entries.some((entry) => 'box20CodeAQ' in entry && entry.box20CodeAQ.status === 'unresolved') ? ['One or more partnership K-1 box 20 code AQ values remain unresolved.'] : []),
      ...(latest && !sourceBytesCurrent ? ['One or more private coverage or Schedule K-1 documents are missing, changed, or no longer match the retained checksum.'] : []),
      ...(latest && !digestCurrent ? ['The farm partnership Schedule K-1 inventory digest does not match its normalized facts.'] : []),
      ...(latest && !currentReview ? ['A current independent tax-reviewer match for the complete K-1 inventory is required.'] : []),
      ...(taxYear === 2026 ? ['The 2026 Schedule K-1 is an IRS draft and partner instructions for 2026 are not available; no 2026 tax calculation is supported.'] : []),
      ['Box 14 codes A, B, and C and box 20 code AQ are transcribed source facts only. Partner-level adjustments, loss limitations, farm classification, and optional-method eligibility remain unadjudicated.'],
      ['Schedule SE line 1b remains undetermined: payment dates and Social Security retirement/disability benefit status at each CRP payment date are not collected, and Schedule F CRP payments are outside this inventory.'],
    ];
    return NextResponse.json({
      taxYear,
      sourceState: PHASE3_FARM_K1_AUTHORITIES[taxYear].sourceState,
      authority: PHASE3_FARM_K1_AUTHORITIES[taxYear],
      status: !latest ? 'not_reported' : currentReview && facts?.coverageStatus.startsWith('complete_')
        ? 'current_match' : reviewOutcome,
      statement: latest ? {
        id: latest.id,
        sequence: latest.statement_sequence,
        facts,
        factsDigestCurrent: digestCurrent,
        sourceBytesCurrent,
        reviewOutcome,
        createdAt: latest.created_at,
      } : null,
      documents: docs.filter((doc) => doc.user_id === req.user.id && doc.checksum_sha256 && doc.storage_path)
        .map((doc) => ({ id: String(doc.id), fileName: String(doc.file_name) })),
      currentMatch: currentReview && facts?.coverageStatus.startsWith('complete_') === true,
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
      blockers: [...new Set(blockers)],
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: saveFarmPartnershipK1InventorySchema, rateLimit: { max: 10, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const taxYear = payload.facts.taxYear as FarmK1TaxYear;
    const profile = await loadFullProfile(supabase, req.user.id, taxYear);
    if (!hasServiceKey()) return errorResponse('Private K-1 source-document verification is unavailable.', 503);
    const admin = createAdminClient();
    const documentIds = [...new Set([
      payload.facts.coverageSource.documentId,
      ...payload.facts.entries.map((entry) => entry.source.documentId),
    ])];
    const { data: documents, error } = await admin.from('documents')
      .select('id,user_id,storage_path,file_size,checksum_sha256')
      .eq('user_id', req.user.id).in('id', documentIds);
    if (error) throw error;
    const documentById = new Map((documents ?? []).map((document) => [document.id, document]));
    if (documentById.size !== documentIds.length) {
      return errorResponse('Every K-1 and inventory coverage source must be an uploaded document owned by this taxpayer.', 409);
    }
    const checksums = new Map<string, string>();
    for (const documentId of documentIds) {
      const document = documentById.get(documentId);
      if (!document?.checksum_sha256 || !await verifyPhase3PrivateDocumentBytes(admin, document)) {
        return errorResponse('A selected K-1 or coverage document is missing, changed, too large, or not checksummed.', 409);
      }
      checksums.set(documentId, document.checksum_sha256);
    }

    const facts = bindFarmPartnershipK1InventorySources(payload.facts, checksums);
    const digest = farmPartnershipK1InventoryDigest({ taxProfileId: profile.taxProfileId, facts });
    const { data, error: insertError } = await admin.from('tax_phase3_farm_k1_inventory_statements').insert({
      tax_profile_id: profile.taxProfileId,
      tax_year: taxYear,
      inventory_facts: facts,
      inventory_facts_sha256: digest,
      coverage_document_sha256: facts.coverageSource.documentSha256,
      created_by: req.user.id,
    }).select('id,statement_sequence,created_at').single();
    if (insertError) throw insertError;
    return NextResponse.json({
      saved: true,
      status: 'reported_needs_review',
      taxYear,
      sourceState: PHASE3_FARM_K1_AUTHORITIES[taxYear].sourceState,
      statement: { id: data.id, sequence: data.statement_sequence, factsDigest: digest, createdAt: data.created_at },
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);

