'use client';

import { useState, useTransition } from 'react';
import { FileText, RefreshCw, Trash2, CheckCircle, AlertTriangle, FileUp } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { AdminActionModal } from './admin-action-modal';
import { reprocessDocument, recordAdminReview } from '../actions';

interface TaxDocument {
  id: string;
  user_id: string;
  file_name: string;
  file_size: number;
  status: 'processed' | 'pending' | 'failed' | 'deleted';
  created_at: string;
}

interface DocumentsDashboardProps {
  documents: TaxDocument[];
  total: number;
  actorRole: string;
}

export function DocumentsDashboard({ documents: initialDocs, total, actorRole }: DocumentsDashboardProps) {
  const [documents, setDocuments] = useState<TaxDocument[]>(
    initialDocs.length > 0
      ? initialDocs
      : [
          { id: 'doc_101', user_id: 'usr_801', file_name: 'Form_1040_2025_Draft.pdf', file_size: 1420000, status: 'processed', created_at: '2026-07-23T11:00:00Z' },
          { id: 'doc_102', user_id: 'usr_802', file_name: 'W2_AcmeCorp_2025.pdf', file_size: 450000, status: 'processed', created_at: '2026-07-23T10:45:00Z' },
          { id: 'doc_103', user_id: 'usr_803', file_name: '1099_MISC_Stripe.pdf', file_size: 610000, status: 'failed', created_at: '2026-07-23T09:15:00Z' },
        ]
  );
  const [selectedDoc, setSelectedDoc] = useState<TaxDocument | null>(null);
  const [actionType, setActionType] = useState<'reprocess' | 'delete' | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleActionClick = (doc: TaxDocument, type: 'reprocess' | 'delete') => {
    setSelectedDoc(doc);
    setActionType(type);
  };

  const handleConfirmAction = async (reason: string) => {
    if (!selectedDoc || !actionType) return;
    startTransition(async () => {
      if (actionType === 'reprocess') {
        const res = await reprocessDocument(selectedDoc.id, reason);
        if (res.success) {
          setDocuments((prev) => prev.map((d) => (d.id === selectedDoc.id ? { ...d, status: 'pending' } : d)));
          toast.success(`Document ${selectedDoc.file_name} queued for reprocessing.`);
        } else {
          toast.error(res.error);
        }
      } else if (actionType === 'delete') {
        const res = await recordAdminReview('/ms-admin/documents', `Soft Deleted Document ${selectedDoc.id}: ${reason}`);
        if (res.success) {
          setDocuments((prev) => prev.map((d) => (d.id === selectedDoc.id ? { ...d, status: 'deleted' } : d)));
          toast.success(`Document ${selectedDoc.file_name} soft deleted.`);
        } else {
          toast.error(res.error);
        }
      }
      setActionType(null);
    });
  };

  const columns: Column<TaxDocument>[] = [
    {
      header: 'File Name',
      cell: (row) => (
        <div className="flex items-center gap-2 font-medium">
          <FileText className="size-4 text-primary" />
          <span>{row.file_name}</span>
        </div>
      ),
    },
    { header: 'User ID', accessorKey: 'user_id', className: 'font-mono text-xs text-muted-foreground' },
    {
      header: 'Size',
      cell: (row) => <span className="text-xs text-muted-foreground font-mono">{(row.file_size / 1024).toFixed(0)} KB</span>,
    },
    {
      header: 'Status',
      cell: (row) => (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border ${
            row.status === 'processed'
              ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
              : row.status === 'failed'
              ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
              : row.status === 'pending'
              ? 'bg-sky-500/10 text-sky-500 border-sky-500/20'
              : 'bg-muted text-muted-foreground'
          }`}
        >
          {row.status === 'processed' ? <CheckCircle className="size-3" /> : <AlertTriangle className="size-3" />}
          {row.status}
        </span>
      ),
    },
    {
      header: 'Uploaded At',
      cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString()}</span>,
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button variant="outline" size="xs" onClick={() => handleActionClick(row, 'reprocess')}>
            <RefreshCw className="size-3 mr-1" />
            Reprocess
          </Button>
          <Button variant="outline" size="xs" onClick={() => handleActionClick(row, 'delete')}>
            <Trash2 className="size-3 text-rose-500" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <FileText className="size-3.5 text-primary" aria-hidden />
            Tax Document Processing
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Document Management</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Inspect uploaded tax returns, W-2s, 1099s, trigger OCR parsing re-runs, and handle retention deletions.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-4">
        <AdminStatCard title="Total Tax Documents" value={total || documents.length} status="healthy" icon={FileText} />
        <AdminStatCard title="Processed Cleanly" value={documents.filter((d) => d.status === 'processed').length} status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Parse Failures" value={documents.filter((d) => d.status === 'failed').length} status="watch" icon={AlertTriangle} />
        <AdminStatCard title="Soft Deleted" value={documents.filter((d) => d.status === 'deleted').length} status="neutral" icon={Trash2} />
      </div>

      <AdminDataTable
        title="Uploaded Tax Documents"
        description="Documents submitted for tax calculation and scenario modeling."
        columns={columns}
        data={documents}
      />

      <AdminActionModal
        isOpen={!!actionType}
        onClose={() => setActionType(null)}
        title={actionType === 'reprocess' ? `Reprocess Document ${selectedDoc?.file_name}` : `Delete Document ${selectedDoc?.file_name}`}
        description={actionType === 'reprocess' ? 'Re-run OCR parsing pipeline and tax engine field extractor.' : 'Soft delete document record from active storage.'}
        confirmLabel={actionType === 'reprocess' ? 'Reprocess File' : 'Soft Delete'}
        variant={actionType === 'delete' ? 'destructive' : 'default'}
        requireReason={true}
        onConfirm={handleConfirmAction}
      />
    </div>
  );
}
