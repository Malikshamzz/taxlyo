import type { BusinessTaxProfile, DeductionOptimizationRecommendation } from "../types";

function money(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

function approximateMarginalRate(profit: number): number {
  if (profit <= 50000) return 0.12;
  if (profit <= 105700) return 0.22;
  if (profit <= 201775) return 0.24;
  return 0.32;
}

export function generateBusinessDeductionRecommendations(
  profile: BusinessTaxProfile,
): DeductionOptimizationRecommendation[] {
  const recommendations: DeductionOptimizationRecommendation[] = [];
  const categories = new Set(profile.expenses.expenses.map((expense) => expense.category));
  const marginalRate = approximateMarginalRate(profile.netBusinessProfit);
  const unknownExpenses = profile.expenses.expenses
    .filter((expense) => expense.category === "unknown")
    .reduce((sum, expense) => sum + expense.amount, 0);

  if (unknownExpenses > 0) {
    recommendations.push({
      id: "categorize-unknown-expenses",
      label: "Categorize uncoded expenses",
      estimatedTaxImpact: money(unknownExpenses * marginalRate),
      confidence: "medium",
      requiredInputs: ["expense category", "receipt", "business purpose"],
      explanation: "Unknown expenses are excluded until categorized. Reclassifying ordinary and necessary business costs may increase deductible expenses.",
    });
  }

  if (
    ["freelancer", "creator", "influencer", "remote_services", "agency", "saas"].includes(profile.businessModel) &&
    !categories.has("home_office")
  ) {
    recommendations.push({
      id: "evaluate-home-office",
      label: "Evaluate home office deduction",
      estimatedTaxImpact: money(Math.min(1500, profile.netBusinessProfit) * marginalRate),
      confidence: "medium",
      requiredInputs: ["exclusive business square footage", "total home square footage", "home expenses"],
      explanation: "The simplified home office method can deduct up to 300 square feet at the IRS rate when exclusive and regular business use requirements are met.",
    });
  }

  if (!categories.has("vehicle") && ["creator", "influencer", "ecommerce", "shopify", "agency"].includes(profile.businessModel)) {
    recommendations.push({
      id: "evaluate-business-mileage",
      label: "Evaluate business mileage",
      estimatedTaxImpact: 0,
      confidence: "low",
      requiredInputs: ["business miles", "total miles", "mileage log"],
      explanation: "Business driving can be deducted using the 2026 standard mileage rate when mileage logs and business purpose are documented.",
    });
  }

  if (profile.netBusinessProfit >= 60000) {
    const potentialContribution = Math.min(24500, profile.netBusinessProfit * 0.2);
    recommendations.push({
      id: "retirement-contribution-planning",
      label: "Model Solo 401(k), SEP IRA, or IRA contributions",
      estimatedTaxImpact: money(potentialContribution * marginalRate),
      confidence: "high",
      requiredInputs: ["eligible plan type", "employee deferrals", "employer contribution limits"],
      explanation: "Deductible retirement contributions can lower adjusted gross income while moving cash into retirement savings.",
    });
  }

  return recommendations;
}
