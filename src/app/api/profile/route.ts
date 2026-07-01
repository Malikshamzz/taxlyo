import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import { loadFullProfile } from '@/services/profile/profile.service';

const getProfileQuerySchema = z.object({
  taxYear: z.coerce.number().int().min(2020).max(2100).default(2026),
});

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: getProfileQuerySchema,
  },
  async (req, { payload, supabase }) => {
    const userId = req.user.id;
    const profile = await loadFullProfile(supabase, userId, payload.taxYear);
    return NextResponse.json({ profile });
  }
);
