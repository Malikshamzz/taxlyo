import { calculateDeductions } from "@/features/tax-engine/calculators/deductions";
import type { DeductionCalculationResult } from "@/features/tax-engine/types/deduction-result";
import { TaxEngineOrchestrator } from "./orchestrator";
import { createCalculationTrace, type TraceableCalculation } from "./traceability";
import type { TaxProfile } from "./profile";

export class DeductionService {
  static evaluate(profile: TaxProfile): TraceableCalculation<DeductionCalculationResult> {
    const calculation = TaxEngineOrchestrator.calculate(profile).result;
    const result = calculateDeductions({
      taxYear: profile.taxYear,
      filingStatus: profile.filingStatus,
      businessType: profile.entityType,
      claimedDeductions: profile.deductions,
      netSelfEmploymentIncome: calculation.grossIncome,
      seTaxDeductiblePortion: calculation.selfEmploymentTax.deductiblePortion,
      agiBeforeDeduction: calculation.grossIncome - calculation.selfEmploymentTax.deductiblePortion,
    });

    return {
      result,
      trace: createCalculationTrace(profile, {
        formulas: [
          "Applied deduction = greater of standard deduction or eligible itemized deductions.",
          "QBI deduction = modeled qualified business income times 20%, subject to limits.",
        ],
      }),
    };
  }
}
