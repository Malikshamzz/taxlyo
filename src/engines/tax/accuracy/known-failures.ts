import { deepFreeze } from './integrity';
import type { KnownFailureRegression } from './types';

/**
 * These findings are intentionally retained even before their implementation
 * scenarios exist.  A release touching an affected rule is blocked until the
 * corresponding regression becomes active and passing.
 */
export const KNOWN_TAX_ACCURACY_FAILURES: readonly KnownFailureRegression[] = deepFreeze([
  {
    id: 'REG-001',
    title: 'AMT 2026 exemption phaseout uses the statutory phaseout mechanics',
    affectedRuleIds: ['federal.2026.amt.exemption-phaseout'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
  {
    id: 'REG-002',
    title: 'OBBBA qualified tips deduction eligibility, cap, and phaseout',
    affectedRuleIds: ['federal.2026.obbba.qualified-tips-deduction'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
  {
    id: 'REG-003',
    title: 'OBBBA qualified overtime deduction eligibility, cap, and phaseout',
    affectedRuleIds: ['federal.2026.obbba.qualified-overtime-deduction'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
  {
    id: 'REG-004',
    title: 'Enhanced senior deduction eligibility, Schedule 1-A phaseout, and effective-year boundary',
    affectedRuleIds: [
      'federal.2025.deductions.enhanced-senior',
      'federal.2026.deductions.enhanced-senior',
      // Retained so edits to the pre-existing OBBBA field cannot bypass the
      // now-active regression merely by using its older identifier.
      'federal.2026.obbba.senior-deduction',
    ],
    scenarioIds: [
      'FED-FAM-SENIOR-2026-BELOW',
      'FED-FAM-SENIOR-2026-EXACT',
      'FED-FAM-SENIOR-2026-ABOVE',
      'FED-FAM-SENIOR-2026-MAXIMUM',
      'FED-FAM-SENIOR-2026-INVALID',
      'FED-FAM-SENIOR-2025-EXACT',
      'FED-FAM-SENIOR-2024-INVALID',
    ],
    status: 'active',
    origin: 'Antigravity accuracy audit; activated by Phase 1 Schedule 1-A golden regression corpus.',
  },
  {
    id: 'REG-005',
    title: '2026 SALT cap and modified adjusted gross income phaseout',
    affectedRuleIds: ['federal.2026.itemized-deductions.salt-cap'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
  {
    id: 'REG-006',
    title: 'Medical expense deduction applies the 7.5 percent AGI floor',
    affectedRuleIds: ['federal.2026.itemized-deductions.medical-expense-floor'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
  {
    id: 'REG-007',
    title: 'Mortgage interest limitation is determined from supported loan facts',
    affectedRuleIds: ['federal.2026.itemized-deductions.mortgage-interest-limitation'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
  {
    id: 'REG-008',
    title: 'Charitable contribution limitations use the applicable AGI limitation',
    affectedRuleIds: ['federal.2026.itemized-deductions.charitable-limitation'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
  {
    id: 'REG-009',
    title: 'Dependent care credit uses the statutory graduated applicable percentage',
    affectedRuleIds: ['federal.2026.credits.dependent-care'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
  {
    id: 'REG-010',
    title: 'Earned income credit phaseout applies the correct income and filing-status method',
    affectedRuleIds: ['federal.2026.credits.earned-income-credit'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
  {
    id: 'REG-011',
    title: 'SEP contribution base uses self-employed earned-income mechanics',
    affectedRuleIds: ['federal.2026.retirement.sep-contribution-base'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
  {
    id: 'REG-012',
    title: 'Saver credit income thresholds vary by filing status and tax year',
    affectedRuleIds: ['federal.2026.credits.savers-credit'],
    scenarioIds: [],
    status: 'uncovered',
    origin: 'Antigravity accuracy audit; Phase 0 regression baseline.',
  },
]);

export function validateKnownTaxAccuracyFailures(): readonly string[] {
  const errors: string[] = [];
  const ids = new Set<string>();

  for (const regression of KNOWN_TAX_ACCURACY_FAILURES) {
    if (ids.has(regression.id)) {
      errors.push(`Duplicate known-failure regression ID: ${regression.id}.`);
    }
    ids.add(regression.id);

    if (regression.affectedRuleIds.length === 0) {
      errors.push(`Known-failure regression ${regression.id} must identify affected rule IDs.`);
    }

    if (regression.status === 'active' && regression.scenarioIds.length === 0) {
      errors.push(`Active known-failure regression ${regression.id} must have scenario IDs.`);
    }
  }

  return errors;
}
