import localForage from "localforage";
import type { DashboardViewModel } from "@/features/dashboard/types";

const dashboardStore = localForage.createInstance({
  name: "taxlayer",
  storeName: "dashboard_state",
});

export async function saveDashboardState(data: DashboardViewModel) {
  await dashboardStore.setItem("latest", {
    savedAt: new Date().toISOString(),
    data,
  });
}

export async function getDashboardState() {
  return dashboardStore.getItem<{ savedAt: string; data: DashboardViewModel }>("latest");
}
