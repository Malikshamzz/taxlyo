import { createClient } from '@/services/supabase/server';
import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';

export async function getAuthenticatedAdmin(): Promise<User | null> {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  // app_metadata is issued by Supabase/server-side administration. Never use
  // user_metadata for authorization because users can edit it themselves.
  return !error && user?.app_metadata?.role === 'admin' ? user : null;
}

/**
 * Server-side guard to require admin privileges.
 * Checks the user's server-controlled app_metadata role.
 * If the user is not authenticated, redirects to the sign-in page.
 * If the user is not an admin, redirects to the dashboard page.
 * Returns the authenticated User object.
 */
export async function requireAdmin() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      redirect('/auth/login');
    }
    redirect('/dashboard');
  }

  return admin;
}
