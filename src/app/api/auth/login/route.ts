import { NextResponse } from 'next/server';
import { loginSchema } from '@/schemas/auth.schema';
import { withApiSecurity } from '@/lib/api-security';

export async function GET() {
  return NextResponse.json({ message: 'Use POST to log in.' }, { status: 405, headers: { Allow: 'POST' } });
}

export const POST = withApiSecurity(
  { requireAuth: false, schema: loginSchema, rateLimit: { max: 5, windowMs: 60_000 } },
  async (_request, { payload, supabase }) => {
    const { error } = await supabase.auth.signInWithPassword(payload);
    if (error) {
      return NextResponse.json({ message: 'Invalid email or password.' }, { status: 401 });
    }

    const response = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
    return response;
  },
);
