import { redirect } from 'next/navigation';
import { createClient } from '@/services/supabase/server';
import { Sidebar } from '@/components/layout/sidebar';
import { Topbar } from '@/components/layout/topbar';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect('/sign-in');
  }

  const { data } = await supabase
    .from('profiles')
    .select('onboarding_status')
    .eq('id', user.id)
    .single();

  const profile = data as { onboarding_status: string } | null;

  if (!profile || profile.onboarding_status !== 'completed') {
    redirect('/onboarding');
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex flex-1 flex-col">
        <Topbar />
        <main className="flex-1 overflow-y-auto p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
