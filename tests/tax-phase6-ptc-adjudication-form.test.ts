import { describe, expect, it } from 'vitest';
import {
  buildPhase6PtcReviewAdjudication,
  createBlankPhase6PtcAdjudicationForm,
  createBlankPhase6PtcSharedPolicyAllocation,
} from '@/features/admin/phase6-ptc-adjudication-form';
import { phase6PtcReviewAdjudicationSchema } from '@/engines/tax/accuracy/phase6-ptc-review-adjudication-contract';

const activeAllocationSource = {
  statementRecordKey: 'd738b2ef-3700-4a48-85df-a335918a10b4',
  policyNumberReviewed: true,
  monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    columnAEnrollmentPremiumDollars: 100,
    columnBSLCSPPremiumDollars: 120,
    columnCAdvancePremiumTaxCreditDollars: 80,
  })),
};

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
    if (!unsupportedResult.success) expect(unsupportedResult.errors.join(' ')).toContain('Add one or more exact Form 1095-A allocation rows');

    const unreviewed = completeSingleForm();
    unreviewed.marketplaceStatementsReconciled = false;
    const unreviewedResult = buildPhase6PtcReviewAdjudication(unreviewed);
    expect(unreviewedResult.success).toBe(false);
    if (!unreviewedResult.success) expect(unreviewedResult.errors.join(' ')).toContain('Form 1095-A statement reconciliation');
  });

  it.each([
    {
      name: 'Situation 1 agreed percentage',
      situation: 'divorced_or_legally_separated_situation_1' as const,
      basis: 'agreed' as const,
      percentage: '40',
    },
    {
      name: 'Situation 1 no-agreement equal split',
      situation: 'divorced_or_legally_separated_situation_1' as const,
      basis: 'equal_split_no_agreement' as const,
    },
    {
      name: 'Situation 2 required equal split',
      situation: 'married_filing_separately_situation_2' as const,
      basis: 'required_equal_split_situation_2' as const,
      filingStatus: 'married_separately' as const,
    },
    {
      name: 'Situation 3 proportional SLCSP method',
      situation: 'two_tax_families_situation_3' as const,
      basis: 'proportional_coverage_family_slcsp_situation_3' as const,
      otherFamilySlcsp: '90',
    },
    {
      name: 'Situation 4 agreed percentage',
      situation: 'two_tax_families_situation_4' as const,
      basis: 'agreed' as const,
      percentage: '60',
    },
    {
      name: 'Situation 4 proportional enrolled-person method',
      situation: 'two_tax_families_situation_4' as const,
      basis: 'proportional_enrolled_individuals' as const,
      coveredIndividuals: '1',
      totalEnrolled: '3',
    },
  ])('builds a strict source-bound payload for $name', ({ situation, basis, percentage, filingStatus, otherFamilySlcsp, coveredIndividuals, totalEnrolled }) => {
    const form = completeSingleForm();
    if (filingStatus) {
      form.filingStatus = filingStatus;
      form.mfsException2ReviewVerified = true;
    }
    form.sharedPolicyAllocationPresent = true;
    form.sharedPolicyAllocationFactsVerified = true;
    const allocation = createBlankPhase6PtcSharedPolicyAllocation();
    allocation.allocationReference = 'allocation-1';
    allocation.policyStatementRecordKey = activeAllocationSource.statementRecordKey;
    allocation.allocationSituation = situation;
    allocation.allocationBasis = basis;
    allocation.firstMonth = '1';
    allocation.lastMonth = '2';
    allocation.allocationPercentage = percentage ?? '';
    allocation.coveredIndividualsInTaxFamily = coveredIndividuals ?? '';
    allocation.totalEnrolledIndividuals = totalEnrolled ?? '';
    if (otherFamilySlcsp) {
      allocation.otherTaxFamilyApplicableSlcspPremiumDollars[0] = otherFamilySlcsp;
      allocation.otherTaxFamilyApplicableSlcspPremiumDollars[1] = otherFamilySlcsp;
    }
    form.sharedPolicyAllocations = [allocation];

    const result = buildPhase6PtcReviewAdjudication(form, [activeAllocationSource]);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(phase6PtcReviewAdjudicationSchema.safeParse(result.adjudication).success).toBe(true);
    const allocationResult = result.adjudication.premiumTaxCredit.sharedPolicyAllocations?.[0];
    expect(allocationResult).toMatchObject({
      allocationReference: 'allocation-1',
      policyGroupReference: activeAllocationSource.statementRecordKey,
      allocationSituation: situation,
      allocationBasis: basis,
      firstMonth: 1,
      lastMonth: 2,
    });
    expect(allocationResult?.monthlyPolicyAmounts[0]).toMatchObject({
      month: 1,
      enrollmentPremiumCents: 10_000,
      applicableSlcspPremiumCents: 12_000,
      advancePremiumTaxCreditCents: 8_000,
    });
    expect(allocationResult?.monthlyPolicyAmounts[2]).toMatchObject({
      month: 3,
      enrollmentPremiumCents: 0,
      applicableSlcspPremiumCents: 0,
      advancePremiumTaxCreditCents: 0,
    });
    if (situation === 'two_tax_families_situation_3') {
      expect(allocationResult?.monthlyPolicyAmounts[0]).toMatchObject({
        otherTaxFamilyApplicableSlcspPremiumCents: 9_000,
      });
    }
  });

  it('fails closed when the selected statement is not active, reviewed, or complete for the allocated months', () => {
    const form = completeSingleForm();
    form.sharedPolicyAllocationPresent = true;
    form.sharedPolicyAllocationFactsVerified = true;
    const allocation = createBlankPhase6PtcSharedPolicyAllocation();
    allocation.allocationReference = 'allocation-1';
    allocation.policyStatementRecordKey = activeAllocationSource.statementRecordKey;
    allocation.allocationPercentage = '50';
    allocation.firstMonth = '1';
    allocation.lastMonth = '1';
    form.sharedPolicyAllocations = [allocation];

    const missingSource = buildPhase6PtcReviewAdjudication(form, []);
    expect(missingSource.success).toBe(false);
    if (!missingSource.success) expect(missingSource.errors.join(' ')).toContain('must select an active Form 1095-A statement');

    const unreviewedSource = buildPhase6PtcReviewAdjudication(form, [{
      ...activeAllocationSource,
      policyNumberReviewed: false,
    }]);
    expect(unreviewedSource.success).toBe(false);
    if (!unreviewedSource.success) expect(unreviewedSource.errors.join(' ')).toContain('reviewed Form 1095-A policy-number fingerprint');

    const incompleteSource = buildPhase6PtcReviewAdjudication(form, [{
      ...activeAllocationSource,
      monthlyAmounts: activeAllocationSource.monthlyAmounts.map((month, index) => index === 0
        ? { ...month, columnCAdvancePremiumTaxCreditDollars: null }
        : month),
    }]);
    expect(incompleteSource.success).toBe(false);
    if (!incompleteSource.success) expect(incompleteSource.errors.join(' ')).toContain('January requires reported Form 1095-A columns A, B, and C');
  });

  it('preserves a blank Form 1095-A column B for no-APTC Situation 3', () => {
    const form = completeSingleForm();
    form.sharedPolicyAllocationPresent = true;
    form.sharedPolicyAllocationFactsVerified = true;
    const allocation = createBlankPhase6PtcSharedPolicyAllocation();
    allocation.allocationReference = 'allocation-situation-3';
    allocation.policyStatementRecordKey = activeAllocationSource.statementRecordKey;
    allocation.allocationSituation = 'two_tax_families_situation_3';
    allocation.allocationBasis = 'proportional_coverage_family_slcsp_situation_3';
    allocation.firstMonth = '1';
    allocation.lastMonth = '1';
    allocation.otherTaxFamilyApplicableSlcspPremiumDollars[0] = '90';
    form.sharedPolicyAllocations = [allocation];

    const source = {
      ...activeAllocationSource,
      monthlyAmounts: activeAllocationSource.monthlyAmounts.map((month, index) => index === 0
        ? { ...month, columnBSLCSPPremiumDollars: null, columnCAdvancePremiumTaxCreditDollars: 0 }
        : month),
    };
    const result = buildPhase6PtcReviewAdjudication(form, [source]);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(phase6PtcReviewAdjudicationSchema.safeParse(result.adjudication).success).toBe(true);
    expect(result.adjudication.premiumTaxCredit.sharedPolicyAllocations?.[0]?.monthlyPolicyAmounts[0]).toMatchObject({
      month: 1,
      enrollmentPremiumCents: 10_000,
      applicableSlcspPremiumCents: null,
      advancePremiumTaxCreditCents: 0,
      otherTaxFamilyApplicableSlcspPremiumCents: 9_000,
    });
  });
});
