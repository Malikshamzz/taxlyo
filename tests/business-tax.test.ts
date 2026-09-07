import { describe, expect, it } from "vitest";
import {
  calculateOwnerCompensation,
  calculatePayrollTaxForEmployee,
  categorizeBusinessExpenses,
  evaluateSalesTaxNexus,
  runBusinessTaxSimulation,
} from "../src/features/business-tax";

describe("business tax systems", () => {
  it("categorizes deductible, limited, and nondeductible expenses", () => {
    const result = categorizeBusinessExpenses([
      { category: "software", amount: 1200, businessUsePercent: 100, hasReceipt: true },
      { category: "meals", amount: 800, hasReceipt: true },
      { category: "entertainment", amount: 500, hasReceipt: true },
      { category: "internet_phone", amount: 1000, businessUsePercent: 60, hasReceipt: true },
    ]);

    expect(result.totalBookExpenses).toBe(3500);
    expect(result.totalDeductibleExpenses).toBe(2200);
    expect(result.totalDisallowedExpenses).toBe(1300);
    expect(result.byCategory.meals).toBe(400);
  });

  it("calculates employer and employee payroll tax components", () => {
    const result = calculatePayrollTaxForEmployee({ annualWages: 100000 });

    expect(result.employerSocialSecurityTax).toBe(6200);
    expect(result.employerMedicareTax).toBe(1450);
    expect(result.employerFutaTax).toBe(42);
    expect(result.totalEmployerPayrollTax).toBeGreaterThan(7600);
  });

  it("models S-Corp owner compensation against benchmark compensation", () => {
    const result = calculateOwnerCompensation({
      netBusinessProfit: 180000,
      role: "software_consultant",
      filingStatus: "single",
      ownerServiceHours: 2080,
    });

    expect(result.recommendedSalary).toBe(133080);
    expect(result.distributions).toBe(46920);
    expect(result.estimatedPayrollTaxSavingsVsSoleProp).toBeGreaterThan(0);
    expect(result.riskLevel).toBe("low");
  });

  it("detects sales-tax nexus and review states", () => {
    const result = evaluateSalesTaxNexus([
      { stateCode: "CA", grossSales: 550000, transactionCount: 20, productType: "tangible_goods" },
      { stateCode: "NY", grossSales: 510000, transactionCount: 75, productType: "saas" },
      { stateCode: "TX", grossSales: 390000, transactionCount: 80, productType: "digital_products" },
    ]);

    expect(result.triggeredStates).toContain("CA");
    expect(result.triggeredStates).not.toContain("NY");
    expect(result.approachingStates).toContain("TX");
    expect(result.reviewStates).toContain("NY");
  });

  it("runs the advanced business simulation engine end to end", () => {
    const result = runBusinessTaxSimulation({
      taxYear: 2026,
      businessModel: "agency",
      entityType: "s_corp",
      filingStatus: "single",
      homeState: "TX",
      grossReceipts: 240000,
      priorYearTaxLiability: 30000,
      priorYearAdjustedGrossIncome: 180000,
      ownerRole: "agency_owner",
      businessExpenses: [
        { category: "software", amount: 12000, businessUsePercent: 100, hasReceipt: true },
        { category: "contract_labor", amount: 40000, hasReceipt: true },
        { category: "meals", amount: 2000, hasReceipt: true },
      ],
      incomeByState: [
        { stateCode: "TX", grossSales: 120000, transactionCount: 40, productType: "services" },
        { stateCode: "CA", grossSales: 120000, transactionCount: 20, productType: "services" },
      ],
    });

    expect(result.profile.netBusinessProfit).toBe(187000);
    expect(result.ownerCompensation?.recommendedSalary).toBe(165600);
    expect(result.calculationScope).toMatchObject({ status: "planning_only", filingReady: false });
    expect(result.quarterly.safeHarborTotal).toBeNull();
    expect(result.quarterly.quarterlyPaymentAmount).toBeNull();
    expect(result.quarterly.underpaymentRisk).toBe("needs_review");
    expect(result.quarterly.paymentSchedule).toEqual([]);
    expect(result.entityComparisons).toHaveLength(4);
    expect(result.deductionRecommendations.length).toBeGreaterThan(0);
  });
});
