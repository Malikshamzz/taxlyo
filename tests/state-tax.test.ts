import { describe, expect, it } from "vitest";
import { calculateMultiStateIncomeTax, calculateStateIncomeTax, getSupportedStateCodes, resolveReciprocity } from "../src/features/tax-engine/calculators/state";
import { runStateTaxComparison } from "../src/features/tax-engine/calculators/comparisons/state-comparison";

describe("state tax golden cases", () => {
  it("calculates California low-income bracket", () => {
    const result = calculateStateIncomeTax(10000, "CA", "single");

    expect(result.grossTax).toBe(100);
    expect(result.marginalRate).toBe(0.01);
  });

  it("returns zero for no-income-tax states", () => {
    expect(calculateStateIncomeTax(100000, "TX", "single").grossTax).toBe(0);
    expect(calculateStateIncomeTax(100000, "FL", "single").grossTax).toBe(0);
    expect(calculateStateIncomeTax(100000, "WA", "single").grossTax).toBe(0);
  });

  it("sorts multi-state comparison by lowest total state taxes", () => {
    const result = runStateTaxComparison(100000, 80000, "single");

    expect(result).toHaveLength(51);
    expect(result[0].totalStateTaxes).toBe(0);
    expect(result.some((state) => state.stateCode === "CA" && state.totalStateTaxes > 0)).toBe(true);
    expect(result.some((state) => state.stateCode === "NY" && state.totalStateTaxes > 0)).toBe(true);
  });

  it("registers all states and DC", () => {
    expect(getSupportedStateCodes()).toHaveLength(51);
  });

  it("calculates Washington capital gains excise when capital gains are supplied", () => {
    const result = calculateStateIncomeTax(0, "WA", "single", {
      longTermCapitalGains: 500000,
    });

    expect(result.grossTax).toBe(16100);
    expect(result.capitalGainsTax).toBe(16100);
  });

  it("supports reciprocity and multi-state allocations", () => {
    const reciprocity = resolveReciprocity("PA", "NJ");
    expect(reciprocity.hasReciprocity).toBe(true);
    expect(reciprocity.taxableState).toBe("PA");

    const result = calculateMultiStateIncomeTax(
      [
        { stateCode: "CA", income: 60000 },
        { stateCode: "NY", income: 40000, locality: "NYC" },
      ],
      "single",
    );

    expect(result.states).toHaveLength(2);
    expect(result.totalStateTax).toBeGreaterThan(0);
    expect(result.totalLocalTax).toBeGreaterThan(0);
  });
});
