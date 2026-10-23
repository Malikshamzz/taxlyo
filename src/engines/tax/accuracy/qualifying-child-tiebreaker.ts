/**
 * Resolves the ordinary IRC § 152(c)(4) qualifying-child tiebreaker.
 *
 * The input roster must contain each other tax-return claimant unit that meets
 * the qualifying-child tests. A joint return filed by both biological or
 * adoptive parents is represented as one unit with parentCount: 2. This module
 * does not implement IRC § 152(e), the separate divorced/separated-parent
 * release rules.
 */
export interface QualifyingChildTiebreakerClaimant {
  readonly id: string;
  /** Null means that this person's qualifying-child tests have not been resolved. */
  readonly qualifiesAsQualifyingChild: boolean | null;
  /** Number of the return unit's biological/adoptive parents of this child: 0, 1, or 2. */
  readonly parentCount: 0 | 1 | 2 | null;
  /** True only when this return is filed jointly by both biological/adoptive parents. */
  readonly jointReturnOfBothParents: boolean | null;
  /** Whether this other return actually claims the child as its qualifying child. */
  readonly claimsChild: boolean | null;
  /** Adjusted gross income from this return unit's Form 1040 line 11, in whole dollars. */
  readonly adjustedGrossIncomeDollars: number | null;
  /** Exact nights the child lived with the parent in this unit during the year. */
  readonly nightsWithChild: number | null;
}

export interface QualifyingChildTiebreakerInput {
  readonly taxYear: number;
  readonly otherClaimantsInventoryComplete: boolean | null;
  readonly currentTaxpayer: Omit<QualifyingChildTiebreakerClaimant, 'qualifiesAsQualifyingChild' | 'claimsChild'> & {
    readonly qualifiesAsQualifyingChild: true;
    readonly claimsChild: true;
  };
  readonly otherClaimants: readonly QualifyingChildTiebreakerClaimant[] | null;
}

export interface QualifyingChildTiebreakerResult {
  readonly status: 'resolved' | 'needs_review';
  readonly currentTaxpayerMayTreatChildAsQualifyingChild: boolean | null;
  readonly benefitScope: readonly [
    'child_tax_credit_credit_for_other_dependents_additional_child_tax_credit',
    'head_of_household',
    'child_and_dependent_care_credit',
    'dependent_care_benefits_exclusion',
    'earned_income_credit',
  ];
  readonly winningClaimantId?: string;
  readonly reason: string;
}

export const QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE = [
  'child_tax_credit_credit_for_other_dependents_additional_child_tax_credit',
  'head_of_household',
  'child_and_dependent_care_credit',
  'dependent_care_benefits_exclusion',
  'earned_income_credit',
] as const;

function needsReview(reason: string): QualifyingChildTiebreakerResult {
  return {
    status: 'needs_review',
    currentTaxpayerMayTreatChildAsQualifyingChild: null,
    benefitScope: QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE,
    reason,
  };
}

function validAgi(value: number | null): value is number {
  return value !== null && Number.isSafeInteger(value);
}

function validNullableAgi(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value));
}

function validNullableNights(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 366);
}

function uniqueHighestAgi(
  claimants: readonly QualifyingChildTiebreakerClaimant[],
): QualifyingChildTiebreakerClaimant | null {
  if (claimants.some((claimant) => !validAgi(claimant.adjustedGrossIncomeDollars))) return null;
  const highest = Math.max(...claimants.map((claimant) => claimant.adjustedGrossIncomeDollars!));
  const winners = claimants.filter((claimant) => claimant.adjustedGrossIncomeDollars === highest);
  return winners.length === 1 ? winners[0]! : null;
}

function resolveWinner(
  input: QualifyingChildTiebreakerInput,
): { winner: QualifyingChildTiebreakerClaimant; reason: string } | QualifyingChildTiebreakerResult {
  if (input.taxYear !== 2024 && input.taxYear !== 2025) {
    return needsReview('A tax-year-specific retained Publication 501 tiebreaker source is not available for this year.');
  }
  if (input.otherClaimantsInventoryComplete !== true) {
    return needsReview('A complete review of every other person who meets the qualifying-child tests is required.');
  }
  if (!Array.isArray(input.otherClaimants) || input.otherClaimants.length === 0) {
    return needsReview('The dependent is reported as a qualifying child of another taxpayer, but no reviewed competing claimant facts were supplied.');
  }
  if (input.otherClaimants.length > 16) {
    return needsReview('The competing claimant inventory exceeds the supported limit of 16 return units.');
  }

  const all = [input.currentTaxpayer, ...input.otherClaimants];
  if (all.some((claimant) => typeof claimant !== 'object' || claimant === null)) {
    return needsReview('A qualifying-child claimant record is malformed.');
  }
  const ids = all.map((claimant) => claimant.id);
  if (ids.some((id) => typeof id !== 'string' || id.trim().length === 0) || new Set(ids).size !== ids.length) {
    return needsReview('Qualifying-child claimant identifiers are missing or duplicated.');
  }

  if (input.currentTaxpayer.parentCount === null || input.currentTaxpayer.jointReturnOfBothParents === null) {
    return needsReview('Current-return parent relationship and joint-return status are required.');
  }
  if (![0, 1, 2].includes(input.currentTaxpayer.parentCount)
    || typeof input.currentTaxpayer.jointReturnOfBothParents !== 'boolean'
    || input.currentTaxpayer.claimsChild !== true
    || input.currentTaxpayer.qualifiesAsQualifyingChild !== true
    || !validNullableAgi(input.currentTaxpayer.adjustedGrossIncomeDollars)
    || !validNullableNights(input.currentTaxpayer.nightsWithChild)) {
    return needsReview('Current-return claimant facts have an invalid type or value.');
  }
  if (input.currentTaxpayer.parentCount === 2 && input.currentTaxpayer.jointReturnOfBothParents !== true) {
    return needsReview('Two current-return parents must be verified as filing a joint return together.');
  }
  if (input.currentTaxpayer.parentCount < 2 && input.currentTaxpayer.jointReturnOfBothParents === true) {
    return needsReview('A joint return of both parents must include two biological or adoptive parents.');
  }

  for (const claimant of input.otherClaimants) {
    if (typeof claimant.id !== 'string'
      || (claimant.qualifiesAsQualifyingChild !== null && typeof claimant.qualifiesAsQualifyingChild !== 'boolean')
      || (claimant.parentCount !== null && ![0, 1, 2].includes(claimant.parentCount))
      || (claimant.jointReturnOfBothParents !== null && typeof claimant.jointReturnOfBothParents !== 'boolean')
      || (claimant.claimsChild !== null && typeof claimant.claimsChild !== 'boolean')
      || !validNullableAgi(claimant.adjustedGrossIncomeDollars)
      || !validNullableNights(claimant.nightsWithChild)) {
      return needsReview('A competing claimant record has an invalid type or value.');
    }
    if (claimant.qualifiesAsQualifyingChild === null) {
      return needsReview('Every possible competing claimant must be evaluated under the qualifying-child tests.');
    }
    if (claimant.qualifiesAsQualifyingChild === true) {
      if (claimant.parentCount === null || claimant.jointReturnOfBothParents === null) {
        return needsReview('Parent relationship and joint-return status are required for each competing claimant.');
      }
      if (claimant.parentCount === 2 && claimant.jointReturnOfBothParents !== true) {
        return needsReview('Two parents in one claimant unit must be verified as filing a joint return together.');
      }
      if (claimant.parentCount < 2 && claimant.jointReturnOfBothParents === true) {
        return needsReview('A joint return of both parents must include two biological or adoptive parents.');
      }
    }
  }

  const otherEligible = input.otherClaimants.filter((claimant) => claimant.qualifiesAsQualifyingChild === true);
  if (otherEligible.length === 0) {
    return needsReview('The reported other-taxpayer qualifying-child status conflicts with the competing claimant inventory.');
  }

  const eligible = [input.currentTaxpayer, ...otherEligible];
  if (eligible.some((claimant) => claimant.parentCount === null)) {
    return needsReview('Biological or adoptive parent status is required for every qualifying claimant.');
  }

  const parentPeople = eligible.reduce((total, claimant) => total + claimant.parentCount!, 0);
  if (parentPeople > 2) {
    return needsReview('The claimant inventory contains more than two biological or adoptive parents and needs legal review.');
  }

  const jointParentReturn = eligible.find((claimant) => claimant.parentCount === 2 && claimant.jointReturnOfBothParents === true);
  if (jointParentReturn?.claimsChild === true) {
    return { winner: jointParentReturn, reason: 'The child is treated as the qualifying child of the parents who file a joint return together.' };
  }

  const parentClaimants = eligible.filter((claimant) => claimant.parentCount! > 0);
  if (parentClaimants.some((claimant) => claimant.claimsChild === null)) {
    return needsReview('Whether each potentially qualifying parent claims the child is required.');
  }
  const parentReturnsClaiming = parentClaimants.filter((claimant) => claimant.claimsChild === true);

  if (parentPeople === 0) {
    const winner = uniqueHighestAgi(eligible);
    return winner
      ? { winner, reason: 'No parent can claim the child; the claimant with the highest AGI has priority.' }
      : needsReview('A unique highest AGI is required when no parent can claim the child.');
  }

  if (parentReturnsClaiming.length > 0) {
    if (parentPeople === 1 || parentReturnsClaiming.length === 1) {
      const winner = parentReturnsClaiming[0]!;
      return { winner, reason: 'A qualifying parent who claims the child has priority under the tiebreaker rules.' };
    }

    if (parentReturnsClaiming.length !== 2) {
      return needsReview('The parent claimant configuration does not match the supported one-parent or two-parent tiebreaker cases.');
    }
    const [first, second] = parentReturnsClaiming;
    if (first!.parentCount !== 1 || second!.parentCount !== 1) {
      return needsReview('The two nonjoint parent claimants must be represented as separate individual return units.');
    }
    if (!Number.isSafeInteger(first!.nightsWithChild) || !Number.isSafeInteger(second!.nightsWithChild)
      || first!.nightsWithChild! < 0 || second!.nightsWithChild! < 0) {
      return needsReview('Exact child-residency nights with each claiming parent are required.');
    }
    if (first!.nightsWithChild !== second!.nightsWithChild) {
      const winner = first!.nightsWithChild! > second!.nightsWithChild! ? first! : second!;
      return { winner, reason: 'When both nonjoint parents claim the child, the parent with whom the child lived longer has priority.' };
    }
    if (!validAgi(first!.adjustedGrossIncomeDollars) || !validAgi(second!.adjustedGrossIncomeDollars)) {
      return needsReview('Both parents’ AGI values are required when the child lived with each for the same amount of time.');
    }
    if (first!.adjustedGrossIncomeDollars === second!.adjustedGrossIncomeDollars) {
      return needsReview('The two claiming parents have the same AGI and require review of the claim agreement or IRS determination.');
    }
    const winner = first!.adjustedGrossIncomeDollars! > second!.adjustedGrossIncomeDollars! ? first! : second!;
    return { winner, reason: 'When both nonjoint parents claim and residency time is equal, the parent with higher AGI has priority.' };
  }

  const winner = uniqueHighestAgi(eligible);
  if (!winner) return needsReview('A unique highest AGI is required when no parent claims the child.');
  if (!parentClaimants.every((claimant) => validAgi(claimant.adjustedGrossIncomeDollars))) {
    return needsReview('AGI is required for each parent who could claim the child.');
  }
  const highestParentAgi = Math.max(...parentClaimants.map((claimant) => claimant.adjustedGrossIncomeDollars!));
  if (winner.parentCount! === 0 && winner.adjustedGrossIncomeDollars! <= highestParentAgi) {
    return needsReview('A nonparent may claim only when that claimant’s AGI exceeds the highest AGI of every eligible parent.');
  }
  return {
    winner,
    reason: 'No parent claims the child; the highest-AGI claimant has priority, subject to the nonparent-over-parent AGI threshold.',
  };
}

/**
 * Returns a winner only for a complete, internally consistent roster. Unknown
 * facts, ties without an authorized resolution, and unsupported years fail closed.
 */
export function resolveQualifyingChildTiebreaker(
  input: QualifyingChildTiebreakerInput,
): QualifyingChildTiebreakerResult {
  const result = resolveWinner(input);
  if ('status' in result) return result;
  return {
    status: 'resolved',
    currentTaxpayerMayTreatChildAsQualifyingChild: result.winner.id === input.currentTaxpayer.id,
    benefitScope: QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE,
    winningClaimantId: result.winner.id,
    reason: result.reason,
  };
}
