import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "State Tax Control Center | Taxlyo Admin",
  description: "Operate 50 states plus Washington DC with dataset versioning and bracket checks.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.states} pathname="/ms-admin/states" />;
}
