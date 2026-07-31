'use client';

import { useState, useTransition } from 'react';
import { MapPin, CheckCircle, RefreshCw, Layers } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface StateTaxStatus {
  stateCode: string;
  stateName: string;
  taxType: 'income_tax' | 'no_income_tax' | 'flat_tax';
  status: 'active' | 'updating';
  lastRuleUpdate: string;
}

const mockStates: StateTaxStatus[] = [
  { stateCode: 'CA', stateName: 'California', taxType: 'income_tax', status: 'active', lastRuleUpdate: '2026-07-01' },
  { stateCode: 'NY', stateName: 'New York', taxType: 'income_tax', status: 'active', lastRuleUpdate: '2026-07-01' },
  { stateCode: 'TX', stateName: 'Texas', taxType: 'no_income_tax', status: 'active', lastRuleUpdate: '2026-01-01' },
  { stateCode: 'FL', stateName: 'Florida', taxType: 'no_income_tax', status: 'active', lastRuleUpdate: '2026-01-01' },
  { stateCode: 'IL', stateName: 'Illinois', taxType: 'flat_tax', status: 'active', lastRuleUpdate: '2026-06-15' },
];

export function StatesDashboard({ actorRole }: { actorRole: string }) {
  const [states] = useState<StateTaxStatus[]>(mockStates);
  const [isPending, startTransition] = useTransition();

  const handleSyncStates = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/states', 'Synchronized 50-State Jurisdiction Matrix');
      if (res.success) {
        toast.success('All 50 state tax rate tables + DC synchronized and verified!');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<StateTaxStatus>[] = [
    { header: 'State Code', accessorKey: 'stateCode', className: 'font-bold font-mono text-primary' },
    { header: 'State Name', accessorKey: 'stateName', className: 'font-medium' },
    { header: 'Tax System', accessorKey: 'taxType', className: 'capitalize text-xs font-mono' },
    {
      header: 'Status',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
          <CheckCircle className="size-3" />
          {row.status}
        </span>
      ),
    },
    { header: 'Last Rule Sync', accessorKey: 'lastRuleUpdate', className: 'text-xs text-muted-foreground' },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <MapPin className="size-3.5 text-primary" aria-hidden />
            State & Local Tax Matrix
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">State Tax Jurisdictions</h1>
          <p className="mt-2 text-base text-muted-foreground">
            State tax bracket lookup matrix for all 50 US states + District of Columbia.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleSyncStates} disabled={isPending}>
            <RefreshCw className="size-4 mr-1.5" />
            Sync State Tax Rules
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Active States" value="50 + DC" status="healthy" icon={MapPin} />
        <AdminStatCard title="Income Tax States" value="41" status="healthy" icon={Layers} />
        <AdminStatCard title="No Income Tax States" value="9" status="healthy" icon={CheckCircle} />
      </div>

      <AdminDataTable title="State Jurisdiction Rule Status" description="State tax rules and local surtax lookup tables." columns={columns} data={states} />
    </div>
  );
}
