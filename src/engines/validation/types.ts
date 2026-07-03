import type { TaxRuleReference, TaxYear } from '@/data/tax';
import type { DeductionDiscoverySummary } from '@/engines/deductions';
import type { FederalTaxIntelligenceResult } from '@/engines/federal';
import type { ScenarioDetectionProfile, ScenarioDetectionSummary } from '@/engines/scenarios';
import type { StateIntelligenceSummary } from '@/engines/states';

export type ValidationEngineId =
  | 'input_validation'
  | 'missing_information'
  | 'contradiction_detection'
  | 'eligibility_validation'
  | 'irs_rule_validation'
  | 'cross_form_validation'
  | 'deduction_risk'
  | 'audit_exposure'
  | 'confidence'
  | 'evidence_verification'
  | 'tax_readiness'
  | 'return_completeness'
  | 'anomaly_detection'
  | 'explainability'
  | 'analytics_dashboard';

export type ValidationSeverity = 'info' | 'warning' | 'error' | 'blocking';
export type ValidationStatus = 'valid' | 'warning' | 'error' | 'blocked';
export type AuditRiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type EvidenceVerificationStatus = 'verified' | 'uploaded' | 'self_reported' | 'missing' | 'rejected';
export type ValidationCategory =
  | 'filing_status'
  | 'dependents'
  | 'income_sources'
  | 'deductions'
  | 'credits'
  | 'state_residency'
  | 'entity_structures'
  | 'rental_data'
  | 'investment_data'
  | 'crypto_data'
  | 'forms'
  | 'evidence'
  | 'anomaly'
  | 'system';

export interface ValidationRuleDefinition {
  id: string;
  engine: ValidationEngineId;
  category: ValidationCategory;
  title: string;
  severity: ValidationSeverity;
  sourceReferences: TaxRuleReference[];
  blocksFiling: boolean;
}

export interface ValidationEvidenceRecord {
  entityType: 'identity' | 'income' | 'deduction' | 'credit' | 'rental' | 'investment' | 'crypto' | 'state' | 'form';
  entityId: string;
  label: string;
  status: EvidenceVerificationStatus;
  source?: 'document' | 'import' | 'bank_feed' | 'user' | 'estimate' | 'system';
  updatedAt?: string;
}

export interface ValidationPriorYearSnapshot {
  grossIncomeCents?: number;
  totalDeductionCents?: number;
  businessExpenseCents?: number;
  stateCodes?: string[];
  filingStatus?: string;
}

export interface ValidationAuditInput {
  profile?: ScenarioDetectionProfile;
  scenarios?: ScenarioDetectionSummary;
  deductions?: DeductionDiscoverySummary;
  federal?: FederalTaxIntelligenceResult;
  states?: StateIntelligenceSummary;
  evidence?: ValidationEvidenceRecord[];
  priorYear?: ValidationPriorYearSnapshot;
}

export interface ValidationIssue {
  id: string;
  engine: ValidationEngineId;
  category: ValidationCategory;
  severity: ValidationSeverity;
  status: ValidationStatus;
  fieldPath?: string;
  form?: string;
  message: string;
  recommendation: string;
  blocksFiling: boolean;
  confidenceImpact: number;
  auditRiskImpact: number;
  sourceReferences: TaxRuleReference[];
}

export interface ValidationAuditRecord {
  id: string;
  engine: ValidationEngineId;
  inputs: Record<string, unknown>;
  ruleReferences: TaxRuleReference[];
  checksPerformed: string[];
  outputs: Record<string, unknown>;
  validationStatus: ValidationStatus;
  confidenceScore: number;
}

export interface EvidenceVerificationSummary {
  overallStatus: EvidenceVerificationStatus;
  verifiedCount: number;
  uploadedCount: number;
  selfReportedCount: number;
  missingCount: number;
  rejectedCount: number;
  records: ValidationEvidenceRecord[];
}

export interface ExplanationStep {
  id: string;
  engine: ValidationEngineId;
  title: string;
  detail: string;
  inputs: string[];
  outputs: string[];
  confidenceScore: number;
}

export interface AuditExposureSummary {
  riskScore: number;
  riskLevel: AuditRiskLevel;
  riskFactors: string[];
  recommendedControls: string[];
}

export interface ResultValidationGuard {
  validationStatus: ValidationStatus;
  confidenceScore: number;
  readinessScore: number;
  auditRiskScore: number;
  missingInformation: string[];
  evidenceStatus: EvidenceVerificationStatus;
  explanationTrail: ExplanationStep[];
}

export interface ValidationSurfaceOutputs {
  dashboard: {
    confidenceScore: number;
    taxReadiness: number;
    auditRiskScore: number;
    auditRiskLevel: AuditRiskLevel;
    validationStatus: ValidationStatus;
    missingInformationCount: number;
    evidenceStatus: EvidenceVerificationStatus;
    filingBlocked: boolean;
  };
  simulations: {
    canRunFinalSimulations: boolean;
    warnings: string[];
    sensitivityInputs: string[];
  };
  deductions: {
    highRiskDeductionIds: string[];
    missingEvidenceDeductionIds: string[];
    blockedDeductionIds: string[];
  };
  reports: {
    summaryLines: string[];
    explanationTrailIds: string[];
    auditRecordIds: string[];
  };
  taxReturns: {
    canFile: boolean;
    filingBlockers: string[];
    formQueue: string[];
    requiredEvidence: string[];
    validationIssues: ValidationIssue[];
  };
  stateCompare: {
    canCompareStates: boolean;
    residencyWarnings: string[];
    allocationWarnings: string[];
  };
  analyticsDashboard: {
    totalIssues: number;
    issuesByEngine: Record<ValidationEngineId, number>;
    issuesByCategory: Record<ValidationCategory, number>;
    commonMissingInformation: string[];
    highRiskPatterns: string[];
  };
}

export interface ValidationAuditConfidenceSummary {
  taxYear: TaxYear;
  registryVersion: string;
  validationStatus: ValidationStatus;
  confidenceScore: number;
  readinessScore: number;
  auditRiskScore: number;
  auditRiskLevel: AuditRiskLevel;
  canFile: boolean;
  filingBlockers: string[];
  missingInformation: string[];
  validationIssues: ValidationIssue[];
  contradictionIssues: ValidationIssue[];
  eligibilityIssues: ValidationIssue[];
  evidence: EvidenceVerificationSummary;
  auditExposure: AuditExposureSummary;
  explanationTrail: ExplanationStep[];
  auditTrail: ValidationAuditRecord[];
  resultGuards: {
    federal: ResultValidationGuard;
    states: ResultValidationGuard;
    deductions: ResultValidationGuard;
    taxReturn: ResultValidationGuard;
  };
  surfaces: ValidationSurfaceOutputs;
}

