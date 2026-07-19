import { redirect } from 'next/navigation';
import { createClient } from '@/services/supabase/server';
import { ensureUserProfile } from '@/features/auth/server/profile-bootstrap';
import { Sidebar } from '@/components/layout/sidebar';
import { Topbar } from '@/components/layout/topbar';
import { TaxProfileProvider } from '@/entities/tax-profile/provider';
import { loadCentralTaxProfileState } from '@/entities/tax-profile/server';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect('/auth/login');
  }

  let profile;
  try {
    profile = await ensureUserProfile(supabase, user);
  } catch (error) {
    console.error('[Dashboard] Profile bootstrap failed:', error);
    redirect('/onboarding');
  }

  if (!profile || (!profile.onboarding_completed && profile.onboarding_status !== 'completed')) {
    redirect('/onboarding');
  }

  // The dashboard is available as soon as onboarding is complete. Planning
  // state improves the experience, but a transient read failure must never
  // turn into an inaccessible dashboard or a redirect loop.
  let taxProfileState: Awaited<ReturnType<typeof loadCentralTaxProfileState>> | undefined;
  try {
    taxProfileState = await loadCentralTaxProfileState(supabase, user, profile);
  } catch (error) {
    console.error('[Dashboard] Failed to load central tax-profile state:', error);
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex flex-1 flex-col">
        <Topbar />
        <main className="flex-1 overflow-y-auto p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <TaxProfileProvider initialState={taxProfileState}>
              {children}
            </TaxProfileProvider>
          </div>
        </main>
      </div>
    </div>
  );
}
