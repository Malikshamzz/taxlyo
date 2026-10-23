import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';

export const dynamic = 'force-dynamic';

const documentsPageSchema = z.object({
  page: z.coerce.number().int().min(0).max(1000).default(0),
});

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: documentsPageSchema,
    rateLimit: {
      max: 40,
      windowMs: 60_000,
    },
  },
  async (req, { payload, supabase }) => {
    const { data, error } = await supabase
      .from('documents')
      .select('id,file_name,file_type,file_size,status,created_at,updated_at')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(payload.page * 100, payload.page * 100 + 99);

    if (error) throw error;

    return NextResponse.json(
      {
        documents: data ?? [],
        page: payload.page,
        nextPage: data?.length === 100 ? payload.page + 1 : null,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  },
);
