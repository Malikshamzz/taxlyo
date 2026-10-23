import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import { loadFullProfile } from '@/services/profile/profile.service';
import { createAdminClient } from '@/services/supabase/admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const sourceKindSchema = z.enum([
  'taxpayer_identity',
  'w2',
  '1099',
  'schedule_c',
  'adjustment',
  'itemized_deduction',
  'federal_credit',
  'form_8919',
  'other',
]);

const sourceRecordTableSchema = z.enum([
  'personal_profiles',
  'filing_profiles',
  'household_members',
  'income_sources',
  'business_profiles',
  'asset_records',
  'investment_accounts',
  'rental_properties',
  'deduction_preferences',
  'special_tax_situations',
  'tax_w2_records',
  'tax_businesses',
  'tax_1099_forms',
  'tax_business_receipts',
  'tax_business_expenses',
  'tax_business_vehicles',
  'tax_business_home_offices',
  'tax_business_assets',
  'tax_ira_contributions',
  'tax_hsa_contributions',
  'tax_student_loan_interest',
  'tax_self_employed_insurance',
  'tax_self_employed_retirement',
  'tax_educator_expenses',
  'tax_other_adjustments',
  'tax_medical_expenses',
  'tax_salt_facts',
  'tax_mortgage_interest',
  'tax_charitable_contributions',
  'tax_casualty_losses',
  'tax_investment_interest',
  'tax_other_itemized_deductions',
  'tax_itemized_return_facts',
  'tax_federal_credit_claim_inventory',
  'tax_form_8919_recipient_facts',
]);

const taxYearQuerySchema = z.object({
  taxYear: z.coerce.number().int().min(2024).max(2026),
  page: z.coerce.number().int().min(0).max(1000).default(0),
});

const createSourceArtifactSchema = z.object({
  taxYear: z.number().int().min(2024).max(2026),
  documentId: z.uuid(),
  sourceKind: sourceKindSchema,
  sourceRecordTable: sourceRecordTableSchema,
  sourceRecordId: z.uuid(),
  pageLocator: z.string().trim().min(1).max(160).optional().nullable(),
}).strict();

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

/** Lists only the caller's return-year document links. The digest and link
 * status describe stored bytes, not reviewed tax facts. */
export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: taxYearQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const { data, error } = await supabase
      .from('tax_return_source_artifacts')
      .select('id,document_id,source_record_table,source_record_id,source_kind,page_locator,evidence_status,created_at')
      .eq('tax_profile_id', profile.taxProfileId)
      .eq('tax_year', payload.taxYear)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(payload.page * 100, payload.page * 100 + 99);
    if (error) throw error;

    return NextResponse.json({
      artifacts: data ?? [],
      page: payload.page,
      nextPage: data?.length === 100 ? payload.page + 1 : null,
    }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);

/**
 * Links one of the authenticated user's private documents to a tax-year
 * return. Existing uploads are re-hashed from storage before linking. The
 * database keeps the association append-only and fixes its status to
 * uploaded_needs_review; no link can verify facts or enable calculation.
 */
export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: createSourceArtifactSchema,
    rateLimit: { max: 20, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const { data: document, error: documentError } = await supabase
      .from('documents')
      .select('id,storage_path,checksum_sha256')
      .eq('id', payload.documentId)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (documentError) throw documentError;
    if (!document) return jsonError('The selected document is unavailable for this account.', 404);

    const { data: storedFile, error: storageError } = await supabase.storage
      .from('documents')
      .download(document.storage_path);
    if (storageError || !storedFile) {
      return jsonError('The stored document could not be verified for linking.', 502);
    }

    const actualSha256 = createHash('sha256')
      .update(Buffer.from(await storedFile.arrayBuffer()))
      .digest('hex');
    if (document.checksum_sha256 && document.checksum_sha256 !== actualSha256) {
      return jsonError('The stored document bytes do not match its immutable checksum.', 409);
    }

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return jsonError('Server-side evidence persistence is unavailable.', 503);
    }
    const admin = createAdminClient();

    if (document.checksum_sha256 === null) {
      const { error: checksumError } = await admin
        .from('documents')
        .update({ checksum_sha256: actualSha256 })
        .eq('id', document.id)
        .eq('user_id', req.user.id)
        .is('checksum_sha256', null);
      if (checksumError) throw checksumError;
    }

    const { data: currentDocument, error: checksumReadError } = await supabase
      .from('documents')
      .select('checksum_sha256')
      .eq('id', document.id)
      .eq('user_id', req.user.id)
      .single();
    if (checksumReadError) throw checksumReadError;
    if (currentDocument.checksum_sha256 !== actualSha256) {
      return jsonError('The stored document checksum changed during linking.', 409);
    }

    const { data: artifact, error: insertError } = await admin
      .from('tax_return_source_artifacts')
      .insert({
        tax_profile_id: profile.taxProfileId,
        tax_year: payload.taxYear,
        document_id: document.id,
        source_record_table: payload.sourceRecordTable,
        source_record_id: payload.sourceRecordId,
        source_kind: payload.sourceKind,
        page_locator: payload.pageLocator ?? null,
        sha256_at_link: actualSha256,
        created_by: req.user.id,
      })
      .select('id,document_id,source_record_table,source_record_id,source_kind,page_locator,evidence_status,created_at')
      .single();

    if (insertError?.code === '23505') {
      return jsonError('This document and source locator are already linked to the selected return.', 409);
    }
    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The selected source fact does not belong to this return year or evidence category.', 400);
    }
    if (insertError) throw insertError;

    return NextResponse.json({
      saved: true,
      artifact,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, {
      status: 201,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);
