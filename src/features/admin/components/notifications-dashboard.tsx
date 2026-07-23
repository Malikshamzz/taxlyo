'use client';

import { useState, useTransition } from 'react';
import { Bell, Send, CheckCircle, AlertCircle, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { createAdminNotification } from '../actions';

interface NotificationRecord {
  id: string;
  title: string;
  body: string;
  type: string;
  audience: string;
  status: string;
  created_at: string;
}

export function NotificationsDashboard({ notifications: initialNotifs, total, actorRole }: { notifications: NotificationRecord[]; total: number; actorRole: string }) {
  const [notifications, setNotifications] = useState<NotificationRecord[]>(
    initialNotifs.length > 0
      ? initialNotifs
      : [
          { id: 'notif_1', title: '2025 Tax Season Preparation Guide Live', body: 'Read our updated state and federal deduction changes.', type: 'announcement', audience: 'all', status: 'published', created_at: '2026-07-23T10:00:00Z' },
          { id: 'notif_2', title: 'Scheduled Database Maintenance', body: 'Brief 5 min window of read-only mode tonight at 2 AM EST.', type: 'maintenance', audience: 'users', status: 'published', created_at: '2026-07-22T14:00:00Z' },
        ]
  );
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState<'announcement' | 'maintenance' | 'security' | 'billing' | 'product'>('announcement');
  const [audience, setAudience] = useState<'all' | 'users' | 'admins'>('all');
  const [isPending, startTransition] = useTransition();

  const handleBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !body) {
      toast.error('Title and Body are required.');
      return;
    }

    startTransition(async () => {
      const res = await createAdminNotification({ title, body, type, audience, publish: true });
      if (res.success) {
        setNotifications((prev) => [
          {
            id: res.data.id,
            title,
            body,
            type,
            audience,
            status: 'published',
            created_at: new Date().toISOString(),
          },
          ...prev,
        ]);
        toast.success(`Broadcasting announcement "${title}" to target audience.`);
        setTitle('');
        setBody('');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<NotificationRecord>[] = [
    { header: 'Title', accessorKey: 'title', className: 'font-semibold' },
    { header: 'Type', accessorKey: 'type', className: 'capitalize text-xs font-mono text-primary' },
    { header: 'Target Audience', accessorKey: 'audience', className: 'capitalize text-xs' },
    {
      header: 'Status',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
          <CheckCircle className="size-3" />
          {row.status}
        </span>
      ),
    },
    { header: 'Published At', cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString()}</span> },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Bell className="size-3.5 text-primary" aria-hidden />
            Notification Center
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Notification & Announcement Broadcaster</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Broadcast system announcements, maintenance alerts, and product updates to active tax platform users.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Total Broadcasts" value={total || notifications.length} status="healthy" icon={Bell} />
        <AdminStatCard title="Active In-App Alerts" value={notifications.filter((n) => n.status === 'published').length} status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Delivery Success Rate" value="99.9%" status="healthy" icon={Send} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card className="rounded-xl border shadow-sm">
          <CardHeader>
            <CardTitle>Broadcast Announcement</CardTitle>
            <CardDescription>Send real-time alert banner to app users.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleBroadcast} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="title" className="text-xs font-semibold">Title</Label>
                <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 2025 IRS Forms Ready" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="body" className="text-xs font-semibold">Message Body</Label>
                <textarea
                  id="body"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Detailed announcement text..."
                  className="w-full rounded-md border bg-background p-2 text-sm h-24 focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="type" className="text-xs font-semibold">Type</Label>
                  <select
                    id="type"
                    value={type}
                    onChange={(e) => setType(e.target.value as any)}
                    className="w-full rounded-md border bg-background p-2 text-sm"
                  >
                    <option value="announcement">Announcement</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="security">Security</option>
                    <option value="billing">Billing</option>
                    <option value="product">Product Update</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="audience" className="text-xs font-semibold">Audience</Label>
                  <select
                    id="audience"
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as any)}
                    className="w-full rounded-md border bg-background p-2 text-sm"
                  >
                    <option value="all">All Users</option>
                    <option value="users">Standard Users</option>
                    <option value="admins">Admin Users Only</option>
                  </select>
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={isPending}>
                <Send className="size-4 mr-2" />
                Broadcast Notification
              </Button>
            </form>
          </CardContent>
        </Card>

        <AdminDataTable title="Broadcast History" description="Past announcements published to users." columns={columns} data={notifications} />
      </div>
    </div>
  );
}
