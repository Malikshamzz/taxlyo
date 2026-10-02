import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  calculateFederalAdjustmentsAccuracy,
  calculateFederalItemizedAccuracy,
  calculateFederalScheduleCAccuracy,
  FEDERAL_ADJUSTMENTS_PHASE4_RESEARCH_REGRESSION_SNAPSHOT,
  FEDERAL_ITEMIZED_PHASE5_RESEARCH_REGRESSION_SNAPSHOT,
  FEDERAL_SCHEDULE_C_PHASE3_RESEARCH_REGRESSION_SNAPSHOT,
  type TaxResearchRegressionSnapshot,
} from '@/engines/tax/accuracy';
import { FEDERAL_ADJUSTMENTS_PHASE4_SCENARIO_DRAFTS } from '@/engines/tax/accuracy/federal-adjustments-scenario-inputs';
import { FEDERAL_ITEMIZED_PHASE5_SCENARIO_DRAFTS } from '@/engines/tax/accuracy/federal-itemized-scenario-inputs';
import { FEDERAL_SCHEDULE_C_PHASE3_SCENARIO_DRAFTS } from '@/engines/tax/accuracy/federal-schedule-c-scenario-inputs';
import { createDeterministicFingerprint, stableSerialize } from '@/engines/tax/accuracy/integrity';

interface ScenarioDraft<TInput> {
  readonly id: string;
  readonly input: TInput;
}

interface RegressionCalculation {
  readonly status: string;
  readonly outputs: unknown;
  readonly blockers: readonly string[];
  readonly warnings: readonly string[];
  readonly trace?: unknown;
}

function outputSha256(value: unknown): string {
  return createHash('sha256').update(stableSerialize(value)).digest('hex');
}

function matrixSnapshot<TInput>(
  drafts: readonly ScenarioDraft<TInput>[],
  calculate: (input: TInput) => RegressionCalculation,
) {
  return drafts.map((draft) => {
    const calculation = calculate(draft.input);
    return {
      id: draft.id,
      input: createDeterministicFingerprint(draft.input),
      status: calculation.status,
      outputs: calculation.outputs,
      blockers: calculation.blockers,
      warnings: calculation.warnings,
      trace: calculation.trace,
    };
  });
}

function expectUnreviewedEngineSnapshot(
  snapshot: TaxResearchRegressionSnapshot,
  matrix: readonly unknown[],
): void {
  expect(snapshot.provenance).toBe('engine_snapshot_unreviewed');
  expect(snapshot.releaseEvidence).toBe('not_independent_not_source_backed');
  expect(snapshot.scenarioCount).toBe(matrix.length);
  expect(snapshot.snapshotSha256).toBe(outputSha256(matrix));
}

describe('Phase 3-5 research regression snapshots', () => {
  it('locks the complete Phase 3 Schedule C draft matrix without treating it as release evidence', () => {
    expectUnreviewedEngineSnapshot(
      FEDERAL_SCHEDULE_C_PHASE3_RESEARCH_REGRESSION_SNAPSHOT,
      matrixSnapshot(FEDERAL_SCHEDULE_C_PHASE3_SCENARIO_DRAFTS, calculateFederalScheduleCAccuracy),
    );
  });

  it('locks the complete Phase 4 adjustments draft matrix without treating it as release evidence', () => {
    expectUnreviewedEngineSnapshot(
      FEDERAL_ADJUSTMENTS_PHASE4_RESEARCH_REGRESSION_SNAPSHOT,
      matrixSnapshot(FEDERAL_ADJUSTMENTS_PHASE4_SCENARIO_DRAFTS, calculateFederalAdjustmentsAccuracy),
    );
  });

  it('locks the complete Phase 5 itemized-deductions draft matrix without treating it as release evidence', () => {
    expectUnreviewedEngineSnapshot(
      FEDERAL_ITEMIZED_PHASE5_RESEARCH_REGRESSION_SNAPSHOT,
      matrixSnapshot(FEDERAL_ITEMIZED_PHASE5_SCENARIO_DRAFTS, calculateFederalItemizedAccuracy),
    );
  });
});
