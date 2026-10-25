import { DashboardShell, PageHeader } from '@/features/dashboard';
import { createClient } from '@/services/supabase/server';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/features/dashboard/utils/format';
import { CreditCard, Calendar, ArrowUpRight, AlertCircle } from 'lucide-react';
import Link from 'next/link';
import { DashboardTaxYearAlert, DashboardTaxYearSelector } from '@/features/dashboard/components/dashboard-tax-year-selector';
import { resolveDashboardTaxYear } from '@/features/dashboard/utils/dashboard-tax-year';
import { getEstimatedPaymentDueDates, getEstimatedPaymentSourceUrl } from '@/features/dashboard/utils/estimated-payment-due-dates';

interface Payment { id: string; provider?: string; amount: number; created_at: string; }
export const metadata = {
  title: 'Payments & Estimated Payments | Taxlyo',
  description: 'Review IRS estimated-tax due dates by year and your Taxlyo subscription billing history.',
};

export default async function PaymentsPage({ searchParams }: {
  readonly searchParams: Promise<{ readonly taxYear?: string | string[] }>;
}) {
  const selection = resolveDashboardTaxYear((await searchParams).taxYear);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  if (selection.status === 'invalid') {
    return (
      <DashboardShell>
        <PageHeader eyebrow="Payments" title="Estimated Payments & Subscription Billing" description="Review federal estimated-tax due dates and subscription billing history." />
        <DashboardTaxYearSelector selectedTaxYear={null} basePath="/payments" />
        <DashboardTaxYearAlert message={selection.message} />
      </DashboardShell>
    );
  }

  const taxYear = selection.taxYear;
  // This table contains Taxlyo subscription billing only; it is not IRS payment history.
  const { data: dbPayments } = await supabase
    .from('payments')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  const paymentsList: Payment[] = (dbPayments as Payment[]) || [];

  const estimatedCalendar = getEstimatedPaymentDueDates(taxYear).map((item) => ({
    ...item,
    amount: null,
    status: 'review' as const,
  }));

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Payments"
        title="Estimated Payments & Subscription Billing"
        description="Review year-specific federal estimated-tax due dates and manage your active Taxlyo subscription."
      />
      <DashboardTaxYearSelector selectedTaxYear={taxYear} basePath="/payments" />

      <div className="grid gap-6 md:grid-cols-3">
        {/* Safe harbor card */}
        <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm col-span-1 space-y-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Safe harbor amount</span>
            <h3 className="text-3xl font-bold mt-1 text-primary">
              Review required
            </h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            A payment amount cannot be determined without source-reconciled income, withholding, prior-year tax, and payment facts under the applicable IRS worksheet.
          </p>
        </div>

        {/* Calendar summary card */}
        <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm col-span-2 flex items-start space-x-4">
          <div className="p-2.5 rounded-lg bg-primary/10 text-primary mt-1">
            <Calendar className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <h4 className="font-semibold">Federal estimated tax due dates</h4>
            <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
              Reference dates for most calendar-year individual taxpayers. Special rules and next-business-day changes can apply. Amounts and paid status are not determined here because IRS payment history is not connected.
            </p>
            <div className="mt-4 flex items-center space-x-3">
              <a href={getEstimatedPaymentSourceUrl(taxYear)} target="_blank" rel="noreferrer" className="text-xs font-bold text-primary hover:underline">
                IRS Form 1040-ES ({taxYear})
              </a>
              <Link href={`/reports?taxYear=${taxYear}`} className="text-xs font-bold text-primary flex items-center gap-1 hover:underline">
                View Reports <ArrowUpRight className="h-3.5 w-3.5" />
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
            <span className="text-xs text-muted-foreground">Tax Year {taxYear}</span>
          </div>
          <div className="divide-y divide-border">
            {estimatedCalendar.map((item) => (
              <div key={item.installment} className="p-6 flex items-center justify-between gap-4">
                <div className="flex items-center space-x-3">
                  <AlertCircle className="h-5 w-5 text-muted-foreground/55" />
                  <div>
                    <p className="font-semibold text-foreground">{item.installment}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Due date: {item.dueDate}</p>
                  </div>
                </div>
                <div className="flex items-center space-x-4">
                  <span className="font-bold text-foreground">
                    {item.amount === null ? 'Not determined' : formatCurrency(item.amount)}
                  </span>
                  <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold capitalize text-muted-foreground">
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
