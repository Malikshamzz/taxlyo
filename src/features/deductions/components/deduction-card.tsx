"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfidenceIndicator, RiskBadge } from "@/components/status";
import { trackProductEvent } from "@/lib/analytics/product-events";

interface DeductionCardProps {
  name: string;
  estimatedSavings: number;
  eligibilityConfidence: "high" | "moderate" | "limited";
  documentationRisk: "low" | "medium" | "high";
}

export function DeductionCard({
  name,
  estimatedSavings,
  eligibilityConfidence,
  documentationRisk,
}: DeductionCardProps) {
  return (
    <button
      type="button"
      onClick={() => trackProductEvent("deduction_clicked", { deduction: name })}
      className="text-left"
    >
      <Card className="h-full rounded-lg transition-colors hover:bg-muted/40">
        <CardHeader>
          <CardTitle>{name}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-2xl font-semibold">${Math.round(estimatedSavings).toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">Estimated savings</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ConfidenceIndicator level={eligibilityConfidence} />
            <RiskBadge level={documentationRisk} />
          </div>
        </CardContent>
      </Card>
    </button>
  );
}
