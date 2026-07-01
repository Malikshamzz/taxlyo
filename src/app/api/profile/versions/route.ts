import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import { loadFullProfile, createProfileSnapshot } from '@/services/profile/profile.service';
import { getVersionHistory } from '@/services/profile/profile-version.service';

const getVersionsQuerySchema = z.object({
  taxYear: z.coerce.number().int().min(2020).max(2100).default(2026),
});

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: getVersionsQuerySchema,
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const history = await getVersionHistory(supabase, profile.taxProfileId);
    return NextResponse.json({ versions: history });
  }
);

const postVersionSchema = z.object({
  taxYear: z.number().int().min(2020).max(2100).default(2026),
  changeSummary: z.string().max(500).optional().nullable(),
});

export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: postVersionSchema,
  },
  async (req, { payload, supabase }) => {
    try {
      const versionNumber = await createProfileSnapshot(
        supabase,
        req.user.id,
        payload.taxYear,
        payload.changeSummary
      );
      return NextResponse.json({ success: true, versionNumber }, { status: 201 });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create snapshot';
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }
);
