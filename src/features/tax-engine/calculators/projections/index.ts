export * from './savings-projection';
export * from './quarterly-estimates';
export * from './annual-forecast';

import { TaxProjectionResult } from '../../types/projection-result';
import { TaxCalculationResult } from '../../types/tax-result';
import { calculateQuarterlyEstimates } from './quarterly-estimates';

/**
 * High-level orchestration of tax projections for backward-compatibility with services.
 */
export function calculateProjections(
  baseResult: TaxCalculationResult,
  growthRate: number,
  lastYearTaxLiability: number
): TaxProjectionResult {
  const targetYear = new Date().getFullYear();

  const {
    safeHarborTotal,
    paymentSchedule,
    determinationStatus,
    reviewReasons,
  } = calculateQuarterlyEstimates({
    projectedTaxLiability: baseResult.totalTaxLiability,
    lastYearTaxLiability,
    grossIncome: baseResult.grossIncome
  });

  const projectedGrossIncome = Number((baseResult.grossIncome * (1 + growthRate)).toFixed(2));
  const projectedDeductions = Number((baseResult.totalDeductions * (1 + growthRate)).toFixed(2));
  const projectedTaxableIncome = Math.max(0, projectedGrossIncome - projectedDeductions);
  const projectedTaxLiability = Number((projectedTaxableIncome * baseResult.effectiveTaxRate).toFixed(2));

  // Tax Optimization Recommendations
  const taxOptimizationRecommendations: string[] = [];
  if (baseResult.selfEmploymentTax.totalSelfEmploymentTax > 5000) {
    taxOptimizationRecommendations.push(
      'Your Self-Employment tax liability is high. Consider forming an S-Corporation to pay yourself a reasonable salary and take the rest as distributions, reducing self-employment tax exposure.'
    );
  }
  if (baseResult.totalDeductions < baseResult.grossIncome * 0.1) {
    taxOptimizationRecommendations.push(
      'Your total deductions are less than 10% of gross income. Review potential write-offs for home office, equipment depreciation (Section 179), and travel expenses to lower taxable income.'
    );
  }
  if (projectedGrossIncome > 100000) {
    taxOptimizationRecommendations.push(
      'Set up a Solo 401(k) or SEP IRA to make pre-tax contributions up to $69,000, which directly reduces your adjusted gross income (AGI).'
    );
  }

  return {
    projectionYear: targetYear,
    growthRateApplied: growthRate,
    projectedGrossIncome,
    projectedDeductions,
    projectedTaxLiability,
    projectedEffectiveRate: baseResult.effectiveTaxRate,
    recommendedQuarterlyPayments: paymentSchedule,
    safeHarborPaymentTotal: safeHarborTotal,
    paymentDeterminationStatus: determinationStatus,
    paymentReviewReasons: reviewReasons,
    taxOptimizationRecommendations
  };
}
