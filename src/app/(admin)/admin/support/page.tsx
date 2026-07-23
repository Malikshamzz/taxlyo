import { SupportDashboard } from '@/features/admin/components/support-dashboard';
import { requireAdminRole } from '@/lib/auth/require-admin';

export const metadata = {
  title: 'Support Center | Taxlyo Admin',
  description: 'Customer ticket queue and SLA tracking.',
};

export default async function Page() {
  const { role } = await requireAdminRole(['super-admin', 'support-admin']);
  return <SupportDashboard actorRole={role} />;
}
