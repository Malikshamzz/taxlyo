import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Background Jobs | Taxlyo Admin",
  description: "Monitor IRS updates, SEO jobs, AI jobs, and report rebuild queues.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.jobs} pathname="/ms-admin/jobs" />;
}
