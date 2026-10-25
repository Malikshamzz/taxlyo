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

/**
 * Describes the provenance of a source digest, separately from whether the
 * source is legally sufficient for an executable rule.  A URL and a
 * hash-shaped string alone are not an immutable source snapshot.
 */
export type TaxAuthoritySourceEvidenceStatus =
  | 'unverified'
  | 'retrieved_unarchived'
  | 'verified_snapshot';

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
  /**
   * SHA-256 of the exact retrieved source bytes, when that retrieval has been
   * recorded. This is intentionally optional: an absent value must block
   * release rather than invite a fabricated placeholder.
   */
  contentSha256?: string;
  /**
   * `verified_snapshot` means a retained immutable artifact is available for
   * replay. `retrieved_unarchived` remains insufficient for release, and
   * `unverified` must never be presented as source-backed evidence.
   */
  sourceEvidenceStatus?: TaxAuthoritySourceEvidenceStatus;
  /** Stable identifier or URI of the retained immutable source artifact. */
  immutableSnapshotRef?: string;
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

/** Lifecycle of an individual tax rule, distinct from a package approval. */
export type TaxRuleLifecycleStatus =
  | 'draft'
  | 'under_review'
  | 'active'
  | 'superseded'
  | 'retired';

export type TaxAuthorityKind =
  | 'statute'
  | 'regulation'
  | 'proposed_regulation'
  | 'irs_revenue_procedure'
  | 'irs_instruction'
  | 'irs_publication'
  | 'state_statute'
  | 'state_guidance';

/**
 * A source record is deliberately more precise than a display-only URL.  An
 * authority can be versioned without changing historical scenarios.
 */
export interface TaxAccuracyAuthority {
  id: string;
  kind: TaxAuthorityKind;
  title: string;
  canonicalUrl: string;
  locator: string;
  jurisdiction: TaxJurisdiction;
  sourceVersion: string;
  publishedAt?: string;
  retrievedAt: string;
  /** Optional hash of an archived primary-source artifact, when one exists. */
  sourceSnapshotSha256?: string;
  /** Repository-relative retained source bytes used to compute sourceSnapshotSha256. */
  immutableSnapshotRef?: string;
}

export interface TaxRuleDefinition {
  id: string;
  taxYear: number;
  jurisdiction: TaxJurisdiction;
  effectiveStart: string;
  expirationDate?: string;
  version: string;
  status: TaxRuleLifecycleStatus;
  authorityIds: readonly string[];
  dependencies: readonly string[];
  implementation: {
    module: string;
    formulaId: string;
    precisionPolicy: string;
  };
}

export interface TaxRuleRegistryQuery {
  taxYear: number;
  jurisdiction: TaxJurisdiction;
  asOf?: string;
}

export type TaxScenarioLayer =
  | 'unit'
  | 'engine'
  | 'integration'
  | 'cross_engine'
  | 'full_return';

export type TaxScenarioClass =
  | 'normal'
  | 'boundary'
  | 'edge'
  | 'just_below'
  | 'just_above'
  | 'maximum'
  | 'interaction'
  | 'invalid_or_ineligible'
  | 'regulatory_conflict';

export type TaxScenarioStatus = 'required' | 'known_failure' | 'draft' | 'retired';

export type TaxScenarioRounding = 'cents' | 'whole_dollar';

export interface TaxScenarioTaxpayer {
  filingStatus: string;
  age: number;
  isBlind: boolean;
  isUSResident: boolean;
  canBeClaimedAsDependent: boolean;
}

export interface TaxScenarioExpectedValue {
  amountCents: number;
  rounding: TaxScenarioRounding;
}

export interface TaxScenarioExpectedResults {
  outputs: Readonly<Record<string, TaxScenarioExpectedValue>>;
  intermediates: Readonly<Record<string, TaxScenarioExpectedValue>>;
  requiredRuleIds: readonly string[];
  requiredAuthorityIds: readonly string[];
  minimumRulesEvaluated: number;
}

export interface TaxScenarioClassification {
  layer: TaxScenarioLayer;
  scenarioClass: TaxScenarioClass;
  domain: string;
  tags: readonly string[];
}

export interface TaxScenarioBoundaryMetadata {
  dimension: string;
  relation: 'not_applicable' | 'normal' | 'exact' | 'below' | 'above' | 'maximum' | 'invalid';
  referenceValue?: string;
}

export type TaxScenarioBoundaryAssertion = TaxScenarioBoundaryMetadata;

/**
 * The generic fixture contract used by every Phase 0+ accuracy scenario.  The
 * input remains engine-specific; output and trace contracts remain universal.
 */
export interface TaxScenario<TInput = unknown> {
  id: string;
  schemaVersion: '1.0';
  revision: number;
  title: string;
  status: TaxScenarioStatus;
  taxYear: number;
  jurisdiction: TaxJurisdiction;
  taxpayer: TaxScenarioTaxpayer;
  input: TInput;
  expected: TaxScenarioExpectedResults;
  authorityIds: readonly string[];
  classification: TaxScenarioClassification;
  boundary: TaxScenarioBoundaryMetadata;
  engineId: string;
  fixtureFingerprint: string;
}

export interface TaxTraceValue {
  key: string;
  label: string;
  amountCents?: number;
  displayValue?: string | number | boolean;
}

export interface TaxTraceRuleEvaluation {
  ruleId: string;
  ruleVersion: string;
  formulaId: string;
  /**
   * `blocked` means arithmetic may have been explored for research, but the
   * rule cannot be presented as an applied taxpayer-return rule because its
   * package, facts, worksheet, or release evidence is incomplete.
   */
  outcome: 'applied' | 'not_applicable' | 'blocked';
  authorityIds: readonly string[];
}

export interface TaxCalculationTraceV1 {
  schemaVersion: '1.0';
  engineId: string;
  engineVersion: string;
  taxYear: number;
  jurisdiction: TaxJurisdiction;
  inputFingerprint: string;
  ruleSetFingerprint: string;
  precisionPolicy: string;
  evaluatedRules: readonly TaxTraceRuleEvaluation[];
  intermediateValues: readonly TaxTraceValue[];
  authorityIds: readonly string[];
  warnings: readonly string[];
}

export interface TaxScenarioCalculation {
  status: 'supported' | 'unsupported';
  outputs: Readonly<Record<string, number>>;
  intermediates: Readonly<Record<string, number>>;
  trace?: TaxCalculationTraceV1;
  warnings: readonly string[];
  unsupportedReasons: readonly string[];
}

export interface TaxScenarioEngine {
  id: string;
  calculate(scenario: TaxScenario): TaxScenarioCalculation;
}

export interface TaxScenarioValueComparison {
  location: 'output' | 'intermediate';
  key: string;
  expectedCents: number;
  actualCents?: number;
  differenceCents?: number;
  rounding: TaxScenarioRounding;
  passed: boolean;
}

export interface TaxScenarioRunResult {
  scenarioId: string;
  status: 'passed' | 'failed' | 'unsupported';
  taxYear: number;
  expected: TaxScenarioExpectedResults;
  actual?: TaxScenarioCalculation;
  comparisons: readonly TaxScenarioValueComparison[];
  blockers: readonly string[];
}

export interface TaxAccuracySuiteResult {
  status: 'passed' | 'failed';
  total: number;
  passed: number;
  failed: number;
  unsupported: number;
  results: readonly TaxScenarioRunResult[];
}

export interface KnownFailureRegression {
  id: string;
  title: string;
  affectedRuleIds: readonly string[];
  scenarioIds: readonly string[];
  status: 'uncovered' | 'active' | 'retired';
  origin: string;
}

export interface TaxAccuracyReleaseGateInput {
  scenarios: readonly TaxScenario[];
  scenarioResults: readonly TaxScenarioRunResult[];
  changedRuleIds: readonly string[];
  knownFailures: readonly KnownFailureRegression[];
}

export interface TaxAccuracyReleaseGateAssessment {
  decision: 'eligible' | 'blocked';
  blockers: readonly string[];
  warnings: readonly string[];
}
