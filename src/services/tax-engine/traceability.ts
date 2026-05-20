import { getProfileCompleteness, type TaxProfile } from "./profile";

export type CalculationConfidence = "low" | "medium" | "high";

export interface CalculationTrace {
  assumptions: string[];
  formulas: string[];
  sources: string[];
  confidence: CalculationConfidence;
}

export interface TraceableCalculation<T> {
  result: T;
  trace: CalculationTrace;
}

export function createCalculationTrace(
  profile: TaxProfile,
  overrides: Partial<CalculationTrace> = {}
): CalculationTrace {
  const completeness = getProfileCompleteness(profile);
  const confidence: CalculationConfidence =
    completeness >= 0.75 ? "high" : completeness >= 0.5 ? "medium" : "low";

  return {
    assumptions: [
      `Tax year ${profile.taxYear} constants are used.`,
      "Income and deduction amounts are treated as annualized USD values.",
      "State calculations use the selected resident state only.",
      ...getMissingDataAssumptions(profile),
      ...(overrides.assumptions ?? []),
    ],
    formulas: [
      "Taxable income = gross income + modeled wages - deductible SE tax - deductions.",
      "Total liability = federal income tax + state income tax + self-employment tax.",
      "Effective rate = total liability / gross income.",
      ...(overrides.formulas ?? []),
    ],
    sources: [
      "src/data/tax/2026/federal/income-tax.ts",
      "src/data/tax/2026/federal/deductions.ts",
      "src/data/tax/2026/states/income-tax.ts",
      ...(overrides.sources ?? []),
    ],
    confidence: overrides.confidence ?? confidence,
  };
}

function getMissingDataAssumptions(profile: TaxProfile): string[] {
  const assumptions: string[] = [];

  if (profile.deductions.length === 0) {
    assumptions.push("No itemized/business deductions were supplied beyond engine defaults.");
  }

  if (profile.quarterlyPayments.length === 0) {
    assumptions.push("No prior quarterly payment history was supplied.");
  }

  if (!profile.lastYearTaxLiability) {
    assumptions.push("Safe harbor projections assume no prior-year liability unless provided.");
  }

  return assumptions;
}
