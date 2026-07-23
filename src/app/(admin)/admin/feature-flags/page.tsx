import { getFeatureFlags } from '@/features/admin/server/queries';
import { FeatureFlagsDashboard } from '@/features/admin/components/feature-flags-dashboard';
import { requireAdminRole } from '@/lib/auth/require-admin';

export const metadata = {
  title: 'Feature Flags | Taxlyo Admin',
  description: 'Manage release rollouts, experiments, and system kill switches.',
};

export default async function Page() {
  const { role } = await requireAdminRole(['super-admin', 'developer-admin']);
  const flags = await getFeatureFlags();

  return <FeatureFlagsDashboard initialFlags={flags} actorRole={role} />;
}
