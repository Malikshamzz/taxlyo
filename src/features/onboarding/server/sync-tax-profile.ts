import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import type { ProfileModuleName } from '@/types/profile.types';
import { saveModule } from '@/services/profile/profile.service';
import {
  buildOnboardingProfileModulePayloads,
} from '../sync-profile';
import type { OnboardingFormRawData } from '../schemas';
import type { OnboardingStep } from '../types';

const STEP_MODULES: Partial<Record<OnboardingStep, ProfileModuleName[]>> = {
  personal: ['personal'],
  filing: ['filing'],
  'state-residency': ['state_residency'],
  income: ['income'],
  business: ['business'],
  'assets-investments': ['assets', 'investments'],
  rentals: ['rentals'],
  deductions: ['deductions'],
};

/** Exposed for focused tests and for future onboarding-step instrumentation. */
export function getProfileModulesForOnboardingStep(step: OnboardingStep): ProfileModuleName[] {
  return STEP_MODULES[step] ?? [];
}

/**
 * Mirrors a completed or autosaved onboarding step into the canonical profile
 * tables that feed every tax engine. The onboarding checkpoint remains the
 * resume/offline record; this function prevents its JSON summary from becoming
 * a disconnected second profile.
 */
export async function syncOnboardingStepToTaxProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
  formData: Partial<OnboardingFormRawData> | Record<string, unknown>,
  step: OnboardingStep,
  isDraft = true,
): Promise<void> {
  const data = formData as Partial<OnboardingFormRawData>;
  const taxYear = typeof data.taxYear === 'number' ? data.taxYear : 2026;
  const payloads = buildOnboardingProfileModulePayloads(data);
  const modules = step === 'complete'
    ? Object.keys(payloads) as ProfileModuleName[]
    : getProfileModulesForOnboardingStep(step);

  for (const profileModule of modules) {
    const payload = payloads[profileModule];
    if (payload === undefined) continue;
    await saveModule(supabase, userId, taxYear, profileModule, payload, isDraft);
  }
}
