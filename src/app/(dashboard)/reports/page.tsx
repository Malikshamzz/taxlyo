import { DashboardShell, PageHeader } from "@/features/dashboard";
import { ReportViewer } from "@/features/reports/components/report-viewer";
import { demoTaxProfiles, generateTaxEngineReport, runTaxCalculationPipeline } from "@/services/tax-engine";

import { getProfile } from "@/features/settings";
import { getTaxProfileFromDbProfile } from "@/features/dashboard";

export default async function ReportsPage() {
  let profileData;
  try {
    profileData = await getProfile();
  } catch (e) {
    profileData = null;
  }

  const profile = profileData ? getTaxProfileFromDbProfile(profileData) : demoTaxProfiles.freelancer;
  const output = runTaxCalculationPipeline(profile);
  const report = generateTaxEngineReport(profile, output);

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
