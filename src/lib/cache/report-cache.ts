import localForage from "localforage";
import type { TaxEngineReport } from "@/services/tax-engine";

const reportStore = localForage.createInstance({
  name: "taxlayer",
  storeName: "reports",
});

export async function saveReportCache(reportId: string, report: TaxEngineReport) {
  await reportStore.setItem(reportId, {
    savedAt: new Date().toISOString(),
    report,
  });
}

export async function getReportCache(reportId: string) {
  return reportStore.getItem<{ savedAt: string; report: TaxEngineReport }>(reportId);
}
