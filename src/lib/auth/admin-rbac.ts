import type { User } from '@supabase/supabase-js';

export const SUPER_ADMIN_EMAIL = 'malik.shamzz@gmail.com';
export const SUPER_ADMIN_PHONE = '+923068498004';

export const ADMIN_ROLES = [
  'super-admin',
  'marketing-admin',
  'developer-admin',
  'support-admin',
] as const;

export const ASSIGNABLE_ADMIN_ROLES = [
  'marketing-admin',
  'developer-admin',
  'support-admin',
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];
export type AssignableAdminRole = (typeof ASSIGNABLE_ADMIN_ROLES)[number];

export const ROUTE_PERMISSIONS: Record<string, readonly AdminRole[]> = {
  '/admin': ['super-admin'],
  '/admin/revenue': ['super-admin'],
  '/admin/access': ['super-admin'],
  '/admin/audit': ['super-admin'],
  '/admin/audit-log': ['super-admin'],

  '/admin/seo': ['super-admin', 'marketing-admin'],
  '/admin/analytics': ['super-admin', 'marketing-admin'],
  '/admin/notifications': ['super-admin', 'marketing-admin'],

  '/admin/users': ['super-admin', 'support-admin'],
  '/admin/customer-success': ['super-admin', 'support-admin'],
  '/admin/support': ['super-admin', 'support-admin'],
  '/admin/documents': ['super-admin', 'support-admin'],
  '/admin/reports': ['super-admin', 'support-admin'],
  '/admin/simulations': ['super-admin', 'support-admin'],
  '/admin/billing': ['super-admin', 'support-admin'],

  '/admin/tax-engine': ['super-admin', 'developer-admin'],
  '/admin/datasets': ['super-admin', 'developer-admin'],
  '/admin/feature-flags': ['super-admin', 'developer-admin'],
  '/admin/observability': ['super-admin', 'developer-admin'],
  '/admin/jobs': ['super-admin', 'developer-admin'],
  '/admin/system': ['super-admin', 'developer-admin'],
  '/admin/compliance': ['super-admin', 'developer-admin'],

  '/admin/irs': ['super-admin'],
  '/admin/states': ['super-admin'],
  '/admin/accuracy': ['super-admin'],
  '/admin/ai-governance': ['super-admin'],
  '/admin/security': ['super-admin'],
  '/admin/releases': ['super-admin'],
  '/admin/data-quality': ['super-admin'],
  '/admin/ai': ['super-admin'],
};

/** Keep legacy bookmarked /ms-admin URLs authorized while /admin is canonical. */
export function normalizeAdminPath(pathname: string): string {
  return pathname === '/ms-admin' || pathname.startsWith('/ms-admin/')
    ? `/admin${pathname.slice('/ms-admin'.length)}`
    : pathname;
}

export function normalizePakistanPhone(phone?: string | null): string | null {
  if (!phone) return null;

  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+92') && /^\+923\d{9}$/.test(digits)) return digits;
  if (/^03\d{9}$/.test(digits)) return `+92${digits.slice(1)}`;
  if (/^3\d{9}$/.test(digits)) return `+92${digits}`;
  return null;
}

export function isPermanentSuperAdmin(user: Pick<User, 'email' | 'phone'> | null | undefined) {
  if (!user) return false;

  const emailMatches = user.email?.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
  const phoneMatches = normalizePakistanPhone(user.phone) === SUPER_ADMIN_PHONE;

  return emailMatches || phoneMatches;
}

export function getAdminRole(user: User | null | undefined): AdminRole | null {
  if (!user) return null;
  if (isPermanentSuperAdmin(user)) return 'super-admin';

  const role = user.app_metadata?.role;
  if (role === 'marketing-admin' || role === 'developer-admin' || role === 'support-admin') {
    return role;
  }

  return role === 'admin' ? 'developer-admin' : null;
}

export function isAssignableAdminRole(role: unknown): role is AssignableAdminRole {
  return typeof role === 'string' && ASSIGNABLE_ADMIN_ROLES.includes(role as AssignableAdminRole);
}

export function getAllowedRolesForAdminPath(pathname: string): readonly AdminRole[] {
  const normalizedPathname = normalizeAdminPath(pathname);
  const matchedRoute = Object.keys(ROUTE_PERMISSIONS)
    .sort((left, right) => right.length - left.length)
    .find((route) => normalizedPathname === route || normalizedPathname.startsWith(`${route}/`));

  return matchedRoute ? ROUTE_PERMISSIONS[matchedRoute] : ['super-admin'];
}

export function canAccessAdminPath(role: AdminRole | null, pathname: string) {
  return !!role && getAllowedRolesForAdminPath(pathname).includes(role);
}

export function getRoleDefaultPath(role: AdminRole) {
  switch (role) {
    case 'super-admin':
      return '/admin';
    case 'marketing-admin':
      return '/admin/seo';
    case 'developer-admin':
      return '/admin/system';
    case 'support-admin':
      return '/admin/support';
  }
}
