import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import {
  bindFarmPartnershipK1InventorySources,
  farmPartnershipK1InventoryDigest,
  farmPartnershipK1InventorySchema,
  PHASE3_FARM_K1_AUTHORITIES,
  type FarmK1TaxYear,
} from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';
import {
  farmPartnershipK1ReviewerQueueQuerySchema,
  farmPartnershipK1ReviewerSubmissionSchema,
} from '@/schemas/phase3-farm-partnership-k1-inventory.schemas';
import { createAdminClient } from '@/services/supabase/admin';
import { verifyPhase3PrivateDocumentBytes } from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import { readPersistedRows, readPersistedRowsForValueChunks } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Admin = SupabaseClient<Database>;
type Row = Record<string, unknown>;
type Year = FarmK1TaxYear;
const STATEMENT_FIELDS = 'id,statement_sequence,tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by,created_at';
const REVIEW_FIELDS = 'id,review_sequence,inventory_statement_id,inventory_facts_sha256,observed_inventory_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by,created_at';
const DOCUMENT_FIELDS = 'id,user_id,file_name,storage_path,file_size,checksum_sha256';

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

function sourceReferences(facts: ReturnType<typeof farmPartnershipK1InventorySchema.parse>) {
  return [facts.coverageSource, ...facts.entries.map((entry) => entry.source)];
}

function sameSourceBindings(
  expected: ReturnType<typeof farmPartnershipK1InventorySchema.parse>,
  observed: ReturnType<typeof bindFarmPartnershipK1InventorySources>,
): boolean {
  const bindings = (facts: ReturnType<typeof farmPartnershipK1InventorySchema.parse>) => [
    { key: 'coverage', documentId: facts.coverageSource.documentId, pageStart: facts.coverageSource.pageStart, pageEnd: facts.coverageSource.pageEnd },
    ...facts.entries.map((entry) => ({ key: entry.entryId, documentId: entry.source.documentId, pageStart: entry.source.pageStart, pageEnd: entry.source.pageEnd })),
  ].sort((left, right) => left.key.localeCompare(right.key));
  return JSON.stringify(bindings(expected)) === JSON.stringify(bindings(observed));
}

async function loadOwnedDocuments(admin: Admin, ownerId: string, facts: ReturnType<typeof farmPartnershipK1InventorySchema.parse>) {
  const references = sourceReferences(facts);
  const expectedHashes = new Map<string, string>();
  for (const reference of references) {
    const current = expectedHashes.get(reference.documentId);
    if (current && current !== reference.documentSha256) return null;
    expectedHashes.set(reference.documentId, reference.documentSha256);
  }
  const ids = [...expectedHashes.keys()];
  const documentsResult = await admin.from('documents').select(DOCUMENT_FIELDS).eq('user_id', ownerId).in('id', ids);
  if (documentsResult.error) throw documentsResult.error;
  const documents = documentsResult.data ?? [];
  if (documents.length !== ids.length) return null;
  const byId = new Map(documents.map((document) => [document.id, document]));
  for (const [id, checksum] of expectedHashes) {
    const document = byId.get(id);
    if (!document || document.checksum_sha256 !== checksum
      || !await verifyPhase3PrivateDocumentBytes(admin, document, checksum)) return null;
  }
  return byId;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: farmPartnershipK1ReviewerQueueQuerySchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    const admin = createAdminClient();
    const year = payload.taxYear as Year;
    const allStatements = await readPersistedRows(admin, 'tax_phase3_farm_k1_inventory_statements', STATEMENT_FIELDS,
      [{ column: 'tax_year', operator: 'eq', value: year }], { orderColumn: 'statement_sequence' });
    const latest = latestStatementsByProfile(allStatements);
    const profileIds = [...new Set(latest.map((statement) => String(statement.tax_profile_id)))].sort();
    const afterIds = payload.afterProfileId ? profileIds.filter((id) => id > payload.afterProfileId!) : profileIds;
    const pageIds = afterIds.slice(0, 10);
    const nextCursor = afterIds.length > pageIds.length ? pageIds.at(-1) ?? null : null;
    const pageStatements = latest.filter((statement) => pageIds.includes(String(statement.tax_profile_id)));
    if (pageStatements.length === 0) {
      return NextResponse.json({ taxYear: year, records: [], nextCursor: null, suppressedRecordCount: 0,
        authority: PHASE3_FARM_K1_AUTHORITIES[year], draftOnly: year === 2026,
        calculationPermitted: false, verifiedFactCount: 0 }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const [profilesResult, reviews] = await Promise.all([
      admin.from('tax_profiles').select('id,user_id,tax_year').in('id', pageIds),
      readPersistedRowsForValueChunks(admin, 'tax_phase3_farm_k1_inventory_reviews', REVIEW_FIELDS,
        [{ column: 'tax_year', operator: 'eq', value: year }], 'inventory_statement_id', pageStatements.map((statement) => String(statement.id))),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    const profiles = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
    const latestReviewByStatement = new Map<string, Row>();
    for (const review of reviews) {
      const statementId = String(review.inventory_statement_id);
      const current = latestReviewByStatement.get(statementId);
      if (!current || Number(review.review_sequence) > Number(current.review_sequence)) latestReviewByStatement.set(statementId, review);
    }
    const records: Row[] = [];
    let suppressedRecordCount = 0;
    for (const statement of pageStatements) {
      const profile = profiles.get(String(statement.tax_profile_id));
      const facts = farmPartnershipK1InventorySchema.safeParse(statement.inventory_facts);
      if (!profile || profile.tax_year !== year || profile.user_id !== statement.created_by || profile.user_id === actor.actorId
        || !facts.success || statement.tax_year !== year
        || farmPartnershipK1InventoryDigest({ taxProfileId: String(statement.tax_profile_id), facts: facts.data }) !== statement.inventory_facts_sha256
        || statement.coverage_document_sha256 !== facts.data.coverageSource.documentSha256) {
        suppressedRecordCount += 1;
        continue;
      }
      const documents = await loadOwnedDocuments(admin, profile.user_id, facts.data);
      if (!documents) { suppressedRecordCount += 1; continue; }
      const signedSources: Row[] = [];
      for (const [documentId, document] of documents) {
        if (!document.storage_path) { signedSources.length = 0; break; }
        const signed = await admin.storage.from('documents').createSignedUrl(document.storage_path, 300);
        if (signed.error || !signed.data?.signedUrl) { signedSources.length = 0; break; }
        signedSources.push({ documentId, fileName: document.file_name, signedUrl: signed.data.signedUrl });
      }
      if (signedSources.length !== documents.size) { suppressedRecordCount += 1; continue; }
      const review = latestReviewByStatement.get(String(statement.id));
      records.push({
        statementId: statement.id,
        statementSequence: statement.statement_sequence,
        taxProfileId: statement.tax_profile_id,
        taxYear: year,
        facts: facts.data,
        factsSha256: statement.inventory_facts_sha256,
        coverageDocumentSha256: statement.coverage_document_sha256,
        sources: signedSources,
        reviewOutcome: review?.review_outcome ?? 'pending',
        canReview: true,
      });
    }
    return NextResponse.json({
      taxYear: year,
      records,
      nextCursor,
      suppressedRecordCount,
      authority: PHASE3_FARM_K1_AUTHORITIES[year],
      draftOnly: year === 2026,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: farmPartnershipK1ReviewerSubmissionSchema, rateLimit: { max: 15, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    const admin = createAdminClient();
    const statementResult = await admin.from('tax_phase3_farm_k1_inventory_statements')
      .select(STATEMENT_FIELDS).eq('id', payload.statementId).maybeSingle();
    if (statementResult.error) throw statementResult.error;
    const statement = statementResult.data;
    if (!statement) return errorResponse('The farm K-1 inventory statement was not found.', 404);
    const profileResult = await admin.from('tax_profiles').select('id,user_id,tax_year').eq('id', statement.tax_profile_id).maybeSingle();
    if (profileResult.error) throw profileResult.error;
    const profile = profileResult.data;
    const facts = farmPartnershipK1InventorySchema.safeParse(statement.inventory_facts);
    if (!profile || !facts.success || profile.tax_year !== statement.tax_year || profile.user_id !== statement.created_by
      || profile.user_id === actor.actorId || statement.inventory_facts_sha256 !== farmPartnershipK1InventoryDigest({
        taxProfileId: statement.tax_profile_id,
        facts: facts.data,
      }) || statement.coverage_document_sha256 !== facts.data.coverageSource.documentSha256) {
      return errorResponse('The owner, year, or reported farm K-1 inventory digest is no longer current.', 409);
    }
    const currentRows = await readPersistedRows(admin, 'tax_phase3_farm_k1_inventory_statements', 'id,statement_sequence', [
      { column: 'tax_profile_id', operator: 'eq', value: statement.tax_profile_id },
      { column: 'tax_year', operator: 'eq', value: statement.tax_year },
    ], { orderColumn: 'statement_sequence' });
    const current = currentRows.reduce<Row | null>((latest, row) => !latest || Number(row.statement_sequence) > Number(latest.statement_sequence) ? row : latest, null);
    if (current?.id !== statement.id) return errorResponse('Reviews may only be submitted for the latest farm K-1 inventory revision.', 409);
    const documents = await loadOwnedDocuments(admin, profile.user_id, facts.data);
    if (!documents) return errorResponse('A source document is no longer current or cannot be re-hashed.', 409);

    let observedDigest: string | null = null;
    if (payload.observedFacts) {
      if (payload.outcome === 'reviewer_matches_source' && facts.data.schemaVersion === 'phase3-farm-k1-inventory-v1') {
        return errorResponse('The owner inventory is v1 and omits box 20 code AQ. The owner must save a v2 inventory before a source-match review can be recorded.', 409);
      }
      if (payload.observedFacts.taxYear !== statement.tax_year || !sameSourceBindings(facts.data,
        bindFarmPartnershipK1InventorySources(payload.observedFacts, new Map([...documents].map(([id, document]) => [id, String(document.checksum_sha256)]))))) {
        return errorResponse('Independent K-1 observations must use the exact source documents and page ranges attached to the current inventory.', 400);
      }
      const observedFacts = bindFarmPartnershipK1InventorySources(payload.observedFacts,
        new Map([...documents].map(([id, document]) => [id, String(document.checksum_sha256)])));
      observedDigest = farmPartnershipK1InventoryDigest({ taxProfileId: statement.tax_profile_id, facts: observedFacts });
      if ((payload.outcome === 'reviewer_matches_source' && observedDigest !== statement.inventory_facts_sha256)
        || (payload.outcome === 'reviewer_conflicts_with_source' && observedDigest === statement.inventory_facts_sha256)) {
        return errorResponse('The independent K-1 observation digest does not support the selected review outcome.', 400);
      }
    }
    const { data, error } = await admin.from('tax_phase3_farm_k1_inventory_reviews').insert({
      inventory_statement_id: statement.id,
      tax_profile_id: statement.tax_profile_id,
      tax_year: statement.tax_year,
      inventory_facts_sha256: statement.inventory_facts_sha256,
      observed_inventory_facts_sha256: observedDigest,
      coverage_document_sha256: statement.coverage_document_sha256,
      review_outcome: payload.outcome,
      reviewer_role: actor.role,
      reviewed_by: actor.actorId,
    }).select('id,review_sequence,review_outcome,created_at').single();
    if (error) throw error;
    return NextResponse.json({
      saved: true,
      taxYear: statement.tax_year,
      review: { id: data.id, sequence: data.review_sequence, outcome: data.review_outcome, createdAt: data.created_at },
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);

