import { DashboardShell, PageHeader } from "@/features/dashboard";
import { StateCompareView } from "@/features/state-compare";

import { getProfile } from "@/features/settings";

export default async function StateComparePage() {
  let profileData;
  try {
    profileData = await getProfile();
  } catch (e) {
    profileData = null;
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="State comparison"
        title="Which state saves more?"
        description="Compare tax impact, savings delta, directional cost difference, and relocation-sensitive projections."
      />
      <StateCompareView initialProfile={profileData} />
    </DashboardShell>
  );
}
