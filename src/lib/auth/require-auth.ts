import { createClient } from '@/services/supabase/server';
import { redirect } from 'next/navigation';

/**
 * Server-side guard to require authentication.
 * If the user is not authenticated, redirects to the sign-in page.
 * Returns the authenticated User object.
 */
export async function requireAuth() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    redirect('/auth/login');
  }

  return user;
}
