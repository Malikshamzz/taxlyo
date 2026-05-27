import type { Database } from '@/types/database';

export type IncomeEntry = Database['public']['Tables']['simulation_income']['Row'];
export type IncomeEntryInsert = Database['public']['Tables']['simulation_income']['Insert'];
export type IncomeType = IncomeEntry['income_type'];
export type SimulationInsert = Database['public']['Tables']['simulations']['Insert'];
