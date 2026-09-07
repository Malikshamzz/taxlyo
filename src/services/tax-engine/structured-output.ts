import type { ComparisonServiceResult } from "./comparison-service";
import type { ProjectionServiceResult } from "./projection-service";
import type { CalculationConfidence } from "./traceability";
import type { ValidationAuditConfidenceSummary } from "@/engines/validation";
import type { EnterpriseTaxIntelligenceBundle } from "./intelligence-pipeline";

export type TaxRiskLevel = "low" | "medium" | "high";

/**
 * Describes whether the numeric planning model may be used for an operational
 * tax decision.  The legacy dashboard calculators are intentionally kept
 * separate from the Phase 0–5 accuracy packages; they must never silently
 * become a filing or estimated-payment calculation.
 */
export type TaxCalculationScopeStatus = "planning_only";

export interface TaxCalculationScope {
  status: TaxCalculationScopeStatus;
  filingReady: boolean;
  /**
   * Whether this particular legacy planning run has enough explicitly
   * supplied planning inputs to show its numbers at all.  `true` still does
   * not make the result filing-ready.
   */
  numericPlanningResultAvailable: boolean;
  reasons: readonly string[];
}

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
}

export interface AIReadyTaxOutput {
  /** Explicit release boundary for every number in this legacy planning output. */
  calculationScope: TaxCalculationScope;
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
