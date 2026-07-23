'use server';

import { createClient } from '@/services/supabase/server';
import { loginSchema } from '@/schemas/auth.schema';
import { redirect } from 'next/navigation';
import { validateSupabaseEnv } from '@/services/supabase/validate';
import { sanitizeRedirectPath } from '@/lib/env/site-url';

function normalizePhone(phone: string): string {
  let cleaned = phone.replace(/\s+/g, '').replace(/[-\(\)]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '+92' + cleaned.substring(1);
  } else if (!cleaned.startsWith('+')) {
    if (cleaned.startsWith('3') && cleaned.length === 10) {
      cleaned = '+92' + cleaned;
    } else {
      cleaned = '+' + cleaned;
    }
  }
  return cleaned;
}

export async function login(formData: FormData) {
  // Ensure Supabase env vars are set
  validateSupabaseEnv();
  const supabase = await createClient();
  const parsed = loginSchema.parse({
    username: formData.get('username'),
    password: formData.get('password'),
  });
  const nextPath = sanitizeRedirectPath(formData.get('redirect'));

  const isEmail = parsed.username.includes('@');
  const loginCredentials = isEmail
    ? { email: parsed.username, password: parsed.password }
    : { phone: normalizePhone(parsed.username), password: parsed.password };

  const { error } = await supabase.auth.signInWithPassword(loginCredentials);
  if (error) {
    const params = new URLSearchParams({
      error: 'Invalid email/phone or password.',
      redirect: nextPath,
    });
    redirect(`/auth/login?${params.toString()}`);
  }
  redirect(nextPath);
}
