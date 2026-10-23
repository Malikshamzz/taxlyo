import { describe, expect, it } from 'vitest';
import {
  calculateFederalCreditAccuracy,
  FEDERAL_CREDIT_AUTHORITIES,
  FEDERAL_CREDIT_GOLDEN_EVIDENCE_STATUS,
} from '@/engines/tax/accuracy';
import { FEDERAL_CREDIT_PHASE6_GOLDEN_EVIDENCE_STATUS } from '@/engines/tax/accuracy/federal-credit-scenarios';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';
import { PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase6-2025-independent-golden-locks';

describe('Phase 6 2025 independent worksheet golden locks', () => {
  it('covers each implemented 2025 credit family with an immutable source-derived case', () => {
    expect(Object.isFrozen(PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS)).toBe(true);
    expect(FEDERAL_CREDIT_GOLDEN_EVIDENCE_STATUS).toBe('partial_independent_locks');
    expect(FEDERAL_CREDIT_PHASE6_GOLDEN_EVIDENCE_STATUS).toBe('missing_independent_locks');
    expect(PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS).toHaveLength(57);
    expect(new Set(PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.map(({ id }) => id)).size).toBe(57);
    expect(PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.map(({ expectedLedger }) => expectedLedger[0].creditId))
      .toEqual([
        'child-tax-credit',
        'child-tax-credit',
        'earned-income-credit',
        'earned-income-credit',
        'child-and-dependent-care-credit',
        'child-and-dependent-care-credit',
        'child-and-dependent-care-credit',
        'american-opportunity-credit',
        'lifetime-learning-credit',
        'american-opportunity-credit',
        'american-opportunity-credit',
        'lifetime-learning-credit',
        'lifetime-learning-credit',
        'savers-credit',
        'savers-credit',
        'savers-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'child-and-dependent-care-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'earned-income-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'premium-tax-credit',
        'earned-income-credit',
      ]);
  });

  it.each(PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS)('$id matches its static worksheet lock', (golden) => {
    const sourceLocks = [
      { authorityId: golden.authorityId, sourceSha256: golden.sourceSha256 },
      ...(golden.supportingAuthorities ?? []).map(({ authorityId, sourceSha256 }) => ({ authorityId, sourceSha256 })),
    ];
    for (const sourceLock of sourceLocks) {
      const authority = FEDERAL_CREDIT_AUTHORITIES.find(({ id }) => id === sourceLock.authorityId);
      expect(authority, `${golden.id}: ${sourceLock.authorityId}`).toBeDefined();
      expect(authority!.sourceSnapshotSha256, `${golden.id}: ${sourceLock.authorityId}`)
        .toBe(sourceLock.sourceSha256);
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: sourceLock.authorityId,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: authority!.sourceSnapshotSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    const result = calculateFederalCreditAccuracy(golden.input);
    expect(result.blockers, golden.id).toEqual([]);
    expect(result.status, golden.id).toBe('needs_review');
    expect(result.finalTaxLiabilityReleased, golden.id).toBe(false);
    expect(result.outputs, golden.id).toMatchObject(golden.expectedOutputs);
    for (const expectedLine of golden.expectedLedger) {
      const actualLine = result.creditLedger.find(({ creditId }) => creditId === expectedLine.creditId);
      expect(actualLine, `${golden.id}: ${expectedLine.creditId}`).toBeDefined();
      expect(actualLine, `${golden.id}: ${expectedLine.creditId}`).toMatchObject(expectedLine);
    }
    if (golden.expectedPremiumTaxCredit) {
      expect(result.premiumTaxCreditReconciliation, golden.id).toMatchObject(golden.expectedPremiumTaxCredit);
    }
  });

  it('rejects one cent above the 2025 EITC investment-income limit', () => {
    const atLimitLock = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-EITC-INVESTMENT-INCOME-AT-LIMIT-001',
    );
    expect(atLimitLock).toBeDefined();
    const atLimitInput = atLimitLock!.input;
    const atLimitEitc = atLimitInput.eitc!;
    const result = calculateFederalCreditAccuracy({
      ...atLimitInput,
      form1040AgiCents: atLimitInput.form1040AgiCents + 1,
      eitc: {
        ...atLimitEitc,
        adjustedGrossIncomeCents: atLimitEitc.adjustedGrossIncomeCents + 1,
        investmentIncomeCents: atLimitEitc.investmentIncomeCents + 1,
      },
    });

    expect(result.blockers).toEqual([]);
    expect(result.creditLedger.find(({ creditId }) => creditId === 'earned-income-credit')).toMatchObject({
      status: 'ineligible',
      amountBeforeLimitationCents: 0,
      refundableRequestedCents: 0,
      refundableAppliedCents: 0,
    });
    expect(result.outputs.totalRefundableCreditsCents).toBe(0);
  });
});
