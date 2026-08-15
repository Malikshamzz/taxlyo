import { describe, expect, it } from 'vitest';
import {
  FEDERAL_SENIOR_DEDUCTION_GOLDEN_SCENARIOS,
  runFederalSeniorDeductionGoldenSuite,
  validateFederalSeniorDeductionGoldenScenarios,
} from '../src/engines/tax';

describe('Phase 1 enhanced senior deduction boundaries', () => {
  it('runs the 2025/2026 Schedule 1-A MAGI boundaries and rejects an implicit cents policy', () => {
    expect(validateFederalSeniorDeductionGoldenScenarios()).toEqual([]);
    expect(FEDERAL_SENIOR_DEDUCTION_GOLDEN_SCENARIOS).toHaveLength(8);
    expect(runFederalSeniorDeductionGoldenSuite().filter((result) => !result.passed)).toEqual([]);
  });
});
