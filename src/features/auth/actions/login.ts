'use server';

import { createClient } from '@/services/supabase/server';
import { loginSchema } from '@/schemas/auth.schema';
import { redirect } from 'next/navigation';
import { validateSupabaseEnv } from '@/services/supabase/validate';
import { sanitizeRedirectPath } from '@/lib/env/site-url';

export async function login(formData: FormData) {
  // Ensure Supabase env vars are set
  validateSupabaseEnv();
  const supabase = await createClient();
  const parsed = loginSchema.parse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  const nextPath = sanitizeRedirectPath(formData.get('redirect'));

  const { error } = await supabase.auth.signInWithPassword(parsed);
  if (error) {
    const params = new URLSearchParams({
      error: 'Invalid email or password.',
      redirect: nextPath,
    });
    redirect(`/auth/login?${params.toString()}`);
  }
  redirect(nextPath);
}
