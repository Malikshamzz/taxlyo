import { Button } from "@/components/ui/button";
import { FeatureGate } from "@/components/feature-gate";
import {
  DashboardShell,
  DashboardSummary,
  PageHeader,
  QuickActions,
  RecentSimulations,
  SeoProductBridge,
  SavingsInsights,
  StateSnapshot,
  TaxReadiness,
  createTaxProfileNeedingReview,
  getDashboardViewModel,
  getTaxProfileFromIntelligenceProfile,
} from "@/features/dashboard";
import { InsightFeed } from "@/features/insights";
import { getTaxIntelligenceProfile } from "@/features/settings";


// Ensure fresh data on each request
export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let taxProfile = createTaxProfileNeedingReview({
    unreconciledTaxFacts: [
      "The owner-scoped profile could not be loaded. No onboarding or demo values were used as a substitute.",
    ],
  });

  try {
    taxProfile = getTaxProfileFromIntelligenceProfile(await getTaxIntelligenceProfile(2026));
  } catch {
    // Keep the safe unresolved profile above. A transient read failure must
    // never turn into a fabricated taxpayer or an inaccessible dashboard.
  }

  const data = getDashboardViewModel(taxProfile);
  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Dashboard"
        title="What do I owe, and what should I fix first?"
        description="A calm tax command center focused on liability, savings, readiness, and the next best action."
        action={<Button variant="outline">Sync profile</Button>}
      />
      <DashboardSummary data={data} />
      <QuickActions />
      <SavingsInsights insights={data.savingsInsights} />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <TaxReadiness data={data} />
        <RecentSimulations />
      </div>
      <StateSnapshot data={data} />
      <SeoProductBridge />
      <FeatureGate flag="aiRecommendations">
        <InsightFeed insights={data.topRecommendations} />
      </FeatureGate>
    </DashboardShell>
  );
}
