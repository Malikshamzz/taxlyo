'use server';

import { createClient } from '@/services/supabase/server';
import { loginSchema, registerSchema } from '@/schemas';
import { redirect } from 'next/navigation';

export async function loginUser(formData: FormData) {
  const supabase = await createClient();
  const parsed = loginSchema.parse({
    email: formData.get('email'),
    password: formData.get('password'),
  });

  const { error } = await supabase.auth.signInWithPassword(parsed);
  if (error) throw error;
  redirect('/dashboard');
}

export async function registerUser(formData: FormData) {
  const supabase = await createClient();
  const parsed = registerSchema.parse({
    email: formData.get('email'),
    password: formData.get('password'),
    full_name: formData.get('full_name'),
    confirm_password: formData.get('confirm_password'),
  });

  const { error } = await supabase.auth.signUp({
    email: parsed.email,
    password: parsed.password,
    options: { data: { full_name: parsed.full_name } },
  });
  if (error) throw error;
  redirect('/verify-email');
}

export async function logoutUser() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
