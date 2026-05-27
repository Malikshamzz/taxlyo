import { DashboardShell, PageHeader } from '@/features/dashboard';
import { getDocumentsForPage } from '@/features/documents';
import { DocumentVault } from '@/features/documents/components/document-vault';
import { AlertTriangle } from 'lucide-react';
import { Suspense } from 'react';

export const metadata = {
  title: 'Document Vault | TaxLayer',
  description: 'Upload and parse your tax forms and business expense receipts.',
};

export const dynamic = 'force-dynamic';

async function DocumentsContent() {
  const { documents, error } = await getDocumentsForPage();

  return (
    <>
      {error && (
        <div className="mt-6 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}
      <DocumentVault initialDocuments={documents} uploadsDisabled={Boolean(error)} />
    </>
  );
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
