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
  const filingReady = output.calculationScope.filingReady;

  return (
    <div className="space-y-4">
      {!filingReady && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Planning-only calculation</p>
          <p className="mt-1 text-amber-900">
            {output.calculationScope.reasons[0]} Do not use a scenario amount to file, claim a deduction, choose an entity, or make an estimated payment.
          </p>
        </div>
      )}
      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>{filingReady ? "What do I owe?" : "Planning tax estimate — review required"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <p className="text-4xl font-semibold tracking-tight">{money(output.taxLiability.total)}</p>
            <p className="text-sm text-muted-foreground">
              {filingReady
                ? `${Math.round(output.taxLiability.effectiveRate * 100)}% effective tax rate`
                : `${Math.round(output.taxLiability.effectiveRate * 100)}% modeled rate — not a filing result`}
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
                <p className="text-xs text-muted-foreground">{filingReady ? "Lowest tax scenario" : "Lowest modeled planning scenario"}</p>
                <p className="text-sm font-medium">{matrix.bestTaxOutcome.name}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{filingReady ? "Best net income" : "Best modeled net-income scenario"}</p>
                <p className="text-sm font-medium">{matrix.bestNetIncomeOutcome.name}</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>{filingReady ? "Optimization opportunities" : "Planning inputs requiring review"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-2xl font-semibold">{filingReady ? money(output.estimatedSavings.total) : "Not determined"}</p>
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
