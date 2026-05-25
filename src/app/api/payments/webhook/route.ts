import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { createClient } from '@/services/supabase/server';
import { Database } from '@/types/database';

/**
 * Payments webhook endpoint.
 * Expected request:
 *   - Method: POST
 *   - Header `x-webhook-secret` must match env var `PAYMENTS_WEBHOOK_SECRET`.
 *   - JSON body with payment data.
 *
 * This endpoint stores the received payment record in the `payments` table.
 * It includes basic CSRF (shared secret) verification to protect against
 * unauthorized calls.
 */
export async function POST(req: Request) {
  // Verify shared secret header
  const secretHeader = headers().get('x-webhook-secret');
  const expectedSecret = process.env.PAYMENTS_WEBHOOK_SECRET;

  if (!expectedSecret || secretHeader !== expectedSecret) {
    return new NextResponse(JSON.stringify({ error: 'Invalid webhook secret' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch (e) {
    return new NextResponse(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Basic shape validation – you can replace with Zod schema if needed
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('user_id' in payload) ||
    !('amount' in payload) ||
    !('currency' in payload) ||
    !('status' in payload)
  ) {
    return new NextResponse(JSON.stringify({ error: 'Invalid payload structure' }), {
      status: 422,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from('payments')
    .insert(payload as Database['public']['Tables']['payments']['Insert'])
    .select()
    .single();

  if (error) {
    console.error('Failed to store payment webhook:', error);
    return new NextResponse(JSON.stringify({ error: 'Database error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new NextResponse(JSON.stringify({ success: true, record: data }), {
    status: 201,
    headers: { 'Content-Type': 'application/json' },
  });
}
