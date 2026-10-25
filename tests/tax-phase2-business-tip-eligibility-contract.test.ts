import { describe, expect, it } from 'vitest';
import {
  assessPhase2BusinessTipEligibility,
  phase2BusinessTipEligibilityFactDigest,
  phase2BusinessTipRulePackage,
  PHASE2_BUSINESS_TIP_ELIGIBILITY_CRITERIA,
  type Phase2BusinessTipEligibilityCriteria,
} from '@/engines/tax/accuracy/phase2-business-tip-eligibility-contract';

const profileId = '00000000-0000-4000-8000-000000000101';
const businessId = '00000000-0000-4000-8000-000000000102';
const inventoryDigest = 'a'.repeat(64);
const allCriteria = Object.fromEntries(PHASE2_BUSINESS_TIP_ELIGIBILITY_CRITERIA.map(({ key }) => [key, true])) as Phase2BusinessTipEligibilityCriteria;

function currentFacts(input: {
  readonly tipAmountCents?: number;
  readonly inventorySha256?: string;
  readonly businessName?: string;
} = {}) {
  return {
    taxProfileId: profileId,
    taxYear: 2025,
    businessId,
    recipient: 'primary' as const,
    businessName: input.businessName ?? 'Northside Food Cart',
    scheduleCLine31NetProfitCents: 3_000_000,
    deductibleSelfEmploymentTaxCents: 140_000,
    selfEmployedRetirementPlanDeductionCents: 200_000,
    selfEmployedHealthInsuranceDeductionCents: 100_000,
    otherAllocableDeductionsCents: 0,
    active1099Facts: [{
      formId: '00000000-0000-4000-8000-000000000103',
      formType: '1099_nec' as const,
      payerName: 'Delivery Platform',
      reportingStatus: 'original' as const,
      correctsFormId: null,
      grossAmountCents: 2_500_000,
      reportedTipAmountCents: input.tipAmountCents ?? 450_000,
    }],
    inventorySha256: input.inventorySha256 ?? inventoryDigest,
  };
}

describe('self-employed Schedule 1-A business-tip eligibility evidence contract', () => {
  it('keeps 2024 outside section 224 and 2026 draft-only', () => {
    expect(phase2BusinessTipRulePackage(2024)).toMatchObject({ status: 'not_applicable', calculationPermitted: false });
    const notApplicable = assessPhase2BusinessTipEligibility({
      taxYear: 2024,
      occupationCode: null,
      criteria: allCriteria,
      netIncomeLimitCents: 10_000,
    });
    expect(notApplicable).toMatchObject({ status: 'not_applicable', calculationPermitted: false, verifiedFactCount: 0 });

    expect(phase2BusinessTipRulePackage(2026)).toMatchObject({ status: 'draft_only', calculationPermitted: false });
    const draft = assessPhase2BusinessTipEligibility({
      taxYear: 2026,
      occupationCode: '101',
      criteria: allCriteria,
      netIncomeLimitCents: 10_000,
    });
    expect(draft).toMatchObject({ status: 'draft_only', calculationPermitted: false, verifiedFactCount: 0 });
  });

  it('returns only a source-review candidate for a fully resolved 2025 decision', () => {
    const decision = assessPhase2BusinessTipEligibility({
      taxYear: 2025,
      occupationCode: '101',
      criteria: allCriteria,
      netIncomeLimitCents: 2_000_000,
    });
    expect(decision).toMatchObject({
      status: 'eligible_candidate',
      occupationCode: '101',
      netIncomeLimitCents: 2_000_000,
      unresolvedCriteria: [],
      failedCriteria: [],
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
  });

  it('blocks failed and unresolved criteria, an unlisted occupation, and a missing net-income-limit source', () => {
    const ineligibleCriteria = { ...allCriteria, serviceChargeRuleSatisfied: false };
    expect(assessPhase2BusinessTipEligibility({
      taxYear: 2025,
      occupationCode: '101',
      criteria: ineligibleCriteria,
      netIncomeLimitCents: 10_000,
    }).status).toBe('ineligible');

    const unresolvedCriteria = { ...allCriteria, allocableDeductionsSupported: null };
    expect(assessPhase2BusinessTipEligibility({
      taxYear: 2025,
      occupationCode: '101',
      criteria: unresolvedCriteria,
      netIncomeLimitCents: 10_000,
    })).toMatchObject({ status: 'needs_review', unresolvedCriteria: ['allocableDeductionsSupported'] });

    expect(assessPhase2BusinessTipEligibility({
      taxYear: 2025,
      occupationCode: '000',
      criteria: allCriteria,
      netIncomeLimitCents: 10_000,
    })).toMatchObject({ status: 'needs_review', occupationCode: null });
    expect(assessPhase2BusinessTipEligibility({
      taxYear: 2025,
      occupationCode: '101',
      criteria: allCriteria,
      netIncomeLimitCents: null,
    }).status).toBe('needs_review');
  });

  it('binds the review to the exact current business, active 1099 facts, year, and inventory digest', () => {
    const baseline = phase2BusinessTipEligibilityFactDigest(currentFacts());
    expect(baseline).toMatch(/^[0-9a-f]{64}$/);
    expect(phase2BusinessTipEligibilityFactDigest(currentFacts({ tipAmountCents: 450_001 }))).not.toBe(baseline);
    expect(phase2BusinessTipEligibilityFactDigest(currentFacts({ businessName: 'Northside Food Cart LLC' }))).not.toBe(baseline);
    expect(phase2BusinessTipEligibilityFactDigest(currentFacts({ inventorySha256: 'b'.repeat(64) }))).not.toBe(baseline);
    expect(phase2BusinessTipEligibilityFactDigest({ ...currentFacts(), taxYear: 2026 })).not.toBe(baseline);
    expect(phase2BusinessTipEligibilityFactDigest({
      ...currentFacts(),
      active1099Facts: [{ ...currentFacts().active1099Facts[0], reportedTipAmountCents: 2_500_001 }],
    })).toBeNull();
    expect(phase2BusinessTipEligibilityFactDigest({
      ...currentFacts(),
      active1099Facts: [],
    })).toBeNull();
  });
});
