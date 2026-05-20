import type { TaxCalculationResult } from "@/features/tax-engine/types/tax-result";
import type { TaxProfile } from "../profile";
import type { TaxRecommendation } from "../structured-output";
import type { CalculationConfidence } from "../traceability";

export function getDeductionRecommendations(
  profile: TaxProfile,
  calculation: TaxCalculationResult,
  confidence: CalculationConfidence
): TaxRecommendation[] {
  const recommendations: TaxRecommendation[] = [];
  const categories = new Set(profile.deductions.map((deduction) => deduction.category));

  if (!categories.has("home_office") && calculation.grossIncome > 20000) {
    recommendations.push({
      id: "deduction-home-office",
      category: "deduction",
      priority: "medium",
      title: "Review home office eligibility",
      rationale: "Self-employed profiles often miss a home office deduction when they use a dedicated workspace.",
      estimatedImpact: Math.min(1500, calculation.grossIncome * 0.015),
      confidence,
      riskLevel: "medium",
      nextAction: "Confirm dedicated workspace size and business-use percentage.",
      source: "src/features/tax-engine/calculators/deductions/home-office.ts",
    });
  }

  if (!categories.has("equipment") && calculation.grossIncome > 50000) {
    recommendations.push({
      id: "deduction-equipment",
      category: "deduction",
      priority: "medium",
      title: "Review equipment and software write-offs",
      rationale: "Creators, freelancers, and agencies commonly have deductible equipment, devices, and software subscriptions.",
      estimatedImpact: Math.min(2500, calculation.grossIncome * 0.02),
      confidence,
      riskLevel: "low",
      nextAction: "Collect receipts for devices, subscriptions, and production tools.",
      source: "src/features/tax-engine/calculators/deductions/equipment.ts",
    });
  }

  if (calculation.totalDeductions < calculation.grossIncome * 0.1) {
    recommendations.push({
      id: "deduction-low-deduction-ratio",
      category: "deduction",
      priority: "high",
      title: "Audit deduction coverage",
      rationale: "Current deductions are below 10% of gross income, which can indicate missing business expenses.",
      estimatedImpact: Number((calculation.grossIncome * 0.03).toFixed(2)),
      confidence,
      riskLevel: "medium",
      nextAction: "Review bank transactions for business, travel, internet, meals, and education expenses.",
      source: "src/features/tax-engine/calculators/deductions/index.ts",
    });
  }

  return recommendations;
}
