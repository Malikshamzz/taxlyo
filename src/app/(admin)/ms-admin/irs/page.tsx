import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "IRS Data Management | Taxlyo Admin",
  description: "Manage federal brackets, deductions, credits, and IRS dataset versioning.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.irs} pathname="/ms-admin/irs" />;
}
