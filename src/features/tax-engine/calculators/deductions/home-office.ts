export interface HomeOfficeCalculationProps {
  officeSquareFootage: number;
  totalSquareFootage: number;
  rentOrMortgageInterest: number;
  utilities: number;
  internetAndPhone: number;
  otherExpenses?: number;
}

export interface HomeOfficeDeductionResult {
  simplifiedAmount: number;
  actualAmount: number;
  optimalMethod: 'simplified' | 'actual';
  appliedDeductionAmount: number;
  officeRatio: number; // percentage
  savingsExplanation: string;
}

/**
 * Calculates Home Office deduction using the Simplified vs Actual Expense methods.
 */
export function calculateHomeOfficeDeduction(
  props: HomeOfficeCalculationProps
): HomeOfficeDeductionResult {
  const { officeSquareFootage, totalSquareFootage, rentOrMortgageInterest, utilities, internetAndPhone, otherExpenses = 0 } = props;

  // 1. Simplified Method: $5 per sq ft up to 300 sq ft ($1,500 max)
  const officeSqFtCapped = Math.min(300, Math.max(0, officeSquareFootage));
  const simplifiedAmount = officeSqFtCapped * 5;

  // 2. Actual Expenses Method
  let actualAmount = 0;
  let officeRatio = 0;

  if (totalSquareFootage > 0 && officeSquareFootage > 0) {
    officeRatio = Number((officeSquareFootage / totalSquareFootage).toFixed(4));
    const totalExpenses = rentOrMortgageInterest + utilities + internetAndPhone + otherExpenses;
    actualAmount = Number((totalExpenses * officeRatio).toFixed(2));
  }

  // 3. Select optimal method
  const optimalMethod = actualAmount > simplifiedAmount ? 'actual' : 'simplified';
  const appliedDeductionAmount = optimalMethod === 'actual' ? actualAmount : simplifiedAmount;

  const savingsExplanation = optimalMethod === 'actual'
    ? `The Actual Expense method yields a larger write-off of $${appliedDeductionAmount} because your home expenses and business space ratio (${(officeRatio * 100).toFixed(2)}%) exceed the IRS simplified flat limit of $1,500.`
    : `The Simplified method ($5/sqft) is optimal, giving you a flat write-off of $${appliedDeductionAmount} and eliminating the need to track detailed utilities and receipts.`;

  return {
    simplifiedAmount,
    actualAmount,
    optimalMethod,
    appliedDeductionAmount,
    officeRatio,
    savingsExplanation
  };
}
