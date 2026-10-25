import Link from 'next/link';
import {
  DASHBOARD_TAX_YEARS,
  type DashboardTaxYear,
} from '../utils/dashboard-tax-year';

const taxYearLabels: Readonly<Record<DashboardTaxYear, string>> = {
  2024: '2024',
  2025: '2025',
  2026: '2026 · draft forms',
};

export function DashboardTaxYearSelector({
  selectedTaxYear,
  basePath = '/dashboard',
}: {
  readonly selectedTaxYear: DashboardTaxYear | null;
  readonly basePath?: string;
}) {
  return (
    <nav aria-label="Tax year" className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-4 py-3">
      <span className="mr-1 text-sm font-medium">Review tax year</span>
      {DASHBOARD_TAX_YEARS.map((taxYear) => (
        <Link
          key={taxYear}
          href={`${basePath}?taxYear=${taxYear}`}
          aria-current={selectedTaxYear === taxYear ? 'page' : undefined}
          className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
            selectedTaxYear === taxYear
              ? 'border-primary bg-primary text-primary-foreground'
              : 'bg-background text-foreground hover:bg-muted'
          }`}
        >
          {taxYearLabels[taxYear]}
        </Link>
      ))}
    </nav>
  );
}

export function DashboardTaxYearAlert({ message }: { readonly message: string }) {
  return (
    <p role="alert" className="rounded-md border px-4 py-3 text-sm text-muted-foreground">
      {message} No profile facts were loaded for this request.
    </p>
  );
}
