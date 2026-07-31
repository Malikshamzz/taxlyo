import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Customer Success Center | Taxlyo Admin",
  description: "Monitor account health, churn risk, satisfaction, and onboarding burden.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'support-admin']);
  return <AdminPage {...adminPages['customer-success']} pathname="/ms-admin/customer-success" />;
}
