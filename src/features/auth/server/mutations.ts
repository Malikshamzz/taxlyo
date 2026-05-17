'use server';

import { createClient } from '@/services/supabase/server';
import { forgotPasswordSchema, loginSchema, registerSchema } from '@/schemas';
import { redirect } from 'next/navigation';

function getSafeRedirect(value: FormDataEntryValue | null) {
  if (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')) {
    return value;
  }

  return '/dashboard';
}

export async function loginUser(formData: FormData) {
  const supabase = await createClient();
  const parsed = loginSchema.parse({
    email: formData.get('email'),
    password: formData.get('password'),
  });

  const { error } = await supabase.auth.signInWithPassword(parsed);
  if (error) throw error;
  redirect(getSafeRedirect(formData.get('redirect')));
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
  redirect('/auth/verify-email');
}

export async function logoutUser() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/auth/login');
}

export async function requestPasswordReset(formData: FormData) {
  const supabase = await createClient();
  const parsed = forgotPasswordSchema.parse({
    email: formData.get('email'),
  });
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.email, {
    redirectTo: `${baseUrl}/auth/reset-password`,
  });

  if (error) throw error;
  redirect('/auth/verify-email');
}

export async function updatePassword(formData: FormData) {
  const supabase = await createClient();
  const password = String(formData.get('password') ?? '');
  const confirmPassword = String(formData.get('confirm_password') ?? '');

  if (password.length < 8) {
    throw new Error('Password must be at least 8 characters');
  }

  if (password !== confirmPassword) {
    throw new Error('Passwords do not match');
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;

  redirect('/dashboard');
}
