"use client";

import { FintechComparisonChart } from "@/components/charts";
import type { AIReadyTaxOutput } from "@/services/tax-engine";

export function SimulationComparisonChart({ output }: { output: AIReadyTaxOutput }) {
  return (
    <FintechComparisonChart
      height={220}
      xAxisKey="state"
      data={output.comparisonData.stateComparisons.map((item) => ({
        state: item.stateCode,
        current: item.totalStateTaxes,
        low: output.comparisonData.stateComparisons[0]?.totalStateTaxes ?? 0,
      }))}
      current={{ key: "current", name: "State Tax", color: "#0f766e" }}
      previous={{ key: "low", name: "Lowest" }}
      valueFormatter={(value) => `$${Math.round(value).toLocaleString()}`}
    />
  );
}
