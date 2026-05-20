import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RiskBadge } from "@/components/status";
import type { TaxRecommendation } from "@/services/tax-engine";

export function InsightCard({ insight }: { insight: TaxRecommendation }) {
  return (
    <Card className="rounded-lg">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <CardTitle>{insight.title}</CardTitle>
          <RiskBadge level={insight.riskLevel} />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{insight.rationale}</p>
        <p className="text-sm font-medium">{insight.nextAction}</p>
      </CardContent>
    </Card>
  );
}
