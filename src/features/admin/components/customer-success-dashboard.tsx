'use client';

import { useState, useTransition } from 'react';
import { Users, Mail, AlertTriangle, CheckCircle, TrendingDown } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface CustomerHealth {
  id: string;
  email: string;
  plan: string;
  onboardingPct: number;
  riskLevel: 'low' | 'medium' | 'high';
  lastLogin: string;
}

const mockHealthData: CustomerHealth[] = [
  { id: 'usr_301', email: 'david.k@startup.io', plan: 'Pro Annual', onboardingPct: 40, riskLevel: 'high', lastLogin: '2026-07-15' },
  { id: 'usr_302', email: 'lisa.p@freelance.org', plan: 'Pro Monthly', onboardingPct: 90, riskLevel: 'low', lastLogin: '2026-07-23' },
  { id: 'usr_303', email: 'robert.m@agency.co', plan: 'Business', onboardingPct: 20, riskLevel: 'high', lastLogin: '2026-07-10' },
];

export function CustomerSuccessDashboard({ actorRole }: { actorRole: string }) {
  const [customers, setCustomers] = useState<CustomerHealth[]>(mockHealthData);
  const [isPending, startTransition] = useTransition();

  const handleSendOutreach = (email: string) => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/customer-success', `Triggered CS Email Outreach to ${email}`);
      if (res.success) {
        toast.success(`Outreach email queued for ${email}`);
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<CustomerHealth>[] = [
    { header: 'Customer Email', accessorKey: 'email', className: 'font-medium' },
    { header: 'Plan', accessorKey: 'plan', className: 'text-xs font-semibold' },
    {
      header: 'Onboarding Progress',
      cell: (row) => (
        <div className="flex items-center gap-2">
          <div className="w-24 h-2 bg-muted rounded-full overflow-hidden">
            <div className="h-full bg-primary" style={{ width: `${row.onboardingPct}%` }} />
          </div>
          <span className="text-xs font-mono">{row.onboardingPct}%</span>
        </div>
      ),
    },
    {
      header: 'Churn Risk',
      cell: (row) => (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${
            row.riskLevel === 'high' ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20' : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
          }`}
        >
          {row.riskLevel}
        </span>
      ),
    },
    { header: 'Last Active', accessorKey: 'lastLogin', className: 'text-xs text-muted-foreground' },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button variant="outline" size="xs" onClick={() => handleSendOutreach(row.email)} disabled={isPending}>
            <Mail className="size-3 mr-1" />
            Outreach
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
            <Users className="size-3.5 text-emerald-500" aria-hidden />
            Customer Retention Operations
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Customer Success Center</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Monitor customer onboarding health, identify accounts with high churn risk, and trigger proactive CS outreach.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="At-Risk Accounts" value={customers.filter((c) => c.riskLevel === 'high').length} status="watch" icon={AlertTriangle} />
        <AdminStatCard title="Avg Onboarding Complete" value="78%" status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Net Expansion Rate" value="+112%" status="healthy" icon={Users} />
      </div>

      <AdminDataTable title="Account Retention Health" description="Customer accounts evaluated by onboarding completeness and login activity." columns={columns} data={customers} />
    </div>
  );
}
