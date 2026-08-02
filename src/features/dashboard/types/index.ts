import type {
  CalculationConfidence,
  TaxCalculationAvailability,
  TaxLiabilitySummary,
  TaxRecommendation,
  TaxRiskLevel,
} from "@/services/tax-engine";

export interface DashboardSummaryMetric {
  title: string;
  value: string;
  subValue: string;
  confidence: "high" | "moderate" | "limited";
}

export interface SavingsInsight {
  title: string;
  /** Null means we have an eligibility action but no taxpayer-specific dollar claim. */
  estimatedSavings: number | null;
  confidence: CalculationConfidence;
  riskLevel: TaxRiskLevel;
  action: {
    label: string;
    href: string;
  };
}

export interface DashboardStateSnapshot {
  state: string | null;
  taxLiability: number | null;
  reviewMessage: string;
}

export interface DashboardCalculationOutput {
  availability: TaxCalculationAvailability;
  /** A projected liability, never represented as a balance due or refund. */
  taxLiability: TaxLiabilitySummary | null;
  confidence: CalculationConfidence;
  riskLevel: TaxRiskLevel;
}

export interface DashboardViewModel {
  output: DashboardCalculationOutput;
  summary: DashboardSummaryMetric[];
  savingsInsights: SavingsInsight[];
  topRecommendations: TaxRecommendation[];
  readinessScore: number;
  missingItems: string[];
  stateSnapshot: DashboardStateSnapshot;
}
