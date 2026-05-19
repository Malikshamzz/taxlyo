'use server';

import { createClient } from '@/services/supabase/server';
import { resetPasswordSchema } from '@/schemas/auth.schema';
import { redirect } from 'next/navigation';

export async function resetPassword(formData: FormData) {
  const supabase = await createClient();
  const parsed = resetPasswordSchema.parse({
    password: formData.get('password'),
    confirm_password: formData.get('confirm_password'),
  });

  const { error } = await supabase.auth.updateUser({ password: parsed.password });
  if (error) {
    redirect(`/reset-password?error=${encodeURIComponent(error.message)}`);
  }

  redirect('/dashboard');
}
