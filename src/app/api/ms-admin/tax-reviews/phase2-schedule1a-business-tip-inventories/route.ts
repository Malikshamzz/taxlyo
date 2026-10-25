import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import {
  normalizePhase2Schedule1ABusinessTipInventory,
  phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources,
  phase2Schedule1ABusinessTipInventoryDigest,
  phase2Schedule1ABusinessTipInventoryMatchesTaxYear,
  phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-inventory-contract';
import { loadCurrentPhase2BusinessTipInventorySources } from '@/services/tax-engine/phase2-business-tip-inventory-source-service';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Admin = SupabaseClient<Database>;
type Row = Record<string, unknown>;
type Year = 2024 | 2025 | 2026;

const yearSchema = z.coerce.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026, {
  message: 'Business activity inventory reviews support 2024, 2025, and draft-only 2026.',
});
const querySchema = z.object({ taxYear: yearSchema, afterProfileId: z.uuid().optional() }).strict();
const postSchema = z.object({
  taxYear: yearSchema,
  inventoryAttestationId: z.uuid(),
  outcome: z.enum(['reviewer_matches_source', 'reviewer_conflicts_with_source', 'reviewer_unable_to_reconcile']),
  observedInventory: z.unknown().optional(),
  sourcePageStart: z.number().int().min(1).max(300),
  sourcePageEnd: z.number().int().min(1).max(300),
}).strict().refine((payload) => payload.sourcePageEnd >= payload.sourcePageStart, {
  path: ['sourcePageEnd'],
  message: 'The final reviewed page must be at or after the first page.',
});

interface OwnerRow extends Row {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

interface InventoryRow extends Row {
  readonly id: string;
  readonly inventory_sequence: number;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly activity_inventory: unknown;
  readonly inventory_sha256: string;
  readonly source_document_id: string;
  readonly source_document_sha256: string;
  readonly created_by: string;
}

interface DocumentRow extends Row {
  readonly id: string;
  readonly user_id: string;
  readonly file_name: string;
  readonly storage_path: string | null;
  readonly file_size: number;
  readonly checksum_sha256: string | null;
}

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'private, no-store' } });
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

function isResponse(value: unknown): value is NextResponse {
  return value instanceof NextResponse;
}

function hasServiceKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function verifyDocumentBytes(admin: Admin, document: DocumentRow, expectedChecksum: string): Promise<boolean> {
  if (!document.storage_path || document.file_size > 50 * 1024 * 1024
    || document.checksum_sha256 !== expectedChecksum || !/^[0-9a-f]{64}$/.test(expectedChecksum)) return false;
  const { data, error } = await admin.storage.from('documents').download(document.storage_path);
  if (error || !data || data.size > 50 * 1024 * 1024) return false;
  return createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex') === expectedChecksum;
}

async function loadOwner(admin: Admin, profileId: string, year: Year): Promise<OwnerRow | null> {
  const { data, error } = await admin.from('tax_profiles').select('id,user_id,tax_year').eq('id', profileId).maybeSingle();
  if (error) throw error;
  return data?.tax_year === year ? data as OwnerRow : null;
}

async function loadInventory(admin: Admin, id: string, year: Year): Promise<InventoryRow | null> {
  const { data, error } = await admin.from('tax_phase2_schedule1a_business_tip_inventory_attestations').select('*')
    .eq('id', id).eq('tax_year', year).maybeSingle();
  if (error) throw error;
  return data as InventoryRow | null;
}

async function loadCurrentOwnerInventory(admin: Admin, inventory: InventoryRow): Promise<InventoryRow | null> {
  const { data, error } = await admin.from('tax_phase2_schedule1a_business_tip_inventory_attestations').select('*')
    .eq('tax_profile_id', inventory.tax_profile_id).eq('tax_year', inventory.tax_year)
    .order('inventory_sequence', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data as InventoryRow | null;
}

async function loadDocument(admin: Admin, documentId: string, ownerUserId: string): Promise<DocumentRow | null> {
  const { data, error } = await admin.from('documents').select('id,user_id,file_name,storage_path,file_size,checksum_sha256')
    .eq('id', documentId).eq('user_id', ownerUserId).maybeSingle();
  if (error) throw error;
  return data as DocumentRow | null;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: querySchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!hasServiceKey()) return errorResponse('Server-side business activity inventory review is unavailable.', 503);
    const admin = createAdminClient();
    const year = payload.taxYear as Year;
    const rows = await readPersistedRows(
      admin,
      'tax_phase2_schedule1a_business_tip_inventory_attestations',
      '*',
      [{ column: 'tax_year', operator: 'eq', value: year }],
      { orderColumn: 'inventory_sequence' },
    );
    const latest = new Map<string, InventoryRow>();
    for (const raw of rows) {
      const row = raw as InventoryRow;
      const key = `${row.tax_profile_id}:${row.tax_year}`;
      const current = latest.get(key);
      if (!current || row.inventory_sequence > current.inventory_sequence) latest.set(key, row);
    }
    const orderedInventories = [...latest.values()].sort((left, right) =>
      left.tax_profile_id < right.tax_profile_id ? -1 : left.tax_profile_id > right.tax_profile_id ? 1 : 0,
    );
    const afterCursor = payload.afterProfileId ? orderedInventories.filter((row) => row.tax_profile_id > payload.afterProfileId!) : orderedInventories;
    const pageSize = 50;
    const inventories = afterCursor.slice(0, pageSize);
    const nextCursor = afterCursor.length > pageSize ? inventories.at(-1)?.tax_profile_id ?? null : null;
    if (inventories.length === 0) {
      return NextResponse.json({ records: [], nextCursor: null, suppressedRecordCount: 0, taxYear: year, draftOnly: year === 2026, calculationPermitted: false, verifiedFactCount: 0 }, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const profileIds = [...new Set(inventories.map((row) => row.tax_profile_id))];
    const attestationIds = inventories.map((row) => row.id);
    const [profilesResult, reviewsResult] = await Promise.all([
      admin.from('tax_profiles').select('id,user_id,tax_year').in('id', profileIds),
      admin.from('tax_phase2_schedule1a_business_tip_inventory_reviews').select('*')
        .in('inventory_attestation_id', attestationIds).order('review_sequence', { ascending: false }),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (reviewsResult.error) throw reviewsResult.error;
    const profiles = new Map((profilesResult.data ?? []).map((row) => [row.id, row as OwnerRow]));
    const documents = new Map<string, DocumentRow>();
    for (const row of inventories) {
      const owner = profiles.get(row.tax_profile_id);
      if (!owner || owner.tax_year !== year) continue;
      const document = await loadDocument(admin, row.source_document_id, owner.user_id);
      if (document) documents.set(document.id, document);
    }
    const latestReviews = new Map<string, Row>();
    for (const review of reviewsResult.data ?? []) {
      if (!latestReviews.has(review.inventory_attestation_id)) latestReviews.set(review.inventory_attestation_id, review as unknown as Row);
    }

    const records: Row[] = [];
    let suppressedRecordCount = 0;
    for (const row of inventories) {
      const owner = profiles.get(row.tax_profile_id);
      const document = documents.get(row.source_document_id);
      const inventoryRaw = normalizePhase2Schedule1ABusinessTipInventory(row.activity_inventory);
      const inventory = year !== 2024 || phase2Schedule1ABusinessTipInventoryMatchesTaxYear(inventoryRaw, year)
        ? inventoryRaw : null;
      if (!owner || owner.tax_year !== year || owner.user_id !== row.created_by
        || !document || !inventory
        || phase2Schedule1ABusinessTipInventoryDigest({
          taxProfileId: owner.id,
          taxYear: year,
          sourceDocumentSha256: row.source_document_sha256,
          inventory,
        }) !== row.inventory_sha256
        || !await verifyDocumentBytes(admin, document, row.source_document_sha256)) {
        suppressedRecordCount += 1;
        continue;
      }
      const signed = await admin.storage.from('documents').createSignedUrl(document.storage_path!, 300);
      if (signed.error || !signed.data?.signedUrl) {
        suppressedRecordCount += 1;
        continue;
      }
      const prior = latestReviews.get(row.id);
      const currentReview = prior && prior.inventory_sha256 === row.inventory_sha256
        && prior.source_document_sha256 === row.source_document_sha256
        && prior.reviewed_by !== owner.user_id ? prior : null;
      records.push({
        inventoryAttestationId: row.id,
        inventorySequence: row.inventory_sequence,
        taxYear: year,
        inventory,
        activityCount: inventory.activities.length,
        inventorySha256: row.inventory_sha256,
        sourceDocumentSha256: row.source_document_sha256,
        sourceName: document.file_name,
        sourcePageStart: currentReview?.source_page_start ?? null,
        sourcePageEnd: currentReview?.source_page_end ?? null,
        signedSourceUrl: signed.data.signedUrl,
        reviewOutcome: currentReview?.review_outcome ?? 'pending',
        canReview: owner.user_id !== actor.actorId,
      });
    }

    return NextResponse.json({ records, nextCursor, suppressedRecordCount, taxYear: year, draftOnly: year === 2026, expiresInSeconds: 300, calculationPermitted: false, verifiedFactCount: 0 }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: postSchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!hasServiceKey()) return errorResponse('Server-side business activity inventory review is unavailable.', 503);
    const admin = createAdminClient();
    const year = payload.taxYear as Year;
    const inventory = await loadInventory(admin, payload.inventoryAttestationId, year);
    if (!inventory) return errorResponse('The selected business activity inventory is unavailable for this tax year.', 404);
    const owner = await loadOwner(admin, inventory.tax_profile_id, year);
    if (!owner || owner.user_id !== inventory.created_by) return errorResponse('The selected inventory owner and year could not be verified.', 409);
    if (owner.user_id === actor.actorId) return errorResponse('A reviewer cannot review their own taxpayer source.', 403);
    const latest = await loadCurrentOwnerInventory(admin, inventory);
    if (latest?.id !== inventory.id) return errorResponse('A newer business activity inventory has replaced this record.', 409);
    const normalizedRaw = normalizePhase2Schedule1ABusinessTipInventory(inventory.activity_inventory);
    const normalized = year !== 2024 || phase2Schedule1ABusinessTipInventoryMatchesTaxYear(normalizedRaw, year)
      ? normalizedRaw : null;
    const currentSources = await loadCurrentPhase2BusinessTipInventorySources(admin, owner.id, year);
    if (!phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(normalized, {
      businessProfiles: currentSources.businessProfiles.map(({ id, updatedAt }) => ({ id, updatedAt })),
      rentalProperties: currentSources.rentalProperties.map(({ id, updatedAt }) => ({ id, updatedAt })),
      informationReturns: currentSources.informationReturns.map(({ id, updatedAt }) => ({ id, updatedAt })),
    }) || !phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(normalized, currentSources.scheduleCBusinesses)) {
      return errorResponse('This inventory does not reconcile every current Schedule C, business-profile, rental-property, and Form 1099 row revision. The owner must refresh and submit a current v3 inventory before independent review.', 409);
    }
    const document = await loadDocument(admin, inventory.source_document_id, owner.user_id);
    const currentDigest = normalized && phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: owner.id,
      taxYear: year,
      sourceDocumentSha256: inventory.source_document_sha256,
      inventory: normalized,
    });
    if (!normalized || currentDigest !== inventory.inventory_sha256 || !document
      || !await verifyDocumentBytes(admin, document, inventory.source_document_sha256)) {
      return errorResponse('The inventory or its owner-uploaded source document is invalid or has a stale checksum.', 409);
    }
    if (payload.sourcePageEnd < payload.sourcePageStart) return errorResponse('The reviewed page range is invalid.', 400);

    let observedDigest: string | null = null;
    if (payload.outcome === 'reviewer_matches_source') {
      observedDigest = inventory.inventory_sha256;
    } else if (payload.outcome === 'reviewer_conflicts_with_source') {
      const observedInventoryRaw = normalizePhase2Schedule1ABusinessTipInventory(payload.observedInventory);
      const observedInventory = phase2Schedule1ABusinessTipInventoryMatchesTaxYear(observedInventoryRaw, year) ? observedInventoryRaw : null;
      if (observedInventory?.schemaVersion !== 'business-tip-inventory-v3'
        || !phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(observedInventory, {
          businessProfiles: currentSources.businessProfiles.map(({ id, updatedAt }) => ({ id, updatedAt })),
          rentalProperties: currentSources.rentalProperties.map(({ id, updatedAt }) => ({ id, updatedAt })),
          informationReturns: currentSources.informationReturns.map(({ id, updatedAt }) => ({ id, updatedAt })),
        }) || !phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(observedInventory, currentSources.scheduleCBusinesses)) {
        return errorResponse('A conflict review must independently transcribe the complete v3 activity list, current Schedule C revisions, and profile and Form 1099 source crosswalk from the cited source pages.', 400);
      }
      observedDigest = observedInventory ? phase2Schedule1ABusinessTipInventoryDigest({
        taxProfileId: owner.id,
        taxYear: year,
        sourceDocumentSha256: inventory.source_document_sha256,
        inventory: observedInventory,
      }) : null;
      if (!observedDigest) {
        return errorResponse('A conflict review must include a valid independently transcribed inventory for the reviewed source pages.', 400);
      }
      if (observedDigest === inventory.inventory_sha256) {
        return errorResponse('The independently transcribed inventory matches the submitted snapshot; record a source match instead of a conflict.', 409);
      }
    }
    const { data: review, error } = await admin.from('tax_phase2_schedule1a_business_tip_inventory_reviews').insert({
      inventory_attestation_id: inventory.id,
      tax_profile_id: owner.id,
      tax_year: year,
      inventory_sha256: inventory.inventory_sha256,
      observed_inventory_sha256: observedDigest,
      source_document_sha256: inventory.source_document_sha256,
      source_page_start: payload.sourcePageStart,
      source_page_end: payload.sourcePageEnd,
      review_outcome: payload.outcome,
      reviewer_role: actor.role,
      reviewed_by: actor.actorId,
    }).select('id,review_sequence,review_outcome,created_at').single();
    if (error) throw error;

    return NextResponse.json({
      review: { id: review.id, sequence: review.review_sequence, outcome: review.review_outcome, createdAt: review.created_at },
      calculationPermitted: false,
      verifiedFactCount: 0,
      note: 'This comparison records review of the submitted list and document. It does not establish that no Schedule C, E, or F activity was omitted.',
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
