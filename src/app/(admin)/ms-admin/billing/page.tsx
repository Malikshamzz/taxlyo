import { getPayments } from '@/features/admin/server/queries';
import { BillingDashboard } from '@/features/admin/components/billing-dashboard';
import { requireAdminRole } from '@/lib/auth/require-admin';

export const metadata = {
  title: 'Billing & Payments | Taxlyo Admin',
  description: 'Manage payments and subscription overrides.',
};

export default async function Page() {
  const { role } = await requireAdminRole(['super-admin', 'support-admin']);
  const { payments, total } = await getPayments(1, 50);

  return <BillingDashboard payments={payments} total={total} actorRole={role} />;
}
