'use server';

import { createClient } from '@/services/supabase/server';

export async function getProfile() {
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

export async function getUserSettings() {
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
      // Lazy initialize user settings
      const { data: defaultSettings, error: insertError } = await supabase
        .from('user_settings')
        .insert({
          user_id: user.id,
          theme: 'system',
          currency: 'USD',
          notifications: { email: true, push: false },
          preferred_state: null,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any)
        .select()
        .single();

      if (insertError) throw insertError;
      return defaultSettings;
    }
    throw error;
  }
  return data;
}
