import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import { loadFullProfile } from '@/services/profile/profile.service';

const getScoresQuerySchema = z.object({
  taxYear: z.coerce.number().int().min(2020).max(2100).default(2026),
});

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: getScoresQuerySchema,
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    return NextResponse.json({
      completeness: profile.completeness,
      confidence: profile.confidence,
      readiness: profile.readiness,
    });
  }
);
