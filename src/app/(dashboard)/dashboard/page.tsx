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
  getDashboardViewModelFromCanonicalCalculation,
} from "@/features/dashboard";
import { InsightFeed } from "@/features/insights";
import { getTaxIntelligenceProfile } from '@/features/settings';
import { runCanonicalTaxCalculation } from '@/services/tax-engine';


// Ensure fresh data on each request
export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const profile = await getTaxIntelligenceProfile(2026);
  const data = getDashboardViewModelFromCanonicalCalculation(runCanonicalTaxCalculation(profile));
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
