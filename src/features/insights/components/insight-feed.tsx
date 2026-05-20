import type { TaxRecommendation } from "@/services/tax-engine";
import { InsightCard } from "./insight-card";

export function InsightFeed({ insights }: { insights: TaxRecommendation[] }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">What needs attention?</h2>
        <p className="text-sm text-muted-foreground">Savings, risk, state, deduction, and projection insights.</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {insights.map((insight) => (
          <InsightCard key={insight.id} insight={insight} />
        ))}
      </div>
    </section>
  );
}
