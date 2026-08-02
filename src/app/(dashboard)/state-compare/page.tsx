import { DashboardShell, PageHeader } from "@/features/dashboard";
import { StateCompareView } from "@/features/state-compare";
import { getTaxIntelligenceProfile } from "@/features/settings";
import { runCanonicalTaxCalculation } from "@/services/tax-engine";

export default async function StateComparePage() {
  let primaryState: string | null = null;
  let currentStateLiability: number | null = null;
  let message = 'Add a primary residency period before a state calculation can be reviewed.';
  try {
    const calculation = runCanonicalTaxCalculation(await getTaxIntelligenceProfile(2026));
    primaryState = calculation.profile.stateResidency.periods.find((period) => period.isPrimary || period.isDomicile)?.stateCode ?? null;
    const currentState = primaryState
      ? calculation.states.states.find((state) => state.stateCode === primaryState)
      : undefined;
    if (calculation.readiness.canShowTaxLiability) {
      currentStateLiability = currentState?.stateTaxLiability ?? null;
      message = calculation.profile.stateResidency.periods.length > 1
        ? 'Your current profile has multiple state periods. Review allocation and credits for taxes paid before treating any state amount as final.'
        : 'Your resident-state result is shown below. Relocation savings are intentionally withheld until a target scenario has the required legal facts.';
    } else {
      message = calculation.readiness.issues[0]?.message ?? message;
    }
  } catch {
    message = 'Your protected tax profile could not be loaded. Sign in again or complete onboarding before reviewing state results.';
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="State comparison"
        title="Which state saves more?"
        description="Compare tax impact, savings delta, directional cost difference, and relocation-sensitive projections."
      />
      <StateCompareView
        primaryState={primaryState}
        currentStateLiability={currentStateLiability}
        message={message}
      />
    </DashboardShell>
  );
}
