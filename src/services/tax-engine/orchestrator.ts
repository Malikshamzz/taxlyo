import { TaxSimulation } from "@/features/tax-engine/models/simulation";
import { TaxEngineService } from "@/features/tax-engine/services/tax-engine";
import type { TaxCalculationResult } from "@/features/tax-engine/types/tax-result";
import { createCalculationTrace, type TraceableCalculation } from "./traceability";
import { toSimulationInput } from "./profile-adapter";
import type { TaxProfile } from "./profile";

export class TaxEngineOrchestrator {
  static calculate(profile: TaxProfile): TraceableCalculation<TaxCalculationResult> {
    const simulation = new TaxSimulation(toSimulationInput(profile));
    const result = TaxEngineService.calculate(simulation);

    return {
      result,
      trace: createCalculationTrace(profile, {
        formulas: [
          "S-Corp simulations model 60% of net business profit as owner W-2 salary.",
          "QBI deduction is limited by taxable income and modeled phase-out rules.",
        ],
      }),
    };
  }
}
