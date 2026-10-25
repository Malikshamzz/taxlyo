import { DashboardShell, PageHeader } from "@/features/dashboard";
import { StateCompareView } from "@/features/state-compare";
import {
  createTaxProfileNeedingReview,
  getTaxProfileFromIntelligenceProfile,
} from "@/features/dashboard";
import { getTaxIntelligenceProfile } from "@/features/settings";
import { DashboardTaxYearAlert, DashboardTaxYearSelector } from "@/features/dashboard/components/dashboard-tax-year-selector";
import { resolveDashboardTaxYear } from "@/features/dashboard/utils/dashboard-tax-year";

export default async function StateComparePage({ searchParams }: {
  readonly searchParams: Promise<{ readonly taxYear?: string | string[] }>;
}) {
  const selection = resolveDashboardTaxYear((await searchParams).taxYear);
  if (selection.status === 'invalid') {
    return (
      <DashboardShell>
        <PageHeader eyebrow="State comparison" title="Which state saves more?" description="Compare tax impact, savings delta, directional cost difference, and relocation-sensitive projections." />
        <DashboardTaxYearSelector selectedTaxYear={null} basePath="/state-compare" />
        <DashboardTaxYearAlert message={selection.message} />
      </DashboardShell>
    );
  }

  const taxYear = selection.taxYear;
  let taxProfile = createTaxProfileNeedingReview({
    taxYear,
    unreconciledTaxFacts: [
      "The owner-scoped profile could not be loaded. State comparisons are not determined without it.",
    ],
  });

  try {
    taxProfile = getTaxProfileFromIntelligenceProfile(await getTaxIntelligenceProfile(taxYear));
  } catch {
    // Preserve the safe unresolved profile.
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="State comparison"
        title="Which state saves more?"
        description="Compare tax impact, savings delta, directional cost difference, and relocation-sensitive projections."
      />
      <DashboardTaxYearSelector selectedTaxYear={taxYear} basePath="/state-compare" />
      <StateCompareView key={taxYear} initialProfile={taxProfile} />
    </DashboardShell>
  );
}
