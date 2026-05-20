import {
  demoTaxProfiles,
  runTaxCalculationPipeline,
  type TaxRecommendation,
} from "@/services/tax-engine";
import type { DashboardViewModel, SavingsInsight } from "../types";
import { formatCurrency, formatPercent } from "../utils/format";

export function getDashboardViewModel(profileKey = "freelancer"): DashboardViewModel {
  const profile = demoTaxProfiles[profileKey] ?? demoTaxProfiles.freelancer;
  const output = runTaxCalculationPipeline(profile);
  const readinessScore = getReadinessScore(output.recommendations);
  const stateComparisons = output.comparisonData.stateComparisons;
  const lowestState = stateComparisons[0];
  const currentState = stateComparisons.find((state) => state.stateCode === profile.state) ?? lowestState;
  const potentialStateSavings = Math.max(0, currentState.totalStateTaxes - lowestState.totalStateTaxes);

  return {
    output,
    summary: [
      {
        title: "Estimated Taxes",
        value: formatCurrency(output.taxLiability.total),
        subValue: `${formatCurrency(output.taxLiability.federal)} federal liability`,
        confidence: confidenceToIndicator(output.confidence),
      },
      {
        title: "Potential Savings",
        value: formatCurrency(output.estimatedSavings.total),
        subValue: "Modeled across deductions, entity, and state options",
        confidence: confidenceToIndicator(output.confidence),
      },
      {
        title: "Readiness Score",
        value: `${readinessScore}%`,
        subValue: getReadinessLabel(readinessScore),
        confidence: readinessScore > 80 ? "high" : readinessScore > 55 ? "moderate" : "limited",
      },
      {
        title: "Effective Tax Rate",
        value: formatPercent(output.taxLiability.effectiveRate),
        subValue: `${formatCurrency(output.taxLiability.netAfterTaxIncome)} after tax`,
        confidence: confidenceToIndicator(output.confidence),
      },
    ],
    savingsInsights: output.recommendations.slice(0, 3).map(toSavingsInsight),
    topRecommendations: output.recommendations.slice(0, 5),
    readinessScore,
    missingItems: getMissingItems(output.recommendations),
    stateSnapshot: {
      state: profile.state,
      taxLiability: currentState.totalStateTaxes,
      lowestTaxState: lowestState.stateCode,
      potentialStateSavings,
    },
  };
}

function toSavingsInsight(recommendation: TaxRecommendation): SavingsInsight {
  return {
    title: recommendation.title,
    estimatedSavings: recommendation.estimatedImpact,
    confidence: recommendation.confidence,
    riskLevel: recommendation.riskLevel,
    action: {
      label: recommendation.category === "deduction" ? "Explore deductions" : "Run comparison",
      href: recommendation.category === "deduction" ? "/deductions" : "/simulations",
    },
  };
}

function getReadinessScore(recommendations: TaxRecommendation[]): number {
  const highPriorityCount = recommendations.filter((item) => item.priority === "high").length;
  const mediumPriorityCount = recommendations.filter((item) => item.priority === "medium").length;
  return Math.max(38, 92 - highPriorityCount * 18 - mediumPriorityCount * 8);
}

function getReadinessLabel(score: number): string {
  if (score > 80) return "Ready for report generation";
  if (score > 55) return "A few decisions need attention";
  return "Start with deductions and simulations";
}

function getMissingItems(recommendations: TaxRecommendation[]): string[] {
  const items = recommendations
    .filter((recommendation) => recommendation.priority !== "low")
    .map((recommendation) => recommendation.nextAction);

  return items.length > 0 ? items.slice(0, 4) : ["No major missing items detected."];
}

function confidenceToIndicator(confidence: DashboardViewModel["output"]["confidence"]) {
  if (confidence === "high") return "high";
  if (confidence === "medium") return "moderate";
  return "limited";
}
