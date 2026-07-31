import { getAdminStats } from '@/features/admin/server/queries';
import { AdminOverview } from '@/features/admin/components/admin-overview';
import { requireAdminRole } from '@/lib/auth/require-admin';

export const metadata = {
  title: 'Admin Control Center | Taxlyo',
  description: 'Enterprise executive control center.',
};

export default async function Page() {
  const { role } = await requireAdminRole(['super-admin']);
  const stats = await getAdminStats();

  return <AdminOverview stats={stats} actorRole={role} />;
}
