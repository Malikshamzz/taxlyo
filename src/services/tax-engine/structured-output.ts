import type { ComparisonServiceResult } from "./comparison-service";
import type { ProjectionServiceResult } from "./projection-service";
import type { CalculationConfidence } from "./traceability";
import type { ValidationAuditConfidenceSummary } from "@/engines/validation";
import type { EnterpriseTaxIntelligenceBundle } from "./intelligence-pipeline";

export type TaxRiskLevel = "low" | "medium" | "high";

export interface TaxLiabilitySummary {
  total: number;
  federal: number;
  state: number;
  selfEmployment: number;
  taxableIncome: number;
  effectiveRate: number;
  netAfterTaxIncome: number;
}

export interface EstimatedSavingsSummary {
  total: number;
  deductions: number;
  entityOptimization: number;
  stateComparison: number;
}

export type RecommendationCategory = "deduction" | "optimization" | "risk";
export type RecommendationPriority = "low" | "medium" | "high";

export interface TaxRecommendation {
  id: string;
  category: RecommendationCategory;
  priority: RecommendationPriority;
  title: string;
  rationale: string;
  estimatedImpact: number;
  confidence: CalculationConfidence;
  riskLevel: TaxRiskLevel;
  nextAction: string;
  source: string;
  /** Optional in-product location for resolving the underlying taxpayer fact. */
  actionHref?: string;
}

export interface AIReadyTaxOutput {
  taxLiability: TaxLiabilitySummary;
  estimatedSavings: EstimatedSavingsSummary;
  confidence: CalculationConfidence;
  riskLevel: TaxRiskLevel;
  recommendations: TaxRecommendation[];
  projections: ProjectionServiceResult;
  comparisonData: ComparisonServiceResult;
  validation?: ValidationAuditConfidenceSummary;
  intelligence?: EnterpriseTaxIntelligenceBundle;
}
