"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { saveReportCache } from "@/lib/cache/report-cache";
import { trackProductEvent } from "@/lib/analytics/product-events";
import type { TaxEngineReport } from "@/services/tax-engine";

export function ReportViewer({ report }: { report: TaxEngineReport }) {
  React.useEffect(() => {
    void saveReportCache("latest-tax-engine-report", report);
    trackProductEvent("report_generated", {
      type: "readiness",
      liability: report.summary.totalTaxLiability,
    });
  }, [report]);

  return (
    <article className="space-y-4 print:bg-white print:text-black">
      <Card className="rounded-lg">
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <CardTitle>Tax Summary</CardTitle>
            <Button type="button" variant="outline" onClick={() => window.print()}>
              Print
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ReportStat label="Tax year" value={String(report.summary.taxYear)} />
          <ReportStat label="State" value={report.summary.state} />
          <ReportStat label="Liability" value={`$${Math.round(report.summary.totalTaxLiability).toLocaleString()}`} />
          <ReportStat label="Risk" value={report.summary.riskLevel} />
        </CardContent>
      </Card>

      <Card className="rounded-lg">
        <CardHeader><CardTitle>Savings Opportunities</CardTitle></CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          <ReportStat label="Total" value={`$${Math.round(report.savingsOpportunities.total).toLocaleString()}`} />
          <ReportStat label="Deductions" value={`$${Math.round(report.savingsOpportunities.deductions).toLocaleString()}`} />
          <ReportStat label="State delta" value={`$${Math.round(report.savingsOpportunities.stateComparison).toLocaleString()}`} />
        </CardContent>
      </Card>

      <Card className="rounded-lg">
        <CardHeader><CardTitle>Recommendations</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {report.recommendations.map((recommendation) => (
            <section key={recommendation.id} className="rounded-md border px-3 py-2">
              <h3 className="text-sm font-medium">{recommendation.title}</h3>
              <p className="text-xs text-muted-foreground">{recommendation.nextAction}</p>
            </section>
          ))}
        </CardContent>
      </Card>
    </article>
  );
}

function ReportStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border px-3 py-2">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold capitalize">{value}</p>
    </div>
  );
}
