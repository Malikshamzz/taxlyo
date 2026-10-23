import { describe, expect, it } from 'vitest';
import {
  buildPhase6PtcReviewAdjudication,
  createBlankPhase6PtcAdjudicationForm,
} from '@/features/admin/phase6-ptc-adjudication-form';

function completeSingleForm() {
  const form = createBlankPhase6PtcAdjudicationForm();
  form.filingStatus = 'single';
  form.householdModifiedAgiDollars = '29970';
  form.householdModifiedAgiWorksheetVerified = true;
  form.taxFamilySize = '2';
  form.taxFamilySizeVerified = true;
  form.povertyLineArea = 'contiguous_us';
  form.povertyLineAreaVerified = true;
  form.applicableTaxpayerEligibilityVerified = true;
  form.applicableTaxpayerEligible = 'yes';
  form.marketplaceStatementsReconciled = true;
  form.coverageEligibilityAndPremiumPaymentVerified = true;
  form.monthlyAmountsVerified = true;
  form.monthlyAmounts = form.monthlyAmounts.map((entry) => ({
    ...entry,
    enrollmentPremiumDollars: '100',
    applicableSlcspDollars: '120',
    advancePremiumTaxCreditDollars: '80',
  }));
  return form;
}

describe('Phase 6 PTC adjudication form contract', () => {
  it('builds January-through-December facts and converts reviewed whole dollars to exact stored cents', () => {
    const result = buildPhase6PtcReviewAdjudication(completeSingleForm());

    expect(result.success).toBe(true);
    if (!result.success) return;
    const facts = result.adjudication.premiumTaxCredit;
    expect(facts.householdModifiedAgiCents).toBe(2_997_000);
    expect(facts.monthlyAmounts).toHaveLength(12);
    expect(facts.monthlyAmounts[0]).toEqual({
      month: 1,
      enrollmentPremiumCents: 10_000,
      applicableSlcspPremiumCents: 12_000,
      advancePremiumTaxCreditCents: 8_000,
    });
    expect(facts.monthlyAmounts[11]?.month).toBe(12);
  });

  it('records exactly the three prior years when the return uses MFS Exception 2', () => {
    const form = completeSingleForm();
    form.filingStatus = 'married_separately';
    form.mfsException2ReviewVerified = true;
    form.mfsLivingApartWhenReturnFiled = true;
    form.mfsExceptionBasis = 'domestic_abuse';
    form.mfsForm8962CertificationMade = true;
    form.mfsPriorUseHistoryVerified = true;
    form.mfsPriorUseHistory = [true, false, false];

    const result = buildPhase6PtcReviewAdjudication(form);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.adjudication.premiumTaxCredit.mfsException2ReviewFacts).toEqual({
      reviewVerified: true,
      livingApartWhenReturnFiled: true,
      exceptionBasis: 'domestic_abuse',
      form8962CertificationMade: true,
      priorUseHistoryVerified: true,
      priorUseHistory: [
        { taxYear: 2022, claimedUsingException2: true },
        { taxYear: 2023, claimedUsingException2: false },
        { taxYear: 2024, claimedUsingException2: false },
      ],
    });
  });

  it('rejects fractional-dollar, unsafe, negative monthly, missing-review, and out-of-scope entries', () => {
    const fractional = completeSingleForm();
    fractional.householdModifiedAgiDollars = '29970.50';
    expect(buildPhase6PtcReviewAdjudication(fractional)).toMatchObject({ success: false });

    const negativeMonthly = completeSingleForm();
    negativeMonthly.monthlyAmounts[0]!.advancePremiumTaxCreditDollars = '-1';
    const negativeResult = buildPhase6PtcReviewAdjudication(negativeMonthly);
    expect(negativeResult.success).toBe(false);
    if (!negativeResult.success) expect(negativeResult.errors.join(' ')).toContain('January column C');

    const unsupported = completeSingleForm();
    unsupported.sharedPolicyAllocationPresent = true;
    const unsupportedResult = buildPhase6PtcReviewAdjudication(unsupported);
    expect(unsupportedResult.success).toBe(false);
    if (!unsupportedResult.success) expect(unsupportedResult.errors.join(' ')).toContain('Shared-policy allocations are outside this ledger');

    const unreviewed = completeSingleForm();
    unreviewed.marketplaceStatementsReconciled = false;
    const unreviewedResult = buildPhase6PtcReviewAdjudication(unreviewed);
    expect(unreviewedResult.success).toBe(false);
    if (!unreviewedResult.success) expect(unreviewedResult.errors.join(' ')).toContain('Form 1095-A statement reconciliation');
  });
});
