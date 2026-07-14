'use server';

import { createClient } from '@/services/supabase/server';
import { resetPasswordSchema } from '@/schemas/auth.schema';
import { redirect } from 'next/navigation';
import { validateSupabaseEnv } from '@/services/supabase/validate';

export async function resetPassword(formData: FormData) {
  validateSupabaseEnv();
  const supabase = await createClient();
  const parsed = resetPasswordSchema.parse({
    password: formData.get('password'),
    confirm_password: formData.get('confirm_password'),
  });

  const {
    data: { user },
    error: sessionError,
  } = await supabase.auth.getUser();

  if (sessionError || !user) {
    redirect('/auth/reset-password?error=Your reset session is invalid or expired.');
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.password });
  if (error) {
    redirect('/auth/reset-password?error=Unable to update your password. Please request a new reset link.');
  }

  await supabase.auth.signOut({ scope: 'others' });

  redirect('/dashboard');
}
