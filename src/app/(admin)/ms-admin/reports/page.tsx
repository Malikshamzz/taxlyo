import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Reports Management | Taxlyo Admin",
  description: "Inspect generated reports, downloads, report types, rebuilds, and deletes.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'support-admin']);
  return <AdminPage {...adminPages.reports} pathname="/ms-admin/reports" />;
}
