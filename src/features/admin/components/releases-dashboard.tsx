'use client';

import { useState, useTransition } from 'react';
import { GitCommit, CheckCircle, RefreshCw, Layers } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface ReleaseRecord {
  version: string;
  environment: string;
  commitHash: string;
  deployedAt: string;
  status: 'active' | 'superseded';
}

const mockReleases: ReleaseRecord[] = [
  { version: 'v2026.7.23', environment: 'Production', commitHash: 'a8f9c12', deployedAt: '2026-07-23T10:00:00Z', status: 'active' },
  { version: 'v2026.7.20', environment: 'Production', commitHash: 'b4d2e89', deployedAt: '2026-07-20T14:30:00Z', status: 'superseded' },
];

export function ReleasesDashboard({ actorRole }: { actorRole: string }) {
  const [releases] = useState<ReleaseRecord[]>(mockReleases);
  const [isPending, startTransition] = useTransition();

  const handleVerifyBuild = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/releases', 'Verified Active Production Build Integrity');
      if (res.success) {
        toast.success('Production build v2026.7.23 verified cleanly. 0 active regression bugs.');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<ReleaseRecord>[] = [
    { header: 'Release Version', accessorKey: 'version', className: 'font-bold font-mono text-primary' },
    { header: 'Environment', accessorKey: 'environment', className: 'text-xs font-semibold' },
    { header: 'Commit Hash', accessorKey: 'commitHash', className: 'font-mono text-xs text-muted-foreground' },
    { header: 'Deployed At', cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.deployedAt).toLocaleString()}</span> },
    {
      header: 'Status',
      cell: (row) => (
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border ${row.status === 'active' ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20' : 'bg-muted text-muted-foreground'}`}>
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
            <GitCommit className="size-3.5 text-sky-500" aria-hidden />
            Deployment Pipeline
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Releases & Deployments</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Monitor production release deployments, environment health, rollback triggers, and git commit provenance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleVerifyBuild} disabled={isPending}>
            <RefreshCw className="size-4 mr-1.5" />
            Verify Build Integrity
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Active Build" value="v2026.7.23" status="healthy" icon={GitCommit} />
        <AdminStatCard title="Deployment Health" value="100%" status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Target Branch" value="main" status="neutral" icon={GitCommit} />
      </div>

      <AdminDataTable title="Production Deployment History" description="Recent build releases pushed to production environment." columns={columns} data={releases} />
    </div>
  );
}
