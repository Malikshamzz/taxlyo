import { Button } from "@/components/ui/button";
import { FeatureGate } from "@/components/feature-gate";
import {
  DashboardShell,
  DashboardSummary,
  FederalReturnReadiness,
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
import { Phase3FactIntakeWorkspace } from "@/features/dashboard/components/phase3-fact-intake-workspace";
import { Phase3SourceReviewWorkspace } from "@/features/dashboard/components/phase3-source-review-workspace";
import { Phase6PtcIntakeWorkspace } from "@/features/dashboard/components/phase6-ptc-intake-workspace";
import { DashboardTaxYearSelector } from "@/features/dashboard/components/dashboard-tax-year-selector";
import { resolveDashboardTaxYear } from "@/features/dashboard/utils/dashboard-tax-year";
import { createClient } from "@/services/supabase/server";
import {
  createUnavailablePhase345FactReview,
} from "@/services/tax-engine/persisted-phase345-review-service";
import { loadPersistedFederalReturnReadiness } from "@/services/tax-engine/persisted-federal-return-readiness-service";
import type { FederalReturnReadiness as FederalReturnReadinessContract } from "@/engines/tax/accuracy/federal-return-readiness";


// Ensure fresh data on each request
export const revalidate = 0;
export const dynamic = "force-dynamic";

type DashboardPageProps = {
  readonly searchParams: Promise<{ readonly [key: string]: string | string[] | undefined }>;
};

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const yearSelection = resolveDashboardTaxYear((await searchParams).taxYear);
  if (yearSelection.status === "invalid") {
    return (
      <DashboardShell>
        <PageHeader
          eyebrow="Dashboard"
          title="What do I owe, and what should I fix first?"
          description="Review owner-scoped tax facts and return readiness by tax year."
        />
        <DashboardTaxYearSelector selectedTaxYear={null} />
        <p role="alert" className="rounded-md border px-4 py-3 text-sm text-muted-foreground">
          {yearSelection.message} No profile facts were loaded for this request.
        </p>
      </DashboardShell>
    );
  }

  const taxYear = yearSelection.taxYear;
  let phase345Review = createUnavailablePhase345FactReview(taxYear);
  let federalReturnReadiness: FederalReturnReadinessContract | null = null;
  let taxProfile = createTaxProfileNeedingReview({
    taxYear,
    unreconciledTaxFacts: [
      "The owner-scoped profile could not be loaded. No onboarding or demo values were used as a substitute.",
    ],
  });

  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error("The authenticated tax profile is unavailable.");
    const persistedReturn = await loadPersistedFederalReturnReadiness(supabase, user.id, taxYear);
    phase345Review = persistedReturn.phase345Review;
    federalReturnReadiness = persistedReturn.readiness;
    taxProfile = getTaxProfileFromIntelligenceProfile(persistedReturn.profile, phase345Review);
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
      <DashboardTaxYearSelector selectedTaxYear={taxYear} />
      <DashboardSummary data={data} />
      <FederalReturnReadiness readiness={federalReturnReadiness} taxYear={taxYear} />
      <PersistedFactReview review={phase345Review} />
      <Phase3FactIntakeWorkspace key={taxYear} taxYear={taxYear} />
      <Phase3SourceReviewWorkspace taxYear={taxYear} />
      <Phase6PtcIntakeWorkspace key={taxYear} taxYear={taxYear} />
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
