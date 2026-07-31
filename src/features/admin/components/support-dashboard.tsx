'use client';

import { useState, useTransition } from 'react';
import { HelpCircle, CheckCircle, Clock, AlertTriangle, UserCheck, MessageSquare } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { AdminActionModal } from './admin-action-modal';
import { recordAdminReview } from '../actions';

interface SupportTicket {
  id: string;
  userEmail: string;
  subject: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'resolved';
  createdAt: string;
}

const mockTickets: SupportTicket[] = [
  { id: 'TCK-8901', userEmail: 'john.doe@example.com', subject: 'Form 1040 Schedule C Calculation Inquiry', priority: 'high', status: 'open', createdAt: '2026-07-23T10:12:00Z' },
  { id: 'TCK-8902', userEmail: 'sarah.m@company.com', subject: 'State Tax Filing Error - California Form 540', priority: 'urgent', status: 'in_progress', createdAt: '2026-07-23T09:45:00Z' },
  { id: 'TCK-8903', userEmail: 'mike.b@tech.org', subject: 'W2 OCR Upload Failed', priority: 'medium', status: 'open', createdAt: '2026-07-23T08:30:00Z' },
  { id: 'TCK-8904', userEmail: 'emily.w@finance.net', subject: 'Billing Invoice Export Request', priority: 'low', status: 'resolved', createdAt: '2026-07-22T16:20:00Z' },
];

export function SupportDashboard({ actorRole }: { actorRole: string }) {
  const [tickets, setTickets] = useState<SupportTicket[]>(mockTickets);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleResolveTicket = async (ticket: SupportTicket) => {
    setSelectedTicket(ticket);
    setIsModalOpen(true);
  };

  const handleConfirmResolve = async (reason: string) => {
    if (!selectedTicket) return;
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/support', `Resolved Ticket ${selectedTicket.id}: ${reason}`);
      if (res.success) {
        setTickets((prev) => prev.map((t) => (t.id === selectedTicket.id ? { ...t, status: 'resolved' } : t)));
        toast.success(`Ticket ${selectedTicket.id} marked as resolved.`);
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<SupportTicket>[] = [
    {
      header: 'Ticket ID',
      cell: (row) => <span className="font-mono text-xs font-bold text-primary">{row.id}</span>,
    },
    { header: 'User Email', accessorKey: 'userEmail' },
    { header: 'Subject', accessorKey: 'subject', className: 'font-medium' },
    {
      header: 'Priority',
      cell: (row) => (
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${
            row.priority === 'urgent'
              ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
              : row.priority === 'high'
              ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
              : 'bg-muted text-muted-foreground'
          }`}
        >
          {row.priority}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border ${
            row.status === 'resolved'
              ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
              : row.status === 'in_progress'
              ? 'bg-sky-500/10 text-sky-500 border-sky-500/20'
              : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
          }`}
        >
          {row.status === 'resolved' ? <CheckCircle className="size-3" /> : <Clock className="size-3" />}
          {row.status.replace('_', ' ')}
        </span>
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {row.status !== 'resolved' && (
            <Button variant="outline" size="xs" onClick={() => handleResolveTicket(row)}>
              Resolve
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
            <HelpCircle className="size-3.5 text-sky-500" aria-hidden />
            Support Center
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Customer Support Operations</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Manage support tickets, tax calculation inquiries, SLA risks, and customer outreach.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-4">
        <AdminStatCard title="Open Tickets" value={tickets.filter((t) => t.status !== 'resolved').length} status="watch" icon={HelpCircle} />
        <AdminStatCard title="Urgent SLA Risks" value={tickets.filter((t) => t.priority === 'urgent').length} status="blocked" icon={AlertTriangle} />
        <AdminStatCard title="Resolved Today" value={tickets.filter((t) => t.status === 'resolved').length} status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Avg First Response" value="14 mins" status="healthy" icon={Clock} />
      </div>

      <AdminDataTable
        title="Support Ticket Queue"
        description="Active tax filing support requests and customer tickets."
        columns={columns}
        data={tickets}
      />

      <AdminActionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={`Resolve Support Ticket ${selectedTicket?.id}`}
        description={`Mark ticket for ${selectedTicket?.userEmail} as resolved.`}
        confirmLabel="Mark Resolved"
        requireReason={true}
        onConfirm={handleConfirmResolve}
      />
    </div>
  );
}
