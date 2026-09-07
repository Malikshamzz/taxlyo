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
    numericPlanningResultAvailable: boolean;
    totalTaxLiability: number | null;
    effectiveRate: number | null;
    confidence: string;
    riskLevel: string;
    calculationScope: AIReadyTaxOutput["calculationScope"]["status"];
    filingReady: boolean;
    disclosure: string;
  };
  recommendations: AIReadyTaxOutput["recommendations"];
  savingsOpportunities: AIReadyTaxOutput["estimatedSavings"] | null;
  comparisonAnalysis: AIReadyTaxOutput["comparisonData"] | null;
}

export function generateTaxEngineReport(
  profile: TaxProfile,
  output: AIReadyTaxOutput = runTaxCalculationPipeline(profile),
  options: { generatedAt?: string } = {},
): TaxEngineReport {
  const datasetSnapshot = getTaxDatasetVersionSnapshot(profile.taxYear, profile.state);
  const numericPlanningResultAvailable = output.calculationScope.numericPlanningResultAvailable;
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
      state: numericPlanningResultAvailable ? profile.state : "not_determined",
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
      state: numericPlanningResultAvailable ? profile.state : "not_determined",
      entityType: profile.entityType,
      filingStatus: profile.filingStatus,
      numericPlanningResultAvailable,
      totalTaxLiability: numericPlanningResultAvailable ? output.taxLiability.total : null,
      effectiveRate: numericPlanningResultAvailable ? output.taxLiability.effectiveRate : null,
      confidence: output.confidence,
      riskLevel: output.riskLevel,
      calculationScope: output.calculationScope.status,
      filingReady: output.calculationScope.filingReady,
      disclosure: output.calculationScope.filingReady
        ? "This calculation has passed the configured filing-readiness boundary."
        : numericPlanningResultAvailable
          ? "Planning-only result: do not use this report to file a return, claim a deduction, or direct an estimated tax payment."
          : "Not determined: source facts have not been reconciled into supported planning inputs. This report does not contain a tax, savings, state-comparison, or payment result.",
    },
    recommendations: output.recommendations,
    savingsOpportunities: numericPlanningResultAvailable ? output.estimatedSavings : null,
    comparisonAnalysis: numericPlanningResultAvailable ? output.comparisonData : null,
  };
}
