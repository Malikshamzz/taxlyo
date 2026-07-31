import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Accuracy Verification | Taxlyo Admin",
  description: "Execute regression golden suites and verify output against source datasets.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.accuracy} pathname="/ms-admin/accuracy" />;
}
