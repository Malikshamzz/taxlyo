import {
  runIncomeComparison,
  type IncomeComparisonTier,
} from "@/features/tax-engine/calculators/comparisons/income-comparison";
import {
  runScenarioComparison,
  type ScenarioComparisonItem,
} from "@/features/tax-engine/calculators/comparisons/scenario-comparison";
import {
  runStateTaxComparison,
  type StateComparisonItem,
} from "@/features/tax-engine/calculators/comparisons/state-comparison";
import { TaxEngineOrchestrator } from "./orchestrator";
import { createCalculationTrace, type TraceableCalculation } from "./traceability";
import type { TaxProfile } from "./profile";

export interface ComparisonServiceResult {
  incomeComparisons: IncomeComparisonTier[];
  scenarioComparisons: ScenarioComparisonItem[];
  stateComparisons: StateComparisonItem[];
}

export class ComparisonService {
  static compare(profile: TaxProfile): TraceableCalculation<ComparisonServiceResult> {
    const calculation = TaxEngineOrchestrator.calculate(profile).result;
    const stateComparisons = runStateTaxComparison(
      calculation.grossIncome,
      calculation.taxableIncome,
      profile.filingStatus
    );
    const scenarioComparisons = runScenarioComparison(
      calculation.grossIncome,
      profile.deductions.reduce((sum, deduction) => sum + deduction.amount, 0),
      profile.filingStatus,
      profile.state
    );
    const incomeComparisons = runIncomeComparison(
      calculation.grossIncome,
      calculation.taxableIncome,
      profile.filingStatus,
      profile.state
    );

    return {
      result: {
        incomeComparisons,
        scenarioComparisons,
        stateComparisons,
      },
      trace: createCalculationTrace(profile, {
        formulas: [
          "State comparisons reuse the same taxable income baseline across supported states.",
          "Entity comparisons reuse the same gross income and deduction baseline.",
        ],
      }),
    };
  }
}
