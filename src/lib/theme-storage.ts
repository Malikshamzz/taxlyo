export const WEBSITE_THEME_STORAGE_KEY = 'taxlyo:website-theme';
export const APP_THEME_STORAGE_KEY = 'taxlyo:app-theme';

const APP_THEME_PREFIXES = [
  '/ms-admin',
  '/dashboard',
  '/deductions',
  '/documents',
  '/income',
  '/onboarding',
  '/payments',
  '/reports',
  '/settings',
  '/simulations',
  '/state-compare',
  '/support',
  '/tax-returns',
] as const;

export function getThemeStorageKey(pathname: string | null | undefined) {
  const path = pathname || '/';
  return APP_THEME_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
    ? APP_THEME_STORAGE_KEY
    : WEBSITE_THEME_STORAGE_KEY;
}
