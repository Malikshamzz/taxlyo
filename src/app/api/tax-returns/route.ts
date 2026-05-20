/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import { taxReturnSchema } from '@/schemas/tax-return.schema';

// GET: Fetch all tax returns for the authenticated user
export const GET = withApiSecurity(
  {
    requireAuth: true,
  },
  async (req, { supabase }) => {
    // Because RLS is enabled, selecting from tax_returns will only return the user's own data
    const { data: taxReturns, error } = await supabase
      .from('tax_returns')
      .select('*')
      .order('tax_year', { ascending: false });

    if (error) {
      throw error;
    }

    return NextResponse.json({ taxReturns });
  }
);

// POST: Create a new tax return
export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: taxReturnSchema,
  },
  async (req, { payload, supabase }) => {
    const { data: taxReturn, error } = await supabase
      .from('tax_returns')
      .insert({
        user_id: (req as any).user.id,
        tax_year: payload.tax_year,
        filing_status: payload.filing_status,
        status: 'draft',
        total_income: payload.total_income,
        total_deductions: payload.total_deductions,
      })
      .select()
      .single();

    if (error) {
      throw error;
    }

    return NextResponse.json({ taxReturn }, { status: 201 });
  }
);
