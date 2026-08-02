import { DeductionCard } from "./deduction-card";
import type { DeductionDiscoveryResult } from "@/engines/deductions";

function confidence(value: DeductionDiscoveryResult['confidenceBand']): 'high' | 'moderate' | 'limited' {
  return value === 'high' ? 'high' : value === 'medium' ? 'moderate' : 'limited';
}

export function DeductionGrid({ deductions }: { deductions: DeductionDiscoveryResult[] }) {
  if (deductions.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        No deduction rule matches were found from the facts entered so far. Add or update your tax profile to run another evidence-aware review.
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {deductions.map((deduction) => (
        <DeductionCard
          key={deduction.deductionId}
          name={deduction.deductionName}
          eligibilityStatus={deduction.eligibilityStatus}
          eligibilityConfidence={confidence(deduction.confidenceBand)}
          documentationRisk={deduction.riskLevel}
          missingInformation={deduction.missingInformation[0] ?? null}
        />
      ))}
    </div>
  );
}
