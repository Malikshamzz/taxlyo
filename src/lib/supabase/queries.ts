/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

export type TypedSupabaseClient = SupabaseClient<Database>;

// ==========================================
// 1. PROFILES
// ==========================================

export async function getProfile(supabase: TypedSupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null; // Not found is handled gracefully
    }
    throw error;
  }
  return data;
}

export async function updateProfile(
  supabase: TypedSupabaseClient,
  userId: string,
  updates: Database['public']['Tables']['profiles']['Update']
) {
  const { data, error } = await (supabase
    .from('profiles') as any)
    .update(updates)
    .eq('id', userId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// ==========================================
// 2. ONBOARDING PROGRESS
// ==========================================

export async function getOnboardingProgress(supabase: TypedSupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('onboarding_progress')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    throw error;
  }
  return data;
}

export async function saveOnboardingProgress(
  supabase: TypedSupabaseClient,
  progress: Database['public']['Tables']['onboarding_progress']['Insert']
) {
  const { data, error } = await supabase
    .from('onboarding_progress')
    .upsert(progress as any)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// ==========================================
// 3. SIMULATIONS
// ==========================================

export async function getSimulations(supabase: TypedSupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('simulations')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (error) throw error;
  return data;
}

export async function getSimulationById(supabase: TypedSupabaseClient, id: string) {
  const { data, error } = await supabase
    .from('simulations')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    throw error;
  }
  return data;
}

export async function createSimulation(
  supabase: TypedSupabaseClient,
  simulation: Database['public']['Tables']['simulations']['Insert']
) {
  const { data, error } = await supabase
    .from('simulations')
    .insert(simulation as any)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateSimulation(
  supabase: TypedSupabaseClient,
  id: string,
  updates: Database['public']['Tables']['simulations']['Update']
) {
  const { data, error } = await (supabase
    .from('simulations') as any)
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteSimulation(supabase: TypedSupabaseClient, id: string) {
  const { error } = await supabase
    .from('simulations')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return true;
}

// ==========================================
// 4. DEDUCTIONS
// ==========================================

export async function getDeductionsForSimulation(supabase: TypedSupabaseClient, simulationId: string) {
  const { data, error } = await supabase
    .from('simulation_deductions')
    .select('*')
    .eq('simulation_id', simulationId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

export async function addDeduction(
  supabase: TypedSupabaseClient,
  deduction: Database['public']['Tables']['simulation_deductions']['Insert']
) {
  const { data, error } = await supabase
    .from('simulation_deductions')
    .insert(deduction as any)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateDeduction(
  supabase: TypedSupabaseClient,
  id: string,
  updates: Database['public']['Tables']['simulation_deductions']['Update']
) {
  const { data, error } = await (supabase
    .from('simulation_deductions') as any)
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteDeduction(supabase: TypedSupabaseClient, id: string) {
  const { error } = await supabase
    .from('simulation_deductions')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return true;
}

// ==========================================
// 5. INCOME
// ==========================================

export async function getIncomeForSimulation(supabase: TypedSupabaseClient, simulationId: string) {
  const { data, error } = await supabase
    .from('simulation_income')
    .select('*')
    .eq('simulation_id', simulationId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

export async function addIncome(
  supabase: TypedSupabaseClient,
  income: Database['public']['Tables']['simulation_income']['Insert']
) {
  const { data, error } = await supabase
    .from('simulation_income')
    .insert(income as any)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateIncome(
  supabase: TypedSupabaseClient,
  id: string,
  updates: Database['public']['Tables']['simulation_income']['Update']
) {
  const { data, error } = await (supabase
    .from('simulation_income') as any)
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteIncome(supabase: TypedSupabaseClient, id: string) {
  const { error } = await supabase
    .from('simulation_income')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return true;
}

// ==========================================
// 6. REPORTS
// ==========================================

export async function getReportsForSimulation(supabase: TypedSupabaseClient, simulationId: string) {
  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .eq('simulation_id', simulationId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

export async function getReportById(supabase: TypedSupabaseClient, id: string) {
  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    throw error;
  }
  return data;
}

export async function createReport(
  supabase: TypedSupabaseClient,
  report: Database['public']['Tables']['reports']['Insert']
) {
  const { data, error } = await supabase
    .from('reports')
    .insert(report as any)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteReport(supabase: TypedSupabaseClient, id: string) {
  const { error } = await supabase
    .from('reports')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return true;
}

// ==========================================
// 7. USER SETTINGS
// ==========================================

export async function getUserSettings(supabase: TypedSupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    throw error;
  }
  return data;
}

export async function updateUserSettings(
  supabase: TypedSupabaseClient,
  userId: string,
  updates: Database['public']['Tables']['user_settings']['Update']
) {
  const { data, error } = await (supabase
    .from('user_settings') as any)
    .update(updates)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) throw error;
  return data;
}
