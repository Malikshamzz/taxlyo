"use client";

import { TaxTrendChart } from "@/components/charts";
import type { AIReadyTaxOutput } from "@/services/tax-engine";

export function TaxBreakdownChart({ output }: { output: AIReadyTaxOutput }) {
  return (
    <TaxTrendChart
      height={220}
      xAxisKey="name"
      data={[
        { name: "Federal", value: output.taxLiability.federal },
        { name: "State", value: output.taxLiability.state },
        { name: "SE Tax", value: output.taxLiability.selfEmployment },
      ]}
      bars={[{ key: "value", name: "Tax" }]}
      valueFormatter={(value) => `$${Math.round(value).toLocaleString()}`}
    />
  );
}
