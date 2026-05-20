import type { ScenarioComparisonItem } from "@/features/tax-engine/calculators/comparisons/scenario-comparison";
import type { TaxCalculationResult } from "@/features/tax-engine/types/tax-result";
import type { TaxProfile } from "../profile";
import type { TaxRecommendation } from "../structured-output";
import type { CalculationConfidence } from "../traceability";

export function getOptimizationRecommendations(
  profile: TaxProfile,
  calculation: TaxCalculationResult,
  scenarioComparisons: ScenarioComparisonItem[],
  confidence: CalculationConfidence
): TaxRecommendation[] {
  const recommendations: TaxRecommendation[] = [];
  const bestScenario = scenarioComparisons
    .filter((scenario) => scenario.savingsVsSoleProp > 0)
    .sort((a, b) => b.savingsVsSoleProp - a.savingsVsSoleProp)[0];

  if (
    bestScenario &&
    bestScenario.entityType !== profile.entityType &&
    bestScenario.savingsVsSoleProp > 1500
  ) {
    recommendations.push({
      id: "optimization-entity-structure",
      category: "optimization",
      priority: "high",
      title: "Compare entity structure",
      rationale: `${bestScenario.displayName} shows modeled savings versus the sole proprietor baseline.`,
      estimatedImpact: bestScenario.savingsVsSoleProp,
      confidence,
      riskLevel: "medium",
      nextAction: "Review salary, bookkeeping, payroll, and filing complexity before changing entity treatment.",
      source: "src/features/tax-engine/calculators/comparisons/scenario-comparison.ts",
    });
  }

  if (calculation.grossIncome > 100000) {
    recommendations.push({
      id: "optimization-retirement-plan",
      category: "optimization",
      priority: "medium",
      title: "Model retirement contribution strategy",
      rationale: "Higher-income self-employed profiles may reduce taxable income through retirement contributions.",
      estimatedImpact: Number((calculation.grossIncome * 0.04).toFixed(2)),
      confidence,
      riskLevel: "low",
      nextAction: "Compare SEP IRA and Solo 401(k) contribution scenarios.",
      source: "src/services/tax-engine/recommendations/optimization-recommendations.ts",
    });
  }

  return recommendations;
}
