import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RiskBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { runCanonicalTaxCalculation } from "@/services/tax-engine";
import { getTaxIntelligenceProfile } from "@/features/settings";
import { DeductionGrid } from "./deduction-grid";

export async function DeductionsOverview() {
  const calculation = runCanonicalTaxCalculation(await getTaxIntelligenceProfile(2026));
  const deductions = calculation.deductions.results
    .filter((deduction) => deduction.eligibilityStatus !== "not_eligible")
    .slice(0, 12);
  const blockingIssues = calculation.readiness.issues.filter((issue) => issue.severity === "blocking");
  const risk = calculation.deductions.totals.highRiskCount > 0
    ? "high"
    : calculation.deductions.totals.needsInfoCount > 0
      ? "medium"
      : "low";

  return (
    <div className="space-y-5">
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="rounded-lg">
          <CardHeader><CardTitle>Eligible deductions</CardTitle></CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold">{deductions.length}</p>
            <p className="text-sm text-muted-foreground">Rule matches to verify with your records</p>
          </CardContent>
        </Card>
        <Card className="rounded-lg">
          <CardHeader><CardTitle>Calculation boundary</CardTitle></CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold">{calculation.readiness.canShowTaxLiability ? "Review" : "Blocked"}</p>
            <p className="text-sm text-muted-foreground">No savings claim is shown until eligibility, limits, and evidence are complete.</p>
          </CardContent>
        </Card>
        <Card className="rounded-lg">
          <CardHeader><CardTitle>Documentation risk</CardTitle></CardHeader>
          <CardContent>
            <RiskBadge level={risk} />
            <p className="mt-3 text-sm text-muted-foreground">{blockingIssues.length} calculation blocker{blockingIssues.length === 1 ? '' : 's'} and {calculation.deductions.totals.needsInfoCount} deduction evidence item{calculation.deductions.totals.needsInfoCount === 1 ? '' : 's'} need review.</p>
          </CardContent>
        </Card>
      </div>
      <DeductionGrid deductions={deductions} />
      <Card className="rounded-lg">
        <CardHeader><CardTitle>Next steps</CardTitle></CardHeader>
        <CardContent className="grid gap-2 md:grid-cols-2">
          {calculation.readiness.issues.slice(0, 4).map((issue) => (
            <div key={issue.code} className="rounded-md border px-3 py-2">
              <p className="text-sm font-medium">{issue.message}</p>
              <p className="text-xs text-muted-foreground">{issue.nextAction}</p>
            </div>
          ))}
          <Button asChild variant="outline" className="md:col-span-2">
            <Link href="/onboarding?edit=1&step=deductions">Update deduction facts</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
