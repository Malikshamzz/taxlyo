import { EstimatedQuarterlyPayment } from '../../types/projection-result';

export interface QuarterlyEstimatesInput {
  projectedTaxLiability: number;
  lastYearTaxLiability: number;
  grossIncome: number;
  priorYearAdjustedGrossIncome?: number;
}

export interface QuarterlyEstimatesResult {
  /**
   * Generic profile totals cannot establish an estimated-tax payment amount.
   * A future released Form 2210/payment adapter must replace this result.
   */
  determinationStatus: "needs_review";
  quarterlyPaymentAmount: null;
  safeHarborTotal: null;
  paymentSchedule: EstimatedQuarterlyPayment[];
  reviewReasons: readonly string[];
}

const GENERIC_PAYMENT_REVIEW_REASONS = [
  "A payment or safe-harbor amount requires reconciled current-year return tax, prior-year return tax and AGI, filing status, withholding, estimated payments, applicable exceptions, and payment-period facts.",
  "The legacy projection calculator receives only planning totals, so it does not create an IRS or state payment recommendation, voucher amount, or safe-harbor determination.",
] as const;

/**
 * Deliberately refuses to turn generic planning totals into a quarterly tax
 * payment recommendation. The old implementation substituted current gross
 * income for prior-year AGI, ignored return/payment reconciliation and
 * annualized-income facts, and emitted amounts that could be mistaken for
 * payment instructions. Keep the shape explicit so callers must render a
 * review state until a released, owner-scoped worksheet adapter is available.
 */
export function calculateQuarterlyEstimates(
  _input: QuarterlyEstimatesInput,
): QuarterlyEstimatesResult {
  return {
    determinationStatus: "needs_review",
    quarterlyPaymentAmount: null,
    safeHarborTotal: null,
    paymentSchedule: [],
    reviewReasons: GENERIC_PAYMENT_REVIEW_REASONS,
  };
}
