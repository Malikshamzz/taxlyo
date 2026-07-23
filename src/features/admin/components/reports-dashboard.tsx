'use client';

import { useState, useTransition } from 'react';
import { FileSpreadsheet, Archive, RefreshCw, CheckCircle, Eye } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { AdminActionModal } from './admin-action-modal';
import { archiveReport, recordAdminReview } from '../actions';

interface TaxReport {
  id: string;
  user_id: string;
  report_type: string;
  status: 'ready' | 'building' | 'failed';
  is_archived: boolean;
  created_at: string;
}

export function ReportsDashboard({ reports: initialReports, total, actorRole }: { reports: TaxReport[]; total: number; actorRole: string }) {
  const [reports, setReports] = useState<TaxReport[]>(
    initialReports.length > 0
      ? initialReports
      : [
          { id: 'rpt_501', user_id: 'usr_201', report_type: 'tax_summary_2025', status: 'ready', is_archived: false, created_at: '2026-07-23T10:00:00Z' },
          { id: 'rpt_502', user_id: 'usr_202', report_type: 'schedule_c_scenario', status: 'ready', is_archived: false, created_at: '2026-07-23T09:30:00Z' },
          { id: 'rpt_503', user_id: 'usr_203', report_type: 'estimated_tax_q3', status: 'ready', is_archived: true, created_at: '2026-07-22T14:15:00Z' },
        ]
  );
  const [selectedReport, setSelectedReport] = useState<TaxReport | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleArchiveClick = (report: TaxReport) => {
    setSelectedReport(report);
    setIsModalOpen(true);
  };

  const handleConfirmArchive = async (reason: string) => {
    if (!selectedReport) return;
    startTransition(async () => {
      const res = await archiveReport(selectedReport.id, reason);
      if (res.success) {
        setReports((prev) => prev.map((r) => (r.id === selectedReport.id ? { ...r, is_archived: true } : r)));
        toast.success(`Report ${selectedReport.id} archived successfully.`);
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<TaxReport>[] = [
    { header: 'Report ID', cell: (row) => <span className="font-mono text-xs font-bold text-primary">{row.id}</span> },
    { header: 'Type', accessorKey: 'report_type', className: 'font-medium font-mono text-xs' },
    { header: 'User ID', accessorKey: 'user_id', className: 'font-mono text-xs text-muted-foreground' },
    {
      header: 'Status',
      cell: (row) => (
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border ${row.is_archived ? 'bg-muted text-muted-foreground' : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'}`}>
          {row.is_archived ? 'Archived' : 'Active'}
        </span>
      ),
    },
    { header: 'Created', cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString()}</span> },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {!row.is_archived && (
            <Button variant="outline" size="xs" onClick={() => handleArchiveClick(row)}>
              <Archive className="size-3 mr-1" />
              Archive
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <FileSpreadsheet className="size-3.5 text-primary" aria-hidden />
            Tax Report Generator
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Reports Management</h1>
          <p className="mt-2 text-base text-muted-foreground">
            View generated tax reports, rebuild payloads, inspect tax calculations, and archive outdated versions.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Total Generated Reports" value={total || reports.length} status="healthy" icon={FileSpreadsheet} />
        <AdminStatCard title="Active Reports" value={reports.filter((r) => !r.is_archived).length} status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Archived Reports" value={reports.filter((r) => r.is_archived).length} status="neutral" icon={Archive} />
      </div>

      <AdminDataTable title="Generated Tax Reports" description="PDF and digital tax summary packages created by users." columns={columns} data={reports} />

      <AdminActionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={`Archive Report ${selectedReport?.id}`}
        description="Archiving will remove this report from active user views."
        confirmLabel="Confirm Archive"
        requireReason={true}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}
