'use server';

import { createClient } from '@/services/supabase/server';
import { revalidatePath } from 'next/cache';

export async function addIncomeEntry(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const type = formData.get('income_type') as string;
  const amount = parseFloat(formData.get('amount') as string);
  const description = formData.get('description') as string;

  // 1. Get primary simulation or create one
  let { data: primarySimulation } = await supabase
    .from('simulations')
    .select('id')
    .eq('user_id', user.id)
    .eq('is_primary', true)
    .maybeSingle();

  if (!primarySimulation) {
    const { data: newSim, error: newSimError } = await supabase
      .from('simulations')
      .insert({
        user_id: user.id,
        name: 'Primary Simulation',
        tax_year: 2026,
        status: 'active',
        is_primary: true,
        filing_status: 'single',
        calculation_snapshot: {},
        ai_context: {}
      } as any)
      .select('id')
      .single();

    if (newSimError) throw newSimError;
    primarySimulation = newSim;
  }

  // 2. Insert income entry
  const { error } = await supabase
    .from('simulation_income')
    .insert({
      simulation_id: primarySimulation.id,
      income_type: type as any,
      amount,
      description,
      metadata: {}
    } as any);

  if (error) throw error;
  revalidatePath('/income');
}

export async function deleteIncomeEntry(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { error } = await supabase
    .from('simulation_income')
    .delete()
    .eq('id', id);

  if (error) throw error;
  revalidatePath('/income');
}
