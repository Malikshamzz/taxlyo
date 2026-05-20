"use client";

import { FintechLineChart } from "@/components/charts";
import type { AIReadyTaxOutput } from "@/services/tax-engine";

export function ProjectionChart({ output }: { output: AIReadyTaxOutput }) {
  return (
    <FintechLineChart
      height={220}
      xAxisKey="year"
      data={output.projections.annualForecast.map((item) => ({
        year: String(item.year),
        tax: item.projectedTotalTax,
        income: item.projectedGrossIncome,
      }))}
      lines={[
        { key: "tax", name: "Projected Tax", color: "#0f766e" },
        { key: "income", name: "Income", color: "#64748b" },
      ]}
      valueFormatter={(value) => `$${Math.round(value).toLocaleString()}`}
    />
  );
}
