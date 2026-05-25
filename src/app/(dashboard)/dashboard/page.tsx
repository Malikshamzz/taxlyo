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
  getDashboardViewModel,
} from "@/features/dashboard";
import { InsightFeed } from "@/features/insights";

import { getProfile } from '@/features/settings';
import { getTaxProfileFromDbProfile } from '@/features/dashboard';


// Ensure fresh data on each request
export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let profileData;
  try {
    profileData = await getProfile();
  } catch (e) {
    profileData = null;
  }

  const taxProfile = profileData ? getTaxProfileFromDbProfile(profileData) : "freelancer";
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
