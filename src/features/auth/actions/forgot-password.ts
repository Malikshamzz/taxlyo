'use server';

import { createClient } from '@/services/supabase/server';
import { forgotPasswordSchema } from '@/schemas/auth.schema';
import { redirect } from 'next/navigation';
import { validateSupabaseEnv } from '@/services/supabase/validate';

function getURL() {
  let url =
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ??
    process.env.NEXT_PUBLIC_VERCEL_URL ??
    process.env.NEXT_PUBLIC_SITE_URL ??
    'http://localhost:3000';

  url = url.startsWith('http') ? url : `https://${url}`;
  url = url.endsWith('/') ? url.slice(0, -1) : url;
  return url;
}

export async function forgotPassword(formData: FormData) {
  validateSupabaseEnv();
  const supabase = await createClient();
  const parsed = forgotPasswordSchema.parse({
    email: formData.get('email'),
  });
  const baseUrl = getURL();

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.email, {
    redirectTo: `${baseUrl}/reset-password`,
  });

  if (error) {
    redirect(`/forgot-password?error=${encodeURIComponent(error.message)}`);
  }
  redirect('/verify-email');
}
