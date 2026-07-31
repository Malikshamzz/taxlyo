import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Release Management Center | Taxlyo Admin",
  description: "Track deployments, migrations, feature rollouts, and rollback readiness.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.releases} pathname="/ms-admin/releases" />;
}
