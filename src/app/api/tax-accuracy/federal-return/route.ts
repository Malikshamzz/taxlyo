import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import { inspectPhase6Form1095AReport } from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';
import { isBoundedPhase6CreditClaimFacts } from '@/engines/tax/accuracy/phase6-credit-claim-intake-contract';
import { loadPersistedFederalReturnReadiness } from '@/services/tax-engine/persisted-federal-return-readiness-service';
import { loadFullProfile } from '@/services/profile/profile.service';
import type { Json } from '@/types/database';

export const dynamic = 'force-dynamic';

const taxYearQuerySchema = z.object({
  taxYear: z.coerce.number().int().refine((value) => value >= 2024 && value <= 2026, {
    message: 'Federal return readiness supports tax years 2024, 2025, and 2026.',
  }),
});

const creditFamilySchema = z.enum([
  'dependent_credits',
  'earned_income_credit',
  'dependent_care',
  'education',
  'savers',
  'premium_tax_credit',
  'energy',
  'other',
]);

const reportedFactsSchema = z.record(z.string(), z.unknown()).superRefine((value, context) => {
  if (!isBoundedPhase6CreditClaimFacts(value)) {
    context.addIssue({
      code: 'custom',
      message: 'Reported facts must be a non-empty, bounded JSON object. Structured Form 1095-A reports may contain only their validated report field and remain unverified review data.',
    });
  }
});

const saveCreditClaimSchema = z.object({
  taxYear: z.number().int().refine((value) => value >= 2024 && value <= 2026),
  claimKey: z.uuid(),
  supersedesId: z.uuid().optional().nullable(),
  creditFamily: creditFamilySchema,
  reportedFacts: reportedFactsSchema,
  sourceDocumentReference: z.string().trim().min(1).max(240).optional().nullable(),
}).strict().superRefine((payload, context) => {
  const form1095AReport = inspectPhase6Form1095AReport(payload.reportedFacts, payload.taxYear);
  if (form1095AReport.present && payload.creditFamily !== 'premium_tax_credit') {
    context.addIssue({
      code: 'custom',
      path: ['reportedFacts', 'form1095AReportedFacts'],
      message: 'Structured Form 1095-A reports can only be attached to a premium tax credit claim.',
    });
  }
  if (!form1095AReport.valid) {
    context.addIssue({
      code: 'custom',
      path: ['reportedFacts', 'form1095AReportedFacts'],
      message: form1095AReport.reason ?? 'The structured Form 1095-A report is invalid.',
    });
  }
});

/**
 * Authenticated, owner-scoped preflight across TAOS Phases 1–6. This endpoint
 * exposes readiness and blockers only; it never returns a draft calculation
 * as a Form 1040 liability, refund, or balance due.
 */
export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: taxYearQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const { readiness } = await loadPersistedFederalReturnReadiness(supabase, req.user.id, payload.taxYear);

    return NextResponse.json(readiness, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);

/**
 * Persists a taxpayer-reported Phase 6 claim for later evidence review.
 * The submitted JSON is never interpreted as verified eligibility, a credit
 * amount, or a Form 1040 calculation input.
 */
export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: saveCreditClaimSchema,
    rateLimit: { max: 20, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const { data, error } = await supabase
      .from('tax_federal_credit_claim_inventory')
      .insert({
        claim_key: payload.claimKey,
        ...(payload.supersedesId ? { supersedes_id: payload.supersedesId } : {}),
        tax_profile_id: profile.taxProfileId,
        tax_year: payload.taxYear,
        credit_family: payload.creditFamily,
        reported_facts: payload.reportedFacts as Json,
        source_document_reference: payload.sourceDocumentReference ?? null,
      }, { onConflict: 'id' })
      .select('id,fact_status')
      .single();
    if (error) throw error;

    return NextResponse.json({
      saved: true,
      claimId: data.id,
      factStatus: data.fact_status,
      calculationPermitted: false,
    }, {
      status: 201,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);
