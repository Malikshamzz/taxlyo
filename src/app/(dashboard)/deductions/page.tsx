import { DashboardShell, PageHeader } from "@/features/dashboard";
import { DeductionsOverview } from "@/features/deductions/components/deductions-overview";
import {
  createTaxProfileNeedingReview,
  getTaxProfileFromIntelligenceProfile,
} from "@/features/dashboard";
import { getTaxIntelligenceProfile } from "@/features/settings";

export default async function DeductionsPage() {
  let profile = createTaxProfileNeedingReview({
    unreconciledTaxFacts: [
      "The owner-scoped profile could not be loaded. No sample deduction amounts were used as a substitute.",
    ],
  });

  try {
    profile = getTaxProfileFromIntelligenceProfile(await getTaxIntelligenceProfile(2026));
  } catch {
    // Keep the explicit unresolved profile.
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Deductions"
        title="What deductions am I missing?"
        description="Review eligible write-offs, documentation risk, and high-confidence savings opportunities."
      />
      <DeductionsOverview profile={profile} />
    </DashboardShell>
  );
}
