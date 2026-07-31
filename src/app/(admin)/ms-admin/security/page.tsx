import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Security Center | Taxlyo Admin",
  description: "Monitor failed logins, rate limits, API abuse, and session posture.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.security} pathname="/ms-admin/security" />;
}
