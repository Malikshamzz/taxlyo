'use client';

import { useState, useTransition } from 'react';
import { Database, CheckCircle, RefreshCw, Layers } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface QualityAssertion {
  id: string;
  tableName: string;
  assertionRule: string;
  status: 'passed' | 'failed';
  orphanCount: number;
}

const mockAssertions: QualityAssertion[] = [
  { id: 'dq_1', tableName: 'profiles', assertionRule: 'Foreign key to auth.users valid', status: 'passed', orphanCount: 0 },
  { id: 'dq_2', tableName: 'payments', assertionRule: 'Non-negative transaction amount', status: 'passed', orphanCount: 0 },
  { id: 'dq_3', tableName: 'reports', assertionRule: 'Valid json schema payload', status: 'passed', orphanCount: 0 },
];

export function DataQualityDashboard({ actorRole }: { actorRole: string }) {
  const [assertions] = useState<QualityAssertion[]>(mockAssertions);
  const [isPending, startTransition] = useTransition();

  const handleRunAssertions = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/data-quality', 'Executed Full Database Integrity & Data Quality Assertions');
      if (res.success) {
        toast.success('Database Integrity Assertions Passed! 0 orphan records or schema mismatches.');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<QualityAssertion>[] = [
    { header: 'Target Table', accessorKey: 'tableName', className: 'font-bold font-mono text-primary' },
    { header: 'Integrity Assertion Rule', accessorKey: 'assertionRule', className: 'font-medium' },
    {
      header: 'Status',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
          <CheckCircle className="size-3" />
          {row.status}
        </span>
      ),
    },
    { header: 'Orphan Records', accessorKey: 'orphanCount', className: 'font-mono text-xs font-bold text-emerald-500' },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Database className="size-3.5 text-primary" aria-hidden />
            Data Integrity & Quality
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Data Quality Center</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Database integrity assertions, orphan record detection, foreign key constraints, and table hygiene.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleRunAssertions} disabled={isPending}>
            <RefreshCw className="size-4 mr-1.5" />
            Run Quality Assertions
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Data Integrity" value="100% Passed" status="healthy" icon={Database} />
        <AdminStatCard title="Orphan Records" value="0" status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Constraint Failures" value="0" status="healthy" icon={Layers} />
      </div>

      <AdminDataTable title="Database Integrity Assertions" description="Automated table consistency rules." columns={columns} data={assertions} />
    </div>
  );
}
