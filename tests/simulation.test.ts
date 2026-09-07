import { describe, expect, it } from "vitest";
import {
  MissingStateDataError,
  NegativeIncomeError,
  demoTaxProfiles,
  generateTaxEngineReport,
  runTaxCalculationPipeline,
} from "../src/services/tax-engine";
import { TaxSimulation } from "../src/features/tax-engine/models/simulation";
import { TaxEngineService } from "../src/features/tax-engine/services";

describe("simulation pipeline golden cases", () => {
  it("returns the AI-ready structured output shape", () => {
    const output = runTaxCalculationPipeline(demoTaxProfiles.freelancer);

    expect(Object.keys(output).sort()).toEqual([
      "calculationScope",
      "comparisonData",
      "confidence",
      "estimatedSavings",
      "intelligence",
      "projections",
      "recommendations",
      "riskLevel",
      "taxLiability",
      "validation",
    ]);
    expect(output.taxLiability.total).toBeGreaterThan(0);
    expect(output.calculationScope).toMatchObject({ status: "planning_only", filingReady: false });
    expect(output.calculationScope.reasons.length).toBeGreaterThan(0);
    expect(output.estimatedSavings.total).toBeGreaterThan(0);
    expect(output.validation?.validationStatus).toMatch(/^(valid|warning|error|blocked)$/);
    expect(output.intelligence?.scenarios.scenarios.length).toBeGreaterThan(0);
    expect(output.recommendations.every((item) => typeof item === "object")).toBe(true);
    expect(output.recommendations.every((item) => "estimatedImpact" in item)).toBe(true);
  });

  it("runs enterprise golden demo scenarios under the production latency target", () => {
    const startedAt = performance.now();

    const outputs = Object.values(demoTaxProfiles).map((profile) =>
      runTaxCalculationPipeline(profile)
    );

    const elapsed = performance.now() - startedAt;

    expect(outputs).toHaveLength(5);
    expect(outputs.every((output) => output.taxLiability.total >= 0)).toBe(true);
    expect(outputs.every((output) => output.validation && output.intelligence)).toBe(true);
    expect(elapsed).toBeLessThan(1000);
  });

  it("keeps lightweight scenario simulation mode under the 200ms target", () => {
    const startedAt = performance.now();

    const outputs = Object.values(demoTaxProfiles).map((profile) =>
      runTaxCalculationPipeline(profile, { includeEnterpriseValidation: false })
    );

    const elapsed = performance.now() - startedAt;

    expect(outputs).toHaveLength(5);
    expect(outputs.every((output) => output.taxLiability.total >= 0)).toBe(true);
    expect(outputs.every((output) => !output.validation && !output.intelligence)).toBe(true);
    expect(elapsed).toBeLessThan(200);
  });

  it("generates structured JSON reports", () => {
    const output = runTaxCalculationPipeline(demoTaxProfiles.creatorEconomy);
    const report = generateTaxEngineReport(demoTaxProfiles.creatorEconomy, output);

    expect(report.summary.totalTaxLiability).toBe(output.taxLiability.total);
    expect(report.summary.filingReady).toBe(false);
    expect(report.summary.calculationScope).toBe("planning_only");
    expect(report.summary.disclosure).toContain("do not use this report");
    expect(report.recommendations).toBe(output.recommendations);
    expect(report.savingsOpportunities).toEqual(output.estimatedSavings);
  });

  it("rejects invalid financial inputs", () => {
    expect(() =>
      runTaxCalculationPipeline({
        ...demoTaxProfiles.freelancer,
        incomeSources: [{ type: "1099_nec", amount: -1 }],
      })
    ).toThrow(NegativeIncomeError);

    expect(() =>
      runTaxCalculationPipeline({
        ...demoTaxProfiles.freelancer,
        state: "ZZ",
      })
    ).toThrow(MissingStateDataError);
  });

  it("reduces self-employment tax by business expenses before applying standard and QBI deductions", () => {
    const result = TaxEngineService.calculate(new TaxSimulation({
      id: "11111111-1111-4111-8111-111111111111",
      name: "Business expense regression",
      taxYear: 2026,
      filingStatus: "single",
      businessType: "sole_proprietorship",
      state: "TX",
      incomeSources: [{ id: "income-business-expense", type: "1099_nec", amount: 100000, description: "Consulting" }],
      deductions: [{
        id: "deduction-business-expense",
        category: "business",
        amount: 20000,
        description: "Subcontractors",
        isAiGenerated: false,
      }],
      isPrimary: true,
    }));

    expect(result.selfEmploymentTax.netEarnings).toBe(73880);
    expect(result.totalDeductions).toBeGreaterThan(16100);
    expect(result.netAfterTaxIncome).toBeLessThan(80000);
    expect(result.netAfterTaxIncome).toBeGreaterThan(50000);
  });

  it("does not double count S-Corp owner salary on top of net business profit", () => {
    const result = TaxEngineService.calculate(new TaxSimulation({
      id: "22222222-2222-4222-8222-222222222222",
      name: "S-Corp salary regression",
      taxYear: 2026,
      filingStatus: "single",
      businessType: "s_corp",
      state: "TX",
      incomeSources: [{ id: "income-scorp-salary", type: "1099_nec", amount: 100000, description: "Agency revenue" }],
      deductions: [{
        id: "deduction-scorp-salary",
        category: "business",
        amount: 20000,
        description: "Operating costs",
        isAiGenerated: false,
      }],
      isPrimary: true,
    }));

    expect(result.selfEmploymentTax.totalSelfEmploymentTax).toBe(0);
    expect(result.taxableIncome).toBeLessThan(80000);
    expect(result.effectiveTaxRate).toBeLessThan(0.2);
  });
});
