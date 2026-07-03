import { ComparisonService } from "./comparison-service";
import { ProjectionService } from "./projection-service";
import { TaxEngineOrchestrator } from "./orchestrator";
import { getDeductionRecommendations } from "./recommendations/deduction-recommendations";
import { getOptimizationRecommendations } from "./recommendations/optimization-recommendations";
import { analyzeTaxRisk } from "./recommendations/risk-analysis";
import { applyEnterpriseValidation, runEnterpriseTaxIntelligence } from "./intelligence-pipeline";
import type { AIReadyTaxOutput, EstimatedSavingsSummary } from "./structured-output";
import type { TaxProfile } from "./profile";
import { validateTaxProfile } from "./validation";

export interface TaxCalculationPipelineOptions {
  includeEnterpriseValidation?: boolean;
}

export function runTaxCalculationPipeline(
  profile: TaxProfile,
  options: TaxCalculationPipelineOptions = {},
): AIReadyTaxOutput {
  const validatedProfile = validateTaxProfile(profile);
  const calculation = TaxEngineOrchestrator.calculate(validatedProfile);
  const projections = ProjectionService.project(validatedProfile);
  const comparisons = ComparisonService.compare(validatedProfile);
  const risk = analyzeTaxRisk(validatedProfile, calculation.result, calculation.trace.confidence);
  const recommendations = [
    ...getDeductionRecommendations(validatedProfile, calculation.result, calculation.trace.confidence),
    ...getOptimizationRecommendations(
      validatedProfile,
      calculation.result,
      comparisons.result.scenarioComparisons,
      calculation.trace.confidence
    ),
  ];
  const estimatedSavings = getEstimatedSavings(calculation.result.totalDeductions, comparisons.result);

  const output: AIReadyTaxOutput = {
    taxLiability: {
      total: calculation.result.totalTaxLiability,
      federal: calculation.result.federalTax.grossTax,
      state: calculation.result.stateTax.grossTax,
      selfEmployment: calculation.result.selfEmploymentTax.totalSelfEmploymentTax,
      taxableIncome: calculation.result.taxableIncome,
      effectiveRate: calculation.result.effectiveTaxRate,
      netAfterTaxIncome: calculation.result.netAfterTaxIncome,
    },
    estimatedSavings,
    confidence: risk.confidence,
    riskLevel: risk.riskLevel,
    recommendations,
    projections: projections.result,
    comparisonData: comparisons.result,
  };

  if (options.includeEnterpriseValidation === false) {
    return output;
  }

  return applyEnterpriseValidation(output, runEnterpriseTaxIntelligence(validatedProfile));
}

function getEstimatedSavings(
  deductions: number,
  comparisons: ReturnType<typeof ComparisonService.compare>["result"]
): EstimatedSavingsSummary {
  const bestEntitySavings = Math.max(
    0,
    ...comparisons.scenarioComparisons.map((scenario) => scenario.savingsVsSoleProp)
  );
  const highestStateTax = Math.max(
    0,
    ...comparisons.stateComparisons.map((state) => state.totalStateTaxes)
  );
  const lowestStateTax = Math.min(
    ...comparisons.stateComparisons.map((state) => state.totalStateTaxes)
  );
  const stateComparison = Number(Math.max(0, highestStateTax - lowestStateTax).toFixed(2));
  const deductionSavings = Number((deductions * 0.22).toFixed(2));

  return {
    total: Number((deductionSavings + bestEntitySavings + stateComparison).toFixed(2)),
    deductions: deductionSavings,
    entityOptimization: bestEntitySavings,
    stateComparison,
  };
}
