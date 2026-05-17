import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createClient } from '@/services/supabase/server';

function getSafeRedirect(value: string | null) {
  if (value && value.startsWith('/') && !value.startsWith('//')) {
    return value;
  }

  return '/dashboard';
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const next = getSafeRedirect(requestUrl.searchParams.get('next'));

  if (code) {
    const supabase = await createClient();
    await supabase.auth.exchangeCodeForSession(code);
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin));
}

export async function POST() {
  return NextResponse.json(
    { message: 'Use GET for auth callbacks.' },
    { status: 405, headers: { Allow: 'GET' } },
  );
}
