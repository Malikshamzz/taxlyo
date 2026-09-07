export interface EstimatedQuarterlyPayment {
  quarter: 1 | 2 | 3 | 4;
  dueDate: string;
  projectedIncomeForQuarter: number;
  /**
   * A number is present only after a source-reconciled estimated-tax
   * worksheet has authorized a payment recommendation. Legacy planning
   * projections intentionally return null rather than inventing a voucher
   * amount from profile totals.
   */
  recommendedPayment: number | null;
  paymentExplanation: string;
  isPaid: boolean;
}

export interface TaxProjectionResult {
  projectionYear: number;
  growthRateApplied: number;
  projectedGrossIncome: number;
  projectedDeductions: number;
  projectedTaxLiability: number;
  projectedEffectiveRate: number;
  recommendedQuarterlyPayments: EstimatedQuarterlyPayment[];
  safeHarborPaymentTotal: number | null;
  paymentDeterminationStatus: "needs_review";
  paymentReviewReasons: readonly string[];
  taxOptimizationRecommendations: string[];
}
