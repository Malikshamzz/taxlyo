import type { AIReadyTaxOutput, BusinessEntity, TaxProfile } from "@/services/tax-engine";
import type { QuarterlyPaymentPreference } from "@/entities/tax-profile/defaults";

export type SimulationScenarioType =
  | "baseline"
  | "income_growth"
  | "relocation"
  | "deduction_optimization"
  | "retirement"
  | "quarterly"
  | "business_structure"
  | "contractor_vs_employee";

export interface ScenarioMatrixOptions {
  incomeGrowthRates: number[];
  relocationStates: string[];
  deductionIncreaseRates: number[];
  retirementContributions: number[];
  businessStructures: BusinessEntity[];
  includeQuarterlyForecast: boolean;
  includeContractorVsEmployee: boolean;
  quarterlyPaymentPreference?: QuarterlyPaymentPreference;
}

export interface ScenarioDelta {
  totalTax: number;
  federalTax: number;
  stateTax: number;
  selfEmploymentTax: number;
  effectiveRate: number;
  netAfterTaxIncome: number;
}

export interface SimulationScenarioSnapshot {
  id: string;
  name: string;
  scenarioType: SimulationScenarioType;
  createdAt: string;
  profile: TaxProfile;
  output: AIReadyTaxOutput;
  deltaFromBaseline: ScenarioDelta;
  assumptions: string[];
  warnings: string[];
}

export interface ScenarioMatrixComparisonRow {
  id: string;
  scenario: string;
  scenarioType: SimulationScenarioType;
  totalTax: number;
  taxDelta: number;
  netAfterTaxIncome: number;
  netDelta: number;
  effectiveRate: number;
  state: string;
  entityType: BusinessEntity;
}

export interface ScenarioMatrixResult {
  generatedAt: string;
  baseline: SimulationScenarioSnapshot;
  snapshots: SimulationScenarioSnapshot[];
  comparisonRows: ScenarioMatrixComparisonRow[];
  bestTaxOutcome: SimulationScenarioSnapshot;
  bestNetIncomeOutcome: SimulationScenarioSnapshot;
  verification: {
    status: 'planning_only';
    message: string;
    requiresCanonicalProfileReview: true;
  };
  assumptions: string[];
}
