import type { IncomeSource, TaxIntelligenceProfile } from '@/types/profile.types';
import { assessTaxCalculationSupport } from './release-gate';
import { calculateFederalFamilyWageTax, type FederalFamilyWageTaxCalculation } from './family-cross-engine';
import { resolveFederalFamilyStatusFromProfile } from './family-profile-adapter';
import type { Phase1KidnappingStatusReviewFlags } from './phase1-kidnapping-status-review-contract';
import { getTaxAccuracyRule } from './rule-registry';
import type { TaxCalculationSupportAssessment, TaxCalculationTraceV1 } from './types';

/**
 * This endpoint/service scope is intentionally narrower than a full Form 1040.
 * It consumes only U.S.-dollar W-2 income for the selected tax year and the
 * standard deduction. Other income, credits, itemized deductions, AMT,
 * self-employment tax, and payments remain outside this calculation.
 */
export const FEDERAL_PROFILE_WAGE_SCOPE_ID = 'federal_w2_standard_deduction_v1' as const;

export type FederalProfileWageScopeStatus = 'ready' | 'needs_review' | 'out_of_scope';

export interface FederalProfileWageScope {
  readonly id: typeof FEDERAL_PROFILE_WAGE_SCOPE_ID;
  readonly status: FederalProfileWageScopeStatus;
  readonly w2SourceCount: number;
  readonly w2IncomeCents?: number;
  readonly blockers: readonly string[];
}

export interface FederalFamilyProfileAssessment {
  readonly taxYear: number;
  readonly calculationScope: FederalProfileWageScope;
  readonly filingStatus: ReturnType<typeof resolveFederalFamilyStatusFromProfile>['resolution'];
  readonly downstreamRules: ReturnType<typeof resolveFederalFamilyStatusFromProfile>['propagation'];
  /** Present only when the profile is in the explicitly supported W-2 scope. */
  readonly federalWageCalculation?: FederalFamilyWageTaxCalculation;
  /**
   * A support band for the returned result. It intentionally never labels this
   * narrow preview as a completed filing because final form-line reconciliation
   * is not part of this endpoint's scope.
   */
  readonly support: TaxCalculationSupportAssessment;
}

function isNonNegativeSafeCents(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function appendUnique(values: string[], message: string): void {
  if (!values.includes(message)) values.push(message);
}

function sourceIsForProfileTaxYear(source: IncomeSource, taxYear: number): boolean {
  return source.taxYearEarned === taxYear;
}

/**
 * Establishes the exact inputs that the narrow federal wage engine may use.
 * This function does not infer that an omitted income source means zero income.
 */
export function assessFederalProfileWageScope(
  profile: TaxIntelligenceProfile,
): FederalProfileWageScope {
  const blockers: string[] = [];
  const sources = profile.income.sources;
  const w2Sources = sources.filter((source) => source.incomeType === 'w2');
  const materialNonW2Sources = sources.filter(
    (source) => source.incomeType !== 'w2' && source.amountCents !== 0,
  );

  if (w2Sources.length === 0) {
    appendUnique(blockers, 'At least one W-2 income source is required; absent income records are not treated as zero wages.');
  }

  for (const source of w2Sources) {
    if (!isNonNegativeSafeCents(source.amountCents)) {
      appendUnique(blockers, 'Each W-2 wage amount must be a non-negative safe integer number of cents.');
    }
    if (!sourceIsForProfileTaxYear(source, profile.taxYear)) {
      appendUnique(blockers, 'Each W-2 source must identify the same tax year as the profile.');
    }
    if (source.currency !== 'USD') {
      appendUnique(blockers, 'Only U.S.-dollar W-2 income is supported by this federal wage calculation.');
    }
    if (source.dataSource === 'estimated') {
      appendUnique(blockers, 'Estimated W-2 income requires review before a tax result is calculated.');
    }
  }

  if (materialNonW2Sources.length > 0) {
    appendUnique(blockers, 'The profile contains non-W-2 income, which is outside the W-2-only federal calculation scope.');
  }

  const deductionPreference = profile.deductions?.preferences.deductionMethodPreference;
  if (deductionPreference === 'itemized') {
    appendUnique(blockers, 'The profile requests itemized deductions, which are outside this standard-deduction calculation scope.');
  } else if (deductionPreference !== 'standard') {
    appendUnique(blockers, 'An explicit standard-deduction preference is required for this calculation scope.');
  }

  const hasOutOfScopeIncome = materialNonW2Sources.length > 0;
  const hasOutOfScopeDeduction = deductionPreference === 'itemized';
  const hasOutOfScopeCurrency = w2Sources.some((source) => source.currency !== 'USD');
  const status: FederalProfileWageScopeStatus = hasOutOfScopeIncome || hasOutOfScopeDeduction || hasOutOfScopeCurrency
    ? 'out_of_scope'
    : blockers.length > 0
      ? 'needs_review'
      : 'ready';

  if (status !== 'ready') {
    return {
      id: FEDERAL_PROFILE_WAGE_SCOPE_ID,
      status,
      w2SourceCount: w2Sources.length,
      blockers,
    };
  }

  const w2IncomeCents = w2Sources.reduce((total, source) => total + source.amountCents, 0);
  if (!isNonNegativeSafeCents(w2IncomeCents)) {
    return {
      id: FEDERAL_PROFILE_WAGE_SCOPE_ID,
      status: 'needs_review',
      w2SourceCount: w2Sources.length,
      blockers: ['Combined W-2 wages exceed the supported safe-integer cent range.'],
    };
  }

  return {
    id: FEDERAL_PROFILE_WAGE_SCOPE_ID,
    status: 'ready',
    w2SourceCount: w2Sources.length,
    w2IncomeCents,
    blockers: [],
  };
}

function traceUsesOnlyActiveRules(trace: TaxCalculationTraceV1 | undefined): boolean {
  return Boolean(
    trace
      && trace.evaluatedRules.length > 0
      && trace.evaluatedRules.every((evaluation) => getTaxAccuracyRule(evaluation.ruleId)?.status === 'active'),
  );
}

function calculateSupport(
  scope: FederalProfileWageScope,
  resolution: ReturnType<typeof resolveFederalFamilyStatusFromProfile>['resolution'],
  calculation: FederalFamilyWageTaxCalculation | undefined,
): TaxCalculationSupportAssessment {
  const trace = calculation?.trace ?? resolution.trace;
  const calculationIsSupported = calculation?.status === 'supported';
  const scenarioCovered = scope.status !== 'out_of_scope' && resolution.status !== 'unsupported';
  const materialFactsComplete = scope.status === 'ready'
    && resolution.status === 'resolved'
    && calculationIsSupported;

  return assessTaxCalculationSupport({
    scenarioCovered,
    materialFactsComplete,
    allAppliedRulesReleased: traceUsesOnlyActiveRules(trace),
    worksheetsComplete: calculationIsSupported,
    // This route never claims it has reconciled an entire Form 1040.
    formLinesReconciled: false,
    deterministicReplayPassed: calculationIsSupported && Boolean(trace),
    additionalReasons: [
      ...scope.blockers,
      ...(calculation?.blockers ?? []),
      'This is a W-2-only, standard-deduction preview; it is not a completed Form 1040 calculation.',
    ],
  });
}

/**
 * Resolve persisted taxpayer facts into an auditable federal result without
 * accepting a caller-controlled filing status or income override.
 */
export function assessFederalFamilyProfile(
  profile: TaxIntelligenceProfile,
  kidnappingStatusReviews: ReadonlyMap<string, Phase1KidnappingStatusReviewFlags> = new Map(),
): FederalFamilyProfileAssessment {
  const family = resolveFederalFamilyStatusFromProfile(profile, null, kidnappingStatusReviews);
  const calculationScope = assessFederalProfileWageScope(profile);
  const federalWageCalculation = calculationScope.status === 'ready' && calculationScope.w2IncomeCents !== undefined
    ? calculateFederalFamilyWageTax({ facts: family.facts, w2IncomeCents: calculationScope.w2IncomeCents })
    : undefined;

  return {
    taxYear: profile.taxYear,
    calculationScope,
    filingStatus: family.resolution,
    downstreamRules: family.propagation,
    federalWageCalculation,
    support: calculateSupport(calculationScope, family.resolution, federalWageCalculation),
  };
}
