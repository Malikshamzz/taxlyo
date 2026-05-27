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
  currentYearSafeHarbor: number;
  priorYearSafeHarbor: number;
  safeHarborTotal: number;
  remainingRequiredPayment: number;
  quarterlyPaymentAmount: number;
  paymentSchedule: EstimatedQuarterlyPayment[];
  underpaymentRisk: "low" | "medium" | "high";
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
  const highIncomeThreshold = input.filingStatus === "married_separately" ? 75000 : 150000;
  const priorYearMultiplier = input.priorYearAdjustedGrossIncome > highIncomeThreshold ? 1.1 : 1;
  const currentYearSafeHarbor = money(projectedTotalTax * 0.9);
  const priorYearSafeHarbor = money(Math.max(0, input.priorYearTaxLiability) * priorYearMultiplier);
  const safeHarborTotal = money(
    priorYearSafeHarbor > 0
      ? Math.min(currentYearSafeHarbor, priorYearSafeHarbor)
      : currentYearSafeHarbor,
  );
  const credits = Math.max(0, (input.paymentsAlreadyMade ?? 0) + (input.withholdingExpected ?? 0));
  const remainingRequiredPayment = money(Math.max(0, safeHarborTotal - credits));
  const quarterlyPaymentAmount = money(remainingRequiredPayment / 4);
  const incomeByQuarter = input.annualizedIncomeByQuarter ?? [
    projectedTotalTax / 4,
    projectedTotalTax / 4,
    projectedTotalTax / 4,
    projectedTotalTax / 4,
  ];
  const paymentDates: Pick<EstimatedQuarterlyPayment, "quarter" | "dueDate">[] = [
    { quarter: 1, dueDate: `${input.taxYear}-04-15` },
    { quarter: 2, dueDate: `${input.taxYear}-06-15` },
    { quarter: 3, dueDate: `${input.taxYear}-09-15` },
    { quarter: 4, dueDate: `${input.taxYear + 1}-01-15` },
  ];
  const paymentSchedule: EstimatedQuarterlyPayment[] = paymentDates.map((payment, index) => ({
    ...payment,
    projectedIncomeForQuarter: money(incomeByQuarter[index] ?? 0),
    recommendedPayment: quarterlyPaymentAmount,
    paymentExplanation:
      `Estimated tax safe harbor uses the smaller of 90% current-year projected tax or ${
        priorYearMultiplier === 1.1 ? "110%" : "100%"
      } of prior-year tax.`,
    isPaid: false,
  }));
  const paidRatio = safeHarborTotal > 0 ? credits / safeHarborTotal : 1;
  const underpaymentRisk = paidRatio >= 0.9 ? "low" : paidRatio >= 0.5 ? "medium" : "high";

  return {
    projectedTotalTax,
    currentYearSafeHarbor,
    priorYearSafeHarbor,
    safeHarborTotal,
    remainingRequiredPayment,
    quarterlyPaymentAmount,
    paymentSchedule,
    underpaymentRisk,
  };
}
