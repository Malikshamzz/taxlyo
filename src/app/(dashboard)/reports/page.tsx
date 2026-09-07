import { DashboardShell, PageHeader } from "@/features/dashboard";
import { buildEnterpriseReportBundle, ReportViewer } from "@/features/reports";
import {
  createTaxProfileNeedingReview,
  getTaxProfileFromIntelligenceProfile,
} from "@/features/dashboard";
import { runTaxCalculationPipeline } from "@/services/tax-engine";
import { getTaxIntelligenceProfile } from "@/features/settings";

export default async function ReportsPage() {
  let profile = createTaxProfileNeedingReview({
    unreconciledTaxFacts: [
      "The owner-scoped profile could not be loaded. No onboarding or demo values were used as a substitute in this report.",
    ],
  });

  try {
    profile = getTaxProfileFromIntelligenceProfile(await getTaxIntelligenceProfile(2026));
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
      <ReportViewer report={report} />
    </DashboardShell>
  );
}
