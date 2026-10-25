export const DASHBOARD_TAX_YEARS = [2024, 2025, 2026] as const;

export type DashboardTaxYear = (typeof DASHBOARD_TAX_YEARS)[number];

export type DashboardTaxYearSelection =
  | { readonly status: 'selected'; readonly taxYear: DashboardTaxYear; readonly source: 'default' | 'query' }
  | { readonly status: 'invalid'; readonly message: string };

/**
 * Dashboard readiness is scoped to one exact persisted tax profile. An absent
 * query keeps the existing 2026 default; malformed, repeated, or unsupported
 * years fail closed instead of silently loading another year's facts.
 */
export function resolveDashboardTaxYear(value: string | string[] | undefined): DashboardTaxYearSelection {
  if (value === undefined) return { status: 'selected', taxYear: 2026, source: 'default' };
  if (typeof value !== 'string') {
    return { status: 'invalid', message: 'Select exactly one supported tax year: 2024, 2025, or 2026.' };
  }

  const parsed = Number(value);
  if (!/^(2024|2025|2026)$/.test(value) || !DASHBOARD_TAX_YEARS.includes(parsed as DashboardTaxYear)) {
    return { status: 'invalid', message: 'The requested tax year is unsupported. Select 2024, 2025, or 2026.' };
  }

  return { status: 'selected', taxYear: parsed as DashboardTaxYear, source: 'query' };
}
