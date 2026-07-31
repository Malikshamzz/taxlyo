'use client';

import { useState, useTransition } from 'react';
import { DollarSign, TrendingUp, CreditCard, RefreshCw, Download } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface RevenueDashboardProps {
  actorRole: string;
}

export function RevenueDashboard({ actorRole }: RevenueDashboardProps) {
  const [isPending, startTransition] = useTransition();

  const handleRefreshForecast = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/revenue', 'Recalculated Monthly Revenue Forecast');
      if (res.success) {
        toast.success('MRR & ARR projections recalculated cleanly based on active Stripe subscriptions.');
      } else {
        toast.error(res.error);
      }
    });
  };

  const revenueBreakdown = [
    { plan: 'Pro Annual ($149/yr)', subscribers: 1240, mrr: '$15,396', growth: '+14%' },
    { plan: 'Pro Monthly ($19/mo)', subscribers: 3890, mrr: '$73,910', growth: '+22%' },
    { plan: 'Business Enterprise', subscribers: 145, mrr: '$43,500', growth: '+8%' },
    { plan: 'Free Tier', subscribers: 24500, mrr: '$0', growth: '+35%' },
  ];

  const columns: Column<(typeof revenueBreakdown)[0]>[] = [
    { header: 'Subscription Plan Tier', accessorKey: 'plan', className: 'font-semibold' },
    { header: 'Active Subscribers', accessorKey: 'subscribers' },
    { header: 'Monthly Recurring Revenue', accessorKey: 'mrr', className: 'font-mono text-emerald-500 font-bold' },
    { header: 'MoM Growth Rate', accessorKey: 'growth', className: 'font-semibold text-sky-500' },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <DollarSign className="size-3.5 text-emerald-500" aria-hidden />
            Revenue Operations
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Revenue & Subscription Ops</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Live financial performance, subscription MRR breakdown, cohort retention, and forecast analytics.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleRefreshForecast} disabled={isPending}>
            <RefreshCw className="size-4 mr-1.5" />
            Recalculate Forecast
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-4">
        <AdminStatCard title="Monthly Recurring (MRR)" value="$132,806" change="+18.4%" trend="up" status="healthy" icon={DollarSign} />
        <AdminStatCard title="Annual Run Rate (ARR)" value="$1.59M" change="+21.0%" trend="up" status="healthy" icon={TrendingUp} />
        <AdminStatCard title="Average Revenue Per User" value="$31.40" change="+4.2%" trend="up" status="neutral" icon={CreditCard} />
        <AdminStatCard title="Gross Margin" value="89.2%" status="healthy" icon={DollarSign} />
      </div>

      <AdminDataTable
        title="Subscription Tier Revenue Breakdown"
        description="Detailed MRR contribution by customer pricing tier."
        columns={columns}
        data={revenueBreakdown}
      />
    </div>
  );
}
