import { DashboardShell, PageHeader } from '@/features/dashboard';
import { getDocuments } from '@/features/documents';
import { DocumentVault } from '@/features/documents/components/document-vault';
import { Suspense } from 'react';

export const metadata = {
  title: 'Document Vault | TaxLayer',
  description: 'Upload and parse your tax forms and business expense receipts.',
};

async function DocumentsContent() {
  const documents = await getDocuments();

  return <DocumentVault initialDocuments={documents} />;
}

export default function DocumentsPage() {
  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Documents"
        title="Your Document Vault"
        description="Securely upload, organize, and parse receipts, invoices, and 1099 tax forms."
      />
      <Suspense
        fallback={
          <div className="h-48 flex items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        }
      >
        <DocumentsContent />
      </Suspense>
    </DashboardShell>
  );
}
