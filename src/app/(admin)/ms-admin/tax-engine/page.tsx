import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Tax Engine Control Center | Taxlyo Admin",
  description: "Monitor federal, self-employment, state, deduction, and dataset validation status.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages['tax-engine']} pathname="/ms-admin/tax-engine" />;
}
