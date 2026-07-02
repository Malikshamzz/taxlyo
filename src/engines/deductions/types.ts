import type { ScenarioDetectionProfile, ScenarioDetectionSummary } from '@/engines/scenarios';

export type DeductionCategory =
  | 'personal'
  | 'itemized'
  | 'above_the_line'
  | 'self_employed'
  | 'business'
  | 'industry_specific'
  | 'rental_property'
  | 'investment'
  | 'crypto'
  | 'retirement'
  | 'education'
  | 'healthcare'
  | 'energy'
  | 'state_specific';

export type DeductionEligibilityStatus = 'eligible' | 'potential' | 'needs_info' | 'not_eligible';
export type DeductionEvidenceStatus = 'verified' | 'uploaded' | 'self_reported' | 'missing';
export type DeductionConfidenceBand = 'high' | 'medium' | 'low';
export type DeductionRiskLevel = 'low' | 'medium' | 'high';

export interface DeductionAuthority {
  id: string;
  title: string;
  url: string;
  authorityType: 'irs' | 'state' | 'internal';
}

export interface DeductionEligibilityRule {
  id: string;
  description: string;
  profileSignal?: string;
  scenarioIds?: string[];
}

export interface DeductionEvidenceRequirement {
  id: string;
  label: string;
  required: boolean;
}

export interface DeductionStateVariation {
  stateCode: string;
  label: string;
  treatment: 'conforms' | 'decouples' | 'state_only' | 'review';
  notes: string[];
}

export interface DeductionRiskThresholds {
  highAmountToIncomeRatio?: number;
  mediumAmountToIncomeRatio?: number;
  missingEvidenceRisk?: DeductionRiskLevel;
  auditTags: string[];
}

export interface DeductionDefinition {
  id: string;
  name: string;
  category: DeductionCategory;
  irsAuthority: DeductionAuthority[];
  eligibilityRules: DeductionEligibilityRule[];
  scenarioMapping: string[];
  requiredForms: string[];
  requiredEvidence: DeductionEvidenceRequirement[];
  stateVariations: DeductionStateVariation[];
  riskThresholds: DeductionRiskThresholds;
  keywords: string[];
  defaultEstimatedAmountCents: number;
  defaultTaxBenefitRate: number;
  optimizationGroup?: 'home_office' | 'vehicle' | 'retirement' | 'itemized_vs_standard' | 'depreciation';
  stateCode?: string;
}

export interface DeductionEvidenceRecord {
  deductionId: string;
  evidenceId: string;
  status: DeductionEvidenceStatus;
  amountCents?: number;
  source?: 'document' | 'bank_feed' | 'user' | 'estimate' | 'state_dataset';
  updatedAt?: string;
}

export interface DeductionClaimInput {
  deductionId: string;
  amountCents: number;
  description?: string;
}

export interface DeductionOptimizationInput {
  homeOffice?: {
    officeSquareFeet?: number;
    totalSquareFeet?: number;
    actualExpenseCents?: number;
  };
  vehicle?: {
    businessMiles?: number;
    actualExpenseCents?: number;
    standardMileageRateCents?: number;
  };
  retirement?: {
    annualContributionCents?: number;
    potentialContributionCents?: number;
  };
}

export interface DeductionDiscoveryInput {
  profile: ScenarioDetectionProfile;
  scenarios?: ScenarioDetectionSummary;
  evidence?: DeductionEvidenceRecord[];
  claimedDeductions?: DeductionClaimInput[];
  optimization?: DeductionOptimizationInput;
}

export interface DeductionOpportunity {
  type: 'missing_amount' | 'missing_evidence' | 'optimization' | 'state_review';
  message: string;
  estimatedSavingsCents: number;
}

export interface DeductionOptimizationResult {
  group: DeductionDefinition['optimizationGroup'];
  recommendation: string;
  estimatedBestAmountCents: number;
  alternatives: Array<{
    label: string;
    amountCents: number;
  }>;
}

export interface DeductionDiscoveryResult {
  deductionId: string;
  deductionName: string;
  category: DeductionCategory;
  eligibilityStatus: DeductionEligibilityStatus;
  confidenceScore: number;
  confidenceBand: DeductionConfidenceBand;
  riskScore: number;
  riskLevel: DeductionRiskLevel;
  estimatedSavingsCents: number;
  requiredEvidence: Array<DeductionEvidenceRequirement & { status: DeductionEvidenceStatus }>;
  missingInformation: string[];
  associatedForms: string[];
  opportunities: DeductionOpportunity[];
  optimization?: DeductionOptimizationResult;
  stateVariations: DeductionStateVariation[];
  scenarioIds: string[];
}

export interface DeductionKnowledgeGraph {
  nodes: {
    deductions: string[];
    scenarios: string[];
    forms: string[];
    evidence: string[];
    states: string[];
    authorities: string[];
  };
  edges: Array<{
    from: string;
    to: string;
    type: 'maps_to_scenario' | 'requires_form' | 'requires_evidence' | 'has_state_variation' | 'cites_authority';
  }>;
}

export interface DeductionSurfaceOutput {
  dashboard: {
    availableCount: number;
    needsInfoCount: number;
    highRiskCount: number;
    estimatedSavingsCents: number;
    topOpportunities: DeductionOpportunity[];
  };
  deductions: {
    discovered: DeductionDiscoveryResult[];
    eligible: DeductionDiscoveryResult[];
    needsInfo: DeductionDiscoveryResult[];
    highRisk: DeductionDiscoveryResult[];
  };
  reports: {
    summaryLines: string[];
    evidenceGaps: string[];
    optimizationSummary: string[];
  };
  simulations: {
    scenarioAdjustments: Array<{
      deductionId: string;
      label: string;
      estimatedSavingsCents: number;
    }>;
  };
  taxReturns: {
    formQueue: string[];
    evidenceChecklist: string[];
    reviewFlags: string[];
  };
}

export interface DeductionDiscoverySummary {
  registryVersion: string;
  taxYear: number;
  results: DeductionDiscoveryResult[];
  knowledgeGraph: DeductionKnowledgeGraph;
  surfaces: DeductionSurfaceOutput;
  totals: {
    eligibleCount: number;
    potentialCount: number;
    needsInfoCount: number;
    highRiskCount: number;
    estimatedSavingsCents: number;
    missingEvidenceCount: number;
  };
}
