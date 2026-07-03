import type { StateCode, StateTaxRuleSet2026 } from '@/data/tax/2026/states/income-tax';
import type { TaxRuleReference, TaxYear } from '@/data/tax';
import type { FederalTaxIntelligenceResult } from '@/engines/federal';
import type { ScenarioDetectionProfile } from '@/engines/scenarios';
import type { FilingStatus } from '@/features/tax-engine/constants/federal-brackets';

export type StateIntelligenceEngineId =
  | 'state_rule_registry'
  | 'residency'
  | 'multi_state_allocation'
  | 'reciprocity'
  | 'state_deductions'
  | 'state_credits'
  | 'local_tax'
  | 'filing_requirement'
  | 'form_mapping'
  | 'validation'
  | 'relocation'
  | 'future_simulation'
  | 'confidence'
  | 'audit';

export type StateValidationStatus = 'valid' | 'warning' | 'error';

export interface StateRuleRegistryEntry {
  stateCode: StateCode;
  stateName: string;
  taxYear: TaxYear;
  version: string;
  ruleSet: StateTaxRuleSet2026;
  residencyRules: string[];
  filingRequirementRules: string[];
  deductionRules: string[];
  creditRules: string[];
  formRules: string[];
  sourceReferences: TaxRuleReference[];
}

export interface StateIncomeAllocationInput {
  stateCode: StateCode;
  income: number;
  incomeType?: 'w2' | 'business' | 'rental' | 'partnership' | 'remote_work' | 'investment' | 'retirement' | 'other';
  allocationPercent?: number;
  locality?: string | null;
  residencyType?: 'resident' | 'part_year_resident' | 'nonresident';
  workStateCode?: StateCode;
  residentStateCode?: StateCode;
  longTermCapitalGains?: number;
  credits?: number;
}

export interface StateIntelligenceFacts {
  taxYear?: TaxYear;
  filingStatus?: FilingStatus;
  grossIncome?: number;
  federalAgi?: number;
  federalTaxableIncome?: number;
  payrollWages?: number;
  longTermCapitalGains?: number;
  primaryState?: StateCode;
  allocations?: StateIncomeAllocationInput[];
  relocationTargets?: StateCode[];
  projectionYears?: number[];
}

export interface StateIntelligenceInput {
  profile?: ScenarioDetectionProfile;
  federal?: FederalTaxIntelligenceResult;
  facts?: StateIntelligenceFacts;
}

export interface StateResidencyResult {
  stateCode: StateCode;
  residencyType: 'resident' | 'part_year_resident' | 'nonresident';
  allocationPercent: number;
  startDate?: string;
  endDate?: string | null;
  isDomicile: boolean;
  workedInState: boolean;
  locality?: string | null;
}

export interface StateAllocationResult {
  stateCode: StateCode;
  allocatedIncome: number;
  incomeType: StateIncomeAllocationInput['incomeType'];
  allocationPercent: number;
  locality?: string | null;
  residencyType: StateResidencyResult['residencyType'];
  reciprocityApplied: boolean;
  taxableStateCode: StateCode;
  explanation: string;
}

export interface StateAuditRecord {
  id: string;
  engine: StateIntelligenceEngineId;
  stateCode?: StateCode;
  inputs: Record<string, unknown>;
  ruleReferences: TaxRuleReference[];
  formulaLogic: string[];
  outputs: Record<string, unknown>;
  validationStatus: StateValidationStatus;
  confidenceScore: number;
}

export interface StateValidationIssue {
  id: string;
  severity: StateValidationStatus;
  stateCode?: StateCode;
  message: string;
}

export interface StateOutput {
  stateCode: StateCode;
  stateName: string;
  stateTaxLiability: number;
  effectiveStateTaxRate: number;
  creditsApplied: number;
  deductionsApplied: number;
  filingRequirements: string[];
  requiredForms: string[];
  confidenceScore: number;
  missingInformation: string[];
  validationStatus: StateValidationStatus;
  taxableIncome: number;
  stateIncomeTax: number;
  localTax: number;
  payrollTax: number;
  capitalGainsTax: number;
  residency: StateResidencyResult;
  allocations: StateAllocationResult[];
  deductions: string[];
  credits: string[];
  auditTrail: StateAuditRecord[];
}

export interface StateRelocationProjection {
  fromState: StateCode;
  toState: StateCode;
  years: number;
  annualTaxDifference: number;
  projectedDifference: number;
  filingComplexityDelta: number;
  residencyRisk: StateValidationStatus;
}

export interface StateSimulationResult {
  stateCode: StateCode;
  projectedTaxLiability: number;
  projectedEffectiveRate: number;
  assumptions: string[];
}

export interface StateSurfaceOutputs {
  stateCompare: {
    rows: Array<{
      stateCode: StateCode;
      stateName: string;
      totalTax: number;
      effectiveRate: number;
      localTax: number;
      creditsApplied: number;
      filingComplexity: number;
      confidenceScore: number;
    }>;
  };
  dashboard: {
    totalStateTax: number;
    stateCount: number;
    highestRiskState?: StateCode;
    averageConfidence: number;
  };
  simulations: {
    futureStateSimulations: StateSimulationResult[];
    relocationProjections: StateRelocationProjection[];
  };
  reports: {
    summaryLines: string[];
    auditTrailIds: string[];
  };
  taxReturns: {
    formQueue: string[];
    filingStates: StateCode[];
    validationIssues: StateValidationIssue[];
  };
}

export interface StateIntelligenceSummary {
  taxYear: TaxYear;
  registryVersion: string;
  states: StateOutput[];
  residency: StateResidencyResult[];
  allocations: StateAllocationResult[];
  validation: {
    status: StateValidationStatus;
    issues: StateValidationIssue[];
  };
  confidenceScore: number;
  auditTrail: StateAuditRecord[];
  surfaces: StateSurfaceOutputs;
  totals: {
    totalStateTaxLiability: number;
    totalLocalTax: number;
    totalCreditsApplied: number;
    totalDeductionsApplied: number;
  };
}
