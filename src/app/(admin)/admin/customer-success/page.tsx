import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";

export default function Page() {
  return <AdminPage {...adminPages["customer-success"]} />;
}
