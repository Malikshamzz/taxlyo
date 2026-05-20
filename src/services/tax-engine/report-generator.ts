import type { AIReadyTaxOutput } from "./structured-output";
import type { TaxProfile } from "./profile";
import { runTaxCalculationPipeline } from "./pipeline";

export interface TaxEngineReport {
  summary: {
    taxYear: number;
    state: string;
    entityType: string;
    filingStatus: string;
    totalTaxLiability: number;
    effectiveRate: number;
    confidence: string;
    riskLevel: string;
  };
  recommendations: AIReadyTaxOutput["recommendations"];
  savingsOpportunities: AIReadyTaxOutput["estimatedSavings"];
  comparisonAnalysis: AIReadyTaxOutput["comparisonData"];
}

export function generateTaxEngineReport(
  profile: TaxProfile,
  output: AIReadyTaxOutput = runTaxCalculationPipeline(profile)
): TaxEngineReport {
  return {
    summary: {
      taxYear: profile.taxYear,
      state: profile.state,
      entityType: profile.entityType,
      filingStatus: profile.filingStatus,
      totalTaxLiability: output.taxLiability.total,
      effectiveRate: output.taxLiability.effectiveRate,
      confidence: output.confidence,
      riskLevel: output.riskLevel,
    },
    recommendations: output.recommendations,
    savingsOpportunities: output.estimatedSavings,
    comparisonAnalysis: output.comparisonData,
  };
}
