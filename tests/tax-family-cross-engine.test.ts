import { describe, expect, it } from 'vitest';
import {
  FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS,
  runFederalFamilyWageGoldenSuite,
  validateFederalFamilyWageGoldenScenarios,
} from '../src/engines/tax';

describe('Phase 1 filing-status cross-engine accuracy', () => {
  it('runs immutable, independently expected W-2 final-tax cases across status and tax-year boundaries', () => {
    expect(validateFederalFamilyWageGoldenScenarios()).toEqual([]);
    expect(FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS).toHaveLength(7);
    expect(Object.isFrozen(FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS)).toBe(true);
    expect(Object.isFrozen(FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS[0]?.expected)).toBe(true);

    const results = runFederalFamilyWageGoldenSuite();
    expect(results.filter((result) => !result.passed)).toEqual([]);
    expect(results.every((result) => {
      const trace = result.actual.trace;
      return trace ? trace.evaluatedRules.length >= 16 : false;
    })).toBe(true);
  });
});
