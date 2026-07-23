import { RevenueDashboard } from '@/features/admin/components/revenue-dashboard';
import { requireAdminRole } from '@/lib/auth/require-admin';

export const metadata = {
  title: 'Revenue Operations | Taxlyo Admin',
  description: 'Financial performance and subscription metrics.',
};

export default async function Page() {
  const { role } = await requireAdminRole(['super-admin']);
  return <RevenueDashboard actorRole={role} />;
}
