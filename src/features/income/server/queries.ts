'use server';

import { createClient } from '@/services/supabase/server';
import { getProfile } from '@/features/settings/server/queries';
import type { IncomeEntry, SimulationInsert } from '../types';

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

export async function getIncomeEntries(): Promise<IncomeEntry[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  // 1. Get primary simulation
  const { data: existingPrimarySimulation, error: simError } = await supabase
    .from('simulations')
    .select('id')
    .eq('user_id', user.id)
    .eq('is_primary', true)
    .maybeSingle();

  if (simError) return [];
  let primarySimulation = existingPrimarySimulation;

  // 2. If no primary simulation, create one
  if (!primarySimulation) {
    const { data: newSim, error: newSimError } = await supabase
      .from('simulations')
      .insert(createPrimarySimulation(user.id))
      .select('id')
      .single();

    if (newSimError) return [];
    primarySimulation = newSim;
  }

  // 3. Get income entries
  const { data: income, error: fetchError } = await supabase
    .from('simulation_income')
    .select('*')
    .eq('simulation_id', primarySimulation.id);

  if (fetchError) return [];

  // 4. Seed default entry from profile if list is empty
  if (!income || income.length === 0) {
    let profile;
    try {
      profile = await getProfile();
    } catch {
      profile = null;
    }

    if (profile && profile.income_range) {
      let amount = 85000;
      if (profile.income_range === 'under_50k') amount = 35000;
      else if (profile.income_range === '50k_100k') amount = 75000;
      else if (profile.income_range === '100k_250k') amount = 175000;
      else if (profile.income_range === '250k_500k') amount = 375000;
      else if (profile.income_range === 'over_500k') amount = 750000;

      const { data: seededIncome, error: seedError } = await supabase
        .from('simulation_income')
        .insert({
          simulation_id: primarySimulation.id,
          income_type: '1099_nec',
          amount,
          description: 'Projected Onboarding Income',
          metadata: {}
        })
        .select();

      if (!seedError && seededIncome) {
        return seededIncome;
      }
    }
  }

  return income || [];
}
