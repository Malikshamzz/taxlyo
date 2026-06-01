import { describe, expect, it } from "vitest";
import { calculateComprehensiveFederalTax, calculateFederalIncomeTax } from "../src/features/tax-engine/calculators/federal";
import { calculateSelfEmploymentTax } from "../src/features/tax-engine/calculators/self-employment";

describe("federal tax golden cases", () => {
  it("calculates 50k single income across bracket boundary", () => {
    const result = calculateFederalIncomeTax(50000, "single");

    expect(result.grossTax).toBe(5752);
    expect(result.marginalRate).toBe(0.12);
    expect(result.bracketsApplied).toHaveLength(2);
  });

  it("calculates 100k single income", () => {
    const result = calculateFederalIncomeTax(100000, "single");

    expect(result.grossTax).toBe(16712);
    expect(result.effectiveRate).toBe(0.1671);
    expect(result.marginalRate).toBe(0.22);
  });

  it("calculates 250k single high-income threshold", () => {
    const result = calculateFederalIncomeTax(250000, "single");

    expect(result.grossTax).toBe(56456);
    expect(result.marginalRate).toBe(0.32);
  });

  it("calculates self-employment tax for 100k freelancer income", () => {
    const result = calculateSelfEmploymentTax(100000, "single");

    expect(result.netEarnings).toBe(92350);
    expect(result.totalSelfEmploymentTax).toBe(14129.55);
    expect(result.deductiblePortion).toBe(7064.78);
  });

  it("coordinates self-employment tax with W-2 Social Security cap and Additional Medicare", () => {
    const result = calculateSelfEmploymentTax(100000, "single", {
      taxYear: 2026,
      w2SocialSecurityWages: 184500,
      w2MedicareWages: 184500,
    });

    expect(result.socialSecurityTax).toBe(0);
    expect(result.medicareTax).toBe(2678.15);
    expect(result.additionalMedicareTaxableEarnings).toBe(76850);
    expect(result.additionalMedicareTax).toBe(691.65);
    expect(result.totalSelfEmploymentTax).toBe(3369.8);
    expect(result.deductiblePortion).toBe(1339.08);
  });

  it("runs comprehensive federal liability with credits, capital gains, and payroll", () => {
    const result = calculateComprehensiveFederalTax({
      taxYear: 2026,
      filingStatus: "married_jointly",
      w2Income: 180000,
      form1099Income: 40000,
      longTermCapitalGains: 20000,
      qualifiedDividends: 5000,
      qualifyingChildrenUnder17: 2,
      traditional401kContribution: 24500,
      qbiW2Wages: 0,
    });

    expect(result.adjustedGrossIncome).toBeGreaterThan(0);
    expect(result.credits.childTaxCreditAllowed).toBe(4400);
    expect(result.preferredIncomeTax.preferredIncome).toBe(25000);
    expect(result.payroll.totalPayrollAndSelfEmploymentTax).toBeGreaterThan(0);
    expect(result.totalFederalTax).toBeGreaterThan(0);
  });

  it("coordinates Qualifying Surviving Spouse identically to Married Jointly", () => {
    const jointResult = calculateFederalIncomeTax(100000, "married_jointly");
    const survivingResult = calculateFederalIncomeTax(100000, "qualifying_surviving_spouse");

    expect(survivingResult.grossTax).toBe(jointResult.grossTax);
    expect(survivingResult.marginalRate).toBe(jointResult.marginalRate);
    expect(survivingResult.effectiveRate).toBe(jointResult.effectiveRate);
  });

  it("runs comprehensive tax calculations for Qualifying Surviving Spouse", () => {
    const jointComp = calculateComprehensiveFederalTax({
      taxYear: 2026,
      filingStatus: "married_jointly",
      w2Income: 150000,
    });
    const survivingComp = calculateComprehensiveFederalTax({
      taxYear: 2026,
      filingStatus: "qualifying-surviving-spouse",
      w2Income: 150000,
    });

    expect(survivingComp.standardDeduction).toBe(32200);
    expect(survivingComp.totalFederalTax).toBe(jointComp.totalFederalTax);
  });
});
