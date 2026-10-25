import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import {
  businessTipInventoryTaxYearQuerySchema,
  saveBusinessTipInventorySchema,
} from '@/schemas/phase2-schedule1a-business-tip-inventory.schemas';
import { createAdminClient } from '@/services/supabase/admin';
import { loadFullProfile } from '@/services/profile/profile.service';
import {
  normalizePhase2Schedule1ABusinessTipInventory,
  phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources,
  phase2Schedule1ABusinessTipInventoryDigest,
  phase2Schedule1ABusinessTipInventoryMatchesTaxYear,
  phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-inventory-contract';
import { loadCurrentPhase2BusinessTipInventorySources } from '@/services/tax-engine/phase2-business-tip-inventory-source-service';
import type { Database, Json } from '@/types/database';
import type { SupabaseClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Admin = SupabaseClient<Database>;
type Row = Record<string, unknown>;

const SELECTED_FIELDS = 'id,inventory_sequence,tax_profile_id,tax_year,activity_inventory,inventory_sha256,source_document_id,source_document_sha256,attests_complete_inventory,created_at';

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function hasServiceKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function verifyDocumentBytes(admin: Admin, document: {
  readonly storage_path: string | null;
  readonly checksum_sha256: string | null;
  readonly file_size: number;
}): Promise<boolean> {
  if (!document.storage_path || !document.checksum_sha256 || document.file_size > 50 * 1024 * 1024
    || !/^[0-9a-f]{64}$/.test(document.checksum_sha256)) return false;
  const { data, error } = await admin.storage.from('documents').download(document.storage_path);
  if (error || !data || data.size > 50 * 1024 * 1024) return false;
  return createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex') === document.checksum_sha256;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: businessTipInventoryTaxYearQuerySchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const [currentSources, attestationResult] = await Promise.all([
      loadCurrentPhase2BusinessTipInventorySources(supabase, profile.taxProfileId, payload.taxYear),
      supabase.from('tax_phase2_schedule1a_business_tip_inventory_attestations').select(SELECTED_FIELDS)
        .eq('tax_profile_id', profile.taxProfileId).eq('tax_year', payload.taxYear)
        .order('inventory_sequence', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (attestationResult.error) throw attestationResult.error;

    let inventory: Row | null = null;
    if (attestationResult.data) {
      const row = attestationResult.data as unknown as Row;
      const normalizedRaw = normalizePhase2Schedule1ABusinessTipInventory(row.activity_inventory);
      const normalized = payload.taxYear !== 2024 || phase2Schedule1ABusinessTipInventoryMatchesTaxYear(normalizedRaw, payload.taxYear)
        ? normalizedRaw : null;
      const admin = hasServiceKey() ? createAdminClient() : null;
      const documentResult = admin
        ? await admin.from('documents').select('id,user_id,storage_path,file_size,checksum_sha256')
          .eq('id', String(row.source_document_id)).eq('user_id', req.user.id).maybeSingle()
        : { data: null, error: null };
      if (documentResult.error) throw documentResult.error;
      const document = documentResult.data;
      const digest = normalized && document?.checksum_sha256 === row.source_document_sha256
        ? phase2Schedule1ABusinessTipInventoryDigest({
            taxProfileId: profile.taxProfileId,
            taxYear: payload.taxYear,
            sourceDocumentSha256: String(row.source_document_sha256),
            inventory: normalized,
          })
        : null;
      const documentBytesCurrent = Boolean(admin && document && await verifyDocumentBytes(admin, document));
      const { data: reviews, error: reviewError } = await supabase.from('tax_phase2_schedule1a_business_tip_inventory_reviews')
        .select('review_sequence,review_outcome,inventory_sha256,source_document_sha256,reviewer_role,reviewed_by')
        .eq('inventory_attestation_id', String(row.id)).order('review_sequence', { ascending: false }).limit(1);
      if (reviewError) throw reviewError;
      const lastReview = reviews?.[0];
      const sourceCrosswalkCurrent = phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(normalized, {
        businessProfiles: currentSources.businessProfiles.map(({ id, updatedAt }) => ({ id, updatedAt })),
        rentalProperties: currentSources.rentalProperties.map(({ id, updatedAt }) => ({ id, updatedAt })),
        informationReturns: currentSources.informationReturns.map(({ id, updatedAt }) => ({ id, updatedAt })),
      }) && phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(normalized, currentSources.scheduleCBusinesses);
      const currentReview = digest !== null && digest === row.inventory_sha256 && documentBytesCurrent
        && sourceCrosswalkCurrent
        && lastReview?.inventory_sha256 === digest
        && lastReview.source_document_sha256 === row.source_document_sha256
        && lastReview.reviewer_role === 'tax-reviewer' && lastReview.reviewed_by !== req.user.id
        ? lastReview.review_outcome
        : digest === null || digest !== row.inventory_sha256 || !documentBytesCurrent || !sourceCrosswalkCurrent ? 'stale' : 'pending';
      inventory = {
        id: row.id,
        sequence: row.inventory_sequence,
        createdAt: row.created_at,
        activityInventory: normalized,
        activityCount: normalized?.activities.length ?? null,
        sourceCrosswalkCurrent,
        sourceDocumentId: row.source_document_id,
        sourceDocumentChecksumCurrent: digest !== null && digest === row.inventory_sha256 && documentBytesCurrent,
        reviewOutcome: currentReview,
      };
    }

    const sourceCrosswalkCurrent = inventory !== null && inventory.sourceCrosswalkCurrent === true;
    return NextResponse.json({
      taxYear: payload.taxYear,
      status: inventory ? 'reported_needs_review' : 'not_reported',
      draftOnly: payload.taxYear === 2026,
      tipDeductionApplicable: payload.taxYear !== 2024,
      inventory,
      currentScheduleCBusinesses: currentSources.scheduleCBusinesses,
      currentProfileSources: {
        businessProfiles: currentSources.businessProfiles,
        rentalProperties: currentSources.rentalProperties,
        informationReturns: currentSources.informationReturns,
      },
      sourceCrosswalkCurrent,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: inventory
        ? sourceCrosswalkCurrent
          ? [
            ...(payload.taxYear === 2024 ? ['2024 inventory is used for activity coverage only; the section 224 qualified-tip deduction is not applicable.'] : []),
            'This inventory is a taxpayer attestation. A reviewer match checks the submitted document against the reported list and saved profile and information-return crosswalk only; omitted activities and source completeness still require independent evidence.',
          ]
          : ['This inventory predates or no longer matches the current business, rental, and Form 1099 source crosswalk. Reconcile every current source record and save a new version before independent review.']
        : ['No current exact-year business activity inventory attestation has been submitted.'],
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: saveBusinessTipInventorySchema, rateLimit: { max: 10, windowMs: 60_000 } },
  async (req, { payload, supabase }) => {
    if (!hasServiceKey()) return errorResponse('Server-side business-tip inventory intake is unavailable.', 503);
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const inventory = normalizePhase2Schedule1ABusinessTipInventory({
      schemaVersion: payload.schemaVersion,
      activities: payload.activities,
      sourceRecordCrosswalk: payload.sourceRecordCrosswalk,
    });
    if (!inventory || !phase2Schedule1ABusinessTipInventoryMatchesTaxYear(inventory, payload.taxYear)) {
      return errorResponse('The business activity inventory contains an invalid identity or a tax-year-inapplicable amount.', 400);
    }

    const admin = createAdminClient();
    const currentSources = await loadCurrentPhase2BusinessTipInventorySources(admin, profile.taxProfileId, payload.taxYear);
    const businesses = currentSources.scheduleCBusinesses;
    if (!phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(inventory, businesses)) {
      return errorResponse('List every current Schedule C business exactly once, using its saved name and recipient. Refresh the inventory after changing Schedule C facts.', 409);
    }
    if (!phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(inventory, {
      businessProfiles: currentSources.businessProfiles.map(({ id, updatedAt }) => ({ id, updatedAt })),
      rentalProperties: currentSources.rentalProperties.map(({ id, updatedAt }) => ({ id, updatedAt })),
      informationReturns: currentSources.informationReturns.map(({ id, updatedAt }) => ({ id, updatedAt })),
    })) {
      return errorResponse('Reconcile every current business-profile, rental-property, and Form 1099 record exactly once. Link it to a listed activity or record a reason it does not apply to this year, then refresh and save.', 409);
    }

    const { data: document, error: documentError } = await admin.from('documents')
      .select('id,user_id,file_name,storage_path,file_size,checksum_sha256')
      .eq('id', payload.sourceDocumentId).eq('user_id', req.user.id).maybeSingle();
    if (documentError) throw documentError;
    if (!document || !document.storage_path || !document.checksum_sha256
      || !await verifyDocumentBytes(admin, document)) {
      return errorResponse('Choose an owner-uploaded private source document whose stored checksum still matches its bytes.', 409);
    }

    const inventorySha256 = phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: profile.taxProfileId,
      taxYear: payload.taxYear,
      sourceDocumentSha256: document.checksum_sha256,
      inventory,
    });
    if (!inventorySha256) return errorResponse('The activity inventory could not be fingerprinted safely.', 400);

    const { data, error } = await admin.from('tax_phase2_schedule1a_business_tip_inventory_attestations').insert({
      tax_profile_id: profile.taxProfileId,
      tax_year: payload.taxYear,
      activity_inventory: inventory as unknown as Json,
      inventory_sha256: inventorySha256,
      source_document_id: document.id,
      source_document_sha256: document.checksum_sha256,
      attests_complete_inventory: payload.attestsCompleteInventory,
      created_by: req.user.id,
    }).select(SELECTED_FIELDS).single();
    if (error) throw error;

    return NextResponse.json({
      saved: true,
      inventory: { id: data.id, sequence: data.inventory_sequence, activityCount: inventory.activities.length },
      taxYear: payload.taxYear,
      status: 'reported_needs_review',
      draftOnly: payload.taxYear === 2026,
      tipDeductionApplicable: payload.taxYear !== 2024,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: ['Owner attestation and document checksum are recorded. The inventory still requires independent tax-reviewer comparison and does not unlock calculation.'],
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
