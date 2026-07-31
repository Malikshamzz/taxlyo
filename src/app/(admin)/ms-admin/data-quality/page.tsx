import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Data Quality Center | Taxlyo Admin",
  description: "Detect missing tax rules, invalid brackets, duplicate records, and jurisdiction data gaps.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages['data-quality']} pathname="/ms-admin/data-quality" />;
}
