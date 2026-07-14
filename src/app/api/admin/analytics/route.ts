import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/auth/require-admin';

async function requireAdminResponse() {
  return (await getAuthenticatedAdmin())
    ? null
    : NextResponse.json({ message: 'Administrator access is required.' }, { status: 403 });
}

export async function GET() {
  const unauthorized = await requireAdminResponse();
  if (unauthorized) return unauthorized;
  return NextResponse.json({ message: 'Not implemented' }, { status: 501 });
}

export async function POST() {
  const unauthorized = await requireAdminResponse();
  if (unauthorized) return unauthorized;
  return NextResponse.json({ message: 'Not implemented' }, { status: 501 });
}
