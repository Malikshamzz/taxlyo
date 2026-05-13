'use server';

import { createClient } from '@/services/supabase/server';
import { taxReturnSchema, taxReturnUpdateSchema } from '@/schemas';
import { revalidatePath } from 'next/cache';
import type { TaxReturnInput } from '@/schemas';

/**
 * Server-side mutations for tax returns.
 * Write operations — create, update, delete.
 */

export async function createTaxReturn(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const raw = Object.fromEntries(formData);
  const parsed = taxReturnSchema.parse({
    tax_year: Number(raw.tax_year),
    filing_status: raw.filing_status,
    total_income: Number(raw.total_income ?? 0),
    total_deductions: Number(raw.total_deductions ?? 0),
  });

  const { error } = await supabase
    .from('tax_returns')
    .insert({ ...parsed, user_id: user.id, status: 'draft' as const } as never);

  if (error) throw error;
  revalidatePath('/tax-returns');
}

export async function updateTaxReturn(id: string, formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const raw = Object.fromEntries(formData);
  const parsed = taxReturnUpdateSchema.parse(raw);

  const { error } = await supabase
    .from('tax_returns')
    .update(parsed as never)
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) throw error;
  revalidatePath(`/tax-returns/${id}`);
}

export async function deleteTaxReturn(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { error } = await supabase
    .from('tax_returns')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) throw error;
  revalidatePath('/tax-returns');
}
