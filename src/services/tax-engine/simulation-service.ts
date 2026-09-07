import {
  SimulationEngine,
  type SimulationEngineResult,
} from "@/features/tax-engine/services/simulation-engine";
import { createCalculationTrace, type TraceableCalculation } from "./traceability";
import type { TaxProfile } from "./profile";

export class TaxSimulationService {
  static run(profile: TaxProfile): TraceableCalculation<SimulationEngineResult> {
    const result = SimulationEngine.simulate({
      incomeSources: profile.incomeSources.map((income) => ({
        type: income.type,
        amount: income.amount,
        description: income.description ?? "Tax profile income source",
      })),
      deductions: profile.deductions.map((deduction) => ({
        category: deduction.category,
        amount: deduction.amount,
        description: deduction.description ?? "Tax profile deduction",
      })),
      state: profile.state,
      businessType: profile.entityType,
      filingStatus: profile.filingStatus,
      taxYear: profile.taxYear,
      lastYearTaxLiability: profile.lastYearTaxLiability,
    });

    return {
      result,
      trace: createCalculationTrace(profile, {
        formulas: [
          "Quarterly payment amounts are withheld until source-reconciled estimated-tax worksheet facts are available.",
          "Scenario comparisons reuse the same profile income and deduction baseline.",
        ],
      }),
    };
  }
}
