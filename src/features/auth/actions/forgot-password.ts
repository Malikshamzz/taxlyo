'use server';

import { createClient } from '@/services/supabase/server';
import { forgotPasswordSchema } from '@/schemas/auth.schema';
import { redirect } from 'next/navigation';
import { validateSupabaseEnv } from '@/services/supabase/validate';
import { getResetPasswordUrl } from '@/lib/env/site-url';

export async function forgotPassword(formData: FormData) {
  validateSupabaseEnv();
  const supabase = await createClient();
  const parsed = forgotPasswordSchema.parse({
    email: formData.get('email'),
  });

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.email, {
    redirectTo: getResetPasswordUrl(),
  });

  if (error) {
    redirect(`/auth/forgot-password?error=${encodeURIComponent(error.message)}`);
  }
  redirect('/auth/verify-email');
}
