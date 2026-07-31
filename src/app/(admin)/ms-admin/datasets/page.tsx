import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Dataset Management | Taxlyo Admin",
  description: "Inspect tax dataset versions, rulesets, and deployment states.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.datasets} pathname="/ms-admin/datasets" />;
}
