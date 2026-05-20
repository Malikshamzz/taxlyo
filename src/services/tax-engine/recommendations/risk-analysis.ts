import type { TaxCalculationResult } from "@/features/tax-engine/types/tax-result";
import type { TaxProfile } from "../profile";
import type { CalculationConfidence } from "../traceability";
import type { TaxRiskLevel } from "../structured-output";

export interface RiskSignal {
  id: string;
  label: string;
  severity: TaxRiskLevel;
  value: number | string | boolean;
}

export interface RiskAnalysisResult {
  riskLevel: TaxRiskLevel;
  confidence: CalculationConfidence;
  signals: RiskSignal[];
}

export function analyzeTaxRisk(
  profile: TaxProfile,
  calculation: TaxCalculationResult,
  confidence: CalculationConfidence
): RiskAnalysisResult {
  const signals: RiskSignal[] = [];

  if (profile.deductions.length === 0) {
    signals.push({
      id: "missing-deductions",
      label: "No deductions supplied",
      severity: "medium",
      value: true,
    });
  }

  if (calculation.effectiveTaxRate > 0.35) {
    signals.push({
      id: "high-effective-rate",
      label: "High effective tax rate",
      severity: "high",
      value: calculation.effectiveTaxRate,
    });
  }

  if (calculation.selfEmploymentTax.totalSelfEmploymentTax > 12000) {
    signals.push({
      id: "high-self-employment-tax",
      label: "High self-employment tax exposure",
      severity: "medium",
      value: calculation.selfEmploymentTax.totalSelfEmploymentTax,
    });
  }

  if (profile.quarterlyPayments.length === 0 && calculation.totalTaxLiability > 1000) {
    signals.push({
      id: "missing-quarterly-history",
      label: "Quarterly payment history missing",
      severity: "medium",
      value: calculation.totalTaxLiability,
    });
  }

  const hasHighSeverity = signals.some((signal) => signal.severity === "high");
  const hasMediumSeverity = signals.some((signal) => signal.severity === "medium");
  const riskLevel: TaxRiskLevel = hasHighSeverity ? "high" : hasMediumSeverity ? "medium" : "low";

  return {
    riskLevel,
    confidence,
    signals,
  };
}
