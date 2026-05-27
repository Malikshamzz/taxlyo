import type { BusinessTaxProfileInput, BusinessTaxSimulationResult } from "../types";
import { compareBusinessEntities } from "../calculators/entity-comparison";
import { generateBusinessDeductionRecommendations } from "../calculators/deduction-optimizer";
import { calculatePayrollTaxEstimate } from "../calculators/payroll-estimator";
import { calculateBusinessQuarterlyTaxes } from "../calculators/quarterly-planner";
import { evaluateSalesTaxNexus } from "../calculators/sales-tax-nexus";
import { calculateOwnerCompensation } from "../calculators/s-corp-compensation";
import { createBusinessTaxProfile } from "./business-profile-engine";

export function runBusinessTaxSimulation(input: BusinessTaxProfileInput): BusinessTaxSimulationResult {
  const profile = createBusinessTaxProfile(input);
  const payroll = calculatePayrollTaxEstimate(profile.employees);
  const ownerCompensation = profile.entityType === "s_corp"
    ? calculateOwnerCompensation({
        netBusinessProfit: profile.netBusinessProfit,
        role: profile.ownerRole,
        ownerServiceHours: profile.ownerServiceHours,
        currentSalary: profile.ownerSalary > 0 ? profile.ownerSalary : undefined,
        filingStatus: profile.filingStatus,
        taxYear: profile.taxYear,
      })
    : null;
  const salesTaxNexus = evaluateSalesTaxNexus(profile.incomeByState);
  const entityComparisons = compareBusinessEntities(profile);
  const currentEntity = entityComparisons.find((comparison) => comparison.entityType === profile.entityType)
    ?? entityComparisons[0];
  const quarterly = calculateBusinessQuarterlyTaxes({
    taxYear: profile.taxYear,
    projectedFederalTax: currentEntity.federalIncomeTax + currentEntity.corporateTax,
    projectedStateTax: currentEntity.stateIncomeTax,
    projectedSelfEmploymentTax: currentEntity.selfEmploymentTax,
    priorYearTaxLiability: profile.priorYearTaxLiability,
    priorYearAdjustedGrossIncome: profile.priorYearAdjustedGrossIncome,
    filingStatus: profile.filingStatus,
  });

  return {
    profile,
    payroll,
    ownerCompensation,
    quarterly: {
      safeHarborTotal: quarterly.safeHarborTotal,
      quarterlyPaymentAmount: quarterly.quarterlyPaymentAmount,
      paymentSchedule: quarterly.paymentSchedule,
      underpaymentRisk: quarterly.underpaymentRisk,
    },
    salesTaxNexus,
    entityComparisons,
    deductionRecommendations: generateBusinessDeductionRecommendations(profile),
  };
}
