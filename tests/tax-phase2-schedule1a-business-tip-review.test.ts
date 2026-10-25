import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createDeterministicFingerprint } from '@/engines/tax/accuracy/integrity';
import {
  PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS,
  phase2Schedule1ABusinessTipValueDigest,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-review-contract';
import { calculatePhase2Schedule1ABusinessTipWorksheet } from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-worksheet';
import { PHASE2_SCHEDULE1A_BUSINESS_TIP_WORKSHEET_GOLDEN_LOCKS } from './fixtures/phase2-2025-2026-schedule1a-business-tip-independent-golden-locks';

const base = {
  taxProfileId: '00000000-0000-4000-8000-000000000101',
  taxYear: 2025,
  sourceRecordTable: 'tax_businesses' as const,
  sourceRecordId: '00000000-0000-4000-8000-000000000201',
  recipient: 'primary' as const,
};

describe('Schedule 1-A business-tip independent comparison contract', () => {
  it('distinguishes an explicitly reported zero from missing or malformed values', () => {
    expect(phase2Schedule1ABusinessTipValueDigest({
      ...base,
      sourceField: 'phase2_schedule1a_other_allocable_excluding_named_cents',
      value: 0,
    })).toMatch(/^[0-9a-f]{64}$/);
    expect(phase2Schedule1ABusinessTipValueDigest({
      ...base,
      sourceField: 'phase2_schedule1a_other_allocable_excluding_named_cents',
      value: null,
    })).toBeNull();
    expect(phase2Schedule1ABusinessTipValueDigest({
      ...base,
      sourceField: 'phase2_schedule1a_other_allocable_excluding_named_cents',
      value: -1,
    })).toBeNull();
  });

  it('requires the three named allocable deductions and explicit residual to be independently reviewable', () => {
    for (const sourceField of PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS) {
      expect(phase2Schedule1ABusinessTipValueDigest({ ...base, sourceField, value: 0 }))
        .toMatch(/^[0-9a-f]{64}$/);
      expect(phase2Schedule1ABusinessTipValueDigest({ ...base, sourceField, value: -1 }))
        .toBeNull();
      expect(phase2Schedule1ABusinessTipValueDigest({ ...base, sourceField, value: null }))
        .toBeNull();
    }
  });

  it('allows a Schedule C loss but rejects negative values for nonnegative amounts', () => {
    expect(phase2Schedule1ABusinessTipValueDigest({
      ...base,
      sourceField: 'phase2_schedule1a_schedule_c_line31_net_profit_cents',
      value: -125_000,
    })).toMatch(/^[0-9a-f]{64}$/);
    expect(phase2Schedule1ABusinessTipValueDigest({
      ...base,
      sourceField: 'phase2_schedule1a_qualified_tips_cents',
      sourceRecordTable: 'tax_1099_forms',
      value: -1,
    })).toBeNull();
  });

  it('does not accept 2024 facts in the 2025/2026 Schedule 1-A evidence contract', () => {
    expect(phase2Schedule1ABusinessTipValueDigest({
      ...base,
      taxYear: 2024,
      sourceField: 'phase2_schedule1a_schedule_c_line31_net_profit_cents',
      value: 0,
    })).toBeNull();
  });

  it('binds comparison digests to owner, year, exact record, recipient, and field', () => {
    const digest = phase2Schedule1ABusinessTipValueDigest({
      ...base,
      sourceField: 'phase2_schedule1a_schedule_c_line31_net_profit_cents',
      value: 250_000,
    });
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(phase2Schedule1ABusinessTipValueDigest({
      ...base,
      taxYear: 2026,
      sourceField: 'phase2_schedule1a_schedule_c_line31_net_profit_cents',
      value: 250_000,
    })).not.toBe(digest);
    expect(phase2Schedule1ABusinessTipValueDigest({
      ...base,
      sourceRecordId: '00000000-0000-4000-8000-000000000202',
      sourceField: 'phase2_schedule1a_schedule_c_line31_net_profit_cents',
      value: 250_000,
    })).not.toBe(digest);
    expect(phase2Schedule1ABusinessTipValueDigest({
      ...base,
      sourceRecordTable: 'tax_1099_forms',
      sourceField: 'reporting_status',
      value: 'original',
    })).not.toBe(digest);
  });
});

describe('Schedule 1-A per-business qualified-tip worksheet arithmetic', () => {
  it('locks the 2025 IRS examples and the 2026 draft line map to exact retained sources', () => {
    expect(Object.isFrozen(PHASE2_SCHEDULE1A_BUSINESS_TIP_WORKSHEET_GOLDEN_LOCKS)).toBe(true);
    expect(PHASE2_SCHEDULE1A_BUSINESS_TIP_WORKSHEET_GOLDEN_LOCKS).toHaveLength(5);
    for (const { fixtureFingerprint, ...lockBody } of PHASE2_SCHEDULE1A_BUSINESS_TIP_WORKSHEET_GOLDEN_LOCKS) {
      expect(fixtureFingerprint).toBe(createDeterministicFingerprint(lockBody));
      for (const authority of lockBody.sourceAuthorities) {
        const snapshotPath = resolve(process.cwd(), authority.immutableSnapshotRef);
        const snapshotSha256 = createHash('sha256').update(readFileSync(snapshotPath)).digest('hex');
        expect(snapshotSha256, authority.id).toBe(authority.sha256);
      }
    }
  });

  it('matches each independent business line and aggregate in the retained goldens', () => {
    for (const golden of PHASE2_SCHEDULE1A_BUSINESS_TIP_WORKSHEET_GOLDEN_LOCKS) {
      const result = calculatePhase2Schedule1ABusinessTipWorksheet(golden.input);
      expect(result.status, golden.id).toBe('calculated');
      expect(result.yearSupport, golden.id).toBe(golden.taxYear === 2025 ? '2025_in_review' : '2026_draft_only');
      expect(result.destinationLine, golden.id).toBe(golden.expected.destinationLine);
      expect(result.candidateAmountCents, golden.id).toBe(golden.expected.candidateAmountCents);
      expect(result.businesses.map((business) => ({
        businessId: business.businessId,
        netIncomeLimitCents: business.netIncomeLimitCents,
        totalReportedQualifiedTipsCents: business.totalReportedQualifiedTipsCents,
        limitedBusinessTipAmountCents: business.limitedBusinessTipAmountCents,
        formWorksheetLines: business.formWorksheetLines,
      })), golden.id).toEqual(golden.expected.businesses);
      expect(result.calculationPermitted, golden.id).toBe(false);
      expect(result.verifiedFactCount, golden.id).toBe(0);
      expect(result.returnTaxCents, golden.id).toBeNull();
      expect(result.refundCents, golden.id).toBeNull();
      expect(result.balanceDueCents, golden.id).toBeNull();
      expect(result.blockers.length, golden.id).toBeGreaterThan(0);
    }
  });

  it('keeps 2024 out of Schedule 1-A and never releases the 2026 draft worksheet', () => {
    const no2024Deduction = calculatePhase2Schedule1ABusinessTipWorksheet({ taxYear: 2024, businesses: [] });
    expect(no2024Deduction.status).toBe('not_applicable');
    expect(no2024Deduction.yearSupport).toBe('not_applicable');
    expect(no2024Deduction.destinationLine).toBeNull();
    expect(no2024Deduction.candidateAmountCents).toBeNull();

    const draft2026 = PHASE2_SCHEDULE1A_BUSINESS_TIP_WORKSHEET_GOLDEN_LOCKS.find(({ taxYear }) => taxYear === 2026)!;
    const draftResult = calculatePhase2Schedule1ABusinessTipWorksheet(draft2026.input);
    expect(draftResult.yearSupport).toBe('2026_draft_only');
    expect(draftResult.calculationPermitted).toBe(false);
    expect(draftResult.returnTaxCents).toBeNull();
  });

  it('fails closed for missing, malformed, overflowing, duplicate, and unsupported facts', () => {
    const valid = PHASE2_SCHEDULE1A_BUSINESS_TIP_WORKSHEET_GOLDEN_LOCKS[0]!.input.businesses[0]!;
    const calc = (business: typeof valid) => calculatePhase2Schedule1ABusinessTipWorksheet({
      taxYear: 2025,
      businesses: [business],
    });
    const noResult = (business: typeof valid) => {
      const result = calc(business);
      expect(result.status).toBe('needs_review');
      expect(result.candidateAmountCents).toBeNull();
      expect(result.businesses).toEqual([]);
    };

    noResult({ ...valid, allocableDeductions: null });
    noResult({ ...valid, forms1099: [] });
    noResult({
      ...valid,
      allocableDeductions: { ...valid.allocableDeductions!, deductibleSelfEmploymentTaxCents: -1 },
    });
    noResult({
      ...valid,
      forms1099: [{ ...valid.forms1099[0]!, reportedQualifiedTipsCents: 500_001 }],
    });
    noResult({ ...valid, scheduleCLine31NetProfitCents: '1e5' });
    noResult({
      ...valid,
      allocableDeductions: {
        deductibleSelfEmploymentTaxCents: Number.MAX_SAFE_INTEGER,
        selfEmployedRetirementPlanCents: 1,
        selfEmployedHealthInsuranceCents: 0,
        otherAllocableExcludingNamedCents: 0,
      },
    });
    noResult({ ...valid, businessSchedule: 'schedule_f' });

    const explicitZero = calc({
      ...valid,
      forms1099: [{ ...valid.forms1099[0]!, reportedGrossCents: 0, reportedQualifiedTipsCents: 0 }],
    });
    expect(explicitZero.status).toBe('calculated');
    expect(explicitZero.candidateAmountCents).toBe(0);

    expect(calculatePhase2Schedule1ABusinessTipWorksheet(null).status).toBe('unsupported');
    expect(calculatePhase2Schedule1ABusinessTipWorksheet({ taxYear: '2025', businesses: [] }).taxYear).toBeNull();
    expect(calculatePhase2Schedule1ABusinessTipWorksheet({ taxYear: 2025, businesses: [null] }).status)
      .toBe('needs_review');

    const duplicateBusiness = calculatePhase2Schedule1ABusinessTipWorksheet({
      taxYear: 2025,
      businesses: [valid, { ...valid, recipient: 'spouse' }],
    });
    expect(duplicateBusiness.status).toBe('needs_review');
    expect(duplicateBusiness.candidateAmountCents).toBeNull();

    const duplicateForm = calculatePhase2Schedule1ABusinessTipWorksheet({
      taxYear: 2025,
      businesses: [
        valid,
        { ...valid, businessId: 'second', forms1099: [{ ...valid.forms1099[0]! }] },
      ],
    });
    expect(duplicateForm.status).toBe('needs_review');
    expect(duplicateForm.candidateAmountCents).toBeNull();

    const draft = PHASE2_SCHEDULE1A_BUSINESS_TIP_WORKSHEET_GOLDEN_LOCKS.find(({ taxYear }) => taxYear === 2026)!;
    const business2026 = draft.input.businesses[0]!;
    const overflowed2026 = calculatePhase2Schedule1ABusinessTipWorksheet({
      taxYear: 2026,
      businesses: [{
        ...business2026,
        forms1099: [...business2026.forms1099, { ...business2026.forms1099[0]!, formId: 'fourth-form' }],
      }],
    });
    expect(overflowed2026.status).toBe('needs_review');
    expect(overflowed2026.candidateAmountCents).toBeNull();
  });
});
