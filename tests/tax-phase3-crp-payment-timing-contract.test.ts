import { describe, expect, it } from 'vitest';
import {
  bindCrpPaymentTimingSources,
  assessCrpPaymentTimingAmountReconciliation,
  crpPaymentTimingDigest,
  crpPaymentTimingInputSchema,
  hasCompleteCrpEventTranscription,
  PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES,
  PHASE3_CRP_PAYMENT_TIMING_VERSION,
} from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';

const ids = {
  coverage: '64000000-0000-4000-8000-000000000001',
  payment: '64000000-0000-4000-8000-000000000002',
  benefit: '64000000-0000-4000-8000-000000000003',
  event1: '64000000-0000-4000-8000-000000000004',
  event2: '64000000-0000-4000-8000-000000000005',
  activity: '64000000-0000-4000-8000-000000000006',
  partnership: '64000000-0000-4000-8000-000000000007',
};

const source = (documentId: string) => ({ documentId, pageStart: 1, pageEnd: 2 });

function event(eventId = ids.event1) {
  return {
    eventId,
    sourceKind: 'schedule_f_line4b' as const,
    sourceRecordId: ids.activity,
    recipient: 'primary' as const,
    dateReceived: { status: 'reported' as const, value: '2024-02-15' },
    amount: { status: 'reported' as const, amountCents: 125_000 },
    benefitStatusAtReceipt: 'receiving_retirement' as const,
    paymentSource: source(ids.payment),
    benefitStatusSource: source(ids.benefit),
  };
}

function facts(taxYear: 2024 | 2025 | 2026 = 2024) {
  return {
    schemaVersion: PHASE3_CRP_PAYMENT_TIMING_VERSION,
    taxYear,
    coverageStatus: 'complete_with_payments' as const,
    coverageSource: source(ids.coverage),
    events: [event()],
  };
}

describe('Phase 3 CRP payment timing evidence contract', () => {
  it.each([2024, 2025, 2026] as const)('accepts the exact year-specific v1 event contract for %s', (taxYear) => {
    expect(crpPaymentTimingInputSchema.parse(facts(taxYear))).toMatchObject({ taxYear, schemaVersion: PHASE3_CRP_PAYMENT_TIMING_VERSION });
    expect(PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES[taxYear].sourceState).toBe(taxYear === 2026 ? 'draft_only' : 'final_form');
  });

  it('requires explicit no-payment or unresolved scope states', () => {
    expect(crpPaymentTimingInputSchema.safeParse({ ...facts(), coverageStatus: 'complete_no_payments' }).success).toBe(false);
    expect(crpPaymentTimingInputSchema.parse({ ...facts(), coverageStatus: 'complete_no_payments', events: [] }).coverageStatus).toBe('complete_no_payments');
    expect(crpPaymentTimingInputSchema.parse({ ...facts(), coverageStatus: 'unresolved' }).coverageStatus).toBe('unresolved');
  });

  it('requires source evidence for resolved Social Security status and rejects negative or unsafe cents', () => {
    expect(crpPaymentTimingInputSchema.safeParse({
      ...facts(),
      events: [{ ...event(), benefitStatusSource: null }],
    }).success).toBe(false);
    expect(crpPaymentTimingInputSchema.safeParse({
      ...facts(),
      events: [{ ...event(), amount: { status: 'reported', amountCents: -1 } }],
    }).success).toBe(false);
    expect(crpPaymentTimingInputSchema.safeParse({
      ...facts(),
      events: [{ ...event(), amount: { status: 'reported', amountCents: Number.MAX_SAFE_INTEGER + 1 } }],
    }).success).toBe(false);
  });

  it('retains unresolved payment facts without mistaking them for complete timing evidence', () => {
    const unresolved = { ...event(), dateReceived: { status: 'unresolved' as const, value: null } };
    const parsed = crpPaymentTimingInputSchema.parse({ ...facts(), events: [unresolved] });
    const persisted = bindCrpPaymentTimingSources(parsed, new Map([
      [ids.coverage, 'a'.repeat(64)],
      [ids.payment, 'b'.repeat(64)],
      [ids.benefit, 'c'.repeat(64)],
    ]));
    expect(hasCompleteCrpEventTranscription(persisted)).toBe(false);
  });

  it('requires every event field but accepts an explicitly complete no-CRP year', () => {
    const noCrp = bindCrpPaymentTimingSources({ ...facts(2025), coverageStatus: 'complete_no_payments', events: [] }, new Map([[ids.coverage, 'a'.repeat(64)]]));
    expect(hasCompleteCrpEventTranscription(noCrp)).toBe(true);
    const partiallyUnresolved = bindCrpPaymentTimingSources({ ...facts(), events: [{ ...event(), recipient: 'unresolved' }] }, new Map([
      [ids.coverage, 'a'.repeat(64)],
      [ids.payment, 'b'.repeat(64)],
      [ids.benefit, 'c'.repeat(64)],
    ]));
    expect(hasCompleteCrpEventTranscription(partiallyUnresolved)).toBe(false);
  });

  it('binds private source checksums and creates order-independent event digests', () => {
    const first = { ...facts(), events: [event(ids.event1), event(ids.event2)] };
    const second = { ...facts(), events: [event(ids.event2), event(ids.event1)] };
    const checksums = new Map([
      [ids.coverage, 'a'.repeat(64)],
      [ids.payment, 'b'.repeat(64)],
      [ids.benefit, 'c'.repeat(64)],
    ]);
    const firstPersisted = bindCrpPaymentTimingSources(first, checksums);
    const secondPersisted = bindCrpPaymentTimingSources(second, checksums);
    expect(crpPaymentTimingDigest({ taxProfileId: ids.activity, facts: firstPersisted })).toBe(crpPaymentTimingDigest({ taxProfileId: ids.activity, facts: secondPersisted }));
    expect(firstPersisted.events[0].paymentSource.documentSha256).toBe('b'.repeat(64));
    expect(hasCompleteCrpEventTranscription(firstPersisted)).toBe(true);
  });

  it('rejects duplicate event identifiers and invalid source ranges', () => {
    expect(crpPaymentTimingInputSchema.safeParse({ ...facts(), events: [event(ids.event1), event(ids.event1)] }).success).toBe(false);
    expect(crpPaymentTimingInputSchema.safeParse({
      ...facts(),
      coverageSource: { ...source(ids.coverage), pageStart: 4, pageEnd: 2 },
    }).success).toBe(false);
  });

  it('matches K-1 code AQ totals after summing cents and rounding only the total', () => {
    const first = { ...event(ids.event1), sourceKind: 'k1_box20_code_aq' as const, sourceRecordId: ids.partnership, amount: { status: 'reported' as const, amountCents: 5_049 } };
    const second = { ...event(ids.event2), sourceKind: 'k1_box20_code_aq' as const, sourceRecordId: ids.partnership, amount: { status: 'reported' as const, amountCents: 5_049 } };
    const result = assessCrpPaymentTimingAmountReconciliation({
      facts: { ...facts(2025), events: [first, second] },
      sources: {
        farmActivityInventoryCurrent: true,
        farmActivitySourceAmountsCurrent: true,
        farmActivityAmounts: [],
        farmPartnershipInventoryCurrent: true,
        farmPartnershipSourceAmountsCurrent: true,
        farmPartnershipAmounts: [{ sourceRecordId: ids.partnership, amountStatus: 'reported', amountDollars: 101 }],
      },
    });
    expect(result.k1Status).toBe('matched_box20_code_aq');
    expect(result.status).toBe('within_reported_source_bounds');
    expect(result.calculationPermitted).toBe(false);
  });

  it('marks a K-1 aggregate mismatch and never treats Schedule F line 4b as an exact CRP total', () => {
    const k1Event = { ...event(), sourceKind: 'k1_box20_code_aq' as const, sourceRecordId: ids.partnership };
    const result = assessCrpPaymentTimingAmountReconciliation({
      facts: { ...facts(2025), events: [k1Event] },
      sources: {
        farmActivityInventoryCurrent: true,
        farmActivitySourceAmountsCurrent: true,
        farmActivityAmounts: [],
        farmPartnershipInventoryCurrent: true,
        farmPartnershipSourceAmountsCurrent: true,
        farmPartnershipAmounts: [{ sourceRecordId: ids.partnership, amountStatus: 'reported', amountDollars: 1300 }],
      },
    });
    expect(result.k1Status).toBe('mismatch_box20_code_aq');
    expect(result.status).toBe('conflict');

    const scheduleFResult = assessCrpPaymentTimingAmountReconciliation({
      facts: facts(2025),
      sources: {
        farmActivityInventoryCurrent: true,
        farmActivitySourceAmountsCurrent: true,
        farmActivityAmounts: [{ sourceRecordId: ids.activity, amountStatus: 'reported', amountDollars: 2000 }],
        farmPartnershipInventoryCurrent: true,
        farmPartnershipSourceAmountsCurrent: true,
        farmPartnershipAmounts: [],
      },
    });
    expect(scheduleFResult.scheduleFStatus).toBe('within_line4b_total');
    expect(scheduleFResult.blockers.join(' ')).toContain('upper-bound');
    expect(scheduleFResult.blockers.join(' ')).toContain('does not confirm the CRP-specific total');
  });

  it('blocks source totals when current inventory amounts or event transcription are unresolved', () => {
    const result = assessCrpPaymentTimingAmountReconciliation({
      facts: { ...facts(2025), events: [{ ...event(), amount: { status: 'unresolved', amountCents: null } }] },
      sources: {
        farmActivityInventoryCurrent: true,
        farmActivitySourceAmountsCurrent: false,
        farmActivityAmounts: [{ sourceRecordId: ids.activity, amountStatus: 'unresolved', amountDollars: null }],
        farmPartnershipInventoryCurrent: true,
        farmPartnershipSourceAmountsCurrent: true,
        farmPartnershipAmounts: [{ sourceRecordId: ids.partnership, amountStatus: 'unresolved', amountDollars: null }],
      },
    });
    expect(result.status).toBe('incomplete');
    expect(result.scheduleFStatus).toBe('unresolved');
    expect(result.k1Status).toBe('unresolved');
    expect(result.calculationPermitted).toBe(false);
  });

  it('reports positive K-1 CRP amounts with no event detail as a mismatch', () => {
    const result = assessCrpPaymentTimingAmountReconciliation({
      facts: { ...facts(2025), coverageStatus: 'complete_no_payments', events: [] },
      sources: {
        farmActivityInventoryCurrent: true,
        farmActivitySourceAmountsCurrent: true,
        farmActivityAmounts: [],
        farmPartnershipInventoryCurrent: true,
        farmPartnershipSourceAmountsCurrent: true,
        farmPartnershipAmounts: [{ sourceRecordId: ids.partnership, amountStatus: 'reported', amountDollars: 1 }],
      },
    });
    expect(result.k1Status).toBe('mismatch_box20_code_aq');
    expect(result.status).toBe('conflict');
  });
});
