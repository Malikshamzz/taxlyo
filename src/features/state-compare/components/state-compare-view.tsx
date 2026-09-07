"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FintechComparisonChart } from "@/components/charts";
import { runTaxCalculationPipeline, type TaxProfile } from "@/services/tax-engine";
import { trackProductEvent } from "@/lib/analytics/product-events";

export function StateCompareView({ initialProfile }: { initialProfile: TaxProfile }) {
  const profile = initialProfile;

  const output = React.useMemo(() => runTaxCalculationPipeline(profile), [profile]);
  const numericPlanningResultAvailable = output.calculationScope.numericPlanningResultAvailable;
  const [baseState, setBaseState] = React.useState(profile.state);
  const [targetState, setTargetState] = React.useState(profile.state === "TX" ? "CA" : "TX");
  const base = output.comparisonData.stateComparisons.find((item) => item.stateCode === baseState);
  const target = output.comparisonData.stateComparisons.find((item) => item.stateCode === targetState);
  const savingsDelta = Math.max(0, (base?.totalStateTaxes ?? 0) - (target?.totalStateTaxes ?? 0));
  const costDifference = targetState === "TX" || targetState === "FL" ? -3200 : 4200;

  React.useEffect(() => {
    if (numericPlanningResultAvailable) {
      trackProductEvent("state_compared", { baseState, targetState, savingsDelta });
    }
  }, [baseState, numericPlanningResultAvailable, savingsDelta, targetState]);

  if (!numericPlanningResultAvailable) {
    return (
      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>State comparison requires reconciled tax facts</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            A state tax amount or relocation savings delta is not determined from onboarding metadata, a profile
            label, or an unreconciled income record.
          </p>
          <ul className="space-y-2">
            {output.calculationScope.reasons.slice(0, 4).map((reason) => (
              <li key={reason} className="rounded-md border bg-background px-3 py-2">
                {reason}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card className="rounded-lg">
        <CardHeader><CardTitle>Which state saves more?</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <select value={baseState} onChange={(event) => setBaseState(event.target.value)} className="h-10 rounded-lg border bg-background px-3 text-sm">
            {["CA", "NY", "TX", "FL", "WA"].map((state) => <option key={state} value={state}>{state}</option>)}
          </select>
          <select value={targetState} onChange={(event) => setTargetState(event.target.value)} className="h-10 rounded-lg border bg-background px-3 text-sm">
            {["CA", "NY", "TX", "FL", "WA"].map((state) => <option key={state} value={state}>{state}</option>)}
          </select>
          <Button type="button" variant="outline">Save scenario</Button>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-3">
        <StateMetric label="Base tax" value={`$${Math.round(base?.totalStateTaxes ?? 0).toLocaleString()}`} />
        <StateMetric label="Target tax" value={`$${Math.round(target?.totalStateTaxes ?? 0).toLocaleString()}`} />
        <StateMetric label="Savings delta" value={`$${Math.round(savingsDelta).toLocaleString()}`} />
      </div>

      <Card className="rounded-lg">
        <CardHeader><CardTitle>Tax versus cost difference</CardTitle></CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-[1fr_260px]">
          <FintechComparisonChart
            height={260}
            xAxisKey="state"
            data={output.comparisonData.stateComparisons.map((item) => ({
              state: item.stateCode,
              tax: item.totalStateTaxes,
              cost: item.stateCode === "TX" || item.stateCode === "FL" ? 2500 : 6500,
            }))}
            current={{ key: "tax", name: "State Tax", color: "#0f766e" }}
            previous={{ key: "cost", name: "Cost Difference" }}
            valueFormatter={(value) => `$${Math.round(value).toLocaleString()}`}
          />
          <div className="rounded-lg border p-4">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Modeled cost difference</p>
            <p className="mt-2 text-3xl font-semibold">
              {costDifference < 0 ? "-" : ""}${Math.abs(costDifference).toLocaleString()}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Cost of living is directional and separate from tax liability.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function StateMetric({ label, value }: { label: string; value: string }) {
  return (
    <Card className="rounded-lg">
      <CardContent className="pt-2">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="mt-2 text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}
