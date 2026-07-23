import { getAuditLog } from '@/features/admin/server/queries';
import { AuditDashboard } from '@/features/admin/components/audit-dashboard';
import { requireAdminRole } from '@/lib/auth/require-admin';

export const metadata = {
  title: 'Audit Vault | Taxlyo Admin',
  description: 'Immutable ledger of administrative actions and compliance events.',
};

export default async function Page() {
  const { role } = await requireAdminRole(['super-admin']);
  const { entries, total } = await getAuditLog({ page: 1, pageSize: 50 });

  return <AuditDashboard entries={entries} total={total} actorRole={role} />;
}
