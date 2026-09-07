import type { AIReadyTaxOutput, TaxRecommendation } from "@/services/tax-engine";

export interface DashboardSummaryMetric {
  title: string;
  value: string;
  subValue: string;
  confidence: "high" | "moderate" | "limited";
}

export interface SavingsInsight {
  title: string;
  estimatedSavings: number;
  confidence: AIReadyTaxOutput["confidence"];
  riskLevel: AIReadyTaxOutput["riskLevel"];
  action: {
    label: string;
    href: string;
  };
}

export interface DashboardStateSnapshot {
  state: string;
  taxLiability: number | null;
  lowestTaxState: string | null;
  potentialStateSavings: number | null;
}

export interface DashboardViewModel {
  output: AIReadyTaxOutput;
  summary: DashboardSummaryMetric[];
  savingsInsights: SavingsInsight[];
  topRecommendations: TaxRecommendation[];
  readinessScore: number;
  missingItems: string[];
  stateSnapshot: DashboardStateSnapshot;
}
