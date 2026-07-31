import { AdminPage } from "@/features/admin/components/admin-page";
import { adminPages } from "@/features/admin/control-center-data";
import { requireAdminRole } from "@/lib/auth/require-admin";

export const metadata = {
  title: "Document Management | Taxlyo Admin",
  description: "Monitor uploads, storage, OCR state, document processing, and reindexing.",
};

export default async function Page() {
  await requireAdminRole(['super-admin', 'support-admin']);
  return <AdminPage {...adminPages.documents} pathname="/ms-admin/documents" />;
}
