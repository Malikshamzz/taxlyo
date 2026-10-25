import { DashboardShell, PageHeader } from "@/features/dashboard";
import { buildEnterpriseReportBundle, ReportViewer } from "@/features/reports";
import {
  createTaxProfileNeedingReview,
  getTaxProfileFromIntelligenceProfile,
} from "@/features/dashboard";
import { runTaxCalculationPipeline } from "@/services/tax-engine";
import { getTaxIntelligenceProfile } from "@/features/settings";
import { DashboardTaxYearAlert, DashboardTaxYearSelector } from "@/features/dashboard/components/dashboard-tax-year-selector";
import { resolveDashboardTaxYear } from "@/features/dashboard/utils/dashboard-tax-year";

export default async function ReportsPage({ searchParams }: {
  readonly searchParams: Promise<{ readonly taxYear?: string | string[] }>;
}) {
  const selection = resolveDashboardTaxYear((await searchParams).taxYear);
  if (selection.status === 'invalid') {
    return (
      <DashboardShell>
        <PageHeader eyebrow="Reports" title="What can I confidently share or print?" description="Structured tax summaries, savings opportunities, quarterly estimates, state comparison, and readiness notes." />
        <DashboardTaxYearSelector selectedTaxYear={null} basePath="/reports" />
        <DashboardTaxYearAlert message={selection.message} />
      </DashboardShell>
    );
  }

  const taxYear = selection.taxYear;
  let profile = createTaxProfileNeedingReview({
    taxYear,
    unreconciledTaxFacts: [
      "The owner-scoped profile could not be loaded. No onboarding or demo values were used as a substitute in this report.",
    ],
  });

  try {
    profile = getTaxProfileFromIntelligenceProfile(await getTaxIntelligenceProfile(taxYear));
  } catch {
    // Exportable reports must fail closed to an explicit unresolved scope.
  }

  const output = runTaxCalculationPipeline(profile);
  const report = buildEnterpriseReportBundle(profile, "annual_summary", output);

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Reports"
        title="What can I confidently share or print?"
        description="Structured tax summaries, savings opportunities, quarterly estimates, state comparison, and readiness notes."
      />
      <DashboardTaxYearSelector selectedTaxYear={taxYear} basePath="/reports" />
      <ReportViewer key={taxYear} report={report} />
    </DashboardShell>
  );
}
