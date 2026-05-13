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
