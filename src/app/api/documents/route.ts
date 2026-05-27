import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';

export const dynamic = 'force-dynamic';

export const GET = withApiSecurity(
  {
    requireAuth: true,
    rateLimit: {
      max: 40,
      windowMs: 60_000,
    },
  },
  async (_req, { supabase }) => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const { data, error } = await supabase
      .from('documents')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return NextResponse.json(
      { documents: data ?? [] },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  },
);
