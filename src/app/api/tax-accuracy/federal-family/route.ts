import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import { assessFederalFamilyProfile } from '@/engines/tax/accuracy/profile-family-assessment';
import { adaptTaxIntelligenceProfileToFederalFamilyFacts } from '@/engines/tax/accuracy/family-profile-adapter';
import { loadFullProfile } from '@/services/profile/profile.service';
import { loadPersistedPhase1KidnappingStatusReviewFlags } from '@/services/tax-engine/persisted-phase1-kidnapping-status-review-service';

export const dynamic = 'force-dynamic';

const federalFamilyQuerySchema = z.object({
  taxYear: z.coerce.number().int().min(2024).max(2100).default(2026),
});

/**
 * Returns a traceable, profile-backed federal family-status decision and, only
 * when the stored profile fits the approved narrow scope, a W-2-only federal
 * wage-tax preview. The endpoint never accepts caller-supplied tax facts that
 * could diverge from the persisted, RLS-protected profile.
 */
export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: federalFamilyQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const baselineFacts = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile);
    const kidnappingStatusReviews = await loadPersistedPhase1KidnappingStatusReviewFlags({
      supabase,
      taxProfileId: profile.taxProfileId,
      taxYear: profile.taxYear,
      ownerUserId: req.user.id,
      facts: baselineFacts,
    }).catch(() => new Map());
    const assessment = assessFederalFamilyProfile(profile, kidnappingStatusReviews);

    return NextResponse.json(
      {
        engine: 'federal-family-profile-v1',
        assessment,
      },
      {
        headers: {
          'Cache-Control': 'private, no-store',
        },
      },
    );
  },
);
