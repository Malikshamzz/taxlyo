import type {
  Phase6PtcAllocationSourceStatement,
  Phase6PtcReviewAdjudication,
} from '@/engines/tax/accuracy/phase6-ptc-review-adjudication-contract';

export type Phase6PtcFilingStatus =
  | 'single'
  | 'married_jointly'
  | 'married_separately'
  | 'head_of_household'
  | 'qualifying_surviving_spouse';

export type Phase6PtcPovertyLineArea = 'contiguous_us' | 'alaska' | 'hawaii';
export type Phase6PtcBelowPovertyPath =
  | 'marketplace_estimated_income_at_least_100_percent'
  | 'lawfully_present_not_medicaid_eligible';

export interface Phase6PtcMonthlyFormEntry {
  readonly month: number;
  enrollmentPremiumDollars: string;
  applicableSlcspDollars: string;
  advancePremiumTaxCreditDollars: string;
}

export type Phase6PtcAllocationSituation =
  | 'divorced_or_legally_separated_situation_1'
  | 'married_filing_separately_situation_2'
  | 'two_tax_families_situation_3'
  | 'two_tax_families_situation_4';

export type Phase6PtcAllocationBasis =
  | 'agreed'
  | 'equal_split_no_agreement'
  | 'required_equal_split_situation_2'
  | 'proportional_coverage_family_slcsp_situation_3'
  | 'proportional_enrolled_individuals';

export interface Phase6PtcSharedPolicyAllocationFormEntry {
  allocationReference: string;
  policyStatementRecordKey: string;
  allocationSituation: Phase6PtcAllocationSituation;
  allocationBasis: Phase6PtcAllocationBasis;
  firstMonth: string;
  lastMonth: string;
  allocationPercentage: string;
  coveredIndividualsInTaxFamily: string;
  totalEnrolledIndividuals: string;
  otherTaxFamilyApplicableSlcspPremiumDollars: string[];
}

export interface Phase6PtcAdjudicationFormState {
  filingStatus: Phase6PtcFilingStatus | '';
  householdModifiedAgiDollars: string;
  householdModifiedAgiWorksheetVerified: boolean;
  taxFamilySize: string;
  taxFamilySizeVerified: boolean;
  povertyLineArea: Phase6PtcPovertyLineArea | '';
  povertyLineAreaVerified: boolean;
  applicableTaxpayerEligibilityVerified: boolean;
  applicableTaxpayerEligible: '' | 'yes' | 'no';
  belowPovertyLineEligibilityPath: '' | Phase6PtcBelowPovertyPath;
  belowPovertyLineEligibilityVerified: boolean;
  mfsException2ReviewVerified: boolean;
  mfsLivingApartWhenReturnFiled: boolean;
  mfsExceptionBasis: 'domestic_abuse' | 'spousal_abandonment' | 'none';
  mfsForm8962CertificationMade: boolean;
  mfsPriorUseHistoryVerified: boolean;
  mfsPriorUseHistory: readonly [boolean, boolean, boolean];
  marketplaceStatementsReconciled: boolean;
  coverageEligibilityAndPremiumPaymentVerified: boolean;
  monthlyAmountsVerified: boolean;
  monthlyAmounts: Phase6PtcMonthlyFormEntry[];
  sharedPolicyAllocationPresent: boolean;
  sharedPolicyAllocationFactsVerified: boolean;
  sharedPolicyAllocations: Phase6PtcSharedPolicyAllocationFormEntry[];
  alternativeCalculationForYearOfMarriageElected: boolean;
  healthReimbursementArrangementPresent: boolean;
  selfEmployedHealthInsuranceDeductionClaimed: boolean;
  nonLawfullyPresentCoveredIndividual: boolean;
}

const months = Array.from({ length: 12 }, (_, index) => index + 1);
const monthLabels = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const priorTaxYears = [2022, 2023, 2024] as const;
const maximumSafeDollars = BigInt(Math.floor(Number.MAX_SAFE_INTEGER / 100));

export function createBlankPhase6PtcSharedPolicyAllocation(): Phase6PtcSharedPolicyAllocationFormEntry {
  return {
    allocationReference: `allocation-${globalThis.crypto.randomUUID()}`,
    policyStatementRecordKey: '',
    allocationSituation: 'divorced_or_legally_separated_situation_1',
    allocationBasis: 'agreed',
    firstMonth: '1',
    lastMonth: '12',
    allocationPercentage: '',
    coveredIndividualsInTaxFamily: '',
    totalEnrolledIndividuals: '',
    otherTaxFamilyApplicableSlcspPremiumDollars: months.map(() => ''),
  };
}

export function createBlankPhase6PtcAdjudicationForm(): Phase6PtcAdjudicationFormState {
  return {
    filingStatus: '',
    householdModifiedAgiDollars: '',
    householdModifiedAgiWorksheetVerified: false,
    taxFamilySize: '',
    taxFamilySizeVerified: false,
    povertyLineArea: '',
    povertyLineAreaVerified: false,
    applicableTaxpayerEligibilityVerified: false,
    applicableTaxpayerEligible: '',
    belowPovertyLineEligibilityPath: '',
    belowPovertyLineEligibilityVerified: false,
    mfsException2ReviewVerified: false,
    mfsLivingApartWhenReturnFiled: false,
    mfsExceptionBasis: 'none',
    mfsForm8962CertificationMade: false,
    mfsPriorUseHistoryVerified: false,
    mfsPriorUseHistory: [false, false, false],
    marketplaceStatementsReconciled: false,
    coverageEligibilityAndPremiumPaymentVerified: false,
    monthlyAmountsVerified: false,
    monthlyAmounts: months.map((month) => ({
      month,
      enrollmentPremiumDollars: '',
      applicableSlcspDollars: '',
      advancePremiumTaxCreditDollars: '',
    })),
    sharedPolicyAllocationPresent: false,
    sharedPolicyAllocationFactsVerified: false,
    sharedPolicyAllocations: [],
    alternativeCalculationForYearOfMarriageElected: false,
    healthReimbursementArrangementPresent: false,
    selfEmployedHealthInsuranceDeductionClaimed: false,
    nonLawfullyPresentCoveredIndividual: false,
  };
}

function wholeDollarsToCents(value: string, allowNegative: boolean): number | null {
  const normalized = value.trim();
  if (!/^-?\d+$/.test(normalized) || (!allowNegative && normalized.startsWith('-'))) return null;
  const dollars = BigInt(normalized);
  if (dollars < -maximumSafeDollars || dollars > maximumSafeDollars) return null;
  const cents = dollars * 100n;
  if (cents < BigInt(Number.MIN_SAFE_INTEGER) || cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(cents);
}

function wholeNumber(value: string, minimum: number, maximum: number): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : null;
}

function centsToDollars(value: number): string {
  return Number.isSafeInteger(value) && value % 100 === 0 ? String(value / 100) : '';
}

export function phase6PtcAdjudicationToFormState(
  adjudication: Phase6PtcReviewAdjudication,
): Phase6PtcAdjudicationFormState {
  const facts = adjudication.premiumTaxCredit;
  const exception2 = facts.mfsException2ReviewFacts;
  const history = new Map((exception2?.priorUseHistory ?? []).map((entry) => [entry.taxYear, entry.claimedUsingException2]));
  const belowPovertyPath = facts.belowPovertyLineEligibilityPath ?? '';

  return {
    ...createBlankPhase6PtcAdjudicationForm(),
    filingStatus: adjudication.filingStatus,
    householdModifiedAgiDollars: centsToDollars(facts.householdModifiedAgiCents),
    householdModifiedAgiWorksheetVerified: facts.householdModifiedAgiWorksheetVerified,
    taxFamilySize: String(facts.taxFamilySize),
    taxFamilySizeVerified: facts.taxFamilySizeVerified,
    povertyLineArea: facts.povertyLineArea,
    povertyLineAreaVerified: facts.povertyLineAreaVerified,
    applicableTaxpayerEligibilityVerified: facts.applicableTaxpayerEligibilityVerified,
    applicableTaxpayerEligible: facts.applicableTaxpayerEligible ? 'yes' : 'no',
    belowPovertyLineEligibilityPath: belowPovertyPath,
    belowPovertyLineEligibilityVerified: facts.belowPovertyLineEligibilityVerified ?? false,
    mfsException2ReviewVerified: exception2?.reviewVerified ?? false,
    mfsLivingApartWhenReturnFiled: exception2?.livingApartWhenReturnFiled ?? false,
    mfsExceptionBasis: exception2?.exceptionBasis ?? 'none',
    mfsForm8962CertificationMade: exception2?.form8962CertificationMade ?? false,
    mfsPriorUseHistoryVerified: exception2?.priorUseHistoryVerified ?? false,
    mfsPriorUseHistory: priorTaxYears.map((year) => history.get(year) ?? false) as [boolean, boolean, boolean],
    marketplaceStatementsReconciled: facts.marketplaceStatementsReconciled,
    coverageEligibilityAndPremiumPaymentVerified: facts.coverageEligibilityAndPremiumPaymentVerified,
    monthlyAmountsVerified: facts.monthlyAmountsVerified,
    monthlyAmounts: facts.monthlyAmounts.map((entry) => ({
      month: entry.month,
      enrollmentPremiumDollars: centsToDollars(entry.enrollmentPremiumCents),
      applicableSlcspDollars: centsToDollars(entry.applicableSlcspPremiumCents),
      advancePremiumTaxCreditDollars: centsToDollars(entry.advancePremiumTaxCreditCents),
    })),
    sharedPolicyAllocationPresent: facts.sharedPolicyAllocationPresent,
    sharedPolicyAllocationFactsVerified: facts.sharedPolicyAllocationFactsVerified ?? false,
    sharedPolicyAllocations: (facts.sharedPolicyAllocations ?? []).map((allocation) => ({
      allocationReference: allocation.allocationReference,
      policyStatementRecordKey: allocation.policyGroupReference,
      allocationSituation: allocation.allocationSituation,
      allocationBasis: allocation.allocationBasis,
      firstMonth: String(allocation.firstMonth),
      lastMonth: String(allocation.lastMonth),
      allocationPercentage: 'allocationPercentage' in allocation && allocation.allocationPercentage !== undefined
        ? String(allocation.allocationPercentage)
        : '',
      coveredIndividualsInTaxFamily: 'coveredIndividualsInTaxFamily' in allocation
        && allocation.coveredIndividualsInTaxFamily !== undefined
        ? String(allocation.coveredIndividualsInTaxFamily)
        : '',
      totalEnrolledIndividuals: 'totalEnrolledIndividuals' in allocation && allocation.totalEnrolledIndividuals !== undefined
        ? String(allocation.totalEnrolledIndividuals)
        : '',
      otherTaxFamilyApplicableSlcspPremiumDollars: allocation.monthlyPolicyAmounts.map((month) =>
        'otherTaxFamilyApplicableSlcspPremiumCents' in month && month.otherTaxFamilyApplicableSlcspPremiumCents !== undefined
          ? centsToDollars(month.otherTaxFamilyApplicableSlcspPremiumCents)
          : '',
      ),
    })),
    alternativeCalculationForYearOfMarriageElected: facts.alternativeCalculationForYearOfMarriageElected,
    healthReimbursementArrangementPresent: facts.healthReimbursementArrangementPresent,
    selfEmployedHealthInsuranceDeductionClaimed: facts.selfEmployedHealthInsuranceDeductionClaimed,
    nonLawfullyPresentCoveredIndividual: facts.nonLawfullyPresentCoveredIndividual,
  };
}

export function buildPhase6PtcReviewAdjudication(
  form: Phase6PtcAdjudicationFormState,
  allocationSourceStatements: readonly Phase6PtcAllocationSourceStatement[] = [],
): { readonly success: true; readonly adjudication: Phase6PtcReviewAdjudication } | {
  readonly success: false;
  readonly errors: readonly string[];
} {
  const errors: string[] = [];
  if (!form.filingStatus) errors.push('Choose the filing status used on the reviewed return.');
  const householdModifiedAgiCents = wholeDollarsToCents(form.householdModifiedAgiDollars, true);
  if (householdModifiedAgiCents === null) errors.push('Enter Form 8962 line 3 as a whole-dollar amount.');
  const taxFamilySize = wholeNumber(form.taxFamilySize, 1, 100);
  if (taxFamilySize === null) errors.push('Enter a tax family size from 1 through 100.');
  if (!form.povertyLineArea) errors.push('Choose the supported poverty-line area.');
  if (form.applicableTaxpayerEligible === '') errors.push('Resolve applicable-taxpayer eligibility as yes or no.');
  if (!form.householdModifiedAgiWorksheetVerified) errors.push('Confirm the household modified-AGI worksheet review.');
  if (!form.taxFamilySizeVerified) errors.push('Confirm the tax-family-size review.');
  if (!form.povertyLineAreaVerified) errors.push('Confirm the poverty-line-area review.');
  if (!form.applicableTaxpayerEligibilityVerified) errors.push('Confirm the applicable-taxpayer eligibility review.');
  if (!form.marketplaceStatementsReconciled) errors.push('Confirm the Form 1095-A statement reconciliation.');
  if (!form.coverageEligibilityAndPremiumPaymentVerified) errors.push('Confirm coverage eligibility and premium-payment review.');
  if (!form.monthlyAmountsVerified) errors.push('Confirm the twelve monthly Form 8962 amount entries.');
  if (form.belowPovertyLineEligibilityPath && !form.belowPovertyLineEligibilityVerified) {
    errors.push('Confirm the selected below-poverty-line eligibility path.');
  }
  if (form.filingStatus === 'married_separately' && !form.mfsException2ReviewVerified) {
    errors.push('Confirm review of the 2025 married-filing-separately Exception 2 facts.');
  }
  if (form.sharedPolicyAllocationPresent !== (form.sharedPolicyAllocations.length > 0)) {
    errors.push('Add one or more exact Form 1095-A allocation rows, or clear the shared-policy indicator.');
  }
  if (form.sharedPolicyAllocations.length > 4) {
    errors.push('Form 8962 Part IV supports up to four allocation rows in this reviewer ledger.');
  }
  if (form.sharedPolicyAllocations.length > 0 && !form.sharedPolicyAllocationFactsVerified) {
    errors.push('Confirm independent review of the shared-policy tax-family facts and allocation basis.');
  }
  if (form.alternativeCalculationForYearOfMarriageElected) {
    errors.push('The alternative calculation for the year of marriage is not supported by this ledger.');
  }
  if (form.healthReimbursementArrangementPresent) {
    errors.push('QSEHRA/ICHRA and related Publication 974 coordination is outside this ledger.');
  }
  if (form.selfEmployedHealthInsuranceDeductionClaimed) {
    errors.push('Self-employed health-insurance deduction and PTC coordination is outside this ledger.');
  }
  if (form.nonLawfullyPresentCoveredIndividual) {
    errors.push('A policy covering a non-lawfully-present individual is outside this ledger.');
  }

  const monthlyAmounts = form.monthlyAmounts.map((entry, index) => {
    const enrollmentPremiumCents = wholeDollarsToCents(entry.enrollmentPremiumDollars, false);
    const applicableSlcspPremiumCents = wholeDollarsToCents(entry.applicableSlcspDollars, false);
    const advancePremiumTaxCreditCents = wholeDollarsToCents(entry.advancePremiumTaxCreditDollars, false);
    const monthLabel = monthLabels[index] ?? `Month ${entry.month}`;
    if (enrollmentPremiumCents === null) errors.push(`${monthLabel} column A must be a non-negative whole-dollar amount.`);
    if (applicableSlcspPremiumCents === null) errors.push(`${monthLabel} column B must be a non-negative whole-dollar amount.`);
    if (advancePremiumTaxCreditCents === null) errors.push(`${monthLabel} column C must be a non-negative whole-dollar amount.`);
    return {
      month: entry.month,
      enrollmentPremiumCents: enrollmentPremiumCents ?? 0,
      applicableSlcspPremiumCents: applicableSlcspPremiumCents ?? 0,
      advancePremiumTaxCreditCents: advancePremiumTaxCreditCents ?? 0,
    };
  });

  if (form.monthlyAmounts.length !== 12) errors.push('The Form 8962 review requires exactly twelve monthly rows.');

  const sourceStatementsByKey = new Map(allocationSourceStatements.map((statement) => [
    statement.statementRecordKey,
    statement,
  ]));
  const sharedPolicyAllocations: unknown[] = [];
  form.sharedPolicyAllocations.forEach((allocation, allocationIndex) => {
    const rowLabel = `Part IV allocation ${allocationIndex + 1}`;
    if (form.filingStatus === 'married_separately'
      && allocation.allocationSituation !== 'married_filing_separately_situation_2') {
      errors.push(`${rowLabel} must use Situation 2 when the reviewed filing status is married filing separately.`);
    }
    if (form.filingStatus !== 'married_separately'
      && allocation.allocationSituation === 'married_filing_separately_situation_2') {
      errors.push(`${rowLabel} Situation 2 requires married-filing-separately or an independently reviewed Form 8962 Exception 1 result; Exception 1 facts are outside this form.`);
    }
    const sourceStatement = sourceStatementsByKey.get(allocation.policyStatementRecordKey);
    if (!sourceStatement) errors.push(`${rowLabel} must select an active Form 1095-A statement.`);
    else if (!sourceStatement.policyNumberReviewed) errors.push(`${rowLabel} requires a reviewed Form 1095-A policy-number fingerprint.`);

    const firstMonth = wholeNumber(allocation.firstMonth, 1, 12);
    const lastMonth = wholeNumber(allocation.lastMonth, 1, 12);
    if (firstMonth === null || lastMonth === null || firstMonth > lastMonth) {
      errors.push(`${rowLabel} requires a valid inclusive period from month 1 through month 12.`);
    }

    let allocationPercentage: number | null = null;
    if (allocation.allocationBasis === 'agreed') {
      allocationPercentage = wholeNumber(allocation.allocationPercentage, 0, 100);
      if (allocationPercentage === null) errors.push(`${rowLabel} agreed share must be a whole percent from 0 through 100.`);
    } else if (allocation.allocationPercentage.trim()) {
      errors.push(`${rowLabel} must leave the percentage blank when the allocation is determined by another IRS method.`);
    }

    const validSituationBasis = (
      allocation.allocationSituation === 'divorced_or_legally_separated_situation_1'
      && (allocation.allocationBasis === 'agreed' || allocation.allocationBasis === 'equal_split_no_agreement')
    ) || (
      allocation.allocationSituation === 'married_filing_separately_situation_2'
      && allocation.allocationBasis === 'required_equal_split_situation_2'
    ) || (
      allocation.allocationSituation === 'two_tax_families_situation_3'
      && allocation.allocationBasis === 'proportional_coverage_family_slcsp_situation_3'
    ) || (
      allocation.allocationSituation === 'two_tax_families_situation_4'
      && (allocation.allocationBasis === 'agreed' || allocation.allocationBasis === 'proportional_enrolled_individuals')
    );
    if (!validSituationBasis) errors.push(`${rowLabel} allocation basis does not match the selected Form 8962 situation.`);

    let coveredIndividualsInTaxFamily: number | null = null;
    let totalEnrolledIndividuals: number | null = null;
    if (allocation.allocationBasis === 'proportional_enrolled_individuals') {
      coveredIndividualsInTaxFamily = wholeNumber(allocation.coveredIndividualsInTaxFamily, 1, 99);
      totalEnrolledIndividuals = wholeNumber(allocation.totalEnrolledIndividuals, 2, 100);
      if (coveredIndividualsInTaxFamily === null || totalEnrolledIndividuals === null
        || coveredIndividualsInTaxFamily >= totalEnrolledIndividuals) {
        errors.push(`${rowLabel} proportional share requires this family's enrolled count to be below the total enrolled count.`);
      }
    } else if (allocation.coveredIndividualsInTaxFamily.trim() || allocation.totalEnrolledIndividuals.trim()) {
      errors.push(`${rowLabel} must leave enrolled-person counts blank unless using the Situation 4 proportional method.`);
    }

    const monthlyPolicyAmounts: Record<string, unknown>[] = months.map((month, monthIndex) => {
      const withinPeriod = firstMonth !== null && lastMonth !== null && month >= firstMonth && month <= lastMonth;
      if (!withinPeriod) {
        return allocation.allocationSituation === 'two_tax_families_situation_3'
          ? {
            month,
            enrollmentPremiumCents: 0,
            applicableSlcspPremiumCents: 0,
            advancePremiumTaxCreditCents: 0,
            otherTaxFamilyApplicableSlcspPremiumCents: 0,
          }
          : { month, enrollmentPremiumCents: 0, applicableSlcspPremiumCents: 0, advancePremiumTaxCreditCents: 0 };
      }

      const sourceMonth = sourceStatement?.monthlyAmounts[monthIndex];
      const isSituation3 = allocation.allocationSituation === 'two_tax_families_situation_3';
      if (!sourceMonth
        || sourceMonth.columnAEnrollmentPremiumDollars === null
        || sourceMonth.columnCAdvancePremiumTaxCreditDollars === null
        || (!isSituation3 && sourceMonth.columnBSLCSPPremiumDollars === null)) {
        errors.push(isSituation3
          ? `${rowLabel} ${monthLabels[monthIndex]} requires reported Form 1095-A columns A and C; the reviewed SLCSP amounts for both families are entered separately.`
          : `${rowLabel} ${monthLabels[monthIndex]} requires reported Form 1095-A columns A, B, and C for the selected allocation period.`);
        return isSituation3
          ? {
            month,
            enrollmentPremiumCents: 0,
            applicableSlcspPremiumCents: 0,
            advancePremiumTaxCreditCents: 0,
            otherTaxFamilyApplicableSlcspPremiumCents: 0,
          }
          : { month, enrollmentPremiumCents: 0, applicableSlcspPremiumCents: 0, advancePremiumTaxCreditCents: 0 };
      }
      const cents = {
        month,
        enrollmentPremiumCents: sourceMonth.columnAEnrollmentPremiumDollars * 100,
        applicableSlcspPremiumCents: sourceMonth.columnBSLCSPPremiumDollars === null
          ? null
          : sourceMonth.columnBSLCSPPremiumDollars * 100,
        advancePremiumTaxCreditCents: sourceMonth.columnCAdvancePremiumTaxCreditDollars * 100,
      };
      if (!isSituation3) return cents;

      const otherFamilySlcspCents = wholeDollarsToCents(
        allocation.otherTaxFamilyApplicableSlcspPremiumDollars[monthIndex] ?? '',
        false,
      );
      if (otherFamilySlcspCents === null) {
        errors.push(`${rowLabel} ${monthLabels[monthIndex]} requires the other tax family's reviewed applicable SLCSP in whole dollars.`);
      }
      return {
        ...cents,
        otherTaxFamilyApplicableSlcspPremiumCents: otherFamilySlcspCents ?? 0,
      };
    });

    if (allocation.allocationSituation !== 'two_tax_families_situation_3'
      && allocation.otherTaxFamilyApplicableSlcspPremiumDollars.some((value) => value.trim() !== '')) {
      errors.push(`${rowLabel} may enter the other tax family's SLCSP only for Situation 3.`);
    }

    if (!allocation.policyStatementRecordKey) errors.push(`${rowLabel} requires an exact active Form 1095-A statement reference.`);
    if (firstMonth === null || lastMonth === null || firstMonth > lastMonth) return;
    const payload: Record<string, unknown> = {
      allocationReference: allocation.allocationReference,
      policyGroupReference: allocation.policyStatementRecordKey,
      allocationSituation: allocation.allocationSituation,
      allocationBasis: allocation.allocationBasis,
      firstMonth,
      lastMonth,
      monthlyPolicyAmounts,
    };
    if (allocation.allocationBasis === 'agreed' && allocationPercentage !== null) {
      payload.allocationPercentage = allocationPercentage;
    }
    if (allocation.allocationSituation === 'two_tax_families_situation_3') {
      payload.taxFamilyCountOnPolicy = 2;
    }
    if (allocation.allocationBasis === 'proportional_enrolled_individuals'
      && coveredIndividualsInTaxFamily !== null
      && totalEnrolledIndividuals !== null) {
      payload.coveredIndividualsInTaxFamily = coveredIndividualsInTaxFamily;
      payload.totalEnrolledIndividuals = totalEnrolledIndividuals;
    }
    sharedPolicyAllocations.push(payload);
  });

  if (errors.length > 0 || householdModifiedAgiCents === null || taxFamilySize === null || !form.filingStatus || !form.povertyLineArea || form.applicableTaxpayerEligible === '') {
    return { success: false, errors };
  }

  const mfsException2ReviewFacts = form.filingStatus === 'married_separately'
    ? {
      reviewVerified: form.mfsException2ReviewVerified,
      livingApartWhenReturnFiled: form.mfsLivingApartWhenReturnFiled,
      exceptionBasis: form.mfsExceptionBasis,
      form8962CertificationMade: form.mfsForm8962CertificationMade,
      priorUseHistoryVerified: form.mfsPriorUseHistoryVerified,
      priorUseHistory: priorTaxYears.map((taxYear, index) => ({
        taxYear,
        claimedUsingException2: form.mfsPriorUseHistory[index] ?? false,
      })),
    }
    : undefined;

  return {
    success: true,
    adjudication: {
      schemaVersion: 'phase6-ptc-review-adjudication-v1',
      filingStatus: form.filingStatus,
      premiumTaxCredit: {
        householdModifiedAgiCents,
        householdModifiedAgiWorksheetVerified: form.householdModifiedAgiWorksheetVerified,
        taxFamilySize,
        taxFamilySizeVerified: form.taxFamilySizeVerified,
        povertyLineArea: form.povertyLineArea,
        povertyLineAreaVerified: form.povertyLineAreaVerified,
        applicableTaxpayerEligibilityVerified: form.applicableTaxpayerEligibilityVerified,
        applicableTaxpayerEligible: form.applicableTaxpayerEligible === 'yes',
        ...(form.belowPovertyLineEligibilityPath ? {
          belowPovertyLineEligibilityPath: form.belowPovertyLineEligibilityPath,
          belowPovertyLineEligibilityVerified: form.belowPovertyLineEligibilityVerified,
        } : {}),
        ...(mfsException2ReviewFacts ? { mfsException2ReviewFacts } : {}),
        marketplaceStatementsReconciled: form.marketplaceStatementsReconciled,
        coverageEligibilityAndPremiumPaymentVerified: form.coverageEligibilityAndPremiumPaymentVerified,
        monthlyAmounts,
        monthlyAmountsVerified: form.monthlyAmountsVerified,
        sharedPolicyAllocationPresent: form.sharedPolicyAllocationPresent,
        ...(form.sharedPolicyAllocations.length > 0 ? {
          sharedPolicyAllocationFactsVerified: form.sharedPolicyAllocationFactsVerified,
          sharedPolicyAllocations: sharedPolicyAllocations as Phase6PtcReviewAdjudication['premiumTaxCredit']['sharedPolicyAllocations'],
        } : {}),
        alternativeCalculationForYearOfMarriageElected: form.alternativeCalculationForYearOfMarriageElected,
        healthReimbursementArrangementPresent: form.healthReimbursementArrangementPresent,
        selfEmployedHealthInsuranceDeductionClaimed: form.selfEmployedHealthInsuranceDeductionClaimed,
        nonLawfullyPresentCoveredIndividual: form.nonLawfullyPresentCoveredIndividual,
      },
    },
  };
}
