/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import { taxReturnUpdateSchema } from '@/schemas/tax-return.schema';

// Helper to verify user owns the specified tax return
async function verifyTaxReturnOwnership(userId: string, returnId: string, supabase: any): Promise<boolean> {
  if (!returnId) return false;
  const { data, error } = await supabase
    .from('tax_returns')
    .select('id')
    .eq('id', returnId)
    .eq('user_id', userId)
    .single();
  return !error && !!data;
}

// GET: Retrieve a single tax return by ID
export const GET = withApiSecurity(
  {
    requireAuth: true,
  },
  async (req, { supabase, params }) => {
    const { id } = params;

    // Check ownership
    const isOwner = await verifyTaxReturnOwnership((req as any).user.id, id, supabase);
    if (!isOwner) {
      return NextResponse.json(
        { error: { message: 'Tax return not found or access denied.', code: 'NOT_FOUND' } },
        { status: 404 }
      );
    }

    const { data: taxReturn, error } = await supabase
      .from('tax_returns')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      throw error;
    }

    return NextResponse.json({ taxReturn });
  }
);

// PUT: Update a single tax return by ID
export const PUT = withApiSecurity(
  {
    requireAuth: true,
    schema: taxReturnUpdateSchema,
  },
  async (req, { payload, supabase, params }) => {
    const { id } = params;

    // Check ownership
    const isOwner = await verifyTaxReturnOwnership((req as any).user.id, id, supabase);
    if (!isOwner) {
      return NextResponse.json(
        { error: { message: 'Tax return not found or access denied.', code: 'NOT_FOUND' } },
        { status: 404 }
      );
    }

    const { data: taxReturn, error } = await supabase
      .from('tax_returns')
      .update({
        ...payload,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      throw error;
    }

    return NextResponse.json({ taxReturn });
  }
);

// DELETE: Remove a single tax return by ID
export const DELETE = withApiSecurity(
  {
    requireAuth: true,
  },
  async (req, { supabase, params }) => {
    const { id } = params;

    // Check ownership
    const isOwner = await verifyTaxReturnOwnership((req as any).user.id, id, supabase);
    if (!isOwner) {
      return NextResponse.json(
        { error: { message: 'Tax return not found or access denied.', code: 'NOT_FOUND' } },
        { status: 404 }
      );
    }

    const { error } = await supabase
      .from('tax_returns')
      .delete()
      .eq('id', id);

    if (error) {
      throw error;
    }

    return NextResponse.json({ success: true });
  }
);
