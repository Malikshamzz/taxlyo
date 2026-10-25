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
  'w2_qualified_tip',
  '1099',
  'schedule_c',
  'adjustment',
  'itemized_deduction',
  'federal_credit',
  'form_8919',
  'form_4137_qualified_tip',
  'form_4137_employer_identity',
  'schedule1a_magi',
  'schedule1a_business_tips',
  'schedule_f',
  'schedule_se',
  'schedule1_part_i',
  'schedule_se_optional_method_history',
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
  'tax_form_4137_recipient_facts',
  'tax_phase2_schedule1a_magi_facts',
  'tax_phase2_schedule1a_2026_magi_facts',
  'tax_phase3_schedule_f_reported_facts',
  'tax_phase3_schedule_se_reported_facts',
  'tax_phase3_schedule1_part_i_reported_facts',
  'tax_phase3_schedule_se_optional_method_history',
]);

const PHASE3_SOURCE_ARTIFACT_TABLES: Readonly<Record<string, string>> = {
  schedule_f: 'tax_phase3_schedule_f_reported_facts',
  schedule_se: 'tax_phase3_schedule_se_reported_facts',
  schedule1_part_i: 'tax_phase3_schedule1_part_i_reported_facts',
  schedule_se_optional_method_history: 'tax_phase3_schedule_se_optional_method_history',
};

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
}).strict().superRefine((artifact, context) => {
  if (artifact.sourceKind === 'w2_qualified_tip'
    && (artifact.taxYear === 2024
      || artifact.sourceRecordTable !== 'tax_w2_records')) {
    context.addIssue({
      code: 'custom',
      path: ['sourceKind'],
      message: 'W-2 qualified-tip support must link to a Form W-2 row for tax year 2025 or 2026.',
    });
  }
  if (artifact.sourceKind === 'form_4137_employer_identity'
    && artifact.sourceRecordTable !== 'tax_form_4137_recipient_facts') {
    context.addIssue({
      code: 'custom',
      path: ['sourceKind'],
      message: 'Form 4137 employer-identity evidence must link to the exact recipient facts row.',
    });
  }
  if (artifact.sourceKind === 'form_4137_employer_identity'
    && ![2024, 2025, 2026].includes(artifact.taxYear)) {
    context.addIssue({
      code: 'custom',
      path: ['taxYear'],
      message: 'Form 4137 employer-identity evidence supports tax years 2024–2026 only.',
    });
  }
  if (artifact.sourceKind === 'schedule1a_business_tips'
    && (![2025, 2026].includes(artifact.taxYear)
      || (artifact.sourceRecordTable !== 'tax_businesses' && artifact.sourceRecordTable !== 'tax_1099_forms'))) {
    context.addIssue({
      code: 'custom',
      path: ['sourceKind'],
      message: 'Schedule 1-A business-tip evidence must link to an exact Schedule C business or Form 1099 row for 2025 or draft-only 2026.',
    });
  }
  const requiredPhase3Table = PHASE3_SOURCE_ARTIFACT_TABLES[artifact.sourceKind];
  if (requiredPhase3Table && artifact.sourceRecordTable !== requiredPhase3Table) {
    context.addIssue({
      code: 'custom',
      path: ['sourceRecordTable'],
      message: 'This Phase 3 source category must link to its exact year-scoped reported statement row.',
    });
  }
});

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
      if (Object.values(PHASE3_SOURCE_ARTIFACT_TABLES).includes(payload.sourceRecordTable)) {
        return jsonError('A source document is already linked to this reported statement. Source links are append-only; use the existing link or submit a corrected statement with its own supporting document.', 409);
      }
      if (payload.sourceRecordTable === 'tax_form_4137_recipient_facts'
        && payload.sourceKind === 'form_4137_qualified_tip') {
        return jsonError('One private source document is already linked to this Form 4137 recipient row. Source links are append-only; contact an administrator if the existing link is incorrect.', 409);
      }
      if (payload.sourceRecordTable === 'tax_form_4137_recipient_facts'
        && payload.sourceKind === 'form_4137_employer_identity') {
        return jsonError('One private Form 4137 identity source is already linked to this recipient row. Source links are append-only; contact an administrator if the existing link is incorrect.', 409);
      }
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
