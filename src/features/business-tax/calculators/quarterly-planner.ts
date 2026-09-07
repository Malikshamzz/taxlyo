import type { FilingStatus } from "@/shared/types/domain";
import type { EstimatedQuarterlyPayment } from "@/features/tax-engine/types/projection-result";

export interface BusinessQuarterlyTaxInput {
  taxYear: number;
  projectedFederalTax: number;
  projectedStateTax: number;
  projectedSelfEmploymentTax: number;
  priorYearTaxLiability: number;
  priorYearAdjustedGrossIncome: number;
  filingStatus: FilingStatus;
  paymentsAlreadyMade?: number;
  withholdingExpected?: number;
  annualizedIncomeByQuarter?: [number, number, number, number];
}

export interface BusinessQuarterlyTaxResult {
  projectedTotalTax: number;
  currentYearSafeHarbor: null;
  priorYearSafeHarbor: null;
  safeHarborTotal: null;
  remainingRequiredPayment: null;
  quarterlyPaymentAmount: null;
  paymentSchedule: EstimatedQuarterlyPayment[];
  underpaymentRisk: "needs_review";
  reviewReasons: readonly string[];
}

function money(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

export function calculateBusinessQuarterlyTaxes(input: BusinessQuarterlyTaxInput): BusinessQuarterlyTaxResult {
  const projectedTotalTax = money(
    Math.max(0, input.projectedFederalTax) +
      Math.max(0, input.projectedStateTax) +
      Math.max(0, input.projectedSelfEmploymentTax),
  );

  return {
    projectedTotalTax,
    currentYearSafeHarbor: null,
    priorYearSafeHarbor: null,
    safeHarborTotal: null,
    remainingRequiredPayment: null,
    quarterlyPaymentAmount: null,
    paymentSchedule: [],
    underpaymentRisk: "needs_review",
    reviewReasons: [
      "A business estimated-tax payment requires a reconciled current-year return, prior-year return tax and AGI, withholding, payments, entity/payroll facts, and Form 2210 exception or annualization facts.",
      "The business planning calculator does not issue a safe-harbor determination or payment recommendation from entity-comparison estimates.",
    ],
  };
}
