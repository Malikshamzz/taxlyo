'use server';

import { createClient } from '@/services/supabase/server';
import { ensureUserProfile } from '@/features/auth/server/profile-bootstrap';
import { registerSchema } from '@/schemas/auth.schema';
import { redirect } from 'next/navigation';
import { validateSupabaseEnv } from '@/services/supabase/validate';
import { getAuthCallbackUrl } from '@/lib/env/site-url';

export async function signup(formData: FormData) {
  // Ensure Supabase env vars are set
  validateSupabaseEnv();
  const supabase = await createClient();
  const parsed = registerSchema.parse({
    email: formData.get('email'),
    password: formData.get('password'),
    full_name: formData.get('full_name'),
    confirm_password: formData.get('confirm_password'),
  });

  const { data, error } = await supabase.auth.signUp({
    email: parsed.email,
    password: parsed.password,
    options: {
      data: { full_name: parsed.full_name },
      emailRedirectTo: getAuthCallbackUrl('/onboarding'),
    },
  });
  if (error) {
    redirect(`/auth/register?error=${encodeURIComponent(error.message)}`);
  }
  if (data.session && data.user) {
    try {
      await ensureUserProfile(supabase, data.user);
    } catch (profileError) {
      console.error('[Auth] Profile bootstrap after signup failed:', profileError);
    }
    redirect('/onboarding');
  }
  redirect('/auth/verify-email');
}
