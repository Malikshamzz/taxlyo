export interface EstimatedQuarterlyPayment {
  quarter: 1 | 2 | 3 | 4;
  dueDate: string;
  projectedIncomeForQuarter: number;
  recommendedPayment: number;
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
  safeHarborPaymentTotal: number;
  taxOptimizationRecommendations: string[];
}
