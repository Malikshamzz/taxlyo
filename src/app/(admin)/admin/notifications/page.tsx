import { getAdminNotifications } from '@/features/admin/server/queries';
import { NotificationsDashboard } from '@/features/admin/components/notifications-dashboard';
import { requireAdminRole } from '@/lib/auth/require-admin';

export const metadata = {
  title: 'Notification Center | Taxlyo Admin',
  description: 'Manage email templates, in-app notifications, and system broadcast announcements.',
};

export default async function Page() {
  const { role } = await requireAdminRole(['super-admin', 'marketing-admin']);
  const { notifications, total } = await getAdminNotifications(1, 25);

  return <NotificationsDashboard initialNotifications={notifications} totalCount={total} actorRole={role} />;
}
