import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import { loadFullProfile } from '@/services/profile/profile.service';
import { fetchAuditLogs } from '@/services/profile/profile-audit.service';

const getAuditQuerySchema = z.object({
  taxYear: z.coerce.number().int().min(2020).max(2100).default(2026),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: getAuditQuerySchema,
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const logs = await fetchAuditLogs(supabase, profile.taxProfileId, payload.limit);
    return NextResponse.json({ auditLogs: logs });
  }
);
