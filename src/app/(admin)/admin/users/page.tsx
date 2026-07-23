import { getAllUsers } from '@/features/admin/server/queries';
import { UsersDashboard } from '@/features/admin/components/users-dashboard';
import { requireAdminRole } from '@/lib/auth/require-admin';

export const metadata = {
  title: 'User Management | Taxlyo Admin',
  description: 'Enterprise user directory, account controls, and compliance deletion.',
};

export default async function Page() {
  const { role } = await requireAdminRole(['super-admin', 'support-admin']);
  const { users, total } = await getAllUsers({ page: 1, pageSize: 50 });

  return <UsersDashboard initialUsers={users} totalUsers={total} actorRole={role} />;
}
