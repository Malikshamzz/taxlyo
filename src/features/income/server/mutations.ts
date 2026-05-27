'use server';

import { createClient } from '@/services/supabase/server';
import { revalidatePath } from 'next/cache';
import type { IncomeEntryInsert, IncomeType, SimulationInsert } from '../types';

const INCOME_TYPES = new Set<IncomeType>([
  'w2',
  '1099_misc',
  '1099_nec',
  'dividend',
  'interest',
  'capital_gains',
  'rental',
  'other',
]);

function parseIncomeType(value: FormDataEntryValue | null): IncomeType {
  return typeof value === 'string' && INCOME_TYPES.has(value as IncomeType)
    ? (value as IncomeType)
    : 'other';
}

function createPrimarySimulation(userId: string): SimulationInsert {
  return {
    user_id: userId,
    name: 'Primary Simulation',
    tax_year: 2026,
    status: 'active',
    is_primary: true,
    filing_status: 'single',
    calculation_snapshot: {},
    ai_context: {},
  };
}

export async function addIncomeEntry(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const type = parseIncomeType(formData.get('income_type'));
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
      .insert(createPrimarySimulation(user.id))
      .select('id')
      .single();

    if (newSimError) throw newSimError;
    primarySimulation = newSim;
  }

  // 2. Insert income entry
  const incomeInsert: IncomeEntryInsert = {
    simulation_id: primarySimulation.id,
    income_type: type,
    amount: Number.isFinite(amount) ? amount : 0,
    description,
    metadata: {},
  };

  const { error } = await supabase.from('simulation_income').insert(incomeInsert);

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
