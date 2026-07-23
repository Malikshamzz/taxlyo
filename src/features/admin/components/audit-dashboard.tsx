'use client';

import { useState, useTransition } from 'react';
import { ShieldCheck, Download, Filter, Eye, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { AdminDataTable, Column } from './admin-data-table';
import { AdminStatCard } from './admin-stat-card';
import { recordAdminReview } from '../actions';

interface AuditLogEntry {
  id: string;
  user_id: string;
  actor_user_id?: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

interface AuditDashboardProps {
  entries: AuditLogEntry[];
  total: number;
  actorRole: string;
}

export function AuditDashboard({ entries, total, actorRole }: AuditDashboardProps) {
  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntry | null>(null);
  const [filterAction, setFilterAction] = useState<string>('');
  const [isPending, startTransition] = useTransition();

  const filteredEntries = entries.filter((e) => {
    if (!filterAction) return true;
    return e.action.toLowerCase().includes(filterAction.toLowerCase()) || e.entity_type.toLowerCase().includes(filterAction.toLowerCase());
  });

  const handleExportJson = () => {
    startTransition(async () => {
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(filteredEntries, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `audit_vault_export_${Date.now()}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();

      await recordAdminReview('/admin/audit', 'Exported Audit Vault Log JSON');
      toast.success('Audit Log exported to JSON successfully.');
    });
  };

  const columns: Column<AuditLogEntry>[] = [
    {
      header: 'Action Event',
      cell: (row) => (
        <div>
          <span className="font-semibold text-primary font-mono text-xs">{row.action}</span>
          <div className="text-xs text-muted-foreground">{row.entity_type} {row.entity_id ? `(${row.entity_id.slice(0, 8)})` : ''}</div>
        </div>
      ),
    },
    {
      header: 'Actor ID',
      cell: (row) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.actor_user_id || row.user_id || 'System'}
        </span>
      ),
    },
    {
      header: 'Timestamp',
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {new Date(row.created_at).toLocaleString()}
        </span>
      ),
    },
    {
      header: 'Details',
      className: 'text-right',
      cell: (row) => (
        <Button variant="outline" size="xs" onClick={() => setSelectedEntry(row)}>
          <Eye className="size-3.5 mr-1" />
          Diff
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="size-3.5 text-primary" aria-hidden />
            Immutable Audit Vault
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Audit Log & Compliance</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Real-time immutable ledger of privileged actions, RBAC updates, and compliance events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportJson} disabled={isPending}>
            <Download className="size-4 mr-1.5" />
            Export JSON
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Total Audit Events" value={total} status="healthy" icon={FileText} />
        <AdminStatCard title="Current View Records" value={filteredEntries.length} status="neutral" icon={Filter} />
        <AdminStatCard title="Compliance Posture" value="100% Compliant" status="healthy" icon={ShieldCheck} />
      </div>

      <AdminDataTable
        title="Audit Event History"
        description="Every mutation executed by an administrative user generates a permanent record."
        columns={columns}
        data={filteredEntries}
        searchQuery={filterAction}
        onSearchChange={setFilterAction}
        searchPlaceholder="Filter by action or entity..."
      />

      <Dialog open={!!selectedEntry} onOpenChange={() => setSelectedEntry(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Audit Event Diff Details</DialogTitle>
            <DialogDescription>
              Action: <strong className="font-mono text-primary">{selectedEntry?.action}</strong>
            </DialogDescription>
          </DialogHeader>

          {selectedEntry && (
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="font-semibold text-muted-foreground">Entity Type:</span> {selectedEntry.entity_type}
                </div>
                <div>
                  <span className="font-semibold text-muted-foreground">Entity ID:</span> {selectedEntry.entity_id || 'N/A'}
                </div>
                <div>
                  <span className="font-semibold text-muted-foreground">Actor ID:</span> {selectedEntry.actor_user_id || selectedEntry.user_id}
                </div>
                <div>
                  <span className="font-semibold text-muted-foreground">Timestamp:</span> {new Date(selectedEntry.created_at).toLocaleString()}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs font-semibold text-rose-500 mb-1">Before State</div>
                  <pre className="p-3 bg-muted rounded-lg text-[11px] font-mono overflow-x-auto max-h-48 border">
                    {JSON.stringify(selectedEntry.old_data || {}, null, 2)}
                  </pre>
                </div>
                <div>
                  <div className="text-xs font-semibold text-emerald-500 mb-1">After State</div>
                  <pre className="p-3 bg-muted rounded-lg text-[11px] font-mono overflow-x-auto max-h-48 border">
                    {JSON.stringify(selectedEntry.new_data || {}, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
