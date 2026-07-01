'use server';

import { redirect } from 'next/navigation';
import { phoneRecoveryRequestSchema, phoneRecoveryVerifySchema } from '@/schemas/auth.schema';
import { sanitizeRedirectPath } from '@/lib/env/site-url';
import { validateSupabaseEnv } from '@/services/supabase/validate';
import { createClient } from '@/services/supabase/server';

function phoneRecoveryErrorPath(phone: string, message: string) {
  const params = new URLSearchParams({
    phone,
    error: message,
  });

  return `/auth/phone-recovery?${params.toString()}`;
}

function phoneRecoveryVerifyPath(phone: string, message?: string) {
  const params = new URLSearchParams({ phone });
  if (message) params.set('error', message);

  return `/auth/phone-recovery/verify?${params.toString()}`;
}

function shouldShowPhoneProviderError(message: string) {
  const normalized = message.toLowerCase();

  return (
    normalized.includes('provider') ||
    normalized.includes('sms') ||
    normalized.includes('rate') ||
    normalized.includes('otp')
  );
}

export async function requestPhoneRecovery(formData: FormData) {
  validateSupabaseEnv();
  const supabase = await createClient();
  const parsed = phoneRecoveryRequestSchema.parse({
    phone: formData.get('phone'),
  });

  const { error } = await supabase.auth.signInWithOtp({
    phone: parsed.phone,
    options: {
      shouldCreateUser: false,
    },
  });

  if (error && shouldShowPhoneProviderError(error.message)) {
    redirect(phoneRecoveryErrorPath(parsed.phone, error.message));
  }

  redirect(phoneRecoveryVerifyPath(parsed.phone));
}

export async function verifyPhoneRecovery(formData: FormData) {
  validateSupabaseEnv();
  const supabase = await createClient();
  const parsed = phoneRecoveryVerifySchema.parse({
    phone: formData.get('phone'),
    token: formData.get('token'),
  });
  const nextPath = sanitizeRedirectPath(formData.get('redirect'), '/auth/reset-password');

  const { error } = await supabase.auth.verifyOtp({
    phone: parsed.phone,
    token: parsed.token,
    type: 'sms',
  });

  if (error) {
    redirect(phoneRecoveryVerifyPath(parsed.phone, error.message));
  }

  redirect(nextPath);
}
