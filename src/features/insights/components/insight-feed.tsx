import type { TaxRecommendation } from "@/services/tax-engine";
import { InsightCard } from "./insight-card";

export function InsightFeed({ insights }: { insights: TaxRecommendation[] }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">What needs attention?</h2>
        <p className="text-sm text-muted-foreground">Savings, risk, state, deduction, and projection insights.</p>
      </div>
      {insights.length === 0 && (
        <p className="rounded-md border bg-background px-3 py-3 text-sm text-muted-foreground">
          No fact-based recommendations are available until the profile is reconciled into a supported calculation.
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {insights.map((insight) => (
          <InsightCard key={insight.id} insight={insight} />
        ))}
      </div>
    </section>
  );
}
