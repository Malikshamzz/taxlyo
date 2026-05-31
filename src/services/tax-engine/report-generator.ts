import type { AIReadyTaxOutput } from "./structured-output";
import type { TaxProfile } from "./profile";
import { runTaxCalculationPipeline } from "./pipeline";
import { getTaxDatasetVersionSnapshot, type TaxDatasetVersion } from "@/data/tax";
import { createCalculationTrace } from "./traceability";

export interface TaxEngineReport {
  metadata: {
    taxYear: number;
    generatedAt: string;
    dataSource: string;
    calculationVersion: string;
    federalVersion: string;
    stateVersion: string;
  };
  inputs: {
    state: string;
    entityType: string;
    filingStatus: string;
    incomeSources: TaxProfile["incomeSources"];
    deductions: TaxProfile["deductions"];
    quarterlyPayments: TaxProfile["quarterlyPayments"];
    goals: TaxProfile["goals"];
  };
  assumptions: string[];
  formulas: string[];
  dataSources: TaxDatasetVersion["sources"];
  summary: {
    taxYear: number;
    state: string;
    entityType: string;
    filingStatus: string;
    totalTaxLiability: number;
    effectiveRate: number;
    confidence: string;
    riskLevel: string;
  };
  recommendations: AIReadyTaxOutput["recommendations"];
  savingsOpportunities: AIReadyTaxOutput["estimatedSavings"];
  comparisonAnalysis: AIReadyTaxOutput["comparisonData"];
}

export function generateTaxEngineReport(
  profile: TaxProfile,
  output: AIReadyTaxOutput = runTaxCalculationPipeline(profile),
  options: { generatedAt?: string } = {},
): TaxEngineReport {
  const datasetSnapshot = getTaxDatasetVersionSnapshot(profile.taxYear, profile.state);
  const trace = createCalculationTrace(profile, {
    sources: datasetSnapshot.dataSources.map((source) => source.url),
  });

  return {
    metadata: {
      taxYear: profile.taxYear,
      generatedAt: options.generatedAt ?? new Date().toISOString(),
      dataSource: datasetSnapshot.dataSources
        .map((source) => `${source.authority}: ${source.title}`)
        .join("; "),
      calculationVersion: datasetSnapshot.calculationVersion,
      federalVersion: datasetSnapshot.federalVersion.version,
      stateVersion: datasetSnapshot.stateVersion.version,
    },
    inputs: {
      state: profile.state,
      entityType: profile.entityType,
      filingStatus: profile.filingStatus,
      incomeSources: profile.incomeSources,
      deductions: profile.deductions,
      quarterlyPayments: profile.quarterlyPayments,
      goals: profile.goals,
    },
    assumptions: trace.assumptions,
    formulas: trace.formulas,
    dataSources: datasetSnapshot.dataSources,
    summary: {
      taxYear: profile.taxYear,
      state: profile.state,
      entityType: profile.entityType,
      filingStatus: profile.filingStatus,
      totalTaxLiability: output.taxLiability.total,
      effectiveRate: output.taxLiability.effectiveRate,
      confidence: output.confidence,
      riskLevel: output.riskLevel,
    },
    recommendations: output.recommendations,
    savingsOpportunities: output.estimatedSavings,
    comparisonAnalysis: output.comparisonData,
  };
}
