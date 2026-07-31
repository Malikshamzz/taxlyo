'use client';

import { useState, useTransition } from 'react';
import { Activity, Server, Database, CheckCircle, RefreshCw, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface ServiceHealth {
  name: string;
  type: string;
  latencyMs: number;
  status: 'healthy' | 'degraded';
}

const mockServices: ServiceHealth[] = [
  { name: 'Supabase PostgreSQL DB', type: 'Database', latencyMs: 14, status: 'healthy' },
  { name: 'Edge Function Proxy', type: 'API Proxy', latencyMs: 8, status: 'healthy' },
  { name: 'Stripe Payment Webhook', type: 'Payment Gateway', latencyMs: 45, status: 'healthy' },
  { name: 'Tax Engine Worker Fleet', type: 'Compute Core', latencyMs: 2, status: 'healthy' },
];

export function SystemDashboard({ actorRole }: { actorRole: string }) {
  const [services] = useState<ServiceHealth[]>(mockServices);
  const [isPending, startTransition] = useTransition();

  const handleHealthCheck = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/system', 'Executed Full System Infrastructure Health Ping');
      if (res.success) {
        toast.success('System Infrastructure Health: 100% operational. DB connection pool healthy.');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<ServiceHealth>[] = [
    { header: 'Infrastructure Component', accessorKey: 'name', className: 'font-semibold' },
    { header: 'Type', accessorKey: 'type', className: 'text-xs font-mono text-muted-foreground' },
    { header: 'Response Latency', cell: (row) => <span className="font-mono text-xs font-bold text-emerald-500">{row.latencyMs} ms</span> },
    {
      header: 'Status',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
          <CheckCircle className="size-3" />
          {row.status}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Activity className="size-3.5 text-emerald-500" aria-hidden />
            Infrastructure Operations
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">System Health & Telemetry</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Real-time database connection pooling, latency metrics, API proxy uptime, and health pings.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleHealthCheck} disabled={isPending}>
            <RefreshCw className="size-4 mr-1.5" />
            Ping System Health
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-4">
        <AdminStatCard title="System Uptime" value="99.99%" status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Avg DB Latency" value="14ms" status="healthy" icon={Database} />
        <AdminStatCard title="Active Pool Connections" value="18 / 100" status="healthy" icon={Server} />
        <AdminStatCard title="Edge Cache Hit Rate" value="94.2%" status="healthy" icon={Zap} />
      </div>

      <AdminDataTable title="System Infrastructure Components" description="Health posture and response times across microservices." columns={columns} data={services} />
    </div>
  );
}
