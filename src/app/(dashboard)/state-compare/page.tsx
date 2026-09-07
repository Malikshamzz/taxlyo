import { DashboardShell, PageHeader } from "@/features/dashboard";
import { StateCompareView } from "@/features/state-compare";
import {
  createTaxProfileNeedingReview,
  getTaxProfileFromIntelligenceProfile,
} from "@/features/dashboard";
import { getTaxIntelligenceProfile } from "@/features/settings";

export default async function StateComparePage() {
  let taxProfile = createTaxProfileNeedingReview({
    unreconciledTaxFacts: [
      "The owner-scoped profile could not be loaded. State comparisons are not determined without it.",
    ],
  });

  try {
    taxProfile = getTaxProfileFromIntelligenceProfile(await getTaxIntelligenceProfile(2026));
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
      <StateCompareView initialProfile={taxProfile} />
    </DashboardShell>
  );
}
