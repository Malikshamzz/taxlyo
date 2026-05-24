import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { handleAuthCallback } from '@/features/auth/server/callback';

export async function GET(request: NextRequest) {
  return handleAuthCallback(request);
}

export async function POST() {
  return NextResponse.json(
    { message: 'Use GET for auth callbacks.' },
    { status: 405, headers: { Allow: 'GET' } },
  );
}
