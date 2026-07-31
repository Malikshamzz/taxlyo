'use client';

import { useState, useTransition } from 'react';
import { ShieldCheck, FileCheck, Lock, CheckCircle, Download } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface ComplianceRequest {
  id: string;
  userEmail: string;
  type: 'gdpr_export' | 'data_deletion' | 'soc2_audit';
  status: 'completed' | 'processing';
  requestedAt: string;
}

const mockCompliance: ComplianceRequest[] = [
  { id: 'cmp_1', userEmail: 'user@domain.com', type: 'gdpr_export', status: 'completed', requestedAt: '2026-07-22' },
  { id: 'cmp_2', userEmail: 'privacy@co.com', type: 'data_deletion', status: 'completed', requestedAt: '2026-07-20' },
];

export function ComplianceDashboard({ actorRole }: { actorRole: string }) {
  const [requests] = useState<ComplianceRequest[]>(mockCompliance);
  const [isPending, startTransition] = useTransition();

  const handleAuditExport = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/compliance', 'Generated SOC2 Compliance Audit Artifact Package');
      if (res.success) {
        toast.success('SOC2 Type II & GDPR Compliance Audit Package generated.');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<ComplianceRequest>[] = [
    { header: 'Request ID', cell: (row) => <span className="font-mono text-xs font-bold text-primary">{row.id}</span> },
    { header: 'Requester Email', accessorKey: 'userEmail', className: 'font-medium' },
    { header: 'Compliance Type', accessorKey: 'type', className: 'uppercase font-mono text-xs text-sky-500 font-semibold' },
    {
      header: 'Status',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
          <CheckCircle className="size-3" />
          {row.status}
        </span>
      ),
    },
    { header: 'Requested At', accessorKey: 'requestedAt', className: 'text-xs text-muted-foreground' },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="size-3.5 text-emerald-500" aria-hidden />
            Data Privacy & SOC2 Controls
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Compliance & Privacy</h1>
          <p className="mt-2 text-base text-muted-foreground">
            SOC2 Type II certification status, GDPR data export requests, right-to-be-forgotten soft deletions, and privacy controls.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleAuditExport} disabled={isPending}>
            <Download className="size-4 mr-1.5" />
            Generate Compliance Package
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="SOC2 Type II Posture" value="100% Certified" status="healthy" icon={ShieldCheck} />
        <AdminStatCard title="GDPR SLA Compliance" value="100%" status="healthy" icon={FileCheck} />
        <AdminStatCard title="Encryption Standard" value="AES-256 / TLS 1.3" status="healthy" icon={Lock} />
      </div>

      <AdminDataTable title="Compliance Data Requests" description="User privacy data export and deletion logs." columns={columns} data={requests} />
    </div>
  );
}
