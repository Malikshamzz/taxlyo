import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { loadFullProfile, saveModule } from '@/services/profile/profile.service';
import type { Database } from '@/types/database';
import type { ProfileModuleName, TaxIntelligenceProfile } from '@/types/profile.types';
import type { OnboardingFormData, OnboardingFormRawData } from '../schemas';
import type { OnboardingStep } from '../types';

type OnboardingData = OnboardingFormData | OnboardingFormRawData;

const STEP_MODULES: Partial<Record<OnboardingStep, readonly ProfileModuleName[]>> = {
  personal: ['personal'],
  filing: ['filing'],
  household: ['household'],
  'state-residency': ['state_residency'],
  income: ['income'],
  business: ['business'],
  'assets-investments': ['assets', 'investments'],
  rentals: ['rentals'],
  deductions: ['deductions'],
  'special-situations': ['special_situations'],
};

const ALL_MODULES: readonly ProfileModuleName[] = [
  'personal',
  'filing',
  'household',
  'state_residency',
  'income',
  'business',
  'assets',
  'investments',
  'rentals',
  'deductions',
  'special_situations',
];

function dataForModule(data: OnboardingData, moduleName: ProfileModuleName): unknown {
  switch (moduleName) {
    case 'personal': return data.personal;
    case 'filing': return data.filing;
    case 'household': return data.household;
    case 'income': return data.income;
    case 'business': return data.business;
    case 'assets': return data.assets;
    case 'investments': return data.investments;
    case 'rentals': return data.rentals;
    case 'state_residency': return data.state_residency;
    case 'deductions': return data.deductions;
    case 'special_situations': return data.special_situations;
  }
}

/**
 * Mirrors a successfully advanced onboarding section into the normalized tax
 * profile. The JSON profile remains a durable resume document; normalized
 * modules are the calculation contract. They must not drift apart.
 */
export async function syncOnboardingStepToCanonicalModules(
  supabase: SupabaseClient<Database>,
  userId: string,
  taxYear: number,
  step: OnboardingStep,
  data: OnboardingData,
): Promise<TaxIntelligenceProfile | null> {
  const modules = STEP_MODULES[step] ?? [];
  if (modules.length === 0) return null;

  for (const moduleName of modules) {
    await saveModule(supabase, userId, taxYear, moduleName, dataForModule(data, moduleName), true);
  }

  return loadFullProfile(supabase, userId, taxYear);
}

/**
 * Finalization is the only time we require the complete schema. It atomically
 * checks every normalized module through the same source of truth the tax
 * engine uses before allowing the dashboard hand-off.
 */
export async function syncFinalOnboardingToCanonicalModules(
  supabase: SupabaseClient<Database>,
  userId: string,
  taxYear: number,
  data: OnboardingFormData,
): Promise<TaxIntelligenceProfile> {
  for (const moduleName of ALL_MODULES) {
    await saveModule(supabase, userId, taxYear, moduleName, dataForModule(data, moduleName), false);
  }

  return loadFullProfile(supabase, userId, taxYear);
}
