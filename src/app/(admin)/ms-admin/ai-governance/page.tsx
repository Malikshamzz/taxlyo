import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "AI Governance Center | Taxlyo Admin",
  description: "Monitor latency, cost, error rate, hallucination risk, and safety workflows.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'developer-admin']);
  return <AdminPage {...adminPages['ai-governance']} pathname="/ms-admin/ai-governance" />;
}
