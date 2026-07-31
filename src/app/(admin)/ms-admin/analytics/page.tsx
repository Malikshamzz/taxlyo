import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Analytics Center | Taxlyo Admin",
  description: "Track retention, funnels, revenue, churn, and cohorts.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'marketing-admin', 'developer-admin']);
  return <AdminPage {...adminPages.analytics} pathname="/ms-admin/analytics" />;
}
