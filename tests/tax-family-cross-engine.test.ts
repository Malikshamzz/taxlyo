import { describe, expect, it } from 'vitest';
import {
  FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS,
  runFederalFamilyWageGoldenSuite,
  validateFederalFamilyWageGoldenScenarios,
} from '../src/engines/tax';

describe('Phase 1 filing-status cross-engine accuracy', () => {
  it('uses Form 1040 line 16 for final years and holds 2026 family tax outputs for review', () => {
    expect(validateFederalFamilyWageGoldenScenarios()).toEqual([]);
    expect(FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS).toHaveLength(7);
    expect(Object.isFrozen(FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS)).toBe(true);
    expect(Object.isFrozen(FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS[0]?.expected)).toBe(true);

    const results = runFederalFamilyWageGoldenSuite();
    expect(results.filter((result) => !result.passed)).toEqual([]);
    expect(results.filter((result) => result.actual.status === 'supported').every((result) => {
      const trace = result.actual.trace;
      return trace ? trace.evaluatedRules.length >= 16 : false;
    })).toBe(true);
    const reviewResults = results.filter((result) => result.actual.status === 'needs_review');
    expect(reviewResults).toHaveLength(5);
    expect(reviewResults.every((result) => result.actual.blockers.join(' ').includes('draft 2026 Form 1040'))).toBe(true);
  });
});
