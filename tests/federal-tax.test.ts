import { describe, expect, it } from "vitest";
import { calculateFederalIncomeTax } from "../src/features/tax-engine/calculators/federal";
import { calculateSelfEmploymentTax } from "../src/features/tax-engine/calculators/self-employment";

describe("federal tax golden cases", () => {
  it("calculates 50k single income across bracket boundary", () => {
    const result = calculateFederalIncomeTax(50000, "single");

    expect(result.grossTax).toBe(5914);
    expect(result.marginalRate).toBe(0.22);
    expect(result.bracketsApplied).toHaveLength(3);
  });

  it("calculates 100k single income", () => {
    const result = calculateFederalIncomeTax(100000, "single");

    expect(result.grossTax).toBe(16914);
    expect(result.effectiveRate).toBe(0.1691);
    expect(result.marginalRate).toBe(0.22);
  });

  it("calculates 250k single high-income threshold", () => {
    const result = calculateFederalIncomeTax(250000, "single");

    expect(result.grossTax).toBe(57063);
    expect(result.marginalRate).toBe(0.32);
  });

  it("calculates self-employment tax for 100k freelancer income", () => {
    const result = calculateSelfEmploymentTax(100000, "single");

    expect(result.netEarnings).toBe(92350);
    expect(result.totalSelfEmploymentTax).toBe(14129.55);
    expect(result.deductiblePortion).toBe(7064.78);
  });
});
