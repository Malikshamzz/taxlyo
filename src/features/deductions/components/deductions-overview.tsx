import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RiskBadge } from "@/components/status";
import { runTaxCalculationPipeline, type TaxProfile } from "@/services/tax-engine";
import { DeductionGrid } from "./deduction-grid";

export function DeductionsOverview({ profile }: { profile: TaxProfile }) {
  const output = runTaxCalculationPipeline(profile);
  const numericPlanningResultAvailable = output.calculationScope.numericPlanningResultAvailable;

  if (!numericPlanningResultAvailable) {
    return (
      <Card className="rounded-lg">
        <CardHeader><CardTitle>Deduction result requires reconciliation</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            No deduction amount, eligibility count, or tax benefit is inferred from profile preferences or a sample
            freelancer scenario.
          </p>
          <ul className="space-y-2">
            {output.calculationScope.reasons.slice(0, 4).map((reason) => (
              <li key={reason} className="rounded-md border bg-background px-3 py-2">{reason}</li>
            ))}
          </ul>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="rounded-lg">
          <CardHeader><CardTitle>Eligible deductions</CardTitle></CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold">{output.recommendations.filter((item) => item.category === "deduction").length}</p>
            <p className="text-sm text-muted-foreground">High-signal items to review</p>
          </CardContent>
        </Card>
        <Card className="rounded-lg">
          <CardHeader><CardTitle>Potential savings</CardTitle></CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold">${Math.round(output.estimatedSavings.deductions).toLocaleString()}</p>
            <p className="text-sm text-muted-foreground">From deduction coverage</p>
          </CardContent>
        </Card>
        <Card className="rounded-lg">
          <CardHeader><CardTitle>Documentation risk</CardTitle></CardHeader>
          <CardContent>
            <RiskBadge level={output.riskLevel} />
            <p className="mt-3 text-sm text-muted-foreground">Attach receipts for higher confidence.</p>
          </CardContent>
        </Card>
      </div>
      <DeductionGrid />
      <Card className="rounded-lg">
        <CardHeader><CardTitle>Optimization tips</CardTitle></CardHeader>
        <CardContent className="grid gap-2 md:grid-cols-2">
          {output.recommendations.slice(0, 4).map((recommendation) => (
            <div key={recommendation.id} className="rounded-md border px-3 py-2">
              <p className="text-sm font-medium">{recommendation.title}</p>
              <p className="text-xs text-muted-foreground">{recommendation.rationale}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
