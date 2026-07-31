import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Legal & Compliance Center | Taxlyo Admin",
  description: "Track privacy requests, legal terms, disclaimer versions, and consent logs.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.compliance} pathname="/ms-admin/compliance" />;
}
