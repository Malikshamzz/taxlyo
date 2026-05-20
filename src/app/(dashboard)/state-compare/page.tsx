import { DashboardShell, PageHeader } from "@/features/dashboard";
import { StateCompareView } from "@/features/state-compare";

export default function StateComparePage() {
  return (
    <DashboardShell>
      <PageHeader
        eyebrow="State comparison"
        title="Which state saves more?"
        description="Compare tax impact, savings delta, directional cost difference, and relocation-sensitive projections."
      />
      <StateCompareView />
    </DashboardShell>
  );
}
