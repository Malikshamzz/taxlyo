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
import { PersistedFactReview } from "@/features/dashboard/components/persisted-fact-review";
import { createClient } from "@/services/supabase/server";
import { loadFullProfile } from "@/services/profile/profile.service";
import {
  createUnavailablePhase345FactReview,
  loadPersistedPhase345FactReview,
} from "@/services/tax-engine/persisted-phase345-review-service";


// Ensure fresh data on each request
export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const taxYear = 2026;
  let phase345Review = createUnavailablePhase345FactReview(taxYear);
  let taxProfile = createTaxProfileNeedingReview({
    unreconciledTaxFacts: [
      "The owner-scoped profile could not be loaded. No onboarding or demo values were used as a substitute.",
    ],
  });

  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error("The authenticated tax profile is unavailable.");
    const profile = await loadFullProfile(supabase, user.id, taxYear);
    phase345Review = await loadPersistedPhase345FactReview(supabase, profile.taxProfileId, taxYear);
    taxProfile = getTaxProfileFromIntelligenceProfile(profile, phase345Review);
  } catch {
    // Keep the safe unresolved profile above. Failed profile reads never
    // substitute demo data or expose amounts from partially loaded tables.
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
      <PersistedFactReview review={phase345Review} />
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
