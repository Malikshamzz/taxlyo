import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "AI Control Center | Taxlyo Admin",
  description: "Monitor AI requests, costs, tokens, error rates, and hallucination risk.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages.ai} pathname="/ms-admin/ai" />;
}
