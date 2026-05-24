import { createClient } from '@/services/supabase/server';
import { redirect } from 'next/navigation';

/**
 * Server-side guard to require completed onboarding status.
 * If the user is not authenticated, redirects to the sign-in page.
 * If the onboarding_status in the user profile is not 'completed', redirects to the onboarding flow.
 * Returns the authenticated user and their profile.
 */
export async function requireOnboarding() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    redirect('/auth/login');
  }

  const { data, error: profileError } = await supabase
    .from('profiles')
    .select('onboarding_status')
    .eq('id', user.id)
    .single();

  const profile = data as { onboarding_status: string } | null;

  if (profileError || !profile || profile.onboarding_status !== 'completed') {
    redirect('/onboarding');
  }

  return { user, profile };
}
