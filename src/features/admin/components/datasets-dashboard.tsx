'use client';

import { useState, useTransition } from 'react';
import { Database, RotateCcw, CheckCircle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface TaxDataset {
  id: string;
  name: string;
  version: string;
  rowCount: number;
  lastUpdated: string;
}

const mockDatasets: TaxDataset[] = [
  { id: 'ds_101', name: 'US Postal Zip Code Tax Rates', version: '2026.3', rowCount: 42100, lastUpdated: '2026-07-01' },
  { id: 'ds_102', name: 'IRS Standard Deductions Table', version: '2025.1', rowCount: 16, lastUpdated: '2026-01-01' },
  { id: 'ds_103', name: 'Federal Income Brackets (Single, MFJ, HOH)', version: '2025.2', rowCount: 28, lastUpdated: '2026-01-01' },
];

export function DatasetsDashboard({ actorRole }: { actorRole: string }) {
  const [datasets] = useState<TaxDataset[]>(mockDatasets);
  const [isPending, startTransition] = useTransition();

  const handleRollback = (dataset: TaxDataset) => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/datasets', `Rolled back dataset ${dataset.name} to previous revision`);
      if (res.success) {
        toast.success(`Dataset ${dataset.name} rolled back successfully.`);
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<TaxDataset>[] = [
    { header: 'Dataset Name', accessorKey: 'name', className: 'font-semibold' },
    { header: 'Active Version', accessorKey: 'version', className: 'font-mono text-xs text-primary font-bold' },
    { header: 'Records Count', accessorKey: 'rowCount', className: 'font-mono text-xs' },
    { header: 'Last Updated', accessorKey: 'lastUpdated', className: 'text-xs text-muted-foreground' },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button variant="outline" size="xs" onClick={() => handleRollback(row)} disabled={isPending}>
            <RotateCcw className="size-3 mr-1" />
            Rollback Version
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
            <Database className="size-3.5 text-primary" aria-hidden />
            Tax Lookup Tables
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Tax Datasets & Lookups</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Version control for static tax lookup datasets (Zip rates, standard deduction schedules, state brackets).
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Active Datasets" value={datasets.length} status="healthy" icon={Database} />
        <AdminStatCard title="Total Lookup Records" value="42,144" status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Schema Version" value="v2.4.0" status="healthy" icon={Database} />
      </div>

      <AdminDataTable title="Static Tax Datasets" description="Reference tables powering calculations." columns={columns} data={datasets} />
    </div>
  );
}
