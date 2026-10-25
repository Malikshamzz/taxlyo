import { describe, expect, it } from 'vitest';
import {
  assessW2QualifiedTipEligibility,
  phase2W2QualifiedTipAmountDigest,
  phase2W2QualifiedTipFactDigest,
  readW2QualifiedTipClaim,
  type PersistedW2QualifiedTipClaimRecord,
  type QualifiedTipEligibilityCriteria,
} from '@/engines/tax/accuracy/phase2-w2-qualified-tip-contract';

const profileId = '00000000-0000-4000-8000-000000000101';
const recordId = '00000000-0000-4000-8000-000000000201';
const criteria: QualifiedTipEligibilityCriteria = {
  occupationOnIrsList: true,
  cashOrCashEquivalent: true,
  receivedFromCustomerOrTipSharing: true,
  voluntaryWithoutNonpaymentConsequence: true,
  notSubjectToNegotiation: true,
  customerOrPayorDeterminedAmount: true,
  serviceChargeRuleSatisfied: true,
  reportedOnPermittedStatementOrForm4137: true,
  notFromProhibitedService: true,
};

function w2Record(overrides: Partial<PersistedW2QualifiedTipClaimRecord> = {}): PersistedW2QualifiedTipClaimRecord {
  return {
    id: recordId,
    tax_profile_id: profileId,
    tax_year: 2025,
    recipient: 'primary',
    employer_id: 'restaurant-1',
    reporting_status: 'original',
    corrects_w2_id: null,
    box7_social_security_tips_cents: 100_000,
    compensation_lines: [
      { kind: 'qualified_tip', amountCents: 80_000, tippedOccupationIsListed: true, supportingStatementAvailable: true },
      { kind: 'nonqualified_tip', amountCents: 20_000 },
      { kind: 'qualified_tip', amountCents: 10_000, tippedOccupationIsListed: true, supportingStatementAvailable: true },
    ],
    ...overrides,
  };
}

describe('Phase 2 W-2 qualified-tip claim contract', () => {
  it('sums only explicitly classified qualified-tip lines and retains line evidence flags in the fact digest', () => {
    const claim = readW2QualifiedTipClaim(w2Record().compensation_lines);
    expect(claim).toEqual({
      amountCents: 90_000,
      lines: [
        { amountCents: 80_000, tippedOccupationIsListed: true, supportingStatementAvailable: true },
        { amountCents: 10_000, tippedOccupationIsListed: true, supportingStatementAvailable: true },
      ],
    });
    const digest = phase2W2QualifiedTipFactDigest({ taxProfileId: profileId, taxYear: 2025, record: w2Record() });
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(phase2W2QualifiedTipFactDigest({
      taxProfileId: profileId,
      taxYear: 2025,
      record: w2Record({ compensation_lines: [{ kind: 'qualified_tip', amountCents: 90_000, tippedOccupationIsListed: false, supportingStatementAvailable: true }] }),
    })).not.toBe(digest);
  });

  it('fails closed for malformed lines, nonpositive amounts, mismatched years, and nonqualified occupation codes', () => {
    expect(readW2QualifiedTipClaim([{ kind: 'qualified_tip', amountCents: Number.MAX_SAFE_INTEGER }, { kind: 'qualified_tip', amountCents: 1 }])).toBeNull();
    expect(readW2QualifiedTipClaim([{ kind: 'qualified_tip', amountCents: 'bad' }])).toBeNull();
    expect(phase2W2QualifiedTipFactDigest({ taxProfileId: profileId, taxYear: 2024, record: w2Record() })).toBeNull();
    expect(phase2W2QualifiedTipFactDigest({
      taxProfileId: profileId,
      taxYear: 2025,
      record: w2Record({ tax_profile_id: 'other-profile' }),
    })).toBeNull();
    expect(phase2W2QualifiedTipFactDigest({
      taxProfileId: profileId,
      taxYear: 2025,
      record: w2Record({ compensation_lines: [{ kind: 'qualified_tip', amountCents: 0 }] }),
    })).toBeNull();
    expect(phase2W2QualifiedTipAmountDigest({ w2RecordId: recordId, amountCents: -1 })).toBeNull();
    expect(assessW2QualifiedTipEligibility({ taxYear: 2025, occupationCode: '000', criteria }).status).toBe('needs_review');
    expect(assessW2QualifiedTipEligibility({ taxYear: 2025, occupationCode: '101', criteria }).status).toBe('eligible_candidate');
    expect(assessW2QualifiedTipEligibility({ taxYear: 2026, occupationCode: '101', criteria }).rulePackage?.status).toBe('draft_only');
  });
});
