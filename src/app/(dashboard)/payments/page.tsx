import { DashboardShell, PageHeader } from '@/features/dashboard';
import { getTaxIntelligenceProfile } from '@/features/settings';
import { getTaxProfileFromIntelligenceProfile } from '@/features/dashboard';
import { runTaxCalculationPipeline } from '@/services/tax-engine';
import { createClient } from '@/services/supabase/server';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/features/dashboard/utils/format';
import { CreditCard, Calendar, ArrowUpRight, CheckCircle2, AlertCircle } from 'lucide-react';
import Link from 'next/link';

interface Payment { id: string; provider?: string; amount: number; created_at: string; }
export const metadata = {
  title: 'Payments & Estimated Payments | Taxlyo',
  description: 'Track your subscription billing history and quarterly estimated tax payment schedule.',
};

export default async function PaymentsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  // 1. Get profile and run tax projections
  let taxProfile = null;
  try {
    taxProfile = getTaxProfileFromIntelligenceProfile(await getTaxIntelligenceProfile(2026));
  } catch {
    // No fallback taxpayer: payments remain review-only when facts cannot load.
  }

  const output = taxProfile ? runTaxCalculationPipeline(taxProfile) : null;
  // A generic planning model cannot determine an IRS safe-harbor payment.
  // Never turn its annual tax estimate (or a static fallback) into a payment
  // instruction before an approved, filing-ready calculation exists.
  const paymentCalculationReady = output?.calculationScope.filingReady === true;
  const quarterlyPaymentValue = paymentCalculationReady && output
    ? Math.round(output.taxLiability.total / 4)
    : null;

  // 2. Fetch payments history
  const { data: dbPayments } = await supabase
    .from('payments')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  const paymentsList: Payment[] = (dbPayments as Payment[]) || [];

  // 3. Define quarterly estimates calendar
  const ESTIMATED_CALENDAR = [
    { period: 'Q1 Estimated Payment', due: 'April 15, 2026', amount: quarterlyPaymentValue, status: paymentCalculationReady ? 'paid' : 'review' },
    { period: 'Q2 Estimated Payment', due: 'June 15, 2026', amount: quarterlyPaymentValue, status: paymentCalculationReady ? 'pending' : 'review' },
    { period: 'Q3 Estimated Payment', due: 'September 15, 2026', amount: quarterlyPaymentValue, status: paymentCalculationReady ? 'pending' : 'review' },
    { period: 'Q4 Estimated Payment', due: 'January 15, 2027', amount: quarterlyPaymentValue, status: paymentCalculationReady ? 'pending' : 'review' },
  ];

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Payments"
        title="Estimated Payments & Subscription Billing"
        description="Monitor your quarterly tax payment timeline and manage your active Taxlyo subscription."
      />

      <div className="grid gap-6 md:grid-cols-3">
        {/* Safe harbor card */}
        <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm col-span-1 space-y-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Safe Harbor Estimator</span>
            <h3 className="text-3xl font-bold mt-1 text-primary">
              {quarterlyPaymentValue === null ? 'Review required' : formatCurrency(quarterlyPaymentValue * 4)}
            </h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {quarterlyPaymentValue === null
              ? 'A planning estimate cannot establish a safe-harbor obligation. Complete source-reconciled income, withholding, prior-year tax, and payment facts before using a quarterly payment amount.'
              : `Your reviewed annual obligation is split into four equal quarterly payments of ${formatCurrency(quarterlyPaymentValue)}.`}
          </p>
        </div>

        {/* Calendar summary card */}
        <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm col-span-2 flex items-start space-x-4">
          <div className="p-2.5 rounded-lg bg-primary/10 text-primary mt-1">
            <Calendar className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <h4 className="font-semibold">Estimated Payment Calendar</h4>
            <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
              {paymentCalculationReady
                ? 'Reviewed payment amounts are shown for planning. Confirm IRS and state due dates before paying.'
                : 'Dates are shown for reference only. Payment amounts remain unavailable until a filing-ready calculation is released.'}
            </p>
            <div className="mt-4 flex items-center space-x-3">
              <Link href="/reports" className="text-xs font-bold text-primary flex items-center gap-1 hover:underline">
                View Reports & Vouchers <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px] mt-6">
        {/* Estimated Payments Timeline */}
        <div className="rounded-xl border bg-card text-card-foreground shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/45 flex justify-between items-center">
            <h3 className="font-semibold">Payment Deadlines</h3>
            <span className="text-xs text-muted-foreground">Tax Year 2026</span>
          </div>
          <div className="divide-y divide-border">
            {ESTIMATED_CALENDAR.map((item, idx) => (
              <div key={idx} className="p-6 flex items-center justify-between gap-4">
                <div className="flex items-center space-x-3">
                  {item.status === 'paid' ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-muted-foreground/55" />
                  )}
                  <div>
                    <p className="font-semibold text-foreground">{item.period}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Due date: {item.due}</p>
                  </div>
                </div>
                <div className="flex items-center space-x-4">
                  <span className="font-bold text-foreground">
                    {item.amount === null ? 'Review required' : formatCurrency(item.amount)}
                  </span>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize border ${
                    item.status === 'paid'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                      : 'bg-muted text-muted-foreground border-border'
                  }`}>
                    {item.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Subscription Plan & History */}
        <div className="space-y-6">
          {/* Plan overview card */}
          <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs font-semibold text-muted-foreground uppercase">Current Tier</span>
                <h4 className="font-bold text-lg mt-0.5">Starter Pack</h4>
              </div>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                Free
              </span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Unlock S-Corp transition simulations, detailed state comparisons, and automated PDF tax reports.
            </p>
            <Link href="/settings/billing" className="block">
              <Button className="w-full">
                Upgrade / Manage Billing <ArrowUpRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>

          {/* Payment History Card */}
          <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm space-y-4">
            <h3 className="font-semibold text-lg border-b border-border pb-3 flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-primary" /> Invoice History
            </h3>
            <div className="space-y-4 text-sm">
              {paymentsList.length === 0 ? (
                <p className="text-xs text-muted-foreground">No subscription invoices generated yet.</p>
              ) : (
                paymentsList.map((payment) => (
                  <div key={payment.id} className="flex justify-between items-center">
                    <div>
                      <p className="font-semibold text-foreground capitalize">{payment.provider || 'Stripe'} Invoice</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {new Date(payment.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="font-semibold text-foreground">{formatCurrency(payment.amount)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
