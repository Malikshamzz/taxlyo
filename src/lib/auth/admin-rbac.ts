export const SUPER_ADMIN_EMAIL = 'malik.shamzz@gmail.com';
export const SUPER_ADMIN_PHONE = '+923068498004';

export const ADMIN_ROLES = [
  'super-admin',
  'marketing-admin',
  'developer-admin',
  'support-admin',
  'tax-reviewer',
] as const;

export const ASSIGNABLE_ADMIN_ROLES = [
  'marketing-admin',
  'developer-admin',
  'support-admin',
  'tax-reviewer',
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];
export type AssignableAdminRole = (typeof ASSIGNABLE_ADMIN_ROLES)[number];

/**
 * The minimum verified identity shape needed for route-level RBAC. Both a
 * Supabase Auth User and a verified JWT claim set satisfy this contract.
 */
export type AdminIdentity = {
  email?: string | null;
  phone?: string | null;
  app_metadata?: { role?: unknown; [key: string]: unknown } | null;
};

export const ROUTE_PERMISSIONS: Record<string, readonly AdminRole[]> = {
  '/ms-admin': ['super-admin'],
  '/ms-admin/revenue': ['super-admin'],
  '/ms-admin/access': ['super-admin'],
  '/ms-admin/audit': ['super-admin'],
  '/ms-admin/audit-log': ['super-admin'],

  '/ms-admin/seo': ['super-admin', 'marketing-admin'],
  '/ms-admin/analytics': ['super-admin', 'marketing-admin'],
  '/ms-admin/notifications': ['super-admin', 'marketing-admin'],

  '/ms-admin/users': ['super-admin', 'support-admin'],
  '/ms-admin/customer-success': ['super-admin', 'support-admin'],
  '/ms-admin/support': ['super-admin', 'support-admin'],
  '/ms-admin/documents': ['super-admin', 'support-admin'],
  '/ms-admin/reports': ['super-admin', 'support-admin'],
  '/ms-admin/simulations': ['super-admin', 'support-admin'],
  '/ms-admin/billing': ['super-admin', 'support-admin'],

  '/ms-admin/tax-engine': ['super-admin', 'developer-admin'],
  '/ms-admin/datasets': ['super-admin', 'developer-admin'],
  '/ms-admin/feature-flags': ['super-admin', 'developer-admin'],
  '/ms-admin/observability': ['super-admin', 'developer-admin'],
  '/ms-admin/jobs': ['super-admin', 'developer-admin'],
  '/ms-admin/system': ['super-admin', 'developer-admin'],
  '/ms-admin/compliance': ['super-admin', 'developer-admin'],

  '/ms-admin/irs': ['super-admin'],
  '/ms-admin/states': ['super-admin'],
  '/ms-admin/accuracy': ['super-admin'],
  '/ms-admin/tax-reviews': ['super-admin', 'tax-reviewer'],
  '/ms-admin/ai-governance': ['super-admin'],
  '/ms-admin/security': ['super-admin'],
  '/ms-admin/releases': ['super-admin'],
  '/ms-admin/data-quality': ['super-admin'],
  '/ms-admin/ai': ['super-admin'],
};

export function normalizePakistanPhone(phone?: string | null): string | null {
  if (!phone) return null;

  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+92') && /^\+923\d{9}$/.test(digits)) return digits;
  if (/^03\d{9}$/.test(digits)) return `+92${digits.slice(1)}`;
  if (/^3\d{9}$/.test(digits)) return `+92${digits}`;
  return null;
}

export function isPermanentSuperAdmin(user: AdminIdentity | null | undefined) {
  if (!user) return false;

  const emailMatches = user.email?.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
  const phoneMatches = normalizePakistanPhone(user.phone) === SUPER_ADMIN_PHONE;

  return emailMatches || phoneMatches;
}

export function getAdminRole(user: AdminIdentity | null | undefined): AdminRole | null {
  if (!user) return null;
  if (isPermanentSuperAdmin(user)) return 'super-admin';

  const role = user.app_metadata?.role;
  if (role === 'marketing-admin' || role === 'developer-admin' || role === 'support-admin' || role === 'tax-reviewer') {
    return role;
  }

  return role === 'admin' ? 'developer-admin' : null;
}

export function isAssignableAdminRole(role: unknown): role is AssignableAdminRole {
  return typeof role === 'string' && ASSIGNABLE_ADMIN_ROLES.includes(role as AssignableAdminRole);
}

export function getAllowedRolesForAdminPath(pathname: string): readonly AdminRole[] {
  const matchedRoute = Object.keys(ROUTE_PERMISSIONS)
    .sort((left, right) => right.length - left.length)
    .find((route) => pathname === route || pathname.startsWith(`${route}/`));

  return matchedRoute ? ROUTE_PERMISSIONS[matchedRoute] : ['super-admin'];
}

export function canAccessAdminPath(role: AdminRole | null, pathname: string) {
  return !!role && getAllowedRolesForAdminPath(pathname).includes(role);
}

export function getRoleDefaultPath(role: AdminRole) {
  switch (role) {
    case 'super-admin':
      return '/ms-admin';
    case 'marketing-admin':
      return '/ms-admin/seo';
    case 'developer-admin':
      return '/ms-admin/system';
    case 'support-admin':
      return '/ms-admin/support';
    case 'tax-reviewer':
      return '/ms-admin/tax-reviews';
  }
}
