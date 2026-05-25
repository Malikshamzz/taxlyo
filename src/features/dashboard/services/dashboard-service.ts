import {
  demoTaxProfiles,
  runTaxCalculationPipeline,
  type TaxRecommendation,
} from "@/services/tax-engine";
import type { DashboardViewModel, SavingsInsight } from "../types";
import { formatCurrency, formatPercent } from "../utils/format";

export const STATE_NAME_TO_CODE: Record<string, string> = {
  "Alabama": "AL", "Alaska": "AK", "Arizona": "AZ", "Arkansas": "AR", "California": "CA",
  "Colorado": "CO", "Connecticut": "CT", "Delaware": "DE", "District of Columbia": "DC",
  "Florida": "FL", "Georgia": "GA", "Hawaii": "HI", "Idaho": "ID", "Illinois": "IL",
  "Indiana": "IN", "Iowa": "IA", "Kansas": "KS", "Kentucky": "KY", "Louisiana": "LA",
  "Maine": "ME", "Maryland": "MD", "Massachusetts": "MA", "Michigan": "MI",
  "Minnesota": "MN", "Mississippi": "MS", "Missouri": "MO", "Montana": "MT",
  "Nebraska": "NE", "Nevada": "NV", "New Hampshire": "NH", "New Jersey": "NJ",
  "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND",
  "Ohio": "OH", "Oklahoma": "OK", "Oregon": "OR", "Pennsylvania": "PA",
  "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", "Tennessee": "TN",
  "Texas": "TX", "Utah": "UT", "Vermont": "VT", "Virginia": "VA", "Washington": "WA",
  "West Virginia": "WV", "Wisconsin": "WI", "Wyoming": "WY"
};

export function getTaxProfileFromDbProfile(dbProfile: any): any {
  const stateCode = STATE_NAME_TO_CODE[dbProfile.state || ''] || 'CA';
  const entityType = dbProfile.business_type || 'sole_proprietorship';
  
  let amount = 85000;
  if (dbProfile.income_range === 'under_50k') amount = 35000;
  else if (dbProfile.income_range === '50k_100k') amount = 75000;
  else if (dbProfile.income_range === '100k_250k') amount = 175000;
  else if (dbProfile.income_range === '250k_500k') amount = 375000;
  else if (dbProfile.income_range === 'over_500k') amount = 750000;

  return {
    id: dbProfile.id,
    name: dbProfile.full_name || 'My Profile',
    taxYear: 2026,
    state: stateCode,
    entityType: entityType,
    filingStatus: 'single',
    incomeSources: [
      { type: '1099_nec', amount, description: 'Business Revenue Projections' }
    ],
    deductions: [
      { category: 'home_office', amount: Math.round(amount * 0.03), description: 'Dedicated workspace allocation' },
      { category: 'business', amount: Math.round(amount * 0.12), description: 'Operating tools and software' }
    ],
    quarterlyPayments: [
      Math.round(amount * 0.04), Math.round(amount * 0.04), Math.round(amount * 0.04), Math.round(amount * 0.04)
    ],
    goals: [
      { type: 'reduce_liability' }
    ],
    lastYearTaxLiability: Math.round(amount * 0.15),
    growthRate: 0.05,
  };
}

export function getDashboardViewModel(profileOrKey: string | any = "freelancer"): DashboardViewModel {
  const profile = typeof profileOrKey === "string"
    ? (demoTaxProfiles[profileOrKey] ?? demoTaxProfiles.freelancer)
    : profileOrKey;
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
