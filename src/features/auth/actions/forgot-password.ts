'use server';

import { createClient } from '@/services/supabase/server';
import { emailRecoveryVerifySchema, forgotPasswordSchema } from '@/schemas/auth.schema';
import { redirect } from 'next/navigation';
import { validateSupabaseEnv } from '@/services/supabase/validate';
import { getResetPasswordUrl, sanitizeRedirectPath } from '@/lib/env/site-url';

function emailRecoveryVerifyPath(email: string, message?: string) {
  const params = new URLSearchParams({ email });
  if (message) params.set('error', message);

  return `/auth/email-recovery/verify?${params.toString()}`;
}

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
    redirect('/auth/forgot-password?error=Unable+to+send+a+recovery+email.+Please+try+again+shortly.');
  }
  redirect(emailRecoveryVerifyPath(parsed.email));
}

export async function verifyEmailRecovery(formData: FormData) {
  validateSupabaseEnv();
  const supabase = await createClient();
  const parsed = emailRecoveryVerifySchema.parse({
    email: formData.get('email'),
    token: formData.get('token'),
  });
  const nextPath = sanitizeRedirectPath(formData.get('redirect'), '/auth/reset-password');

  const { error } = await supabase.auth.verifyOtp({
    email: parsed.email,
    token: parsed.token,
    type: 'recovery',
  });

  if (error) {
    redirect(emailRecoveryVerifyPath(parsed.email, 'This recovery code is invalid or has expired.'));
  }

  redirect(nextPath);
}
