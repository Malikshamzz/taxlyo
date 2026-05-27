import { CORPORATE_INCOME_TAX_RATE } from "@/data/tax/2026/business";
import type { BusinessEntityType } from "@/shared/types/domain";
import { calculateComprehensiveFederalTax } from "@/features/tax-engine/calculators/federal";
import { calculateStateIncomeTax } from "@/features/tax-engine/calculators/state";
import type { BusinessTaxProfile, EntityComparisonResult } from "../types";
import { calculateOwnerCompensation } from "./s-corp-compensation";

function money(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

const ENTITY_DISPLAY_NAMES: Record<BusinessEntityType, string> = {
  sole_proprietorship: "Sole proprietorship",
  llc: "Single-member LLC",
  s_corp: "S corporation",
  c_corp: "C corporation",
  partnership: "Partnership",
  other: "Other pass-through entity",
};

export function compareBusinessEntities(profile: BusinessTaxProfile): EntityComparisonResult[] {
  const entities: BusinessEntityType[] = ["sole_proprietorship", "llc", "s_corp", "c_corp"];
  const baseline = computeEntityResult(profile, "sole_proprietorship");

  return entities.map((entityType) => {
    const result = computeEntityResult(profile, entityType);
    return {
      ...result,
      savingsVsSoleProprietor: money(baseline.totalTax - result.totalTax),
    };
  }).sort((a, b) => a.totalTax - b.totalTax);
}

function computeEntityResult(
  profile: BusinessTaxProfile,
  entityType: BusinessEntityType,
): EntityComparisonResult {
  const profit = profile.netBusinessProfit;

  if (entityType === "c_corp") {
    const corporateTax = money(profit * CORPORATE_INCOME_TAX_RATE);
    const dividend = Math.max(0, profit - corporateTax);
    const shareholderFederal = calculateComprehensiveFederalTax({
      taxYear: profile.taxYear,
      filingStatus: profile.filingStatus,
      qualifiedDividends: dividend,
      investmentIncomeForEitc: dividend,
    });
    const shareholderState = calculateStateIncomeTax(
      shareholderFederal.taxableIncome,
      profile.homeState,
      profile.filingStatus,
      { taxYear: profile.taxYear },
    );
    const totalTax = money(corporateTax + shareholderFederal.totalFederalTax + shareholderState.grossTax);

    return {
      entityType,
      displayName: ENTITY_DISPLAY_NAMES[entityType],
      grossReceipts: profile.grossReceipts,
      deductibleExpenses: profile.expenses.totalDeductibleExpenses,
      ownerSalary: 0,
      distributions: money(dividend),
      federalIncomeTax: shareholderFederal.totalFederalTax,
      stateIncomeTax: shareholderState.grossTax,
      selfEmploymentTax: 0,
      employerPayrollTax: 0,
      corporateTax,
      totalTax,
      netAfterTaxIncome: money(profile.grossReceipts - profile.expenses.totalDeductibleExpenses - totalTax),
      savingsVsSoleProprietor: 0,
      complianceRisk: "medium",
      notes: [
        "C corporation result models federal 21% corporate tax and shareholder qualified dividend tax on distributed after-tax earnings.",
        "State corporate income/franchise taxes are not included unless added as explicit expenses or state modules.",
      ],
    };
  }

  if (entityType === "s_corp") {
    const ownerCompensation = calculateOwnerCompensation({
      netBusinessProfit: profit,
      role: profile.ownerRole,
      ownerServiceHours: profile.ownerServiceHours,
      currentSalary: profile.ownerSalary > 0 ? profile.ownerSalary : undefined,
      filingStatus: profile.filingStatus,
      taxYear: profile.taxYear,
    });
    const employerPayrollTax = ownerCompensation.payrollTaxOnSalary.totalEmployerPayrollTax;
    const passthroughIncome = money(Math.max(0, profit - ownerCompensation.recommendedSalary - employerPayrollTax));
    const federal = calculateComprehensiveFederalTax({
      taxYear: profile.taxYear,
      filingStatus: profile.filingStatus,
      w2Income: ownerCompensation.recommendedSalary,
      passthroughBusinessIncome: passthroughIncome,
      qualifiedBusinessIncome: passthroughIncome,
      qbiW2Wages: ownerCompensation.recommendedSalary,
    });
    const state = calculateStateIncomeTax(federal.taxableIncome, profile.homeState, profile.filingStatus, {
      taxYear: profile.taxYear,
      payrollWages: ownerCompensation.recommendedSalary,
    });
    const totalTax = money(federal.totalFederalTax + state.grossTax + employerPayrollTax);

    return {
      entityType,
      displayName: ENTITY_DISPLAY_NAMES[entityType],
      grossReceipts: profile.grossReceipts,
      deductibleExpenses: profile.expenses.totalDeductibleExpenses,
      ownerSalary: ownerCompensation.recommendedSalary,
      distributions: passthroughIncome,
      federalIncomeTax: federal.totalFederalTax,
      stateIncomeTax: state.grossTax,
      selfEmploymentTax: 0,
      employerPayrollTax,
      corporateTax: 0,
      totalTax,
      netAfterTaxIncome: money(profile.grossReceipts - profile.expenses.totalDeductibleExpenses - totalTax),
      savingsVsSoleProprietor: 0,
      complianceRisk: ownerCompensation.riskLevel,
      notes: [
        "S corporation result treats owner salary as W-2 wages and remaining business profit as pass-through income not subject to self-employment tax.",
        ...ownerCompensation.warnings,
      ],
    };
  }

  const federal = calculateComprehensiveFederalTax({
    taxYear: profile.taxYear,
    filingStatus: profile.filingStatus,
    selfEmploymentIncome: profit,
    qualifiedBusinessIncome: profit,
  });
  const state = calculateStateIncomeTax(federal.taxableIncome, profile.homeState, profile.filingStatus, {
    taxYear: profile.taxYear,
  });
  const totalTax = money(federal.totalFederalTax + state.grossTax);

  return {
    entityType,
    displayName: ENTITY_DISPLAY_NAMES[entityType],
    grossReceipts: profile.grossReceipts,
    deductibleExpenses: profile.expenses.totalDeductibleExpenses,
    ownerSalary: 0,
    distributions: money(profit),
    federalIncomeTax: federal.totalFederalTax,
    stateIncomeTax: state.grossTax,
    selfEmploymentTax: federal.payroll.selfEmploymentTax,
    employerPayrollTax: 0,
    corporateTax: 0,
    totalTax,
    netAfterTaxIncome: money(profile.grossReceipts - profile.expenses.totalDeductibleExpenses - totalTax),
    savingsVsSoleProprietor: 0,
    complianceRisk: "low",
    notes: [
      entityType === "llc"
        ? "Single-member LLC is modeled as a disregarded entity taxed like a sole proprietorship unless an S or C corporation election is made."
        : "Sole proprietor result subjects net Schedule C profit to self-employment tax.",
    ],
  };
}
