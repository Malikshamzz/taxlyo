import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Simulation Management | Taxlyo Admin",
  description: "Monitor scenario usage, replay calculations, and inspect deterministic traces.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'support-admin']);
  return <AdminPage {...adminPages.simulations} pathname="/ms-admin/simulations" />;
}
