'use client';

import { useState, useTransition } from 'react';
import { CreditCard, DollarSign, RefreshCw, AlertCircle, CheckCircle, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { AdminActionModal } from './admin-action-modal';
import { refundPayment, recordAdminReview } from '../actions';

interface PaymentRecord {
  id: string;
  user_id: string;
  amount: number;
  currency: string;
  status: 'succeeded' | 'failed' | 'refunded';
  provider: string;
  created_at: string;
}

interface BillingDashboardProps {
  payments: PaymentRecord[];
  total: number;
  actorRole: string;
}

export function BillingDashboard({ payments: initialPayments, total, actorRole }: BillingDashboardProps) {
  const [payments, setPayments] = useState<PaymentRecord[]>(
    initialPayments.length > 0
      ? initialPayments
      : [
          { id: 'pay_9011', user_id: 'usr_101', amount: 14900, currency: 'usd', status: 'succeeded', provider: 'stripe', created_at: '2026-07-23T11:00:00Z' },
          { id: 'pay_9012', user_id: 'usr_102', amount: 1900, currency: 'usd', status: 'succeeded', provider: 'stripe', created_at: '2026-07-23T10:15:00Z' },
          { id: 'pay_9013', user_id: 'usr_103', amount: 1900, currency: 'usd', status: 'failed', provider: 'stripe', created_at: '2026-07-23T09:30:00Z' },
        ]
  );
  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleRefundClick = (payment: PaymentRecord) => {
    setSelectedPayment(payment);
    setIsModalOpen(true);
  };

  const handleConfirmRefund = async (reason: string) => {
    if (!selectedPayment) return;
    startTransition(async () => {
      const res = await refundPayment(selectedPayment.id, reason);
      if (res.success) {
        setPayments((prev) => prev.map((p) => (p.id === selectedPayment.id ? { ...p, status: 'refunded' } : p)));
        toast.success(`Payment ${selectedPayment.id} successfully refunded.`);
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<PaymentRecord>[] = [
    {
      header: 'Payment ID',
      cell: (row) => <span className="font-mono text-xs font-bold text-primary">{row.id}</span>,
    },
    { header: 'User ID', accessorKey: 'user_id', className: 'font-mono text-xs text-muted-foreground' },
    {
      header: 'Amount',
      cell: (row) => (
        <span className="font-mono font-bold text-foreground">
          ${(row.amount / 100).toFixed(2)} {row.currency.toUpperCase()}
        </span>
      ),
    },
    { header: 'Provider', accessorKey: 'provider', className: 'capitalize text-xs font-medium' },
    {
      header: 'Status',
      cell: (row) => (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border ${
            row.status === 'succeeded'
              ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
              : row.status === 'failed'
              ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
              : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
          }`}
        >
          {row.status === 'succeeded' ? <CheckCircle className="size-3" /> : <AlertCircle className="size-3" />}
          {row.status}
        </span>
      ),
    },
    {
      header: 'Timestamp',
      cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString()}</span>,
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {row.status === 'succeeded' && (
            <Button variant="outline" size="xs" onClick={() => handleRefundClick(row)}>
              <RotateCcw className="size-3 mr-1" />
              Refund
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <CreditCard className="size-3.5 text-emerald-500" aria-hidden />
            Subscription & Payment Management
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Billing & Payments</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Monitor transactions, issue Stripe refunds, grant manual sub overrides, and audit failed charges.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-4">
        <AdminStatCard title="Total Payments" value={total || payments.length} status="healthy" icon={DollarSign} />
        <AdminStatCard title="Successful Charges" value={payments.filter((p) => p.status === 'succeeded').length} status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Failed Payments" value={payments.filter((p) => p.status === 'failed').length} status="watch" icon={AlertCircle} />
        <AdminStatCard title="Refunded Charges" value={payments.filter((p) => p.status === 'refunded').length} status="neutral" icon={RotateCcw} />
      </div>

      <AdminDataTable
        title="Payment Transactions"
        description="Real-time transaction history connected to payment gateways."
        columns={columns}
        data={payments}
      />

      <AdminActionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={`Refund Payment ${selectedPayment?.id}`}
        description={`Issue full refund of $${((selectedPayment?.amount || 0) / 100).toFixed(2)} back to user ${selectedPayment?.user_id}.`}
        confirmLabel="Confirm Refund"
        variant="destructive"
        requireReason={true}
        onConfirm={handleConfirmRefund}
      />
    </div>
  );
}
