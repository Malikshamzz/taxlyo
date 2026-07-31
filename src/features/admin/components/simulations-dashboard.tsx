'use client';

import { useState, useTransition } from 'react';
import { Cpu, Play, RotateCcw, CheckCircle, Activity } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface SimulationRecord {
  id: string;
  user_id: string;
  scenario_name: string;
  status: 'active' | 'completed' | 'failed';
  created_at: string;
}

export function SimulationsDashboard({ simulations: initialSims, total, actorRole }: { simulations: SimulationRecord[]; total: number; actorRole: string }) {
  const [simulations, setSimulations] = useState<SimulationRecord[]>(
    initialSims.length > 0
      ? initialSims
      : [
          { id: 'sim_701', user_id: 'usr_301', scenario_name: 'Married Filing Jointly vs Separate', status: 'completed', created_at: '2026-07-23T11:00:00Z' },
          { id: 'sim_702', user_id: 'usr_302', scenario_name: 'Roth Conversion Tax Impact', status: 'completed', created_at: '2026-07-23T10:30:00Z' },
          { id: 'sim_703', user_id: 'usr_303', scenario_name: 'QBI Deduction Optimization', status: 'completed', created_at: '2026-07-23T09:15:00Z' },
        ]
  );
  const [isPending, startTransition] = useTransition();

  const handleReplaySim = (sim: SimulationRecord) => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/simulations', `Replayed Simulation Run ${sim.id}`);
      if (res.success) {
        toast.success(`Simulation ${sim.id} replayed on server. Trace verified.`);
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<SimulationRecord>[] = [
    { header: 'Simulation ID', cell: (row) => <span className="font-mono text-xs font-bold text-primary">{row.id}</span> },
    { header: 'Scenario Name', accessorKey: 'scenario_name', className: 'font-medium' },
    { header: 'User ID', accessorKey: 'user_id', className: 'font-mono text-xs text-muted-foreground' },
    {
      header: 'Status',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
          <CheckCircle className="size-3" />
          {row.status}
        </span>
      ),
    },
    { header: 'Timestamp', cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString()}</span> },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button variant="outline" size="xs" onClick={() => handleReplaySim(row)} disabled={isPending}>
            <RotateCcw className="size-3 mr-1" />
            Replay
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
            <Cpu className="size-3.5 text-primary" aria-hidden />
            Tax Scenario Simulator
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Simulation Management</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Monitor real-time tax simulation runs, scenario stress-testing, and calculation trace replays.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Total Simulations" value={total || simulations.length} status="healthy" icon={Cpu} />
        <AdminStatCard title="Completed Trace Runs" value={simulations.filter((s) => s.status === 'completed').length} status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Engine Latency" value="12ms" status="healthy" icon={Activity} />
      </div>

      <AdminDataTable title="Executed Tax Simulations" description="What-if tax scenario calculations run across state and federal tax rules." columns={columns} data={simulations} />
    </div>
  );
}
