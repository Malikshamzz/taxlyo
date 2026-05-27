export interface DeductionCategoryBreakdown {
  category: string;
  totalClaimed: number;
  eligibleAmount: number;
  disallowedAmount: number;
  reason?: string;
}

export interface QbiCalculationResult {
  qualifiedBusinessIncome: number;
  deductionAmount: number;
  isPhaseOutRange: boolean;
  wageLimitReduction: number;
}

export interface DeductionCalculationResult {
  standardDeductionAmount: number;
  businessExpenseDeductionAmount: number;
  totalItemizedDeductionsClaimed: number;
  totalItemizedDeductionsEligible: number;
  chosenDeductionType: 'standard' | 'itemized';
  appliedIncomeDeductionAmount: number; // chosen deduction (standard or itemized)
  qbiDeduction: QbiCalculationResult;
  totalDeductionsValue: number; // combined applied deduction + QBI deduction
  categoryBreakdowns: DeductionCategoryBreakdown[];
}
