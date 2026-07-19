'use server';

import { createClient } from '@/services/supabase/server';
import { loadFullProfile } from '@/services/profile/profile.service';
import type { IncomeEntry } from '../types';

/**
 * The income workspace is backed exclusively by the tax-intelligence profile.
 * It intentionally does not read or seed the legacy simulation_income table:
 * planning scenarios consume this canonical profile data instead.
 */
export async function getIncomeEntries(): Promise<IncomeEntry[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error('Unauthorized');

  const profile = await loadFullProfile(supabase, user.id, 2026);
  return profile.income.sources;
}
