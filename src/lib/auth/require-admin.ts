import { createClient } from '@/services/supabase/server';
import { redirect } from 'next/navigation';

/**
 * Server-side guard to require admin privileges.
 * Checks the user's role in their metadata (app_metadata or user_metadata).
 * If the user is not authenticated, redirects to the sign-in page.
 * If the user is not an admin, redirects to the dashboard page.
 * Returns the authenticated User object.
 */
export async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    redirect('/auth/login');
  }

  const role = user.app_metadata?.role || user.user_metadata?.role || 'user';
  if (role !== 'admin') {
    redirect('/dashboard');
  }

  return user;
}
