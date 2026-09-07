import {
  calculateQuarterlyEstimates,
  type QuarterlyEstimatesInput,
} from "@/features/tax-engine/calculators/projections/quarterly-estimates";
import {
  generateAnnualForecast,
  type AnnualForecastItem,
} from "@/features/tax-engine/calculators/projections/annual-forecast";
import type { EstimatedQuarterlyPayment } from "@/features/tax-engine/types/projection-result";
import { TaxEngineOrchestrator } from "./orchestrator";
import { createCalculationTrace, type TraceableCalculation } from "./traceability";
import type { TaxProfile } from "./profile";

export interface ProjectionServiceResult {
  quarterlyPaymentAmount: number | null;
  safeHarborTotal: number | null;
  paymentSchedule: EstimatedQuarterlyPayment[];
  paymentDeterminationStatus: "needs_review";
  paymentReviewReasons: readonly string[];
  annualForecast: AnnualForecastItem[];
}

export class ProjectionService {
  static project(profile: TaxProfile): TraceableCalculation<ProjectionServiceResult> {
    const calculation = TaxEngineOrchestrator.calculate(profile).result;
    const quarterlyInput: QuarterlyEstimatesInput = {
      projectedTaxLiability: calculation.totalTaxLiability,
      lastYearTaxLiability: profile.lastYearTaxLiability ?? 0,
      grossIncome: calculation.grossIncome,
    };

    const quarterly = calculateQuarterlyEstimates(quarterlyInput);
    const annualForecast = generateAnnualForecast(
      {
        baseIncome: calculation.grossIncome,
        baseDeductions: calculation.totalDeductions,
        growthRate: profile.growthRate ?? 0.05,
        baseFederalTax: calculation.federalTax.grossTax,
        baseStateTax: calculation.stateTax.grossTax,
        baseSeTax: calculation.selfEmploymentTax.totalSelfEmploymentTax,
      },
      3
    );

    return {
      result: {
        quarterlyPaymentAmount: quarterly.quarterlyPaymentAmount,
        safeHarborTotal: quarterly.safeHarborTotal,
        paymentSchedule: quarterly.paymentSchedule,
        paymentDeterminationStatus: quarterly.determinationStatus,
        paymentReviewReasons: quarterly.reviewReasons,
        annualForecast,
      },
      trace: createCalculationTrace(profile, {
        formulas: [
          "Forecast income and deductions compound by the profile growth rate.",
          "Quarterly payment amounts are withheld until a source-reconciled estimated-tax worksheet is available.",
        ],
      }),
    };
  }
}
