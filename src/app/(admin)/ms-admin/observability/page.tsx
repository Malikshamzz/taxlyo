import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Observability Center | Taxlyo Admin",
  description: "Track telemetry, web vitals, API latency, DB performance, and queue backlog.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.observability} pathname="/ms-admin/observability" />;
}
