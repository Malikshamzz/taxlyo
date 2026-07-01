'use server';

import { createClient } from '@/services/supabase/server';
import { revalidatePath } from 'next/cache';

export async function updateProfile(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  // Parse household metadata safely
  const household = (() => {
    const value = formData.get('household_metadata') as string | null;
    if (!value) return [];
    const trimmed = value.trim();
    if (trimmed === '' || trimmed === '[]') return [];
    try {
      return JSON.parse(trimmed);
    } catch (e) {
      console.error('Failed to parse household_metadata JSON:', e);
      return [];
    }
  })();

  // Update basic profile fields
  const { error: profileError } = await supabase
    .from('profiles')
    .update({
      full_name: formData.get('full_name') as string,
      avatar_url: formData.get('avatar_url') as string | null,
      state: formData.get('state') as string | null,
      business_type: formData.get('business_type') as string | null,
      income_range: formData.get('income_range') as string | null,
    } as never)
    .eq('id', user.id);

  if (profileError) {
    console.error('Supabase profile update error:', profileError);
    throw profileError;
  }

    // Update household metadata in tax_profiles (linked by user_id)
  const { error: householdError } = await supabase
    .from('tax_profiles')
    .update({ household_metadata: household })
    .eq('user_id', user.id);


  if (householdError) {
    console.error('Supabase household metadata update error:', householdError);
    throw householdError;
  }

  revalidatePath('/settings/profile');
}

export async function updatePassword(formData: FormData) {
  const supabase = await createClient();
  const newPassword = formData.get('new_password') as string;

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

import { settingsSchema, SettingsInput } from '../schemas/settings.schema';

export async function updateUserSettings(settings: SettingsInput) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const parsed = settingsSchema.parse(settings);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase.from('user_settings') as any)
    .update({
      theme: parsed.theme,
      currency: parsed.currency,
      preferred_state: parsed.preferred_state || null,
      notifications: parsed.notifications,
    })
    .eq('user_id', user.id);

  if (error) throw error;
  revalidatePath('/settings');
}
