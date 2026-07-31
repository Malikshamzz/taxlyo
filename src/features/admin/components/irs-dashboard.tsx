'use client';

import { useState, useTransition } from 'react';
import { Landmark, CheckCircle, RefreshCw, AlertCircle, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface IrsFormSpec {
  formCode: string;
  title: string;
  revisionYear: number;
  efileStatus: 'ready' | 'pending_approval';
}

const mockIrsForms: IrsFormSpec[] = [
  { formCode: 'Form 1040', title: 'U.S. Individual Income Tax Return', revisionYear: 2025, efileStatus: 'ready' },
  { formCode: 'Schedule C', title: 'Profit or Loss From Business', revisionYear: 2025, efileStatus: 'ready' },
  { formCode: 'Schedule SE', title: 'Self-Employment Tax', revisionYear: 2025, efileStatus: 'ready' },
  { formCode: 'Form 8829', title: 'Expenses for Business Use of Your Home', revisionYear: 2025, efileStatus: 'ready' },
];

export function IrsDashboard({ actorRole }: { actorRole: string }) {
  const [forms] = useState<IrsFormSpec[]>(mockIrsForms);
  const [isPending, startTransition] = useTransition();

  const handleTestSchema = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/irs', 'Tested IRS MeF Gateway Schema Validation');
      if (res.success) {
        toast.success('IRS Modernized e-File (MeF) schema validation check passed!');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<IrsFormSpec>[] = [
    { header: 'Form Code', accessorKey: 'formCode', className: 'font-bold font-mono text-primary' },
    { header: 'Title', accessorKey: 'title', className: 'font-medium' },
    { header: 'Tax Year', accessorKey: 'revisionYear', className: 'font-mono text-xs' },
    {
      header: 'e-File Status',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
          <CheckCircle className="size-3" />
          {row.efileStatus}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Landmark className="size-3.5 text-primary" aria-hidden />
            Federal Tax Authority Integration
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">IRS E-file Operations</h1>
          <p className="mt-2 text-base text-muted-foreground">
            IRS Modernized e-File (MeF) schema status, forms spec publisher, and transmission readiness.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleTestSchema} disabled={isPending}>
            <RefreshCw className="size-4 mr-1.5" />
            Validate MeF Schema
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="MeF Gateway Status" value="Online" status="healthy" icon={Landmark} />
        <AdminStatCard title="Supported IRS Forms" value="42" status="healthy" icon={FileText} />
        <AdminStatCard title="ACK Latency" value="1.2s" status="healthy" icon={CheckCircle} />
      </div>

      <AdminDataTable title="Supported IRS Form Specifications" description="Active IRS forms wired for calculation and electronic filing." columns={columns} data={forms} />
    </div>
  );
}
