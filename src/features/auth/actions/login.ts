'use server';

import { createClient } from '@/services/supabase/server';
import { loginSchema } from '@/schemas/auth.schema';
import { redirect } from 'next/navigation';

function getSafeRedirect(value: FormDataEntryValue | null) {
  if (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')) {
    return value;
  }
  return '/dashboard';
}

export async function login(formData: FormData) {
  const supabase = await createClient();
  const parsed = loginSchema.parse({
    email: formData.get('email'),
    password: formData.get('password'),
  });

  const { error } = await supabase.auth.signInWithPassword(parsed);
  if (error) {
    redirect(`/sign-in?error=${encodeURIComponent(error.message)}`);
  }
  redirect(getSafeRedirect(formData.get('redirect')));
}
