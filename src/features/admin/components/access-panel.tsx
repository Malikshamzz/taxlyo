'use client';

import { useState, useTransition } from 'react';
import { Shield, ShieldCheck, Users, Check, ShieldAlert, Award, Star, Settings, UserCheck, ClipboardCheck, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { updateUserRole } from '../actions';

interface UserItem {
  id: string;
  email?: string;
  phone?: string;
  role: string | null;
  lastSignIn?: string;
  createdAt: string;
}

interface AccessPanelProps {
  initialUsers: UserItem[];
  currentUserEmail?: string;
}

const roleBadges: Record<string, { label: string; style: string; icon: LucideIcon }> = {
  'super-admin': { label: 'Super Admin', style: 'bg-violet-500/10 text-violet-500 border-violet-500/20', icon: Star },
  'marketing-admin': { label: 'Marketing Admin', style: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20', icon: Award },
  'developer-admin': { label: 'Developer Admin', style: 'bg-sky-500/10 text-sky-500 border-sky-500/20', icon: Settings },
  'support-admin': { label: 'Support Admin', style: 'bg-amber-500/10 text-amber-500 border-amber-500/20', icon: UserCheck },
  'tax-reviewer': { label: 'Tax Reviewer', style: 'bg-fuchsia-500/10 text-fuchsia-500 border-fuchsia-500/20', icon: ClipboardCheck },
};

const permissionMatrix = [
  { domain: 'Access & RBAC Center', super: true, marketing: false, developer: false, support: false, taxReviewer: false },
  { domain: 'Revenue Ops', super: true, marketing: false, developer: false, support: false, taxReviewer: false },
  { domain: 'Audit Logs & Vault', super: true, marketing: false, developer: false, support: false, taxReviewer: false },
  { domain: 'SEO Operations', super: true, marketing: true, developer: false, support: false, taxReviewer: false },
  { domain: 'Marketing Analytics', super: true, marketing: true, developer: true, support: false, taxReviewer: false },
  { domain: 'Tax Engine & Datasets', super: true, marketing: false, developer: true, support: false, taxReviewer: false },
  { domain: 'Tax Source Review', super: true, marketing: false, developer: false, support: false, taxReviewer: true },
  { domain: 'System & Feature Flags', super: true, marketing: false, developer: true, support: false, taxReviewer: false },
  { domain: 'Observability & Jobs', super: true, marketing: false, developer: true, support: false, taxReviewer: false },
  { domain: 'User Management', super: true, marketing: false, developer: false, support: true, taxReviewer: false },
  { domain: 'Customer Success', super: true, marketing: false, developer: false, support: true, taxReviewer: false },
  { domain: 'Billing & Invoicing', super: true, marketing: false, developer: true, support: true, taxReviewer: false },
  { domain: 'System Notifications', super: true, marketing: true, developer: false, support: true, taxReviewer: false },
];

export function AccessPanel({ initialUsers, currentUserEmail }: AccessPanelProps) {
  const [users, setUsers] = useState<UserItem[]>(initialUsers);
  const [selectedUser, setSelectedUser] = useState<UserItem | null>(null);
  const [selectedRole, setSelectedRole] = useState<string>('none');
  const [isPending, startTransition] = useTransition();

  const handleSelectUser = (user: UserItem) => {
    setSelectedUser(user);
    setSelectedRole(user.role || 'none');
  };

  const handleRoleChange = () => {
    if (!selectedUser) return;

    const isIdentityLocked = selectedUser.role === 'super-admin' || selectedUser.email === currentUserEmail;
    if (isIdentityLocked) {
      toast.error('Security Gate: This permanently protected account cannot be changed.');
      return;
    }

    startTransition(async () => {
      try {
        const result = await updateUserRole(selectedUser.id, selectedRole);
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        toast.success(`Role updated successfully for ${selectedUser.email || 'User'}`);
        
        // Update local state
        setUsers(prev => prev.map(u => 
          u.id === selectedUser.id 
            ? { ...u, role: selectedRole === 'none' ? null : selectedRole } 
            : u
        ));
        
        // Update selected state
        setSelectedUser(prev => prev ? { ...prev, role: selectedRole === 'none' ? null : selectedRole } : null);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to update user role');
      }
    });
  };

  const superAdminCount = users.filter(u => u.role === 'super-admin' || u.email === 'malik.shamzz@gmail.com').length;
  const activeAdminsCount = users.filter(u => u.role !== null).length;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-4xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="size-3.5 text-primary" aria-hidden />
            RBAC Cockpit
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Access & Role Authorization</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Audit privileged accounts, edit active roles, configure identity restrictions, and maintain secure security boundaries.
          </p>
        </div>
      </header>

      {/* Metrics Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card size="sm" className="rounded-lg shadow-sm border bg-card/60 backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Users className="size-3.5 text-muted-foreground" />
              Active Administrators
            </CardDescription>
            <CardTitle className="text-2xl font-bold">{activeAdminsCount}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">All operator roles assigned</p>
          </CardContent>
        </Card>
        
        <Card size="sm" className="rounded-lg shadow-sm border bg-card/60 backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Star className="size-3.5 text-violet-500" />
              Super Admins
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-violet-500">{superAdminCount}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">Highest clearance operators</p>
          </CardContent>
        </Card>

        <Card size="sm" className="rounded-lg shadow-sm border bg-card/60 backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Shield className="size-3.5 text-emerald-500" />
              Identity Status
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-emerald-500">Secured</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">Super admin locked by phone & email</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        {/* Users Table */}
        <Card className="rounded-lg shadow-sm border bg-card/40">
          <CardHeader>
            <CardTitle>User Privileges Directory</CardTitle>
            <CardDescription>Select any user account to view authorization limits or change roles.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/20 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">User Credentials</th>
                    <th className="px-4 py-3 font-medium">Phone</th>
                    <th className="px-4 py-3 font-medium">Assigned Role</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {users.map((user) => {
                    const isCurrentUser = user.email === currentUserEmail;
                    const badge = user.role ? roleBadges[user.role] : null;
                    const RoleIcon = badge?.icon;
                    return (
                      <tr 
                        key={user.id} 
                        className={`transition-colors hover:bg-muted/10 cursor-pointer ${
                          selectedUser?.id === user.id ? 'bg-muted/25 font-medium' : ''
                        }`}
                        onClick={() => handleSelectUser(user)}
                      >
                        <td className="px-4 py-4.5">
                          <div className="flex flex-col">
                            <span className="text-foreground truncate max-w-[200px]">{user.email || 'No Email'}</span>
                            {isCurrentUser && (
                              <span className="text-[10px] text-primary font-semibold uppercase mt-0.5">Current Account</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-4.5 text-muted-foreground">
                          {user.phone || <span className="text-xs italic text-muted-foreground/50">None</span>}
                        </td>
                        <td className="px-4 py-4.5">
                          {badge && RoleIcon ? (
                            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${badge.style}`}>
                              <RoleIcon className="size-3" />
                              {badge.label}
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full border bg-muted/40 px-2 py-0.5 text-xs text-muted-foreground border-transparent">
                              Regular User
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-4.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => handleSelectUser(user)}
                            className="h-8 text-xs font-medium"
                          >
                            Manage
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Selected Management & Matrix */}
        <div className="space-y-6">
          <AnimatePresence mode="wait">
            {selectedUser ? (
              <motion.div
                key={selectedUser.id}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.2 }}
              >
                <Card className="rounded-lg shadow-sm border bg-card/60 backdrop-blur-md">
                  <CardHeader>
                    <CardTitle className="text-lg">Authorize Access</CardTitle>
                    <CardDescription className="truncate">
                      Configure active role settings for {selectedUser.email}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {(selectedUser.role === 'super-admin' || selectedUser.email === currentUserEmail) && (
                      <div className="flex items-start gap-2.5 rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs text-warning">
                        <ShieldAlert className="size-4 shrink-0 mt-0.5" />
                        <p>
                          <strong>Identity lock:</strong> You cannot update your own active role to ensure you do not revoke your own Super Admin access.
                        </p>
                      </div>
                    )}

                    <div className="space-y-2">
                      <label htmlFor="role-select" className="text-xs font-semibold text-muted-foreground uppercase">
                        Active Authority Role
                      </label>
                      <select
                        id="role-select"
                        value={selectedRole}
                      disabled={selectedUser.role === 'super-admin' || selectedUser.email === currentUserEmail || isPending}
                        onChange={(e) => setSelectedRole(e.target.value)}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                      >
                        <option value="none">Regular User (No Admin access)</option>
                        <option value="marketing-admin">Marketing Admin (SEO & Content)</option>
                        <option value="developer-admin">Developer Admin (System & Engines)</option>
                        <option value="support-admin">Support Admin (Users & Tickets)</option>
                        <option value="tax-reviewer">Tax Reviewer (Independent source review)</option>
                      </select>
                    </div>

                    <Button 
                      className="w-full" 
                      onClick={handleRoleChange}
                      disabled={selectedUser.role === 'super-admin' || selectedUser.email === currentUserEmail || selectedUser.role === (selectedRole === 'none' ? null : selectedRole) || isPending}
                    >
                      {isPending ? 'Saving changes...' : 'Save Role Assignment'}
                    </Button>
                  </CardContent>
                </Card>
              </motion.div>
            ) : (
              <Card className="rounded-lg border border-dashed bg-muted/10">
                <CardContent className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
                  <Shield className="size-8 text-muted-foreground/45 mb-2.5" />
                  <p className="text-sm font-medium">Select an operator account to update role authorizations.</p>
                </CardContent>
              </Card>
            )}
          </AnimatePresence>

          {/* Permissions Matrix */}
          <Card className="rounded-lg shadow-sm border bg-card/40">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">RBAC Permissions Matrix</CardTitle>
              <CardDescription>Current operational domain map per security role.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-y-auto max-h-[380px]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-muted border-b text-[10px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Domain</th>
                      <th className="px-2 py-2.5 font-semibold text-center">Super</th>
                      <th className="px-2 py-2.5 font-semibold text-center">Mktg</th>
                      <th className="px-2 py-2.5 font-semibold text-center">Dev</th>
                      <th className="px-2 py-2.5 font-semibold text-center">Supp</th>
                      <th className="px-2 py-2.5 font-semibold text-center">Tax</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {permissionMatrix.map((row) => (
                      <tr key={row.domain} className="hover:bg-muted/5">
                        <td className="px-3 py-2.5 font-medium">{row.domain}</td>
                        <td className="px-2 py-2.5 text-center">
                          {row.super ? <Check className="size-3.5 text-violet-500 mx-auto" /> : '-'}
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          {row.marketing ? <Check className="size-3.5 text-emerald-500 mx-auto" /> : '-'}
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          {row.developer ? <Check className="size-3.5 text-sky-500 mx-auto" /> : '-'}
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          {row.support ? <Check className="size-3.5 text-amber-500 mx-auto" /> : '-'}
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          {row.taxReviewer ? <Check className="size-3.5 text-fuchsia-500 mx-auto" /> : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
