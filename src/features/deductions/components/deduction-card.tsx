"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfidenceIndicator, RiskBadge } from "@/components/status";
import { trackProductEvent } from "@/lib/analytics/product-events";
import type { DeductionDiscoveryResult } from "@/engines/deductions";

interface DeductionCardProps {
  name: string;
  eligibilityStatus: DeductionDiscoveryResult["eligibilityStatus"];
  eligibilityConfidence: "high" | "moderate" | "limited";
  documentationRisk: "low" | "medium" | "high";
  missingInformation: string | null;
}

export function DeductionCard({
  name,
  eligibilityStatus,
  eligibilityConfidence,
  documentationRisk,
  missingInformation,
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
            <p className="text-sm font-medium capitalize">{eligibilityStatus.replaceAll('_', ' ')}</p>
            <p className="text-xs text-muted-foreground">Eligibility and evidence review</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ConfidenceIndicator level={eligibilityConfidence} />
            <RiskBadge level={documentationRisk} />
          </div>
          {missingInformation && (
            <p className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              {missingInformation}
            </p>
          )}
        </CardContent>
      </Card>
    </button>
  );
}
