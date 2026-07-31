import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "System Health | Taxlyo Admin",
  description: "Monitor database connection pool, API latency, queue backlog, and edge function health.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.system} pathname="/ms-admin/system" />;
}
