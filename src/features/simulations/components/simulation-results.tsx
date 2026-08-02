"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfidenceIndicator, RiskBadge } from "@/components/status";
import type { AIReadyTaxOutput } from "@/services/tax-engine";
import type { ScenarioMatrixResult } from "../types";

function money(value: number) {
  return `$${Math.round(value).toLocaleString()}`;
}

export function SimulationResults({
  output,
  matrix,
}: {
  output: AIReadyTaxOutput;
  matrix?: ScenarioMatrixResult;
}) {
  return (
    <div className="space-y-4">
      <Card className="rounded-lg border-amber-500/30 bg-amber-500/5">
        <CardContent className="pt-6 text-sm text-muted-foreground">
          {matrix?.verification.message ?? 'This planning model is not a filing-ready tax liability, refund, balance due, or deduction-savings calculation. Review your canonical tax profile before relying on any dollar result.'}
        </CardContent>
      </Card>
      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>Planning-model tax comparison</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <p className="text-4xl font-semibold tracking-tight">{money(output.taxLiability.total)}</p>
            <p className="text-sm text-muted-foreground">
              {Math.round(output.taxLiability.effectiveRate * 100)}% modeled effective tax rate — not a tax bill
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <RiskBadge level={output.riskLevel} />
            <ConfidenceIndicator
              level={output.confidence === "high" ? "high" : output.confidence === "medium" ? "moderate" : "limited"}
            />
          </div>
          {matrix && (
            <div className="grid gap-3 rounded-md border bg-secondary/40 p-3 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground">Lowest tax scenario</p>
                <p className="text-sm font-medium">{matrix.bestTaxOutcome.name}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Best net income</p>
                <p className="text-sm font-medium">{matrix.bestNetIncomeOutcome.name}</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>Eligibility review</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">No taxpayer-specific savings amount is claimed from this planning form.</p>
          {output.recommendations.slice(0, 3).map((recommendation) => (
            <div key={recommendation.id} className="rounded-md border px-3 py-2">
              <p className="text-sm font-medium">{recommendation.title}</p>
              <p className="text-xs text-muted-foreground">{recommendation.nextAction}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
