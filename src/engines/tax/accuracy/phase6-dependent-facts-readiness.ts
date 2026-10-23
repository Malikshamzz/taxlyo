import type {
  FederalFamilyFacts,
  FederalFamilyStatusResolution,
} from './family-status';

export const PHASE6_DEPENDENT_FACT_READINESS_VERSION = 'phase6-dependent-facts-readiness-v1' as const;

export interface Phase6DependentFactsReadiness {
  readonly contractVersion: typeof PHASE6_DEPENDENT_FACT_READINESS_VERSION;
  readonly taxYear: number;
  readonly status: 'needs_review' | 'unsupported' | 'unavailable';
  readonly familyResolutionStatus: 'resolved' | 'needs_review' | 'unsupported' | 'unavailable';
  readonly reportedDependentCount: number | null;
  readonly resolverResultCount: number | null;
  readonly resolverQualifyingChildCount: number | null;
  readonly resolverQualifyingRelativeCount: number | null;
  readonly resolverNotQualifiedCount: number | null;
  readonly resolverNeedsReviewCount: number | null;
  /** Reported dependent rows that do not have exactly one resolver result. */
  readonly unmatchedDependentCount: number | null;
  /** True only when profile facts and resolver results contain the same unique member IDs. */
  readonly oneToOneMemberMapping: boolean | null;
  /** No current Phase 1 reviewer ledger authorizes dependent-credit facts. */
  readonly independentlyReviewedDependentCount: 0;
  readonly calculationPermitted: false;
  readonly blockers: readonly string[];
}

export function createUnavailablePhase6DependentFactsReadiness(
  taxYear: number,
): Phase6DependentFactsReadiness {
  return {
    contractVersion: PHASE6_DEPENDENT_FACT_READINESS_VERSION,
    taxYear,
    status: 'unavailable',
    familyResolutionStatus: 'unavailable',
    reportedDependentCount: null,
    resolverResultCount: null,
    resolverQualifyingChildCount: null,
    resolverQualifyingRelativeCount: null,
    resolverNotQualifiedCount: null,
    resolverNeedsReviewCount: null,
    unmatchedDependentCount: null,
    oneToOneMemberMapping: null,
    independentlyReviewedDependentCount: 0,
    calculationPermitted: false,
    blockers: ['Phase 1 dependent facts and resolver results are unavailable; no Phase 6 dependent credit input was composed.'],
  };
}

/**
 * Reports the Phase 1 facts that Phase 6 would need, without converting the
 * profile resolver's taxpayer-reported classifications into calculation
 * inputs. Source comparison and general family resolution do not authorize
 * Schedule 8812, EITC, or Form 8962 tax-family facts.
 */
export function assessPhase6DependentFactsReadiness(
  facts: FederalFamilyFacts,
  resolution: FederalFamilyStatusResolution,
): Phase6DependentFactsReadiness {
  const factIdCounts = countIds(facts.dependents.map((dependent) => dependent.id));
  const resolverIdCounts = countIds(resolution.dependents.map((dependent) => dependent.dependentId));
  const unmatchedDependentCount = facts.dependents.filter((dependent) =>
    factIdCounts.get(dependent.id) !== 1 || resolverIdCounts.get(dependent.id) !== 1,
  ).length;
  const oneToOneMemberMapping = unmatchedDependentCount === 0
    && facts.dependents.length === resolution.dependents.length;

  const blockers: string[] = [
    'Phase 1 resolver classifications and source comparisons are not an independent Phase 6 dependent-credit adjudication.',
    'The current return does not identify which reported household members are claimed as dependents for Schedule 8812.',
    'Taxpayer, spouse, and dependent SSN/TIN due-date eligibility facts are not supplied by a calculation-grade identity review.',
    'EITC child eligibility requires its own claimant, tax-family, and U.S.-residency tests; it cannot inherit a general Phase 1 dependent classification.',
    'Form 8962 tax-family membership is not derived from the Phase 1 household roster; Marketplace coverage and tax-family membership require separate reconciliation.',
  ];

  if (facts.dependents.length === 0) {
    blockers.push('An empty Phase 1 household roster does not establish that no qualifying dependent or dependent-credit claim exists.');
  }
  if (!oneToOneMemberMapping) {
    blockers.push('Phase 1 dependent facts and resolver results do not form a one-to-one member mapping; no Phase 6 dependent fact may be composed.');
  }
  if (resolution.status === 'unsupported') {
    blockers.push('The Phase 1 family resolver is unsupported for this return; dependent-credit readiness cannot be assessed.');
  } else if (resolution.status === 'needs_review'
    || resolution.dependents.some((dependent) => dependent.classification === 'needs_review')) {
    blockers.push('One or more Phase 1 dependent resolver results need review; no Schedule 8812 or EITC eligibility may be inferred.');
  }
  if (facts.dependents.some((dependent) => dependent.qualifyingChildSection152eFacts !== null
    && dependent.qualifyingChildSection152eFacts !== undefined)) {
    blockers.push('Reported IRC § 152(e) facts do not authorize a dependent-credit claim; benefit-specific source review and claim-right adjudication are required.');
  }

  const count = (classification: FederalFamilyStatusResolution['dependents'][number]['classification']) =>
    resolution.dependents.filter((dependent) => dependent.classification === classification).length;

  return {
    contractVersion: PHASE6_DEPENDENT_FACT_READINESS_VERSION,
    taxYear: facts.taxYear,
    status: resolution.status === 'unsupported' || !oneToOneMemberMapping ? 'unsupported' : 'needs_review',
    familyResolutionStatus: resolution.status,
    reportedDependentCount: facts.dependents.length,
    resolverResultCount: resolution.dependents.length,
    resolverQualifyingChildCount: count('qualifying_child'),
    resolverQualifyingRelativeCount: count('qualifying_relative'),
    resolverNotQualifiedCount: count('not_qualified'),
    resolverNeedsReviewCount: count('needs_review'),
    unmatchedDependentCount,
    oneToOneMemberMapping,
    independentlyReviewedDependentCount: 0,
    calculationPermitted: false,
    blockers: [...new Set(blockers)],
  };
}

/** Counts IDs only inside this projection; no member identifiers are returned. */
function countIds(ids: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}
