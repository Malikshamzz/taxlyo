import { EstimatedQuarterlyPayment } from '../../types/projection-result';

export interface QuarterlyEstimatesInput {
  projectedTaxLiability: number;
  lastYearTaxLiability: number;
  grossIncome: number;
  priorYearAdjustedGrossIncome?: number;
}

/**
 * Calculates estimated quarterly tax payments based on the IRS Safe Harbor rules.
 * Safe Harbor protects taxpayers from underpayment penalties if they pay either:
 * - 90% of the current year's tax liability, or
 * - 100% of last year's tax liability (110% if last year's AGI was > $150k)
 */
export function calculateQuarterlyEstimates(
  input: QuarterlyEstimatesInput
): {
  quarterlyPaymentAmount: number;
  safeHarborTotal: number;
  paymentSchedule: EstimatedQuarterlyPayment[];
} {
  const { projectedTaxLiability, lastYearTaxLiability, grossIncome } = input;
  const currentYear = new Date().getFullYear();

  // 1. Safe Harbor: 90% of current year
  const currentYearSafeHarborLimit = projectedTaxLiability * 0.90;

  // 2. Safe Harbor: 100% of last year (110% if prior-year AGI was > $150,000)
  const safeHarborAgi = input.priorYearAdjustedGrossIncome ?? grossIncome;
  const isHighIncome = safeHarborAgi > 150000;
  const lastYearMultiplier = isHighIncome ? 1.10 : 1.00;
  const lastYearSafeHarborLimit = lastYearTaxLiability * lastYearMultiplier;

  // Safe Harbor minimum required annual payment is the lesser of the two
  const safeHarborTotal = Number(
    Math.min(currentYearSafeHarborLimit, lastYearSafeHarborLimit).toFixed(2)
  );
  const safeHarborMethod = currentYearSafeHarborLimit <= lastYearSafeHarborLimit
    ? "90% of projected current-year tax liability"
    : `${isHighIncome ? '110%' : '100%'} of last year's tax liability`;

  // If safe harbor is negative/zero (e.g. no tax liability last year and this year), payment is 0
  const annualTarget = safeHarborTotal > 0 ? safeHarborTotal : projectedTaxLiability;
  const quarterlyPaymentAmount = Number((annualTarget / 4).toFixed(2));

  const paymentSchedule: EstimatedQuarterlyPayment[] = [
    {
      quarter: 1,
      dueDate: `${currentYear}-04-15`,
      projectedIncomeForQuarter: Number((grossIncome / 4).toFixed(2)),
      recommendedPayment: quarterlyPaymentAmount,
      paymentExplanation: `Q1 estimated payment. Based on ${safeHarborMethod} safe harbor.`,
      isPaid: false
    },
    {
      quarter: 2,
      dueDate: `${currentYear}-06-15`,
      projectedIncomeForQuarter: Number((grossIncome / 4).toFixed(2)),
      recommendedPayment: quarterlyPaymentAmount,
      paymentExplanation: `Q2 estimated payment. Based on ${safeHarborMethod} safe harbor.`,
      isPaid: false
    },
    {
      quarter: 3,
      dueDate: `${currentYear}-09-15`,
      projectedIncomeForQuarter: Number((grossIncome / 4).toFixed(2)),
      recommendedPayment: quarterlyPaymentAmount,
      paymentExplanation: `Q3 estimated payment. Based on ${safeHarborMethod} safe harbor.`,
      isPaid: false
    },
    {
      quarter: 4,
      dueDate: `${currentYear + 1}-01-15`,
      projectedIncomeForQuarter: Number((grossIncome / 4).toFixed(2)),
      recommendedPayment: quarterlyPaymentAmount,
      paymentExplanation: `Q4 estimated payment. Based on ${safeHarborMethod} safe harbor.`,
      isPaid: false
    }
  ];

  return {
    quarterlyPaymentAmount,
    safeHarborTotal,
    paymentSchedule
  };
}
