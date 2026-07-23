'use client';

import { useState, useTransition } from 'react';
import {
  Users,
  Search,
  Ban,
  KeyRound,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  Shield,
  Clock,
  Filter,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { banUser, unbanUser, resetUserPassword, deleteUser } from '../actions';
import type { AdminDirectoryUser } from '../server/queries';

interface UsersDashboardProps {
  initialUsers: AdminDirectoryUser[];
  totalUsers: number;
  actorRole: string;
}

export function UsersDashboard({
  initialUsers,
  totalUsers,
  actorRole,
}: UsersDashboardProps) {
  const [users, setUsers] = useState<AdminDirectoryUser[]>(initialUsers);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedUser, setSelectedUser] = useState<AdminDirectoryUser | null>(null);
  const [actionType, setActionType] = useState<'ban' | 'unban' | 'reset' | 'delete' | null>(null);
  const [reason, setReason] = useState('');
  const [confirmationInput, setConfirmationInput] = useState('');
  const [isPending, startTransition] = useTransition();

  const filteredUsers = users.filter((u) => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      u.email?.toLowerCase().includes(term) ||
      u.fullName?.toLowerCase().includes(term) ||
      u.phone?.includes(term)
    );
  });

  const handleOpenAction = (user: AdminDirectoryUser, action: 'ban' | 'unban' | 'reset' | 'delete') => {
    setSelectedUser(user);
    setActionType(action);
    setReason('');
    setConfirmationInput('');
  };

  const handleCloseModal = () => {
    setSelectedUser(null);
    setActionType(null);
    setReason('');
    setConfirmationInput('');
  };

  const handleExecuteAction = () => {
    if (!selectedUser || !actionType) return;

    startTransition(async () => {
      let res;
      if (actionType === 'ban') {
        if (reason.trim().length < 10) {
          toast.error('Reason must be at least 10 characters.');
          return;
        }
        res = await banUser(selectedUser.id, reason);
      } else if (actionType === 'unban') {
        if (reason.trim().length < 10) {
          toast.error('Reason must be at least 10 characters.');
          return;
        }
        res = await unbanUser(selectedUser.id, reason);
      } else if (actionType === 'reset') {
        if (reason.trim().length < 10) {
          toast.error('Reason must be at least 10 characters.');
          return;
        }
        res = await resetUserPassword(selectedUser.id, reason);
      } else if (actionType === 'delete') {
        if (confirmationInput !== 'DELETE USER') {
          toast.error('Please type DELETE USER to confirm.');
          return;
        }
        if (reason.trim().length < 10) {
          toast.error('Reason must be at least 10 characters.');
          return;
        }
        res = await deleteUser(selectedUser.id, confirmationInput, reason);
      }

      if (res?.success) {
        toast.success(`Action successfully executed on ${selectedUser.email}`);
        handleCloseModal();
      } else if (res && !res.success) {
        toast.error(res.error);
      }
    });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Users className="size-3.5 text-primary" aria-hidden />
            Directory Controls
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">User Management</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Manage active user accounts, security bans, credential resets, and compliance deletions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm">
            Total Users: <strong className="text-foreground">{totalUsers}</strong>
          </span>
        </div>
      </header>

      {/* Metric Overview */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card size="sm">
          <CardHeader className="gap-1">
            <CardDescription>Total Registered Accounts</CardDescription>
            <CardTitle className="text-2xl">{totalUsers}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader className="gap-1">
            <CardDescription>Active Search Results</CardDescription>
            <CardTitle className="text-2xl">{filteredUsers.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader className="gap-1">
            <CardDescription>Operator Role</CardDescription>
            <CardTitle className="text-xl capitalize text-primary">{actorRole.replace('-', ' ')}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-lg">User Directory</CardTitle>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search by name, email, or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y bg-muted/40 text-xs font-medium uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-muted-foreground">
                    No users matching search criteria.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-3 font-medium">
                      <div>{user.fullName || 'Unnamed User'}</div>
                      <div className="text-xs text-muted-foreground font-mono">{user.id.substring(0, 8)}...</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{user.email}</div>
                      {user.phone && <div className="text-xs text-muted-foreground">{user.phone}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium border ${
                          user.onboardingCompleted
                            ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                            : 'bg-amber-500/10 text-amber-600 border-amber-500/20'
                        }`}
                      >
                        <CheckCircle2 className="size-3" />
                        {user.onboardingCompleted ? 'Active' : 'Pending Onboarding'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {new Date(user.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="xs"
                          title="Reset Password"
                          onClick={() => handleOpenAction(user, 'reset')}
                        >
                          <KeyRound className="size-3.5 text-sky-500" />
                        </Button>
                        <Button
                          variant="outline"
                          size="xs"
                          title="Security Ban"
                          onClick={() => handleOpenAction(user, 'ban')}
                        >
                          <Ban className="size-3.5 text-amber-500" />
                        </Button>
                        {actorRole === 'super-admin' && (
                          <Button
                            variant="outline"
                            size="xs"
                            title="Soft Delete User"
                            onClick={() => handleOpenAction(user, 'delete')}
                            className="hover:border-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="size-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Action Modal */}
      <Dialog open={!!actionType} onOpenChange={handleCloseModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {actionType === 'ban' && <Ban className="size-5 text-amber-500" />}
              {actionType === 'unban' && <UserCheck className="size-5 text-emerald-500" />}
              {actionType === 'reset' && <KeyRound className="size-5 text-sky-500" />}
              {actionType === 'delete' && <AlertTriangle className="size-5 text-destructive" />}
              {actionType === 'ban' && 'Ban User Account'}
              {actionType === 'unban' && 'Unban User Account'}
              {actionType === 'reset' && 'Reset User Password'}
              {actionType === 'delete' && 'Soft-Delete User Account'}
            </DialogTitle>
            <DialogDescription>
              Target user: <strong className="text-foreground">{selectedUser?.email}</strong>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {actionType === 'delete' && (
              <div className="rounded-md border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">
                <p className="font-semibold">Warning: Permanent Action</p>
                <p className="mt-1">
                  Type <strong>DELETE USER</strong> below to confirm.
                </p>
                <Input
                  value={confirmationInput}
                  onChange={(e) => setConfirmationInput(e.target.value)}
                  placeholder="DELETE USER"
                  className="mt-2 bg-background font-mono uppercase"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-muted-foreground">Reason / Audit Justification (min 10 chars):</label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Provide formal reason for audit log entry..."
                rows={3}
                className="mt-1 w-full rounded-md border bg-background p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={handleCloseModal} disabled={isPending}>
              Cancel
            </Button>
            <Button
              variant={actionType === 'delete' ? 'destructive' : 'default'}
              onClick={handleExecuteAction}
              disabled={isPending || reason.trim().length < 10}
            >
              {isPending ? 'Processing...' : 'Confirm Action'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
