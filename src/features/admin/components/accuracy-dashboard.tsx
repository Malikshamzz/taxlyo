'use client';

import { useState, useTransition } from 'react';
import { Target, Play, ShieldCheck, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface TestSuiteResult {
  suiteName: string;
  category: string;
  passedCount: number;
  totalCount: number;
  status: 'passed' | 'warning';
}

const baselineSuites: TestSuiteResult[] = [
  { suiteName: 'IRS and state example corpus', category: 'Official examples', passedCount: 0, totalCount: 0, status: 'warning' },
  { suiteName: 'Federal form and worksheet matrix', category: 'Form/worksheet coverage', passedCount: 0, totalCount: 0, status: 'warning' },
  { suiteName: 'State conformity and edge-case corpus', category: 'State/edge-case coverage', passedCount: 0, totalCount: 0, status: 'warning' },
];

export function AccuracyDashboard() {
  const [suites] = useState<TestSuiteResult[]>(baselineSuites);
  const [isPending, startTransition] = useTransition();

  const handleRunAccuracyCheck = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/accuracy', 'Requested TAOS accuracy evidence review');
      if (res.success) {
        toast.success('TAOS evidence review recorded. This action does not certify tax-calculation accuracy.');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<TestSuiteResult>[] = [
    { header: 'Test Suite', accessorKey: 'suiteName', className: 'font-semibold' },
    { header: 'Category', accessorKey: 'category', className: 'text-xs font-mono' },
    {
      header: 'Score',
      cell: (row) => (
        <span className="font-mono text-xs font-bold text-amber-500">
          {row.totalCount > 0 ? `${row.passedCount} / ${row.totalCount}` : 'Evidence pending'}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => {
        const isPassed = row.status === 'passed';

        return (
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${
            isPassed
              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-500'
              : 'border-amber-500/20 bg-amber-500/10 text-amber-500'
          }`}>
            <CheckCircle className="size-3" />
            {isPassed ? 'passed' : 'evidence pending'}
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Target className="size-3.5 text-amber-500" aria-hidden />
            TAOS Evidence Baseline
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Tax Accuracy Evidence</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Tax calculations are not certified until their rule packages, authorities, forms, worksheets, and regression evidence are approved.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleRunAccuracyCheck} disabled={isPending}>
            <Play className="size-4 mr-1.5" />
            Request Evidence Review
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Accuracy posture" value="Not certified" status="watch" icon={Target} />
        <AdminStatCard title="Verified scenarios" value="Evidence pending" status="watch" icon={ShieldCheck} />
        <AdminStatCard title="IRS/state example parity" value="Not measured" status="watch" icon={CheckCircle} />
      </div>

      <AdminDataTable
        title="TAOS Evidence Suites"
        description="No displayed score is a certification until linked to a reproducible approved test run."
        columns={columns}
        data={suites}
      />
    </div>
  );
}
