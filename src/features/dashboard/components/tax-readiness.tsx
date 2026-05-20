import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReadinessMeter, RiskBadge } from "@/components/status";
import type { DashboardViewModel } from "../types";

export function TaxReadiness({ data }: { data: DashboardViewModel }) {
  return (
    <Card className="rounded-lg">
      <CardHeader>
        <CardTitle>Am I ready?</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <ReadinessMeter value={data.readinessScore} label="Profile completeness" />
        <div className="space-y-3">
          <RiskBadge level={data.output.riskLevel} />
          <ul className="space-y-2 text-sm text-muted-foreground">
            {data.missingItems.map((item) => (
              <li key={item} className="rounded-md border bg-background px-3 py-2">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
