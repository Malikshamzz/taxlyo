import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RiskBadge } from "@/components/status";
import { formatCurrency } from "../utils/format";
import type { SavingsInsight } from "../types";

export function SavingsInsights({ insights }: { insights: SavingsInsight[] }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">How can I reduce taxes?</h2>
        <p className="text-sm text-muted-foreground">The highest-impact opportunities from your current profile.</p>
      </div>
      {insights.length === 0 && (
        <Card className="rounded-lg">
          <CardContent className="py-5 text-sm text-muted-foreground">
            Opportunities are not determined until income, deductions, and related facts are reconciled into a
            supported calculation.
          </CardContent>
        </Card>
      )}
      <div className="grid gap-3 lg:grid-cols-3">
        {insights.map((insight) => (
          <Card key={insight.title} className="rounded-lg">
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="text-base">{insight.title}</CardTitle>
                <RiskBadge level={insight.riskLevel} />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-2xl font-semibold tracking-tight">
                  {formatCurrency(insight.estimatedSavings)}
                </p>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">
                  {insight.confidence} confidence
                </p>
              </div>
              <Button asChild variant="outline" className="w-full">
                <Link href={insight.action.href}>{insight.action.label}</Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
