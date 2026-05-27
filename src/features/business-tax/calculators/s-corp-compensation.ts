import { BUSINESS_ROLE_BENCHMARKS_2026 } from "@/data/tax/2026/business";
import { calculateSelfEmploymentTax } from "@/features/tax-engine/calculators/self-employment";
import type { OwnerCompensationInput, OwnerCompensationResult } from "../types";
import { calculatePayrollTaxForEmployee } from "./payroll-estimator";

function money(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

export function calculateOwnerCompensation(input: OwnerCompensationInput): OwnerCompensationResult {
  const netBusinessProfit = Math.max(0, input.netBusinessProfit);
  const benchmark = BUSINESS_ROLE_BENCHMARKS_2026[input.role];
  const fullTimeHours = input.fullTimeHours ?? 2080;
  const ownerServiceHours = Math.max(0, input.ownerServiceHours ?? fullTimeHours);
  const serviceRatio = Math.min(1, ownerServiceHours / fullTimeHours);
  const marketCompensation = Math.max(
    0,
    input.marketCompensationOverride ?? benchmark.annualMarketCompensation,
  );
  const reasonableCompensationTarget = money(marketCompensation * serviceRatio);
  const recommendedSalary = money(Math.min(netBusinessProfit, reasonableCompensationTarget));
  const salaryUsed = money(Math.max(0, input.currentSalary ?? recommendedSalary));
  const distributions = money(Math.max(0, netBusinessProfit - salaryUsed));
  const payrollTaxOnSalary = calculatePayrollTaxForEmployee({
    annualWages: salaryUsed,
    subjectToFuta: true,
  });
  const solePropTax = calculateSelfEmploymentTax(netBusinessProfit, input.filingStatus, {
    taxYear: input.taxYear ?? 2026,
  });
  const sCorpTotalFica =
    payrollTaxOnSalary.totalEmployerPayrollTax +
    payrollTaxOnSalary.totalEmployeeFicaWithholding;
  const estimatedPayrollTaxSavingsVsSoleProp = money(
    solePropTax.totalSelfEmploymentTax - sCorpTotalFica,
  );
  const salaryToTargetRatio = reasonableCompensationTarget > 0
    ? salaryUsed / reasonableCompensationTarget
    : 1;
  const warnings: string[] = [];

  let riskLevel: OwnerCompensationResult["riskLevel"] = "low";
  if (salaryToTargetRatio < 0.7 && distributions > 0) {
    riskLevel = "high";
    warnings.push("Current or modeled salary is below 70% of benchmark-based reasonable compensation while distributions remain available.");
  } else if (salaryToTargetRatio < 0.9 && distributions > 0) {
    riskLevel = "medium";
    warnings.push("Salary is below benchmark-based reasonable compensation; document duties, hours, and market data before taking distributions.");
  }

  if (netBusinessProfit < reasonableCompensationTarget) {
    warnings.push("Business profit is below the benchmark compensation target; the modeled salary is limited by available profit.");
  }

  return {
    marketCompensation: money(marketCompensation),
    serviceRatio: Number(serviceRatio.toFixed(4)),
    reasonableCompensationTarget,
    recommendedSalary: salaryUsed,
    distributions,
    salaryToProfitRatio: netBusinessProfit > 0 ? Number((salaryUsed / netBusinessProfit).toFixed(4)) : 0,
    payrollTaxOnSalary,
    soleProprietorSelfEmploymentTax: solePropTax.totalSelfEmploymentTax,
    estimatedPayrollTaxSavingsVsSoleProp,
    riskLevel,
    warnings,
    sourceLabel: benchmark.label,
  };
}
