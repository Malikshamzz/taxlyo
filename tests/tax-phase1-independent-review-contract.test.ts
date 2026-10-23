import { describe, expect, it } from 'vitest';
import {
  canonicalPhase1ReviewValue,
  phase1ReportedValueDigest,
  phase1ReviewValueForPresentation,
} from '@/engines/tax/accuracy/phase1-independent-review-contract';

describe('Phase 1 independent household review contract', () => {
  it('accepts explicit blank values and keeps blank distinct from false, zero, and empty text', () => {
    const blank = phase1ReportedValueDigest({ householdMemberId: 'member-1', sourceField: 'filed_joint_return', value: null });
    expect(blank).toMatch(/^[0-9a-f]{64}$/);
    expect(blank).not.toBe(phase1ReportedValueDigest({ householdMemberId: 'member-1', sourceField: 'filed_joint_return', value: false }));
    expect(canonicalPhase1ReviewValue('residency_nights_with_taxpayer', null)).toBe('null');
    expect(canonicalPhase1ReviewValue('residency_nights_with_taxpayer', 0)).toBe('nights:0');
  });

  it('binds digests to the exact household row and field', () => {
    const common = { sourceField: 'date_of_birth', value: '2010-02-28' } as const;
    const digest = phase1ReportedValueDigest({ householdMemberId: 'member-1', ...common });
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).not.toBe(phase1ReportedValueDigest({ householdMemberId: 'member-2', ...common }));
    expect(digest).not.toBe(phase1ReportedValueDigest({ householdMemberId: 'member-1', sourceField: 'date_of_death', value: common.value }));
  });

  it('validates enum values, real calendar dates, exact booleans, and bounded whole numbers', () => {
    expect(canonicalPhase1ReviewValue('relationship', 'daughter')).toBe('enum:daughter');
    expect(canonicalPhase1ReviewValue('relationship', 'cousin')).toBeNull();
    expect(canonicalPhase1ReviewValue('date_of_birth', '2020-02-29')).toBe('date:2020-02-29');
    expect(canonicalPhase1ReviewValue('date_of_birth', '2021-02-29')).toBeNull();
    expect(canonicalPhase1ReviewValue('tax_is_blind', true)).toBe('boolean:true');
    expect(canonicalPhase1ReviewValue('tax_is_blind', 'true')).toBeNull();
    expect(canonicalPhase1ReviewValue('full_time_student_months', 12)).toBe('months:12');
    expect(canonicalPhase1ReviewValue('full_time_student_months', 13)).toBeNull();
    expect(canonicalPhase1ReviewValue('residency_nights_with_taxpayer', 367)).toBeNull();
    expect(canonicalPhase1ReviewValue('gross_income_cents', Number.MAX_SAFE_INTEGER + 1)).toBeNull();
  });

  it('validates bounded nested household packages and canonicalizes object-key order', () => {
    const absence = [{ firstNight: '2025-03-01', lastNight: '2025-03-02', absentPerson: 'dependent', reason: 'education' }];
    expect(phase1ReportedValueDigest({ householdMemberId: 'member-1', sourceField: 'qualifying_child_temporary_absence_periods', value: absence })).toMatch(/^[0-9a-f]{64}$/);
    expect(phase1ReportedValueDigest({
      householdMemberId: 'member-1',
      sourceField: 'qualifying_child_temporary_absence_periods',
      value: [{ reason: 'education', absentPerson: 'dependent', lastNight: '2025-03-02', firstNight: '2025-03-01' }],
    })).toBe(phase1ReportedValueDigest({ householdMemberId: 'member-1', sourceField: 'qualifying_child_temporary_absence_periods', value: absence }));
    expect(phase1ReportedValueDigest({
      householdMemberId: 'member-1',
      sourceField: 'qualifying_child_kidnapping_facts',
      value: { kidnappingDate: '2025-04-01', returnDate: '2025-05-01', lawEnforcementPresumesNonFamilyKidnapping: true, nightsWithTaxpayerBeforeKidnapping: 30, nightsWithTaxpayerAfterReturn: 20 },
    })).toMatch(/^[0-9a-f]{64}$/);
    expect(phase1ReportedValueDigest({
      householdMemberId: 'member-1',
      sourceField: 'qualifying_child_section152e_facts',
      value: { separationBasis: 'no_qualifying_separation', custody: { nightsWithParent1: 180, nightsWithParent2: 185 } },
    })).toMatch(/^[0-9a-f]{64}$/);
    expect(phase1ReportedValueDigest({
      householdMemberId: 'member-1',
      sourceField: 'qualifying_child_section152e_facts',
      value: { unexpectedReviewerDecision: true },
    })).toBeNull();
  });

  it('redacts competing-claimant row IDs and excludes them from source-value digests', () => {
    const reported = [{
      claimantId: 'internal-row-id',
      qualifiesAsQualifyingChild: true,
      biologicalOrAdoptiveParentCount: 1,
      jointReturnOfBothParents: false,
      claimsChild: true,
      adjustedGrossIncomeDollars: 50000,
      nightsWithChild: 200,
    }];
    const observed = [{ ...reported[0], claimantId: 'source-transcription-key' }];
    expect(phase1ReportedValueDigest({ householdMemberId: 'member-1', sourceField: 'qualifying_child_other_claimants', value: reported }))
      .toBe(phase1ReportedValueDigest({ householdMemberId: 'member-1', sourceField: 'qualifying_child_other_claimants', value: observed }));
    expect(phase1ReviewValueForPresentation('qualifying_child_other_claimants', reported)).toEqual([{
      claimantId: 'claimant-1',
      qualifiesAsQualifyingChild: true,
      biologicalOrAdoptiveParentCount: 1,
      jointReturnOfBothParents: false,
      claimsChild: true,
      adjustedGrossIncomeDollars: 50000,
      nightsWithChild: 200,
    }]);
    expect(phase1ReportedValueDigest({ householdMemberId: 'member-1', sourceField: 'has_valid_taxpayer_identification', value: true })).toBeNull();
  });
});
