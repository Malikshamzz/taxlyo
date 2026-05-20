import { describe, expect, it } from "vitest";
import { calculateQuarterlyEstimates } from "../src/features/tax-engine/calculators/projections";
import { deterministicHash, memoizeDeterministic } from "../src/services/tax-engine/cache";

describe("projection and cache golden cases", () => {
  it("calculates standard quarterly safe harbor payments", () => {
    const result = calculateQuarterlyEstimates({
      projectedTaxLiability: 20000,
      lastYearTaxLiability: 18000,
      grossIncome: 100000,
    });

    expect(result.safeHarborTotal).toBe(18000);
    expect(result.quarterlyPaymentAmount).toBe(4500);
    expect(result.paymentSchedule).toHaveLength(4);
  });

  it("applies high-income safe harbor comparison", () => {
    const result = calculateQuarterlyEstimates({
      projectedTaxLiability: 65000,
      lastYearTaxLiability: 60000,
      grossIncome: 250000,
    });

    expect(result.safeHarborTotal).toBe(58500);
    expect(result.quarterlyPaymentAmount).toBe(14625);
  });

  it("creates deterministic hashes independent of object key order", () => {
    expect(deterministicHash({ b: 2, a: 1 })).toBe(deterministicHash({ a: 1, b: 2 }));
  });

  it("serves memoized deterministic calculations under 100ms", () => {
    const memoized = memoizeDeterministic((input: { value: number }) => input.value * 2);
    memoized({ value: 21 });

    const startedAt = performance.now();
    expect(memoized({ value: 21 })).toBe(42);
    const elapsed = performance.now() - startedAt;

    expect(elapsed).toBeLessThan(100);
  });
});
