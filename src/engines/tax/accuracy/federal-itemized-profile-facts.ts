import type { Database } from '@/types/database';
import type { FederalItemizedAccuracyInput } from './federal-itemized-accuracy';

/**
 * The small return-level portion of the canonical Phase 5 persistence model.
 * Per-gift facts belong in tax_charitable_contributions; these statuses are
 * intentionally separate because Form 8283 can be triggered by an aggregate
 * of otherwise small non-cash gifts.
 */
export type PersistedItemizedReturnFacts = Pick<
  Database['public']['Tables']['tax_itemized_return_facts']['Row'],
  | 'noncash_form_8283_verification_status'
  | 'standard_deduction_eligibility_status'
>;

export type FederalItemizedReturnFactInputs = Pick<
  FederalItemizedAccuracyInput,
  'hasRequiredNoncashForm8283' | 'standardDeductionEligibilityVerified'
>;

/**
 * The canonical Phase 1 profile fields that can safely inform the Phase 5
 * standard-deduction selector. `can_be_claimed_as_dependent` belongs to the
 * primary taxpayer. For a joint return, a primary `false` does not establish
 * that the spouse also cannot be claimed, so the adapter must not promote it
 * to the return-level `false` engine fact.
 */
export interface PersistedItemizedStandardDeductionProfileFacts {
  readonly personal?: Pick<
    Database['public']['Tables']['personal_profiles']['Row'],
    'can_be_claimed_as_dependent'
  > | null;
  readonly filing?: Pick<
    Database['public']['Tables']['filing_profiles']['Row'],
    'filing_status' | 'spouse_itemizes_deductions'
  > | null;
}

export type FederalItemizedStandardDeductionProfileInputs = Pick<
  FederalItemizedAccuracyInput,
  'canBeClaimedAsDependent' | 'spouseItemizes'
>;

/**
 * Maps owner-scoped persisted return facts into the Phase 5 engine contract.
 * This is deliberately one-way and fail-closed: only the literal `verified`
 * database state establishes either favorable boolean. A missing row, a
 * malformed runtime value, `not_required`, or `required_not_verified` cannot
 * turn an aggregate Form 8283 requirement into a favorable result.
 */
export function mapPersistedItemizedReturnFacts(
  facts: PersistedItemizedReturnFacts | null | undefined,
): FederalItemizedReturnFactInputs {
  if (!facts) return {};

  return {
    hasRequiredNoncashForm8283: facts.noncash_form_8283_verification_status === 'verified',
    standardDeductionEligibilityVerified: facts.standard_deduction_eligibility_status === 'verified',
  };
}

/**
 * Maps only lossless, tax-determinative Phase 1 profile facts into the Phase
 * 5 selector. This does not derive the dependent worksheet's earned income:
 * Form 1040's definition includes more than a W-2 total, so that amount must
 * come from a completed/reconciled worksheet rather than a guessed profile
 * aggregate.
 */
export function mapPersistedItemizedStandardDeductionProfileFacts(
  facts: PersistedItemizedStandardDeductionProfileFacts | null | undefined,
): FederalItemizedStandardDeductionProfileInputs {
  if (!facts) return {};

  const result: {
    canBeClaimedAsDependent?: boolean;
    spouseItemizes?: boolean;
  } = {};
  const filingStatus = facts.filing?.filing_status;
  const primaryCanBeClaimed = facts.personal?.can_be_claimed_as_dependent;

  if (primaryCanBeClaimed === true) {
    // A primary taxpayer who can be claimed makes the return-level condition
    // true regardless of the filing status.
    result.canBeClaimedAsDependent = true;
  } else if (
    primaryCanBeClaimed === false
    && filingStatus !== undefined
    && filingStatus !== 'married_jointly'
  ) {
    // On a joint return, a primary `false` says nothing about whether the
    // spouse can be claimed. Leave it unresolved rather than grant the full
    // regular standard deduction.
    result.canBeClaimedAsDependent = false;
  }

  if (
    filingStatus === 'married_separately'
    && (facts.filing?.spouse_itemizes_deductions === true
      || facts.filing?.spouse_itemizes_deductions === false)
  ) {
    result.spouseItemizes = facts.filing.spouse_itemizes_deductions;
  }

  return result;
}
