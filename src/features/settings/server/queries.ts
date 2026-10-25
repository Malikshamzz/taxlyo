'use server';

import { createClient } from '@/services/supabase/server';
import { loadFullProfile } from '@/services/profile/profile.service';
import type { DashboardTaxYear } from '@/features/dashboard/utils/dashboard-tax-year';
import type { Profile, UserSettings, UserSettingsInsert } from '../types';

export async function getProfile(): Promise<Profile> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error) throw error;
  return data;
}

export async function getUserSettings(): Promise<UserSettings> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data, error } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', user.id)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      const initialSettings: UserSettingsInsert = {
        user_id: user.id,
        theme: 'system',
        currency: 'USD',
        notifications: { email: true, push: false },
        preferred_state: null,
        updated_at: new Date().toISOString(),
      };

      // Lazy initialize user settings
      const { data: defaultSettings, error: insertError } = await supabase
        .from('user_settings')
        .insert(initialSettings)
        .select()
        .single();

      if (insertError) throw insertError;
      return defaultSettings;
    }
    throw error;
  }
  return data;
}

export async function getTaxIntelligenceProfile(taxYear: DashboardTaxYear) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  return loadFullProfile(supabase, user.id, taxYear);
}
