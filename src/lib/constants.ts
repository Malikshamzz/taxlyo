export const APP_NAME = 'TaxLayer' as const;

/** API response pagination defaults */
export const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
} as const;

/** File upload constraints */
export const UPLOAD = {
  MAX_FILE_SIZE: 10 * 1024 * 1024, // 10 MB
  ALLOWED_TYPES: ['application/pdf', 'image/png', 'image/jpeg'] as const,
} as const;

/** Cache durations in seconds */
export const CACHE_TTL = {
  SHORT: 60,
  MEDIUM: 300,
  LONG: 3600,
  DAY: 86400,
} as const;

/** Route paths */
export const ROUTES = {
  HOME: '/',
  LOGIN: '/auth/login',
  REGISTER: '/auth/register',
  DASHBOARD: '/dashboard',
  TAX_RETURNS: '/dashboard/tax-returns',
  DOCUMENTS: '/dashboard/documents',
  SETTINGS: '/dashboard/settings',
  ADMIN: '/admin/admin',
} as const;
