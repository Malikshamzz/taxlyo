"use client";

import * as React from "react";
import { Download, Printer, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { saveReportCache } from "@/lib/cache/report-cache";
import { trackProductEvent } from "@/lib/analytics/product-events";
import type { EnterpriseReportBundle } from "../types";

export function ReportViewer({ report }: { report: EnterpriseReportBundle }) {
  const [shareStatus, setShareStatus] = React.useState<"idle" | "copied" | "failed">("idle");
  const summary = report.baseReport.summary;

  React.useEffect(() => {
    void saveReportCache(report.exportManifest.cacheKey, report);
    trackProductEvent("report_generated", {
      type: report.reportType,
      ...(summary.totalTaxLiability === null ? {} : { liability: summary.totalTaxLiability }),
    });
  }, [report, summary.totalTaxLiability]);

  const copyShareLink = async () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("report", report.id);
      await navigator.clipboard.writeText(url.toString());
      setShareStatus("copied");
      trackProductEvent("report_shared", { type: report.reportType });
    } catch {
      setShareStatus("failed");
    }
  };

  return (
    <article className="space-y-4 print:bg-white print:text-black">
      <Card className="rounded-lg">
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <div>
              <CardTitle>Tax Summary</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Generated {new Date(report.generatedAt).toLocaleString()}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
              <Button type="button" variant="outline" onClick={() => window.print()} aria-label="Print report">
                <Printer className="size-4" />
                Print
              </Button>
              <Button asChild variant="outline" aria-label="Download report PDF">
                <a href={`/api/reports/export?format=pdf&report_type=${report.reportType}&taxYear=${report.compliance.taxYear}`}>
                  <Download className="size-4" />
                  PDF
                </a>
              </Button>
              <Button asChild variant="outline" aria-label="Download report JSON">
                <a href={`/api/reports/export?format=json&report_type=${report.reportType}&taxYear=${report.compliance.taxYear}`}>
                  <Download className="size-4" />
                  JSON
                </a>
              </Button>
              <Button type="button" variant="outline" onClick={copyShareLink} aria-label="Copy report link">
                <Share2 className="size-4" />
                {shareStatus === "copied" ? "Copied" : "Share"}
              </Button>
            </div>
          </div>
          {shareStatus === "failed" && (
            <p className="text-xs text-destructive print:hidden">Unable to copy the share link in this browser.</p>
          )}
          {!summary.filingReady && (
            <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {summary.disclosure}
            </p>
          )}
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ReportStat label="Tax year" value={String(summary.taxYear)} />
          <ReportStat label="State" value={summary.state} />
          <ReportStat
            label={summary.filingReady ? "Liability" : summary.numericPlanningResultAvailable ? "Planning estimate" : "Tax result"}
            value={summary.totalTaxLiability === null ? "Not determined" : `$${Math.round(summary.totalTaxLiability).toLocaleString()}`}
          />
          <ReportStat label={summary.filingReady ? "Risk" : "Calculation scope"} value={summary.filingReady ? summary.riskLevel : summary.calculationScope.replaceAll("_", " ")} />
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          {report.sections.map((section) => (
            <Card key={section.id} className="rounded-lg">
              <CardHeader>
                <CardTitle>{section.title}</CardTitle>
                <p className="text-sm text-muted-foreground">{section.summary}</p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 md:grid-cols-3">
                  {section.metrics.map((metric) => (
                    <ReportStat key={`${section.id}-${metric.label}`} label={metric.label} value={metric.value} />
                  ))}
                </div>
                <div className="space-y-2">
                  {section.items.map((item) => (
                    <p key={item} className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
                      {item}
                    </p>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <aside className="space-y-4">
          <Card className="rounded-lg">
            <CardHeader><CardTitle>AI Insights</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {report.aiInsights.map((insight) => (
                <section key={insight.id} className="rounded-md border px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium">{insight.title}</h3>
                    <span className="rounded-full border px-2 py-0.5 text-[10px] uppercase text-muted-foreground">
                      {insight.severity}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{insight.explanation}</p>
                  <p className="mt-2 text-xs font-medium">{insight.nextAction}</p>
                </section>
              ))}
            </CardContent>
          </Card>

          <Card className="rounded-lg">
            <CardHeader><CardTitle>Methodology</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {report.compliance.methodology.map((item) => (
                <p key={item} className="text-xs text-muted-foreground">{item}</p>
              ))}
            </CardContent>
          </Card>
        </aside>
      </div>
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
