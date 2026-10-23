/**
 * Resolves the separate IRC § 152(e) rule for children of divorced or
 * separated parents. This result carries dependent/child-credit rights only;
 * it never supplies residency for HOH, EITC, or dependent-care benefits.
 */
export type Section152eParentId = 'parent_1' | 'parent_2';
export type Section152eSeparationBasis =
  | 'divorce_or_separate_maintenance_decree'
  | 'written_separation_agreement'
  | 'lived_apart_last_six_months'
  | 'no_qualifying_separation';

export type Section152eReleaseMethod =
  | 'form_8332_or_similar_statement'
  | 'post_1984_pre_2009_decree'
  | 'pre_1985_decree'
  | 'no_release';

export const SECTION152E_NONCUSTODIAL_PARENT_BENEFIT_SCOPE = [
  'dependent_claim',
  'child_tax_credit',
  'credit_for_other_dependents',
  'additional_child_tax_credit',
] as const;

export const SECTION152E_NONCUSTODIAL_PARENT_EXCLUDED_BENEFITS = [
  'head_of_household',
  'child_and_dependent_care_credit',
  'dependent_care_benefits_exclusion',
  'earned_income_credit',
] as const;

export const SECTION152E_CUSTODIAL_PARENT_PRESERVED_BENEFIT_TESTS = [
  'head_of_household',
  'child_and_dependent_care_credit',
  'dependent_care_benefits_exclusion',
  'earned_income_credit',
] as const;

export interface Section152eParentFacts {
  readonly isBiologicalOrAdoptiveParent: boolean | null;
  /** Form 1040 line 11, in whole dollars; needed only to resolve equal nights. */
  readonly adjustedGrossIncomeDollars: number | null;
}

export interface Section152eCustodyFacts {
  /** Exact nights credited to each parent under the Publication 501 rules. */
  readonly nightsWithParent1: number | null;
  readonly nightsWithParent2: number | null;
  /** Distinct nights in custody of one or both parents, for the over-half test. */
  readonly nightsInCustodyOfEitherParent: number | null;
  readonly separationOccurredDuringTaxYear: boolean | null;
  readonly childLivedWithBothParentsBeforeSeparation: boolean | null;
  /** Used only when separation occurred during the year and the child lived with both before it. */
  readonly postSeparationPeriodNights: number | null;
  readonly postSeparationNightsWithParent1: number | null;
  readonly postSeparationNightsWithParent2: number | null;
  /** The night counts already assign temporary absences to the normal residence parent. */
  readonly temporaryAbsencesAllocated: boolean | null;
  /** The special school-residence rule for a parent who works nights is not modeled. */
  readonly nightWorkScheduleAffectsCustodialParent: boolean | null;
  readonly childEmancipatedDuringTaxYear: boolean | null;
  /** If emancipated, credited custody counts must exclude nights after emancipation. */
  readonly nightsExcludeTimeAfterEmancipation: boolean | null;
}

export interface Section152eReleaseFacts {
  readonly method: Section152eReleaseMethod | null;
  /** Exact tax years named by a form, statement, or decree. */
  readonly releaseTaxYears: readonly number[] | null;
  readonly releaseAllFutureYears: boolean | null;
  readonly releaseSignedYear: number | null;
  readonly releaseIdentifiesThisChild: boolean | null;
  /** A signed substitute statement must contain the same information as Form 8332. */
  readonly releaseContainsRequiredFormInformation: boolean | null;
  readonly releaseOnlyPurposeIsClaimRelease: boolean | null;
  readonly signedByCustodialParent: boolean | null;
  readonly releaseIsUnconditional: boolean | null;
  readonly attachedToCurrentReturn: boolean | null;
  readonly decreeEffectiveYear: number | null;
  readonly decreeStatesNoncustodialParentMayClaim: boolean | null;
  readonly decreeStatesCustodialParentWillNotClaim: boolean | null;
  readonly decreePagesAndSignatureAttached: boolean | null;
  readonly decreeChangedAfter1984ToDisallowClaim: boolean | null;
  /** Required only for the pre-1985 decree rule. */
  readonly noncustodialParentSupportCents: number | null;
  readonly revocationStatusReviewed: boolean | null;
  readonly revocationPresent: boolean | null;
  readonly revocationTaxYears: readonly number[] | null;
  readonly revocationNoticeYear: number | null;
  readonly revocationNoticeProvidedOrReasonablyAttempted: boolean | null;
}

export interface QualifyingChildSection152eFacts {
  readonly separationBasis: Section152eSeparationBasis | null;
  readonly parent1: Section152eParentFacts;
  readonly parent2: Section152eParentFacts;
  readonly currentTaxpayerParent: Section152eParentId | null;
  /** True only when the current return includes both parents of this child. */
  readonly currentReturnIncludesBothParents: boolean | null;
  readonly totalChildSupportCents: number | null;
  /** Includes support treated as provided by a remarried parent's spouse. */
  readonly supportProvidedByOneOrBothParentsCents: number | null;
  readonly multipleSupportAgreementApplies: boolean | null;
  readonly custody: Section152eCustodyFacts;
  readonly release: Section152eReleaseFacts;
  /** These must come from the trusted evidence-review layer, never profile claims. */
  readonly review: {
    readonly separationStatusVerified: boolean | null;
    readonly parentIdentityVerified: boolean | null;
    readonly supportAmountsVerified: boolean | null;
    readonly custodyRecordVerified: boolean | null;
    readonly releaseAndRevocationEvidenceVerified: boolean | null;
  };
}

export interface Section152eClaimAuthorization {
  readonly status: 'eligible';
  readonly taxYear: 2024 | 2025;
  readonly claimantRole: 'noncustodial_parent';
  readonly ruleId: string;
  readonly allowedBenefits: typeof SECTION152E_NONCUSTODIAL_PARENT_BENEFIT_SCOPE;
}

export interface QualifyingChildSection152eResult {
  readonly ruleId: string;
  readonly status: 'applies' | 'does_not_apply' | 'needs_review';
  readonly custodialParent: Section152eParentId | null;
  readonly currentTaxpayerRole: 'custodial_parent' | 'noncustodial_parent' | null;
  /** Rights granted by § 152(e) itself; ordinary eligibility tests still apply. */
  readonly currentTaxpayerMayClaimDependentUnderSection152e: boolean | null;
  readonly currentTaxpayerMayClaimCtcOdcActcUnderSection152e: boolean | null;
  readonly noncustodialParentBenefitScope: typeof SECTION152E_NONCUSTODIAL_PARENT_BENEFIT_SCOPE;
  readonly noncustodialParentExcludedBenefits: typeof SECTION152E_NONCUSTODIAL_PARENT_EXCLUDED_BENEFITS;
  readonly custodialParentPreservedBenefitTests: typeof SECTION152E_CUSTODIAL_PARENT_PRESERVED_BENEFIT_TESTS;
  readonly claimAuthorization?: Section152eClaimAuthorization;
  readonly reason: string;
}

export interface QualifyingChildSection152eInput {
  readonly taxYear: number;
  readonly facts: QualifyingChildSection152eFacts | null;
}

const MAX_TRACKED_TAX_YEAR = 9999;

function result(
  taxYear: number,
  status: QualifyingChildSection152eResult['status'],
  reason: string,
  custodialParent: Section152eParentId | null = null,
  currentTaxpayerRole: QualifyingChildSection152eResult['currentTaxpayerRole'] = null,
): QualifyingChildSection152eResult {
  return {
    ruleId: `federal.${taxYear}.dependents.qualifying-child-section152e`,
    status,
    custodialParent,
    currentTaxpayerRole,
    currentTaxpayerMayClaimDependentUnderSection152e: status === 'applies' && currentTaxpayerRole === 'noncustodial_parent',
    currentTaxpayerMayClaimCtcOdcActcUnderSection152e: status === 'applies' && currentTaxpayerRole === 'noncustodial_parent',
    noncustodialParentBenefitScope: SECTION152E_NONCUSTODIAL_PARENT_BENEFIT_SCOPE,
    noncustodialParentExcludedBenefits: SECTION152E_NONCUSTODIAL_PARENT_EXCLUDED_BENEFITS,
    custodialParentPreservedBenefitTests: SECTION152E_CUSTODIAL_PARENT_PRESERVED_BENEFIT_TESTS,
    reason,
  };
}

function needsReview(taxYear: number, reason: string): QualifyingChildSection152eResult {
  return result(taxYear, 'needs_review', reason);
}

function validWholeDollars(value: number | null): value is number {
  return value !== null && Number.isSafeInteger(value);
}

function validCents(value: number | null): value is number {
  return value !== null && Number.isSafeInteger(value) && value >= 0;
}

function validNightCount(value: number | null, max: number): value is number {
  return value !== null && Number.isInteger(value) && value >= 0 && value <= max;
}

function validTaxYears(years: readonly number[] | null): years is readonly number[] {
  return years !== null
    && Array.isArray(years)
    && years.length <= 100
    && years.every((year) => Number.isSafeInteger(year) && year >= 1900 && year <= MAX_TRACKED_TAX_YEAR)
    && new Set(years).size === years.length;
}

function daysInTaxYear(taxYear: number): number {
  return (Date.UTC(taxYear + 1, 0, 1) - Date.UTC(taxYear, 0, 1)) / (24 * 60 * 60 * 1000);
}

function resolveCustodialParent(
  taxYear: number,
  custody: Section152eCustodyFacts,
  parent1: Section152eParentFacts,
  parent2: Section152eParentFacts,
): Section152eParentId | null | 'review' {
  const days = daysInTaxYear(taxYear);
  if (typeof custody.separationOccurredDuringTaxYear !== 'boolean'
    || custody.temporaryAbsencesAllocated !== true
    || custody.nightWorkScheduleAffectsCustodialParent !== false
    || typeof custody.childEmancipatedDuringTaxYear !== 'boolean') {
    return 'review';
  }
  if (custody.childEmancipatedDuringTaxYear
    && custody.nightsExcludeTimeAfterEmancipation !== true) {
    return 'review';
  }
  if (!validNightCount(custody.nightsInCustodyOfEitherParent, days)
    || !validNightCount(custody.nightsWithParent1, days)
    || !validNightCount(custody.nightsWithParent2, days)) {
    return 'review';
  }
  if (custody.nightsWithParent1 > custody.nightsInCustodyOfEitherParent
    || custody.nightsWithParent2 > custody.nightsInCustodyOfEitherParent
    || custody.nightsInCustodyOfEitherParent > custody.nightsWithParent1 + custody.nightsWithParent2) {
    return 'review';
  }
  if (custody.nightsInCustodyOfEitherParent * 2 <= days) return null;

  let parent1Nights = custody.nightsWithParent1;
  let parent2Nights = custody.nightsWithParent2;
  if (custody.separationOccurredDuringTaxYear) {
    if (custody.childLivedWithBothParentsBeforeSeparation === null) return 'review';
    if (custody.childLivedWithBothParentsBeforeSeparation) {
      const postPeriod = custody.postSeparationPeriodNights;
      const post1 = custody.postSeparationNightsWithParent1;
      const post2 = custody.postSeparationNightsWithParent2;
      if (!validNightCount(postPeriod, days)
        || !validNightCount(post1, postPeriod)
        || !validNightCount(post2, postPeriod)) return 'review';
      parent1Nights = post1;
      parent2Nights = post2;
    }
  }

  if (parent1Nights === parent2Nights) {
    if (!validWholeDollars(parent1.adjustedGrossIncomeDollars)
      || !validWholeDollars(parent2.adjustedGrossIncomeDollars)
      || parent1.adjustedGrossIncomeDollars === parent2.adjustedGrossIncomeDollars) {
      return 'review';
    }
    return parent1.adjustedGrossIncomeDollars > parent2.adjustedGrossIncomeDollars ? 'parent_1' : 'parent_2';
  }
  return parent1Nights > parent2Nights ? 'parent_1' : 'parent_2';
}

function releaseCoversTaxYear(release: Section152eReleaseFacts, taxYear: number): boolean | null {
  if (!validTaxYears(release.releaseTaxYears)
    || typeof release.releaseAllFutureYears !== 'boolean') return null;
  if (release.releaseTaxYears.includes(taxYear)) return true;
  if (!release.releaseAllFutureYears) return false;
  if (!Number.isSafeInteger(release.releaseSignedYear) || release.releaseSignedYear! < 1900) return null;
  return taxYear > release.releaseSignedYear!;
}

function releaseIsEffective(
  taxYear: number,
  release: Section152eReleaseFacts,
): boolean | null {
  if (release == null || typeof release !== 'object' || release.method === null) return null;
  if (release.method === 'no_release') return false;
  if (release.revocationStatusReviewed !== true || typeof release.revocationPresent !== 'boolean') return null;
  if (release.revocationPresent) {
    if (!validTaxYears(release.revocationTaxYears)
      || typeof release.revocationNoticeProvidedOrReasonablyAttempted !== 'boolean') return null;
    if (release.revocationTaxYears.includes(taxYear)
      && release.revocationNoticeProvidedOrReasonablyAttempted) {
      if (!Number.isSafeInteger(release.revocationNoticeYear)
        || release.revocationNoticeYear! < 1900
        || release.revocationNoticeYear! > MAX_TRACKED_TAX_YEAR) return null;
      // A revocation is effective no earlier than the tax year after notice.
      if (taxYear > release.revocationNoticeYear!) return false;
    }
  }

  if (release.method === 'form_8332_or_similar_statement') {
    const covered = releaseCoversTaxYear(release, taxYear);
    if (covered === null) return null;
    if (typeof release.releaseIdentifiesThisChild !== 'boolean'
      || typeof release.releaseContainsRequiredFormInformation !== 'boolean'
      || typeof release.releaseOnlyPurposeIsClaimRelease !== 'boolean'
      || typeof release.signedByCustodialParent !== 'boolean'
      || typeof release.releaseIsUnconditional !== 'boolean'
      || typeof release.attachedToCurrentReturn !== 'boolean') return null;
    return covered
      && release.releaseIdentifiesThisChild
      && release.releaseContainsRequiredFormInformation
      && release.releaseOnlyPurposeIsClaimRelease
      && release.signedByCustodialParent === true
      && release.releaseIsUnconditional === true
      && release.attachedToCurrentReturn === true;
  }

  if (release.method === 'post_1984_pre_2009_decree') {
    if (!Number.isSafeInteger(release.decreeEffectiveYear)) return null;
    if (release.decreeEffectiveYear! < 1985 || release.decreeEffectiveYear! > 2008) return false;
    const covered = releaseCoversTaxYear(release, taxYear);
    if (covered === null) return null;
    if (typeof release.decreeStatesNoncustodialParentMayClaim !== 'boolean'
      || typeof release.releaseIsUnconditional !== 'boolean'
      || typeof release.decreeStatesCustodialParentWillNotClaim !== 'boolean'
      || typeof release.releaseIdentifiesThisChild !== 'boolean'
      || typeof release.signedByCustodialParent !== 'boolean'
      || typeof release.decreePagesAndSignatureAttached !== 'boolean'
      || typeof release.attachedToCurrentReturn !== 'boolean') return null;
    return covered
      && release.decreeStatesNoncustodialParentMayClaim === true
      && release.releaseIsUnconditional === true
      && release.decreeStatesCustodialParentWillNotClaim === true
      && release.releaseIdentifiesThisChild === true
      && release.signedByCustodialParent === true
      && release.decreePagesAndSignatureAttached === true
      && release.attachedToCurrentReturn === true;
  }

  if (release.method === 'pre_1985_decree') {
    if (!Number.isSafeInteger(release.decreeEffectiveYear)) return null;
    if (release.decreeEffectiveYear! >= 1985) return false;
    if (!validTaxYears(release.releaseTaxYears)) return null;
    if (typeof release.releaseIdentifiesThisChild !== 'boolean'
      || typeof release.decreeStatesNoncustodialParentMayClaim !== 'boolean'
      || typeof release.decreeChangedAfter1984ToDisallowClaim !== 'boolean') return null;
    if (!Number.isSafeInteger(release.noncustodialParentSupportCents)
      || release.noncustodialParentSupportCents! < 0) return null;
    const supportMeetsOldRule = release.noncustodialParentSupportCents! >= 60_000;
    return release.releaseTaxYears.includes(taxYear)
      && release.releaseIdentifiesThisChild === true
      && release.decreeStatesNoncustodialParentMayClaim === true
      && release.decreeChangedAfter1984ToDisallowClaim === false
      && supportMeetsOldRule;
  }

  return null;
}

/**
 * Applies the four § 152(e) conditions and keeps its claim scope separate from
 * the ordinary § 152(c)(4) tiebreaker. Unreviewed facts never authorize a claim.
 */
export function resolveQualifyingChildSection152e(
  input: QualifyingChildSection152eInput,
): QualifyingChildSection152eResult {
  if (input.taxYear !== 2024 && input.taxYear !== 2025) {
    return needsReview(input.taxYear, 'A retained, tax-year-specific Publication 501 source for the § 152(e) rule is available only for 2024 and 2025.');
  }
  if (input.facts === null || typeof input.facts !== 'object') {
    return needsReview(input.taxYear, 'The § 152(e) custody, support, release, and source-review facts have not been supplied.');
  }
  const facts = input.facts;
  if (facts.review == null || typeof facts.review !== 'object'
    || facts.parent1 == null || typeof facts.parent1 !== 'object'
    || facts.parent2 == null || typeof facts.parent2 !== 'object'
    || facts.custody == null || typeof facts.custody !== 'object'
    || facts.release == null || typeof facts.release !== 'object') {
    return needsReview(input.taxYear, 'The § 152(e) fact record is incomplete or malformed.');
  }
  const review = facts.review;
  if (review.separationStatusVerified !== true
    || review.parentIdentityVerified !== true
    || review.supportAmountsVerified !== true
    || review.custodyRecordVerified !== true
    || review.releaseAndRevocationEvidenceVerified !== true) {
    return needsReview(input.taxYear, 'The separation, parentage, support, custody, release, and revocation evidence must each be verified before § 152(e) can be resolved.');
  }
  if (facts.separationBasis === null
    || !['divorce_or_separate_maintenance_decree', 'written_separation_agreement', 'lived_apart_last_six_months', 'no_qualifying_separation'].includes(facts.separationBasis)
    || (facts.currentTaxpayerParent !== 'parent_1' && facts.currentTaxpayerParent !== 'parent_2')
    || typeof facts.currentReturnIncludesBothParents !== 'boolean'
    || typeof facts.multipleSupportAgreementApplies !== 'boolean') {
    return needsReview(input.taxYear, 'The qualifying separation basis, current parent role, joint-return unit, and multiple-support-agreement status must be resolved.');
  }
  if (facts.separationBasis === 'no_qualifying_separation') {
    return result(input.taxYear, 'does_not_apply', 'The reviewed facts do not meet one of the § 152(e) parent-separation conditions.');
  }
  if (facts.currentReturnIncludesBothParents) {
    return needsReview(input.taxYear, 'A return filed jointly by both parents is outside the supported custodial/noncustodial claimant model.');
  }
  if (typeof facts.parent1.isBiologicalOrAdoptiveParent !== 'boolean'
    || typeof facts.parent2.isBiologicalOrAdoptiveParent !== 'boolean') {
    return needsReview(input.taxYear, 'Both parents must be identified as the child’s biological or adoptive parents.');
  }
  if (!facts.parent1.isBiologicalOrAdoptiveParent || !facts.parent2.isBiologicalOrAdoptiveParent) {
    return result(input.taxYear, 'does_not_apply', 'The § 152(e) parent rule is limited to the child’s biological or adoptive parents.');
  }
  if (facts.multipleSupportAgreementApplies) {
    return result(input.taxYear, 'does_not_apply', 'The special § 152(e) rule does not apply when the child’s support is determined under a multiple-support agreement.');
  }
  if (!validCents(facts.totalChildSupportCents)
    || !validCents(facts.supportProvidedByOneOrBothParentsCents)
    || facts.totalChildSupportCents === 0
    || facts.supportProvidedByOneOrBothParentsCents > facts.totalChildSupportCents) {
    return needsReview(input.taxYear, 'Total child support and the portion provided by one or both parents must be reconciled as non-negative cents.');
  }
  if (facts.supportProvidedByOneOrBothParentsCents <= facts.totalChildSupportCents / 2) {
    return result(input.taxYear, 'does_not_apply', 'The child did not receive over half of total support from one or both parents.');
  }

  const custodialParent = resolveCustodialParent(input.taxYear, facts.custody, facts.parent1, facts.parent2);
  if (custodialParent === 'review') {
    return needsReview(input.taxYear, 'Exact custody nights, temporary absences, emancipation, night-work treatment, and any separation-year period must be resolved.');
  }
  if (custodialParent === null) {
    return result(input.taxYear, 'does_not_apply', 'The child was not in the custody of one or both parents for more than half of the tax year.');
  }

  const role = facts.currentTaxpayerParent === custodialParent ? 'custodial_parent' : 'noncustodial_parent';
  const release = releaseIsEffective(input.taxYear, facts.release);
  if (release === null) {
    return needsReview(input.taxYear, 'The applicable release, its tax-year scope, current-return attachment, or revocation history is unresolved.');
  }
  if (!release) {
    return result(input.taxYear, 'does_not_apply', 'No effective § 152(e) release or qualifying legacy decree covers this tax year.', custodialParent, role);
  }

  const resolved = result(
    input.taxYear,
    'applies',
    'The reviewed separation, support, custody, and release conditions for IRC § 152(e) are met.',
    custodialParent,
    role,
  );
  if (role !== 'noncustodial_parent') return resolved;
  return {
    ...resolved,
    claimAuthorization: {
      status: 'eligible',
      taxYear: input.taxYear,
      claimantRole: 'noncustodial_parent',
      ruleId: resolved.ruleId,
      allowedBenefits: SECTION152E_NONCUSTODIAL_PARENT_BENEFIT_SCOPE,
    },
  };
}
