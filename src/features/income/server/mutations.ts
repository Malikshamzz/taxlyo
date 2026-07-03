'use server';

import { createClient } from '@/services/supabase/server';
import { revalidatePath } from 'next/cache';
import { loadFullProfile } from '@/services/profile/profile.service';
import type { IncomeEntryInsert, IncomeType, SimulationInsert } from '../types';
import type { Json } from '@/types/database';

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

function toCanonicalIncomeType(type: IncomeType) {
  switch (type) {
    case 'dividend':
      return 'dividends_ordinary';
    case 'capital_gains':
      return 'stock_gains';
    default:
      return type;
  }
}

function metadataObject(value: Json | null | undefined): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export async function addIncomeEntry(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const type = parseIncomeType(formData.get('income_type'));
  const amount = parseFloat(formData.get('amount') as string);
  const description = formData.get('description') as string;
  const amountCents = Math.round((Number.isFinite(amount) ? amount : 0) * 100);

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

  const taxProfile = await loadFullProfile(supabase, user.id, 2026);
  const { data: canonicalIncome, error: canonicalIncomeError } = await supabase
    .from('income_sources')
    .insert({
      tax_profile_id: taxProfile.taxProfileId,
      income_type: toCanonicalIncomeType(type),
      payer_name: description || null,
      amount_cents: amountCents,
      federal_tax_withheld_cents: 0,
      state_tax_withheld_cents: 0,
      currency: 'USD',
      state_code: taxProfile.stateResidency.periods.find((period) => period.isPrimary)?.stateCode ?? null,
      is_recurring: false,
      tax_year_earned: 2026,
      description,
      data_source: 'user_entered',
      confidence_score: 0.85,
      sort_order: taxProfile.income.sources.length,
      metadata: { source: 'income_page' },
    })
    .select('id')
    .single();

  if (canonicalIncomeError || !canonicalIncome) {
    throw canonicalIncomeError ?? new Error('Failed to create canonical income source');
  }

  // 2. Insert income entry
  const incomeInsert: IncomeEntryInsert = {
    simulation_id: primarySimulation.id,
    income_type: type,
    amount: Number.isFinite(amount) ? amount : 0,
    description,
    metadata: {
      canonicalIncomeSourceId: canonicalIncome.id,
      source: 'income_page',
    },
  };

  const { error } = await supabase.from('simulation_income').insert(incomeInsert);

  if (error) throw error;
  revalidatePath('/income');
}

export async function deleteIncomeEntry(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data: simulations, error: simulationsError } = await supabase
    .from('simulations')
    .select('id')
    .eq('user_id', user.id);

  if (simulationsError) throw simulationsError;

  const simulationIds = (simulations || []).map((simulation) => simulation.id);
  if (simulationIds.length === 0) return;

  const { data: incomeEntry, error: incomeFetchError } = await supabase
    .from('simulation_income')
    .select('metadata')
    .eq('id', id)
    .in('simulation_id', simulationIds)
    .maybeSingle();

  if (incomeFetchError) throw incomeFetchError;

  const metadata = metadataObject(incomeEntry?.metadata);
  const canonicalIncomeSourceId =
    typeof metadata.canonicalIncomeSourceId === 'string' ? metadata.canonicalIncomeSourceId : null;

  const { error } = await supabase
    .from('simulation_income')
    .delete()
    .eq('id', id)
    .in('simulation_id', simulationIds);

  if (error) throw error;

  if (canonicalIncomeSourceId) {
    const { error: canonicalDeleteError } = await supabase
      .from('income_sources')
      .delete()
      .eq('id', canonicalIncomeSourceId);

    if (canonicalDeleteError) throw canonicalDeleteError;
  }

  revalidatePath('/income');
  revalidatePath('/settings/profile');
  revalidatePath('/dashboard');
}
