import type { Phase6PtcReviewAdjudication } from '@/engines/tax/accuracy/phase6-ptc-review-adjudication-contract';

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
    alternativeCalculationForYearOfMarriageElected: facts.alternativeCalculationForYearOfMarriageElected,
    healthReimbursementArrangementPresent: facts.healthReimbursementArrangementPresent,
    selfEmployedHealthInsuranceDeductionClaimed: facts.selfEmployedHealthInsuranceDeductionClaimed,
    nonLawfullyPresentCoveredIndividual: facts.nonLawfullyPresentCoveredIndividual,
  };
}

export function buildPhase6PtcReviewAdjudication(
  form: Phase6PtcAdjudicationFormState,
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
  if (form.sharedPolicyAllocationPresent) {
    errors.push('Shared-policy allocations are outside this ledger until each allocation is bound to its exact policy source.');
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
        alternativeCalculationForYearOfMarriageElected: form.alternativeCalculationForYearOfMarriageElected,
        healthReimbursementArrangementPresent: form.healthReimbursementArrangementPresent,
        selfEmployedHealthInsuranceDeductionClaimed: form.selfEmployedHealthInsuranceDeductionClaimed,
        nonLawfullyPresentCoveredIndividual: form.nonLawfullyPresentCoveredIndividual,
      },
    },
  };
}
