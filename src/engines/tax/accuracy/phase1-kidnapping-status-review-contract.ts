import { createHash } from 'node:crypto';
import type { FederalFamilyFacts } from './family-status';

export type Phase1KidnappingStatusKind = 'head_of_household' | 'qualifying_surviving_spouse';
export type Phase1KidnappingStatusFinding =
  | 'would_have_qualified'
  | 'would_not_have_qualified'
  | 'unable_to_determine';

export interface Phase1KidnappingStatusAdjudication {
  readonly householdMemberId: string;
  readonly statusKind: Phase1KidnappingStatusKind;
  readonly finding: Phase1KidnappingStatusFinding;
  readonly kidnappingEvidenceReviewed: boolean;
  readonly reviewSequence: bigint;
}

export interface Phase1KidnappingStatusReviewFlags {
  readonly kidnappingEvidenceReviewed: boolean | null;
  readonly headOfHouseholdEligibilityReviewed: boolean | null;
  readonly survivingSpouseEligibilityReviewed: boolean | null;
}

function canonicalJson(value: unknown): string | null {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : null;
  if (Array.isArray(value)) {
    const entries = value.map(canonicalJson);
    return entries.some((entry) => entry === null) ? null : '[' + entries.join(',') + ']';
  }
  if (typeof value !== 'object' || value === undefined) return null;
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record).sort().flatMap((key) => {
    if (record[key] === undefined) return [];
    const encoded = canonicalJson(record[key]);
    return encoded === null ? [null] : [JSON.stringify(key) + ':' + encoded];
  });
  return entries.some((entry) => entry === null) ? null : '{' + entries.join(',') + '}';
}

/**
 * Binds a reviewer finding to every current Phase 1 family fact. A later edit
 * to any input makes the decision stale; reviewer flags themselves are omitted.
 */
export function phase1KidnappingStatusReviewFactsDigest(facts: FederalFamilyFacts): string | null {
  const adjudicationIndependentFacts = {
    ...facts,
    dependents: facts.dependents.map((dependent) => ({
      ...dependent,
      qualifyingChildKidnappingEvidenceReviewed: null,
      qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed: null,
      qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed: null,
    })),
  };
  const encoded = canonicalJson(adjudicationIndependentFacts);
  if (encoded === null) return null;
  return createHash('sha256')
    .update(JSON.stringify(['phase1-kidnapping-status-review-v1', encoded]), 'utf8')
    .digest('hex');
}

export function phase1KidnappingStatusReviewFlags(
  rows: readonly Phase1KidnappingStatusAdjudication[],
): ReadonlyMap<string, Phase1KidnappingStatusReviewFlags> {
  const flags = new Map<string, {
    kidnappingEvidenceReviewed: boolean | null;
    headOfHouseholdEligibilityReviewed: boolean | null;
    survivingSpouseEligibilityReviewed: boolean | null;
    evidenceSequence: bigint | null;
    headOfHouseholdSequence: bigint | null;
    survivingSpouseSequence: bigint | null;
  }>();
  for (const row of rows) {
    const current = flags.get(row.householdMemberId) ?? {
      kidnappingEvidenceReviewed: null,
      headOfHouseholdEligibilityReviewed: null,
      survivingSpouseEligibilityReviewed: null,
      evidenceSequence: null,
      headOfHouseholdSequence: null,
      survivingSpouseSequence: null,
    };
    const finding = row.finding === 'unable_to_determine'
      ? null
      : row.finding === 'would_have_qualified';
    if (current.evidenceSequence === null || row.reviewSequence > current.evidenceSequence) {
      current.kidnappingEvidenceReviewed = row.kidnappingEvidenceReviewed;
      current.evidenceSequence = row.reviewSequence;
    }
    if (row.statusKind === 'head_of_household'
      && (current.headOfHouseholdSequence === null || row.reviewSequence > current.headOfHouseholdSequence)) {
      current.headOfHouseholdEligibilityReviewed = finding;
      current.headOfHouseholdSequence = row.reviewSequence;
    }
    if (row.statusKind === 'qualifying_surviving_spouse'
      && (current.survivingSpouseSequence === null || row.reviewSequence > current.survivingSpouseSequence)) {
      current.survivingSpouseEligibilityReviewed = finding;
      current.survivingSpouseSequence = row.reviewSequence;
    }
    flags.set(row.householdMemberId, current);
  }
  return new Map([...flags].map(([memberId, value]) => [memberId, {
    kidnappingEvidenceReviewed: value.kidnappingEvidenceReviewed,
    headOfHouseholdEligibilityReviewed: value.headOfHouseholdEligibilityReviewed,
    survivingSpouseEligibilityReviewed: value.survivingSpouseEligibilityReviewed,
  }]));
}
