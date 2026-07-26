import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/services/supabase/server';
import {
  canAccessAdminPath,
  getAdminRole,
  getAllowedRolesForAdminPath,
  getRoleDefaultPath,
  type AdminRole,
} from './admin-rbac';

export { getAdminRole, getRoleDefaultPath, type AdminRole } from './admin-rbac';
export { canAccessAdminPath, ROUTE_PERMISSIONS } from './admin-rbac';

export class AdminAuthorizationError extends Error {
  constructor(
    message: string,
    public readonly status: 401 | 403,
  ) {
    super(message);
    this.name = 'AdminAuthorizationError';
  }
}

export function isAdminAuthorizationError(error: unknown): error is AdminAuthorizationError {
  return error instanceof AdminAuthorizationError;
}

export async function getAuthenticatedAdmin(): Promise<User | null> {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !getAdminRole(user) ? null : user;
}

/**
 * Server-action/API guard. Every privileged query and mutation must use this
 * guard rather than relying on proxy navigation checks or client-side UI state.
 */
export async function requireAdminRole(allowedRoles: readonly AdminRole[]) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    throw new AdminAuthorizationError('Authentication is required.', 401);
  }

  const role = getAdminRole(user);
  if (!role || !allowedRoles.includes(role)) {
    throw new AdminAuthorizationError('Your role is not authorized for this operation.', 403);
  }

  return { user, role } as const;
}

/** Server-component guard that redirects unauthenticated/non-admin users safely. */
export async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const role = getAdminRole(user);

  if (!user) redirect('/auth/login');
  if (!role) redirect('/dashboard');
  return user;
}

/** Server-component route guard for pages that need an explicit role boundary. */
export async function requireAdminPath(pathname: string) {
  const admin = await requireAdmin();
  const role = getAdminRole(admin);

  if (!canAccessAdminPath(role, pathname)) {
    redirect(getRoleDefaultPath(role!));
  }

  return { user: admin, role: role! } as const;
}

export { getAllowedRolesForAdminPath };
