import { DashboardShell, PageHeader } from "@/features/dashboard";
import { DeductionsOverview } from "@/features/deductions/components/deductions-overview";
import {
  createTaxProfileNeedingReview,
  getTaxProfileFromIntelligenceProfile,
} from "@/features/dashboard";
import { getTaxIntelligenceProfile } from "@/features/settings";
import { DashboardTaxYearAlert, DashboardTaxYearSelector } from "@/features/dashboard/components/dashboard-tax-year-selector";
import { resolveDashboardTaxYear } from "@/features/dashboard/utils/dashboard-tax-year";

export default async function DeductionsPage({ searchParams }: {
  readonly searchParams: Promise<{ readonly taxYear?: string | string[] }>;
}) {
  const selection = resolveDashboardTaxYear((await searchParams).taxYear);
  if (selection.status === 'invalid') {
    return (
      <DashboardShell>
        <PageHeader eyebrow="Deductions" title="What deductions am I missing?" description="Review eligible write-offs, documentation risk, and high-confidence savings opportunities." />
        <DashboardTaxYearSelector selectedTaxYear={null} basePath="/deductions" />
        <DashboardTaxYearAlert message={selection.message} />
      </DashboardShell>
    );
  }

  const taxYear = selection.taxYear;
  let profile = createTaxProfileNeedingReview({
    taxYear,
    unreconciledTaxFacts: [
      "The owner-scoped profile could not be loaded. No sample deduction amounts were used as a substitute.",
    ],
  });

  try {
    profile = getTaxProfileFromIntelligenceProfile(await getTaxIntelligenceProfile(taxYear));
  } catch {
    // Keep the explicit unresolved profile.
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Deductions"
        title="What deductions am I missing?"
        description="Review eligible write-offs, documentation risk, and high-confidence savings opportunities."
      />
      <DashboardTaxYearSelector selectedTaxYear={taxYear} basePath="/deductions" />
      <DeductionsOverview key={taxYear} profile={profile} />
    </DashboardShell>
  );
}
