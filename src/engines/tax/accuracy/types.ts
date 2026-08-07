import type { TaxJurisdiction } from '@/shared/types/domain';

/**
 * A source classification, not a substitute for jurisdiction-specific tax review.
 * `irs_faq_reference` can inform research but cannot be the only authority for a
 * released calculation rule.
 */
export type TaxAuthorityType =
  | 'us_code'
  | 'treasury_regulation'
  | 'irs_form_instruction'
  | 'irs_publication'
  | 'irs_revenue_procedure'
  | 'irs_revenue_ruling'
  | 'irs_notice'
  | 'ssa_publication'
  | 'state_statute'
  | 'state_regulation'
  | 'state_revenue_guidance'
  | 'court_decision'
  | 'irs_faq_reference';

export type TaxRulePackageStatus =
  | 'draft'
  | 'in_review'
  | 'approved'
  | 'released'
  | 'deprecated'
  | 'withdrawn';

export type TaxRuleApprovalRole =
  | 'tax_reviewer'
  | 'engineering_reviewer'
  | 'release_approver';

export type TaxCalculationSupportBand =
  | 'supported'
  | 'limited'
  | 'needs_review'
  | 'unsupported';

export interface TaxAuthorityCitation {
  id: string;
  authorityType: TaxAuthorityType;
  title: string;
  canonicalUrl: string;
  /** Section, form line, worksheet step, page, paragraph, or case holding. */
  locator: string;
  jurisdiction: TaxJurisdiction;
  publishedAt?: string;
  retrievedAt: string;
  /** Hash of the retrieved source artifact or immutable source snapshot. */
  contentSha256: string;
  effectiveStart?: string;
  effectiveEnd?: string;
  supersedes?: string[];
  /** True for references that may not independently authorize executable logic. */
  referenceOnly?: boolean;
}

export interface TaxRulePackageApproval {
  role: TaxRuleApprovalRole;
  actorId: string;
  approvedAt: string;
}

export interface TaxRuleTestEvidence {
  unitTests: string[];
  officialExamples: string[];
  /** Required only when no suitable official example exists; requires tax review. */
  officialExamplesUnavailableReason?: string;
  goldenScenarios: string[];
  crossYearTests: string[];
  stateTests?: string[];
  worksheetTests?: string[];
}

/**
 * The immutable metadata that must accompany any law-sensitive rule package.
 * The implementation itself remains in pure TypeScript worksheet/calculator modules.
 */
export interface TaxRulePackageManifest {
  id: string;
  version: string;
  status: TaxRulePackageStatus;
  jurisdiction: TaxJurisdiction;
  taxYear: number;
  effectiveStart: string;
  effectiveEnd?: string;
  ruleIds: string[];
  appliesWhen: string[];
  produces: string[];
  dependencies: string[];
  affectedWorksheets?: string[];
  affectedForms?: string[];
  authorities: TaxAuthorityCitation[];
  implementation: {
    module: string;
    exportName: string;
    calculationRevision: string;
    precisionPolicy: string;
  };
  testEvidence: TaxRuleTestEvidence;
  authorId: string;
  approvals: TaxRulePackageApproval[];
}

export interface TaxRulePackageReleaseAssessment {
  decision: 'eligible' | 'blocked';
  blockers: string[];
  warnings: string[];
}

/**
 * Evidence required to label one actual calculation result, rather than a rule
 * package, as supported for the taxpayer's facts.
 */
export interface TaxCalculationEvidence {
  scenarioCovered: boolean;
  materialFactsComplete: boolean;
  allAppliedRulesReleased: boolean;
  worksheetsComplete: boolean;
  formLinesReconciled: boolean;
  deterministicReplayPassed: boolean;
  reviewRequired?: boolean;
  additionalReasons?: string[];
}

export interface TaxCalculationSupportAssessment {
  band: TaxCalculationSupportBand;
  reasons: string[];
}
