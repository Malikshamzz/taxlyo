import { NextResponse } from 'next/server';
import { createClient } from '@/services/supabase/server';

export async function GET() {
  return NextResponse.json(
    { message: 'Use POST to log out.' },
    { status: 405, headers: { Allow: 'POST' } },
  );
}

export async function POST() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
