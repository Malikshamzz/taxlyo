import type {
  TaxAuthorityCitation,
  TaxCalculationEvidence,
  TaxCalculationSupportAssessment,
  TaxAccuracyReleaseGateAssessment,
  TaxAccuracyReleaseGateInput,
  TaxRulePackageManifest,
  TaxRulePackageReleaseAssessment,
} from './types';

const REQUIRED_APPROVAL_ROLES = [
  'tax_reviewer',
  'engineering_reviewer',
  'release_approver',
] as const;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SHA_256_PATTERN = /^[a-f0-9]{64}$/i;

function isValidIsoDate(value: string | undefined): value is string {
  if (!value || !ISO_DATE_PATTERN.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function hasText(value: string | undefined): value is string {
  return Boolean(value?.trim());
}

function isCanonicalHttpUrl(value: string | undefined): value is string {
  if (!hasText(value)) {
    return false;
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function hasExecutableAuthority(authority: TaxAuthorityCitation): boolean {
  return authority.authorityType !== 'irs_faq_reference' && !authority.referenceOnly;
}

/**
 * Determines whether an immutable rule package has the minimum TAOS evidence
 * to be promoted. It does not decide tax law; tax review remains mandatory.
 */
export function assessTaxRulePackageRelease(
  manifest: TaxRulePackageManifest,
): TaxRulePackageReleaseAssessment {
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (manifest.status !== 'approved') {
    blockers.push('Rule package status must be approved before release.');
  }

  if (!hasText(manifest.id) || !hasText(manifest.version)) {
    blockers.push('Rule package requires an immutable ID and version.');
  }

  if (!Number.isInteger(manifest.taxYear) || manifest.taxYear < 1900) {
    blockers.push('Rule package tax year must be a valid integer.');
  }

  if (!isValidIsoDate(manifest.effectiveStart)) {
    blockers.push('Rule package requires a valid effective start date.');
  }

  if (manifest.effectiveEnd && !isValidIsoDate(manifest.effectiveEnd)) {
    blockers.push('Rule package effective end date must be a valid ISO date when supplied.');
  }

  if (
    isValidIsoDate(manifest.effectiveStart) &&
    isValidIsoDate(manifest.effectiveEnd) &&
    manifest.effectiveEnd < manifest.effectiveStart
  ) {
    blockers.push('Rule package effective end date cannot precede its effective start date.');
  }

  if (manifest.ruleIds.length === 0) {
    blockers.push('Rule package must identify at least one rule ID.');
  }

  if (
    !hasText(manifest.implementation.module) ||
    !hasText(manifest.implementation.exportName) ||
    !hasText(manifest.implementation.calculationRevision) ||
    !hasText(manifest.implementation.precisionPolicy)
  ) {
    blockers.push('Rule package implementation must declare module, export, revision, and precision policy.');
  }

  if (manifest.authorities.length === 0) {
    blockers.push('Rule package requires at least one authority citation.');
  }

  for (const authority of manifest.authorities) {
    if (!hasText(authority.id) || !hasText(authority.title)) {
      blockers.push('Every authority citation requires an ID and title.');
    }

    if (!isCanonicalHttpUrl(authority.canonicalUrl) || !hasText(authority.locator)) {
      blockers.push(`Authority ${authority.id || '<unknown>'} requires a canonical URL and precise locator.`);
    }

    if (!SHA_256_PATTERN.test(authority.contentSha256 ?? '')) {
      blockers.push(`Authority ${authority.id || '<unknown>'} requires a SHA-256 content hash or immutable source snapshot.`);
    }

    if (authority.sourceEvidenceStatus !== 'verified_snapshot' || !hasText(authority.immutableSnapshotRef)) {
      const evidenceStatus = authority.sourceEvidenceStatus ?? 'unclassified';
      blockers.push(
        `Authority ${authority.id || '<unknown>'} requires a verified immutable source snapshot; current evidence is ${evidenceStatus}.`,
      );
    }

    if (!isValidIsoDate(authority.retrievedAt)) {
      blockers.push(`Authority ${authority.id || '<unknown>'} requires a valid retrieval date.`);
    }

    if (authority.effectiveStart && !isValidIsoDate(authority.effectiveStart)) {
      blockers.push(`Authority ${authority.id || '<unknown>'} has an invalid effective start date.`);
    }

    if (authority.effectiveEnd && !isValidIsoDate(authority.effectiveEnd)) {
      blockers.push(`Authority ${authority.id || '<unknown>'} has an invalid effective end date.`);
    }
  }

  if (manifest.authorities.length > 0 && !manifest.authorities.some(hasExecutableAuthority)) {
    blockers.push('IRS FAQs and reference-only material cannot be the sole authority for an executable rule.');
  }

  const evidence = manifest.testEvidence;
  if (evidence.unitTests.length === 0) {
    blockers.push('Rule package requires at least one unit-test reference.');
  }

  if (evidence.goldenScenarios.length === 0) {
    blockers.push('Rule package requires at least one golden-scenario reference.');
  }

  if (evidence.crossYearTests.length === 0) {
    blockers.push('Rule package requires at least one cross-year test reference.');
  }

  if (evidence.officialExamples.length === 0 && !hasText(evidence.officialExamplesUnavailableReason)) {
    blockers.push('Rule package requires an official example or a reviewed reason that no suitable example exists.');
  }

  if (manifest.jurisdiction.stateCode && (evidence.stateTests?.length ?? 0) === 0) {
    blockers.push('A state rule package requires at least one state-test reference.');
  }

  if ((manifest.affectedWorksheets?.length ?? 0) > 0 && (evidence.worksheetTests?.length ?? 0) === 0) {
    blockers.push('A package with worksheets requires worksheet-test references.');
  }

  const approvalsByRole = new Map(manifest.approvals.map((approval) => [approval.role, approval]));

  for (const role of REQUIRED_APPROVAL_ROLES) {
    const approval = approvalsByRole.get(role);
    if (!approval) {
      blockers.push(`Rule package requires a ${role} approval.`);
      continue;
    }

    if (!hasText(approval.actorId) || !isValidIsoDate(approval.approvedAt)) {
      blockers.push(`${role} approval requires an actor and a valid approval date.`);
    }

    if (approval.actorId === manifest.authorId) {
      blockers.push(`Rule author cannot also act as ${role}.`);
    }
  }

  const requiredApproverIds = REQUIRED_APPROVAL_ROLES
    .map((role) => approvalsByRole.get(role)?.actorId)
    .filter((actorId): actorId is string => Boolean(actorId));

  if (new Set(requiredApproverIds).size !== requiredApproverIds.length) {
    blockers.push('Tax, engineering, and release approvals must be performed by distinct actors.');
  }

  if (!hasText(manifest.authorId)) {
    blockers.push('Rule package requires a named author.');
  }

  if (manifest.appliesWhen.length === 0) {
    warnings.push('Rule package has no explicit applicability predicates; confirm it is intentionally universal.');
  }

  if (manifest.produces.length === 0) {
    warnings.push('Rule package has no declared outputs; traceability will be incomplete.');
  }

  return {
    decision: blockers.length === 0 ? 'eligible' : 'blocked',
    blockers,
    warnings,
  };
}

/**
 * Uses explicit evidence dimensions to label a calculation. A high score is
 * deliberately absent: unsupported or review-required outcomes must remain visible.
 */
export function assessTaxCalculationSupport(
  evidence: TaxCalculationEvidence,
): TaxCalculationSupportAssessment {
  const reasons = [...(evidence.additionalReasons ?? [])];

  if (!evidence.scenarioCovered) {
    return {
      band: 'unsupported',
      reasons: ['The taxpayer scenario is outside approved rule-package coverage.', ...reasons],
    };
  }

  if (!evidence.allAppliedRulesReleased) {
    return {
      band: 'unsupported',
      reasons: ['One or more applied rules are not in an approved released package.', ...reasons],
    };
  }

  if (evidence.reviewRequired) {
    return {
      band: 'needs_review',
      reasons: ['A tax-review decision, election, or interpretation is required.', ...reasons],
    };
  }

  if (!evidence.materialFactsComplete) {
    return {
      band: 'needs_review',
      reasons: ['Material taxpayer facts are incomplete or unverified.', ...reasons],
    };
  }

  if (!evidence.worksheetsComplete || !evidence.formLinesReconciled) {
    return {
      band: 'needs_review',
      reasons: ['Required worksheet or form-line reconciliation is incomplete.', ...reasons],
    };
  }

  if (!evidence.deterministicReplayPassed) {
    return {
      band: 'limited',
      reasons: ['Deterministic replay evidence is not yet available.', ...reasons],
    };
  }

  return {
    band: 'supported',
    reasons,
  };
}

/**
 * Scenario-level release gate.  It is intentionally separate from the rule
 * package approval gate above: an approved package is not releasable until
 * each rule changed by the release has passing, traceable golden evidence.
 */
export function assessTaxAccuracyRelease(
  input: TaxAccuracyReleaseGateInput,
): TaxAccuracyReleaseGateAssessment {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const resultsByScenarioId = new Map(
    input.scenarioResults.map((result) => [result.scenarioId, result]),
  );

  if (input.changedRuleIds.length === 0) {
    warnings.push('No changed rule IDs were supplied; no tax-rule coverage was evaluated.');
  }

  for (const changedRuleId of input.changedRuleIds) {
    const coveringScenarios = input.scenarios.filter(
      (scenario) =>
        scenario.status === 'required' && scenario.expected.requiredRuleIds.includes(changedRuleId),
    );

    if (coveringScenarios.length === 0) {
      blockers.push(`No required golden scenario covers changed rule ${changedRuleId}.`);
      continue;
    }

    for (const scenario of coveringScenarios) {
      const result = resultsByScenarioId.get(scenario.id);
      if (!result) {
        blockers.push(`Required golden scenario ${scenario.id} was not executed for ${changedRuleId}.`);
      } else if (result.status !== 'passed') {
        blockers.push(
          `Required golden scenario ${scenario.id} did not pass for ${changedRuleId} (${result.status}).`,
        );
      }
    }
  }

  for (const regression of input.knownFailures) {
    if (regression.status === 'retired') {
      continue;
    }

    const affectsRelease = regression.affectedRuleIds.some((ruleId) =>
      input.changedRuleIds.includes(ruleId),
    );

    if (!affectsRelease) {
      continue;
    }

    if (regression.status === 'uncovered') {
      blockers.push(
        `Known-failure regression ${regression.id} is not yet covered and blocks changes to its affected rule.`,
      );
      continue;
    }

    if (regression.scenarioIds.length === 0) {
      blockers.push(`Active known-failure regression ${regression.id} has no executable scenarios.`);
      continue;
    }

    for (const scenarioId of regression.scenarioIds) {
      const result = resultsByScenarioId.get(scenarioId);
      if (!result || result.status !== 'passed') {
        blockers.push(`Known-failure regression ${regression.id} did not pass scenario ${scenarioId}.`);
      }
    }
  }

  return {
    decision: blockers.length === 0 ? 'eligible' : 'blocked',
    blockers,
    warnings,
  };
}
