'use client';

import { useState, useTransition } from 'react';
import { Play, Pause, RefreshCw, CheckCircle, Clock, Server } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { AdminActionModal } from './admin-action-modal';
import { triggerJob } from '../actions';

interface BackgroundJob {
  id: string;
  name: string;
  schedule: string;
  status: 'idle' | 'running' | 'paused';
  lastRun: string;
}

const mockJobs: BackgroundJob[] = [
  { id: 'job_1', name: 'IRS meF Gateway Health Watcher', schedule: 'Every 5 mins', status: 'idle', lastRun: '2026-07-23T11:00:00Z' },
  { id: 'job_2', name: 'Sitemap XML SEO Refresh', schedule: 'Daily @ 02:00 AM', status: 'idle', lastRun: '2026-07-23T02:00:00Z' },
  { id: 'job_3', name: 'AI Batch OCR Processor', schedule: 'Continuous Queue', status: 'running', lastRun: '2026-07-23T11:04:00Z' },
  { id: 'job_4', name: 'Failed Payment Retry Worker', schedule: 'Every 1 hour', status: 'idle', lastRun: '2026-07-23T10:00:00Z' },
];

export function JobsDashboard({ actorRole }: { actorRole: string }) {
  const [jobs, setJobs] = useState<BackgroundJob[]>(mockJobs);
  const [selectedJob, setSelectedJob] = useState<BackgroundJob | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleRunJob = (job: BackgroundJob) => {
    setSelectedJob(job);
    setIsModalOpen(true);
  };

  const handleConfirmRun = async (reason: string) => {
    if (!selectedJob) return;
    startTransition(async () => {
      const res = await triggerJob(selectedJob.name, reason);
      if (res.success) {
        setJobs((prev) => prev.map((j) => (j.id === selectedJob.id ? { ...j, status: 'running', lastRun: new Date().toISOString() } : j)));
        toast.success(`Job ${selectedJob.name} triggered successfully.`);
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<BackgroundJob>[] = [
    { header: 'Job Name', accessorKey: 'name', className: 'font-semibold' },
    { header: 'Schedule', accessorKey: 'schedule', className: 'text-xs font-mono text-muted-foreground' },
    {
      header: 'Status',
      cell: (row) => (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border ${
            row.status === 'running'
              ? 'bg-sky-500/10 text-sky-500 border-sky-500/20'
              : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
          }`}
        >
          {row.status === 'running' ? <Clock className="size-3 animate-spin" /> : <CheckCircle className="size-3" />}
          {row.status}
        </span>
      ),
    },
    { header: 'Last Run', cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.lastRun).toLocaleString()}</span> },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button variant="outline" size="xs" onClick={() => handleRunJob(row)} disabled={isPending || row.status === 'running'}>
            <Play className="size-3 mr-1 text-emerald-500" />
            Trigger Now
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
            <Server className="size-3.5 text-primary" aria-hidden />
            Worker Fleet & Schedules
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Background Jobs</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Monitor async job execution, trigger manual job runs, and inspect worker health.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Active Workers" value={jobs.length} status="healthy" icon={Server} />
        <AdminStatCard title="Currently Running" value={jobs.filter((j) => j.status === 'running').length} status="healthy" icon={Clock} />
        <AdminStatCard title="Job Success Rate" value="100%" status="healthy" icon={CheckCircle} />
      </div>

      <AdminDataTable title="Scheduled Background Workers" description="Async job workers registered in background scheduler." columns={columns} data={jobs} />

      <AdminActionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={`Trigger Job ${selectedJob?.name}`}
        description="Triggering will immediately queue job execution in worker pool."
        confirmLabel="Trigger Execution"
        requireReason={true}
        onConfirm={handleConfirmRun}
      />
    </div>
  );
}
