import type { StateCode } from "@/data/tax/2026/states/income-tax";
import type { BusinessTaxProfile, BusinessTaxProfileInput } from "../types";
import { categorizeBusinessExpenses } from "../calculators/expense-categorization";

function makeId(input: BusinessTaxProfileInput): string {
  return input.id ?? `${input.businessModel}-${input.homeState}-${input.taxYear ?? 2026}`;
}

export function createBusinessTaxProfile(input: BusinessTaxProfileInput): BusinessTaxProfile {
  const expenses = categorizeBusinessExpenses(input.businessExpenses);
  const homeState = input.homeState.toUpperCase() as StateCode;
  const grossReceipts = Math.max(0, input.grossReceipts);
  const incomeByState = input.incomeByState?.length
    ? input.incomeByState
    : [{ stateCode: homeState, grossSales: grossReceipts, taxableSales: grossReceipts }];

  return {
    id: makeId(input),
    taxYear: input.taxYear ?? 2026,
    businessModel: input.businessModel,
    entityType: input.entityType,
    filingStatus: input.filingStatus,
    homeState,
    grossReceipts,
    expenses,
    netBusinessProfit: Math.max(0, grossReceipts - expenses.totalDeductibleExpenses),
    incomeByState,
    priorYearTaxLiability: Math.max(0, input.priorYearTaxLiability ?? 0),
    priorYearAdjustedGrossIncome: Math.max(0, input.priorYearAdjustedGrossIncome ?? grossReceipts),
    ownerRole: input.ownerRole ?? "general_manager",
    ownerServiceHours: Math.max(0, input.ownerServiceHours ?? 2080),
    ownerSalary: Math.max(0, input.ownerSalary ?? 0),
    employees: input.employees ?? [],
  };
}
