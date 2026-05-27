import localForage from "localforage";
import type { EnterpriseReportBundle } from "@/features/reports/types";

const reportStore = localForage.createInstance({
  name: "taxlayer",
  storeName: "reports",
});

export async function saveReportCache(reportId: string, report: EnterpriseReportBundle) {
  await reportStore.setItem(reportId, {
    savedAt: new Date().toISOString(),
    report,
  });
}

export async function getReportCache(reportId: string) {
  return reportStore.getItem<{ savedAt: string; report: EnterpriseReportBundle }>(reportId);
}
