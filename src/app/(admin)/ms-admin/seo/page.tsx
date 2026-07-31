import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "SEO Operations Center | Taxlyo Admin",
  description: "Manage blog performance, programmatic pages, indexing, and sitemap status.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'marketing-admin']);
  return <AdminPage {...adminPages.seo} pathname="/ms-admin/seo" />;
}
