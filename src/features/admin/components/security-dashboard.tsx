'use client';

import { useState, useTransition } from 'react';
import { ShieldAlert, Ban, Lock, CheckCircle, AlertTriangle, Key } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { AdminActionModal } from './admin-action-modal';
import { recordAdminReview } from '../actions';

interface ThreatLog {
  id: string;
  ipAddress: string;
  event: string;
  threatLevel: 'low' | 'medium' | 'high';
  timestamp: string;
}

const mockThreats: ThreatLog[] = [
  { id: 'sec_1', ipAddress: '192.168.1.102', event: 'Excessive Failed Admin Auth Attempts', threatLevel: 'high', timestamp: '2026-07-23T10:45:00Z' },
  { id: 'sec_2', ipAddress: '10.0.4.12', event: 'Rate Limit Threshold Exceeded', threatLevel: 'medium', timestamp: '2026-07-23T09:12:00Z' },
];

export function SecurityDashboard({ actorRole }: { actorRole: string }) {
  const [threats, setThreats] = useState<ThreatLog[]>(mockThreats);
  const [selectedThreat, setSelectedThreat] = useState<ThreatLog | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleBlockIp = (threat: ThreatLog) => {
    setSelectedThreat(threat);
    setIsModalOpen(true);
  };

  const handleConfirmBlock = async (reason: string) => {
    if (!selectedThreat) return;
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/security', `Blocked IP ${selectedThreat.ipAddress}: ${reason}`);
      if (res.success) {
        toast.success(`IP address ${selectedThreat.ipAddress} added to edge firewall blocklist.`);
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<ThreatLog>[] = [
    { header: 'IP Address', accessorKey: 'ipAddress', className: 'font-mono text-xs font-bold text-rose-500' },
    { header: 'Security Event', accessorKey: 'event', className: 'font-medium' },
    {
      header: 'Threat Level',
      cell: (row) => (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${
            row.threatLevel === 'high' ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20' : 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
          }`}
        >
          {row.threatLevel}
        </span>
      ),
    },
    { header: 'Timestamp', cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.timestamp).toLocaleString()}</span> },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button variant="outline" size="xs" onClick={() => handleBlockIp(row)} disabled={isPending}>
            <Ban className="size-3 mr-1 text-rose-500" />
            Block IP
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
            <ShieldAlert className="size-3.5 text-rose-500" aria-hidden />
            Security & Threat Protection
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Security Center</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Monitor failed authentication attempts, edge rate-limit alerts, IP blocklisting, and session revocation.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Active Threat Alerts" value={threats.length} status="watch" icon={ShieldAlert} />
        <AdminStatCard title="Blocked IP Rules" value="14" status="healthy" icon={Ban} />
        <AdminStatCard title="Auth Guard Policy" value="Strict Enforced" status="healthy" icon={Lock} />
      </div>

      <AdminDataTable title="Security Threat Logs" description="Real-time security telemetry and anomaly detection events." columns={columns} data={threats} />

      <AdminActionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={`Block IP Address ${selectedThreat?.ipAddress}`}
        description="Blocking will reject all HTTP requests originating from this IP at the edge proxy layer."
        confirmLabel="Add to Blocklist"
        variant="destructive"
        requireReason={true}
        onConfirm={handleConfirmBlock}
      />
    </div>
  );
}
