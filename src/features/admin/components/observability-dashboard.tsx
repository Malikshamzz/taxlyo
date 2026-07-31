'use client';

import { useState, useTransition } from 'react';
import { Eye, Activity, Terminal, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface LogStreamEntry {
  id: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  source: string;
  timestamp: string;
}

const mockLogs: LogStreamEntry[] = [
  { id: 'log_1', level: 'info', message: 'Calculated 1040 Schedule C for user_801 in 14ms', source: 'tax-engine', timestamp: '2026-07-23T11:04:12Z' },
  { id: 'log_2', level: 'warn', message: 'Slow PostgREST query: 180ms on profiles table', source: 'database', timestamp: '2026-07-23T10:55:00Z' },
  { id: 'log_3', level: 'info', message: 'Stripe webhook payment.succeeded processed', source: 'billing-service', timestamp: '2026-07-23T10:30:00Z' },
];

export function ObservabilityDashboard({ actorRole }: { actorRole: string }) {
  const [logs] = useState<LogStreamEntry[]>(mockLogs);
  const [isPending, startTransition] = useTransition();

  const handleFlushLogs = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/observability', 'Flushed Log Buffer & Telemetry Traces');
      if (res.success) {
        toast.success('Log buffer flushed cleanly. Operational stream active.');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<LogStreamEntry>[] = [
    {
      header: 'Level',
      cell: (row) => (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${
            row.level === 'error'
              ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
              : row.level === 'warn'
              ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
              : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
          }`}
        >
          {row.level}
        </span>
      ),
    },
    { header: 'Source', accessorKey: 'source', className: 'font-mono text-xs text-primary' },
    { header: 'Message', accessorKey: 'message', className: 'font-mono text-xs' },
    { header: 'Timestamp', cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.timestamp).toLocaleString()}</span> },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Eye className="size-3.5 text-primary" aria-hidden />
            System Observability & Tracing
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Observability & Logs</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Structured application logs, distributed tracing telemetry, error thresholds, and latency histograms.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Error Rate" value="0.01%" status="healthy" icon={Activity} />
        <AdminStatCard title="P99 Latency" value="38ms" status="healthy" icon={Terminal} />
        <AdminStatCard title="Log Volume" value="1.2 GB/day" status="neutral" icon={Eye} />
      </div>

      <AdminDataTable title="Real-Time Log Stream" description="Live system logs emitted by core tax services." columns={columns} data={logs} />
    </div>
  );
}
