import { calculateDeductions } from "@/features/tax-engine/calculators/deductions";
import type { DeductionCalculationResult } from "@/features/tax-engine/types/deduction-result";
import { TaxEngineOrchestrator } from "./orchestrator";
import { createCalculationTrace, type TraceableCalculation } from "./traceability";
import type { TaxProfile } from "./profile";

type HouseholdDeductionMetadata = {
  type?: string | null;
  amount?: string | number | null;
};

function isHouseholdDeductionMetadata(value: unknown): value is HouseholdDeductionMetadata {
  return typeof value === "object" && value !== null;
}

export class DeductionService {
  static evaluate(profile: TaxProfile): TraceableCalculation<DeductionCalculationResult> {
    const calculation = TaxEngineOrchestrator.calculate(profile).result;
    const result = calculateDeductions({
      taxYear: profile.taxYear,
      filingStatus: profile.filingStatus,
      businessType: profile.entityType,
      // Merge household assets as 'other' deductions
      claimedDeductions: (() => {
        const householdDeductions = (() => {
        const meta = profile.household_metadata;
        if (!meta) return [];
        // meta may be a JSON string or already an object/array
        let parsed: unknown[];
        if (typeof meta === 'string') {
          try {
            parsed = JSON.parse(meta) as unknown[];
          } catch {
            parsed = [];
          }
        } else if (Array.isArray(meta)) {
          parsed = meta;
        } else {
          // Unexpected format, fallback to empty
          parsed = [];
        }
        return parsed.filter(isHouseholdDeductionMetadata).map((item) => ({
          category: 'other',
          amount: Number(String(item.amount ?? 0).replace(/[^0-9.-]+/g, '')),
          description: item.type ?? null,
        }));
      })();
        return [...profile.deductions, ...householdDeductions];
      })(),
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
