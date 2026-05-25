import { Suspense } from "react";
import { DashboardShell, PageHeader } from "@/features/dashboard";
import { SimulationForm, SimulationSkeleton } from "@/features/simulations";

import { getProfile } from "@/features/settings";

export default async function SimulationsPage() {
  let profileData;
  try {
    profileData = await getProfile();
  } catch (e) {
    profileData = null;
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Simulation"
        title="Which choice changes my tax outcome?"
        description="Model income, filing status, entity type, deductions, state, projections, and recommendations in one focused flow."
      />
      <Suspense fallback={<SimulationSkeleton />}>
        <SimulationForm initialProfile={profileData} />
      </Suspense>
    </DashboardShell>
  );
}
