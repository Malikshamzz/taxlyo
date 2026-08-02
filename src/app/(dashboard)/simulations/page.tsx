import { Suspense } from "react";
import { DashboardShell, PageHeader } from "@/features/dashboard";
import { SimulationForm, SimulationSkeleton } from "@/features/simulations";

import { getProfile } from "@/features/settings";

export default async function SimulationsPage() {
  let profileData;
  try {
    profileData = await getProfile();
  } catch {
    profileData = null;
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Simulation"
        title="Explore planning scenarios without treating them as a tax bill"
        description="Compare stated assumptions for planning. Filing-ready liability, deduction savings, refund, and balance-due claims stay on the verified canonical profile path."
      />
      <Suspense fallback={<SimulationSkeleton />}>
        <SimulationForm initialProfile={profileData} />
      </Suspense>
    </DashboardShell>
  );
}
