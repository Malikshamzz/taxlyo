import { describe, expect, it } from "vitest";
import {
  MissingStateDataError,
  NegativeIncomeError,
  demoTaxProfiles,
  generateTaxEngineReport,
  runTaxCalculationPipeline,
} from "../src/services/tax-engine";

describe("simulation pipeline golden cases", () => {
  it("returns the AI-ready structured output shape", () => {
    const output = runTaxCalculationPipeline(demoTaxProfiles.freelancer);

    expect(Object.keys(output).sort()).toEqual([
      "comparisonData",
      "confidence",
      "estimatedSavings",
      "projections",
      "recommendations",
      "riskLevel",
      "taxLiability",
    ]);
    expect(output.taxLiability.total).toBeGreaterThan(0);
    expect(output.estimatedSavings.total).toBeGreaterThan(0);
    expect(output.recommendations.every((item) => typeof item === "object")).toBe(true);
    expect(output.recommendations.every((item) => "estimatedImpact" in item)).toBe(true);
  });

  it("runs golden demo scenarios under the 200ms target", () => {
    const startedAt = performance.now();

    const outputs = Object.values(demoTaxProfiles).map((profile) =>
      runTaxCalculationPipeline(profile)
    );

    const elapsed = performance.now() - startedAt;

    expect(outputs).toHaveLength(5);
    expect(outputs.every((output) => output.taxLiability.total >= 0)).toBe(true);
    expect(elapsed).toBeLessThan(200);
  });

  it("generates structured JSON reports", () => {
    const output = runTaxCalculationPipeline(demoTaxProfiles.creatorEconomy);
    const report = generateTaxEngineReport(demoTaxProfiles.creatorEconomy, output);

    expect(report.summary.totalTaxLiability).toBe(output.taxLiability.total);
    expect(report.recommendations).toBe(output.recommendations);
    expect(report.savingsOpportunities.total).toBe(output.estimatedSavings.total);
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
});
