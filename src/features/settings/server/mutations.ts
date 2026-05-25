'use server';

import { createClient } from '@/services/supabase/server';
import { revalidatePath } from 'next/cache';

export async function updateProfile(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const updates = {
    full_name: formData.get('full_name') as string,
    avatar_url: formData.get('avatar_url') as string | null,
    state: formData.get('state') as string | null,
    business_type: formData.get('business_type') as string | null,
    income_range: formData.get('income_range') as string | null,
  };

  const { error } = await supabase
    .from('profiles')
    .update(updates as never)
    .eq('id', user.id);

  if (error) throw error;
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
