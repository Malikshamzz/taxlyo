import { deepFreeze, createDeterministicFingerprint } from './integrity';
import { roundCentsToWholeDollar } from './money';
import { determineAgeForTaxYear } from './family-status';
import {
  SECTION152E_NONCUSTODIAL_PARENT_BENEFIT_SCOPE,
  type Section152eClaimAuthorization,
} from './qualifying-child-section152e';
import type { TaxAccuracyAuthority, TaxRuleDefinition } from './types';
import eitcTable2025 from './data/eitc-table-2025.json';
import ptcApplicableFigure2025 from './data/ptc-applicable-figure-2025.json';

export type FederalCreditFilingStatus =
  | 'single'
  | 'married_jointly'
  | 'married_separately'
  | 'head_of_household'
  | 'qualifying_surviving_spouse';

export type FederalCreditTaxYear = 2025 | 2026;
export type FederalCreditId =
  | 'child-tax-credit'
  | 'additional-child-tax-credit'
  | 'credit-for-other-dependents'
  | 'earned-income-credit'
  | 'child-and-dependent-care-credit'
  | 'american-opportunity-credit'
  | 'lifetime-learning-credit'
  | 'savers-credit'
  | 'premium-tax-credit';

export type FederalCreditOutcomeStatus =
  | 'calculated'
  | 'ineligible'
  | 'needs_review'
  | 'unsupported'
  | 'not_claimed';

export type FederalCreditRelationship =
  | 'child'
  | 'adopted_child'
  | 'stepchild'
  | 'eligible_foster_child'
  | 'sibling'
  | 'stepsibling'
  | 'half_sibling'
  | 'descendant'
  | 'other';

export interface FederalCreditDependentInput {
  readonly personId: string;
  readonly relationship: FederalCreditRelationship;
  readonly ageAtYearEnd: number;
  /** Required for EITC child-age tests; reconciled to the shared Phase 1 age rule. */
  readonly dateOfBirth?: string;
  readonly dateOfBirthVerified?: boolean;
  readonly livedWithTaxpayerMoreThanHalfYear: boolean;
  readonly providedMoreThanHalfOwnSupport: boolean;
  readonly claimedAsDependent: boolean;
  /** True only after the full dependency tests and any tie-breaker are resolved. */
  readonly dependentStatusVerified: boolean;
  /** Server-reviewed IRC § 152(e) authorization; it bypasses residency for dependent credits only. */
  readonly section152eClaimAuthorization?: Section152eClaimAuthorization | null;
  readonly isUsCitizenNationalOrResidentAlien: boolean;
  readonly ssnWorkEligibleByReturnDueDate: boolean;
  readonly tinValidByReturnDueDate: boolean;
  /** A disqualifying joint return was filed; a joint return only for refund is not disqualifying. */
  readonly jointReturnDisqualifiesQualifyingChild: boolean;
  /** Required for an EITC qualifying-child candidate; separates the married-child rule. */
  readonly isMarriedAtYearEnd?: boolean;
  /** The Pub. 596 married-child/dependent exception was evaluated. Required if married. */
  readonly eitcMarriedChildRuleVerified?: boolean;
  /** True when the married child meets the dependency/exception rule for EITC. */
  readonly eitcMarriedChildRuleSatisfied?: boolean;
  /** A full-time student under age 24 for at least five calendar months. */
  readonly fullTimeStudentAtLeastFiveMonths?: boolean;
  readonly permanentlyAndTotallyDisabled?: boolean;
  /**
   * True only after the EITC tie-breaker and claimant eligibility for this
   * child have been verified. The age, relationship, residency, joint-return,
   * and SSN tests are still evaluated by this engine.
   */
  readonly eitcClaimRightVerified?: boolean;
  /** True only when verified tie-breaker and eligibility facts give this filer the child claim. */
  readonly eitcClaimRightEligible?: boolean;
  /** Rule 8 U.S.-residency result after temporary-absence, birth/death, placement, and military rules. */
  readonly eitcUsResidencyTestVerified?: boolean;
  /** Pub. 596 result that the child lived with the filer in the 50 states/DC for over half the year. */
  readonly eitcLivedWithTaxpayerInUnitedStatesMoreThanHalfYear?: boolean;
}

export interface FederalCreditIdentityFacts {
  readonly identityFactsVerified: boolean;
  readonly taxpayerSsnWorkEligibleByDueDate: boolean;
  readonly taxpayerTinValidByDueDate: boolean;
  readonly spouseSsnWorkEligibleByDueDate?: boolean;
  readonly spouseTinValidByDueDate?: boolean;
}

export interface FederalDependentCreditsInput {
  readonly dependents: readonly FederalCreditDependentInput[];
  readonly identity: FederalCreditIdentityFacts;
  readonly modifiedAgiCents: number;
  /** Schedule 8812 lines 2a–2c have been resolved and added to Form 1040 AGI. */
  readonly modifiedAgiWorksheetVerified: boolean;
  /** Form 8812 Earned Income Worksheet result, including non-taxable combat pay. */
  readonly actcEarnedIncomeCents: number;
  readonly actcEarnedIncomeWorksheetVerified: boolean;
  readonly form2555Filed: boolean;
  /** Schedule 8812 Part II-B result when its special 3-or-more-child method applies. */
  readonly alternativeActcAmountCents?: number;
  readonly alternativeActcWorksheetVerified?: boolean;
}

export interface FederalEitcInput {
  readonly earnedIncomeCents: number;
  readonly earnedIncomeWorksheetVerified: boolean;
  /** Verified Form 1040 line 11b AGI (not Schedule 8812/Form 8863 MAGI). */
  readonly adjustedGrossIncomeCents: number;
  readonly adjustedGrossIncomeWorksheetVerified: boolean;
  readonly investmentIncomeCents: number;
  readonly investmentIncomeWorksheetVerified: boolean;
  readonly taxpayerEligibilityFactsVerified: boolean;
  /** EITC childless age thresholds are derived from DOB under the EITC-specific rules. */
  readonly taxpayerDateOfBirth?: string;
  readonly taxpayerDateOfBirthVerified?: boolean;
  readonly spouseDateOfBirth?: string;
  readonly spouseDateOfBirthVerified?: boolean;
  /** Form 1040 EIC eligibility test: filing Form 2555 disallows EITC. */
  readonly form2555Filed: boolean;
  readonly taxpayerIsUsCitizenOrResidentForYear: boolean;
  readonly spouseIsUsCitizenOrResidentForYear?: boolean;
  /** EIC Worksheet main-home test result, including applicable special rules. */
  readonly taxpayerMainHomeInUnitedStatesMoreThanHalfYear: boolean;
  readonly spouseMainHomeInUnitedStatesMoreThanHalfYear?: boolean;
  readonly mainHomeResidencyTestVerified: boolean;
  readonly taxpayerSsnWorkEligibleByDueDate: boolean;
  readonly spouseSsnWorkEligibleByDueDate?: boolean;
  readonly taxpayerCanBeClaimedAsDependent: boolean;
  readonly taxpayerCouldBeAnotherPersonQualifyingChild: boolean;
  readonly spouseCanBeClaimedAsDependent?: boolean;
  readonly spouseCouldBeAnotherPersonQualifyingChild?: boolean;
  readonly taxpayerAgeAtYearEnd: number;
  readonly spouseAgeAtYearEnd?: number;
  readonly taxpayerFullTimeStudentAtLeastFiveMonths: boolean;
  /** Publication 596 age tests use age at death when a filer died during 2025. */
  readonly taxpayerDiedDuringYear: boolean;
  readonly taxpayerDateOfDeath?: string;
  readonly taxpayerDateOfDeathVerified?: boolean;
  readonly spouseDiedDuringYear?: boolean;
  readonly spouseDateOfDeath?: string;
  readonly spouseDateOfDeathVerified?: boolean;
  /** True only after the separated-spouse exception tests were resolved for an MFS filer. */
  readonly separatedSpouseEitcExceptionVerified?: boolean;
  /** Resolved §32(d) separated-spouse exception result; present only when verified. */
  readonly separatedSpouseEitcExceptionSatisfied?: boolean;
  readonly qualifyingChildren: readonly FederalCreditDependentInput[];
}

export interface FederalDependentCarePersonInput {
  readonly personId: string;
  /** Resolved under the Form 2441 qualifying-person definition. */
  readonly qualifyingPersonEligibilityVerified: boolean;
  readonly qualifiedWorkRelatedExpensesCents: number;
}

export interface FederalDependentCareInput {
  readonly persons: readonly FederalDependentCarePersonInput[];
  readonly providerEligibilityAndIdentificationVerified: boolean;
  readonly providerIsEligible: boolean;
  readonly workRelatedExpenseAndWorkRequirementVerified: boolean;
  readonly workRequirementsSatisfied: boolean;
  /** Form 2441 line 4 and, when joint, line 5 after any student/disabled rules. */
  readonly earnedIncomeLimitWorksheetVerified: boolean;
  readonly taxpayerEarnedIncomeCents: number;
  readonly spouseEarnedIncomeCents?: number;
  /** Form 2441 Part III line 24 deductible dependent-care benefits. */
  readonly deductibleDependentCareBenefitsCents: number;
  /** Form 2441 Part III line 25 excluded dependent-care benefits. */
  readonly excludableDependentCareBenefitsCents: number;
  readonly dependentCareBenefitsWorksheetVerified: boolean;
  /** MFS Form 2441 line A exception, when applicable. */
  readonly mfsExceptionVerified?: boolean;
}

export interface FederalPriorYearDependentCareCreditInput {
  /** Form 2441 line 9b result from Worksheet A for 2024 expenses paid in 2025. */
  readonly creditCents: number;
  readonly worksheetVerified: boolean;
}

export type FederalEducationCreditType = 'aotc' | 'llc';

export interface FederalEducationStudentInput {
  readonly studentId: string;
  readonly creditType: FederalEducationCreditType;
  /** Form 8863 student, institution, 1098-T/exception, and eligibility facts. */
  readonly eligibilityVerified: boolean;
  readonly eligibleForClaimedCredit: boolean;
  /** Adjusted qualified expenses after scholarships, benefits, and allocation. */
  readonly adjustedQualifiedExpensesCents: number;
  readonly adjustedQualifiedExpensesVerified: boolean;
  /** AOTC count of prior years claimed; required for AOTC. */
  readonly priorAotcYearsClaimed?: number;
}

export interface FederalEducationCreditsInput {
  readonly students: readonly FederalEducationStudentInput[];
  readonly modifiedAgiCents: number;
  readonly modifiedAgiWorksheetVerified: boolean;
  /** The Form 8863 under-age-24 special rule for refundable AOTC. */
  readonly refundableAotcEligibilityVerified: boolean;
  readonly taxpayerEligibleForRefundableAotc: boolean;
}

export interface FederalSaversContributorInput {
  readonly personId: string;
  /** Form 8880 contributions belong to the taxpayer or, on an MFJ return, spouse. */
  readonly role: 'taxpayer' | 'spouse';
  /** Form 8880 line 5 amount after the required distribution reduction. */
  readonly qualifiedContributionsAfterDistributionsCents: number;
  readonly contributionAndDistributionFactsVerified: boolean;
  readonly age18OrOlderAtYearEnd: boolean;
  readonly canBeClaimedAsDependent: boolean;
  readonly fullTimeStudent: boolean;
}

export interface FederalSaversCreditInput {
  readonly contributors: readonly FederalSaversContributorInput[];
  /** Verified Form 1040 line 11b AGI. */
  readonly adjustedGrossIncomeCents: number;
  readonly adjustedGrossIncomeWorksheetVerified: boolean;
}

export type FederalPovertyLineArea = 'contiguous_us' | 'alaska' | 'hawaii';
export type FederalPtcBelowPovertyEligibilityPath =
  | 'marketplace_estimated_income_at_least_100_percent'
  | 'lawfully_present_not_medicaid_eligible';

export interface FederalPremiumTaxCreditMonthInput {
  readonly month: number;
  /** Final, eligible Form 1095-A column A amount for the tax family and month. */
  readonly enrollmentPremiumCents: number;
  /** Correct applicable Form 1095-A column B SLCSP amount for the coverage family and month. */
  readonly applicableSlcspPremiumCents: number;
  /** Final Form 1095-A column C advance payment amount for the month. */
  readonly advancePremiumTaxCreditCents: number;
}

export type FederalPtcSituation3MonthInput = Omit<FederalPremiumTaxCreditMonthInput, 'applicableSlcspPremiumCents'> & {
  /** Source Form 1095-A column B may be blank for a no-APTC Situation 3 policy. */
  readonly applicableSlcspPremiumCents: number | null;
  /** Other tax family's reviewed applicable SLCSP premium for the same month. */
  readonly otherTaxFamilyApplicableSlcspPremiumCents: number;
};

/**
 * A narrowly reviewed 2025 Form 8962 Part IV allocation row for Situation 1
 * (divorced or legally separated), Situation 2 (married filing separately),
 * Situation 3 (no APTC), or Situation 4 (two tax families).
 * The opaque reference is not the Marketplace policy number or a taxpayer ID;
 * the persisted review contract binds it to an active Form 1095-A statement key.
 * Situation 1 supports an agreed share or the required equal split when there
 * is no agreement. Situation 2 requires a 50% share; ordinary MFS allocates
 * APTC only, while MFS Exception 2 allocates premiums and APTC but not SLCSP.
 * Situation 3 is limited to no-APTC policies shared by exactly two tax
 * families; its premium share is derived monthly from both families' reviewed
 * applicable SLCSP premiums. Situation 4 supports an agreed share or the
 * proportional enrolled-individual method, rounded to a whole percent.
 * Different periods for one opaque policy group use separate, nonoverlapping
 * rows. More than four Part IV rows remain unsupported.
 */
interface FederalPtcSharedPolicyAllocationBase {
  /** Opaque reference for this Part IV allocation row. */
  readonly allocationReference: string;
  /** Opaque source-policy reference; persisted review rows bind it to a Form 1095-A statement key. */
  readonly policyGroupReference: string;
  /** Inclusive Form 8962 Part IV allocation period, January = 1 and December = 12. */
  readonly firstMonth: number;
  readonly lastMonth: number;
}

export type FederalPtcSharedPolicyAllocationInput =
  | (FederalPtcSharedPolicyAllocationBase & {
    readonly allocationSituation: 'divorced_or_legally_separated_situation_1';
    readonly allocationBasis: 'agreed';
    /** Whole percent allocated to this return, from 0 through 100. */
    readonly allocationPercentage: number;
    readonly coveredIndividualsInTaxFamily?: never;
    readonly totalEnrolledIndividuals?: never;
    readonly taxFamilyCountOnPolicy?: never;
    /** Twelve source-reconciled Form 1095-A rows; months outside the allocation period must be zero. */
    readonly monthlyPolicyAmounts: readonly FederalPremiumTaxCreditMonthInput[];
  })
  | (FederalPtcSharedPolicyAllocationBase & {
    readonly allocationSituation: 'divorced_or_legally_separated_situation_1';
    readonly allocationBasis: 'equal_split_no_agreement';
    readonly allocationPercentage?: never;
    readonly coveredIndividualsInTaxFamily?: never;
    readonly totalEnrolledIndividuals?: never;
    readonly taxFamilyCountOnPolicy?: never;
    readonly monthlyPolicyAmounts: readonly FederalPremiumTaxCreditMonthInput[];
  })
  | (FederalPtcSharedPolicyAllocationBase & {
    readonly allocationSituation: 'married_filing_separately_situation_2';
    readonly allocationBasis: 'required_equal_split_situation_2';
    readonly allocationPercentage?: never;
    readonly coveredIndividualsInTaxFamily?: never;
    readonly totalEnrolledIndividuals?: never;
    readonly taxFamilyCountOnPolicy?: never;
    readonly monthlyPolicyAmounts: readonly FederalPremiumTaxCreditMonthInput[];
  })
  | (FederalPtcSharedPolicyAllocationBase & {
    readonly allocationSituation: 'two_tax_families_situation_3';
    readonly allocationBasis: 'proportional_coverage_family_slcsp_situation_3';
    readonly allocationPercentage?: never;
    readonly coveredIndividualsInTaxFamily?: never;
    readonly totalEnrolledIndividuals?: never;
    /** Situation 3 support here is limited to the filer and exactly one other tax family. */
    readonly taxFamilyCountOnPolicy: 2;
    readonly monthlyPolicyAmounts: readonly FederalPtcSituation3MonthInput[];
  })
  | (FederalPtcSharedPolicyAllocationBase & {
    readonly allocationSituation: 'two_tax_families_situation_4';
    readonly allocationBasis: 'agreed';
    /** Whole percent allocated to this return, from 0 through 100. */
    readonly allocationPercentage: number;
    readonly coveredIndividualsInTaxFamily?: never;
    readonly totalEnrolledIndividuals?: never;
    readonly taxFamilyCountOnPolicy?: never;
    readonly monthlyPolicyAmounts: readonly FederalPremiumTaxCreditMonthInput[];
  })
  | (FederalPtcSharedPolicyAllocationBase & {
    readonly allocationSituation: 'two_tax_families_situation_4';
    readonly allocationBasis: 'proportional_enrolled_individuals';
    /** Enrolled people in this return's tax family, used when no share was agreed. */
    readonly coveredIndividualsInTaxFamily: number;
    readonly totalEnrolledIndividuals: number;
    readonly allocationPercentage?: never;
    readonly taxFamilyCountOnPolicy?: never;
    readonly monthlyPolicyAmounts: readonly FederalPremiumTaxCreditMonthInput[];
  });

export interface FederalPtcMfsException2PriorUseFact {
  readonly taxYear: number;
  readonly claimedUsingException2: boolean;
}

/** Privacy-preserving reviewed findings needed for 2025 Form 8962 Exception 2. */
export interface FederalPtcMfsException2ReviewFacts {
  /** Reviewer reconciled each field below to the filing declaration/records. */
  readonly reviewVerified: boolean;
  /** IRS requires the taxpayer to be living apart from the spouse when filing. */
  readonly livingApartWhenReturnFiled: boolean;
  /** Stores only the reviewed exception category, never details of abuse. */
  readonly exceptionBasis: 'domestic_abuse' | 'spousal_abandonment' | 'none';
  /** IRS requires checking the Form 8962 Exception 2 certification box. */
  readonly form8962CertificationMade: boolean;
  /** Verifies the immediately preceding three tax-year use history. */
  readonly priorUseHistoryVerified: boolean;
  readonly priorUseHistory: readonly FederalPtcMfsException2PriorUseFact[];
}

/** Reviewed Form 1040 head-of-household result for 2025 Form 8962 Exception 1. */
export interface FederalPtcMarriedPersonsLivingApartException1ReviewFacts {
  readonly reviewVerified: boolean;
  /** Reconciles the applicable Form 1040 married-persons-who-live-apart HOH test. */
  readonly qualifiesForHeadOfHouseholdUnderMarriedPersonsLivingApartRule: boolean;
}

/**
 * Calculation facts for the narrow 2025 Form 8962 monthly method. The caller
 * supplies source-reconciled Form 1095-A monthly totals and reviewed
 * eligibility findings. Shared-policy support is limited to explicit Part IV
 * Situation 1, 2, and 4 contracts; other allocation, marriage-year,
 * reimbursement, and special-policy cases remain blocked.
 */
export interface FederalPremiumTaxCreditInput {
  /** Form 8962 line 3 household MAGI before its non-negative floor. */
  readonly householdModifiedAgiCents: number;
  readonly householdModifiedAgiWorksheetVerified: boolean;
  /** Form 8962 line 1 family size from the tax return. */
  readonly taxFamilySize: number;
  readonly taxFamilySizeVerified: boolean;
  /** The Form 8962 Table 1 poverty-line area after resolving moves/joint residences. */
  readonly povertyLineArea: FederalPovertyLineArea;
  readonly povertyLineAreaVerified: boolean;
  /** Review includes tax-family/dependent, income, immigration, MEC, and marriage tests. */
  readonly applicableTaxpayerEligibilityVerified: boolean;
  readonly applicableTaxpayerEligible: boolean;
  /** Required when an otherwise eligible taxpayer is below 100% of the poverty line. */
  readonly belowPovertyLineEligibilityPath?: FederalPtcBelowPovertyEligibilityPath;
  readonly belowPovertyLineEligibilityVerified?: boolean;
  /** Form 8962 Exception 2 review outcomes; never stores abuse details. */
  readonly mfsException2ReviewFacts?: FederalPtcMfsException2ReviewFacts;
  /** Reviewed Form 1040 living-apart HOH result for Form 8962 Situation 2 Exception 1. */
  readonly marriedPersonsLivingApartException1ReviewFacts?: FederalPtcMarriedPersonsLivingApartException1ReviewFacts;
  /** Confirms Forms 1095-A are corrected/void-resolved and reconciled to the tax/coverage families. */
  readonly marketplaceStatementsReconciled: boolean;
  /** Confirms QHP, monthly coverage, MEC/employer/Medicaid, and premium-payment rules. */
  readonly coverageEligibilityAndPremiumPaymentVerified: boolean;
  /** Twelve totals for source-reconciled Form 1095-A amounts not listed below as allocated policies. */
  readonly monthlyAmounts: readonly FederalPremiumTaxCreditMonthInput[];
  readonly monthlyAmountsVerified: boolean;
  /** True when any policy amount needs cross-tax-family allocation. */
  readonly sharedPolicyAllocationPresent: boolean;
  /** Confirms the applicable Situation 1, 2, 3, or 4 shared-policy facts and allocation basis. */
  readonly sharedPolicyAllocationFactsVerified?: boolean;
  /** Complete, non-overlapping policy amounts to allocate under the narrow supported contract. */
  readonly sharedPolicyAllocations?: readonly FederalPtcSharedPolicyAllocationInput[];
  /** True when Form 8962 Part V alternative year-of-marriage election is used. */
  readonly alternativeCalculationForYearOfMarriageElected: boolean;
  /** QSEHRA/ICHRA and other reimbursement adjustments need Pub. 974 worksheets. */
  readonly healthReimbursementArrangementPresent: boolean;
  /** Self-employed health-insurance coordination requires the Pub. 974 worksheet. */
  readonly selfEmployedHealthInsuranceDeductionClaimed: boolean;
  /** Mixed lawful/unlawful-presence coverage requires a separate repayment allocation. */
  readonly nonLawfullyPresentCoveredIndividual: boolean;
}

export interface FederalPremiumTaxCreditMonthOutput {
  readonly month: number;
  /** Null when Form 8962 instructions require this column to be left blank. */
  readonly enrollmentPremiumCents: number | null;
  /** Null when Form 8962 instructions require this column to be left blank. */
  readonly applicableSlcspPremiumCents: number | null;
  readonly monthlyContributionAmountCents: number | null;
  readonly maximumMonthlyCreditCents: number;
  readonly premiumTaxCreditCents: number;
  readonly advancePremiumTaxCreditCents: number;
}

export interface FederalPtcSharedPolicyAllocationOutput {
  readonly allocationReference: string;
  readonly policyGroupReference: string;
  readonly allocationSituation:
    | 'divorced_or_legally_separated_situation_1'
    | 'married_filing_separately_situation_2'
    | 'two_tax_families_situation_3'
    | 'two_tax_families_situation_4';
  readonly allocationBasis:
    | 'agreed'
    | 'equal_split_no_agreement'
    | 'required_equal_split_situation_2'
    | 'proportional_coverage_family_slcsp_situation_3'
    | 'proportional_enrolled_individuals';
  /** Whole percent allocated to this return, before converting to Form 8962's decimal fraction. */
  readonly allocationPercentage: number;
  /** Form 8962 Part IV column (e); null means leave the column blank. */
  readonly formColumnEAllocationPercentageDecimal: number | null;
  /** Form 8962 Part IV column (f); null means leave the column blank. */
  readonly formColumnFAllocationPercentageDecimal: number | null;
  /** Form 8962 Part IV column (g); null means leave the column blank. */
  readonly formColumnGAllocationPercentageDecimal: number | null;
  /** Inclusive allocation period entered in Form 8962 Part IV columns (c) and (d). */
  readonly firstMonth: number;
  readonly lastMonth: number;
  readonly monthlyAmounts: readonly Readonly<{
    month: number;
    sourceEnrollmentPremiumCents: number;
    sourceApplicableSlcspPremiumCents: number | null;
    sourceAdvancePremiumTaxCreditCents: number;
    otherTaxFamilyApplicableSlcspPremiumCents?: number | null;
    allocatedEnrollmentPremiumCents: number | null;
    allocatedApplicableSlcspPremiumCents: number | null;
    allocatedAdvancePremiumTaxCreditCents: number | null;
  }>[];
}

export interface FederalPremiumTaxCreditReconciliation {
  readonly taxYear: 2025;
  readonly form8962Line1TaxFamilySize: number;
  readonly form8962Line3HouseholdModifiedAgiCents: number;
  readonly form8962Line4FederalPovertyLineCents: number;
  readonly form8962Line5HouseholdIncomePercent: number;
  readonly form8962Line7ApplicableFigureTenThousandths: number | null;
  readonly form8962Line8aAnnualContributionAmountCents: number | null;
  readonly form8962Line8bMonthlyContributionAmountCents: number | null;
  /** Part IV is completed and line 10 is No when any allocation is present. */
  readonly form8962PartIVCompleted: boolean;
  readonly sharedPolicyAllocations: readonly FederalPtcSharedPolicyAllocationOutput[];
  readonly monthlyAmounts: readonly FederalPremiumTaxCreditMonthOutput[];
  readonly form8962Line24TotalPremiumTaxCreditCents: number;
  readonly form8962Line25TotalAdvancePremiumTaxCreditCents: number;
  readonly form8962Line26NetPremiumTaxCreditCents: number | null;
  readonly form8962Line27ExcessAdvancePremiumTaxCreditCents: number | null;
  readonly form8962Line28RepaymentLimitCents: number | null;
  readonly form8962Line29ExcessAdvanceRepaymentCents: number | null;
}

export interface FederalUnsupportedCreditClaim {
  readonly creditId: string;
  readonly amountCents?: number;
  readonly factsVerified?: boolean;
}

export interface FederalCreditAccuracyInput {
  readonly taxYear: FederalCreditTaxYear;
  readonly filingStatus: FederalCreditFilingStatus;
  /** Amount available from the Form 1040 credit-limit worksheet before Phase 6 credits. */
  readonly incomeTaxAvailableForPhase6CreditsCents: number;
  readonly creditLimitWorksheetFactsVerified: boolean;
  /** Complete return-level inventory including credit families not implemented by this engine. */
  readonly federalCreditClaimInventoryVerified: boolean;
  readonly form1040AgiCents: number;
  readonly form1040AgiLineVerified: boolean;
  readonly otherFederalTaxesCents: number;
  readonly withholdingCents: number;
  readonly estimatedTaxPaymentsCents: number;
  readonly dependents?: FederalDependentCreditsInput;
  readonly eitc?: FederalEitcInput;
  readonly dependentCare?: FederalDependentCareInput;
  /** Worksheet A may produce Form 2441 line 9b even when no current-year care credit is claimed. */
  readonly priorYearDependentCareCredit?: FederalPriorYearDependentCareCreditInput;
  readonly education?: FederalEducationCreditsInput;
  readonly savers?: FederalSaversCreditInput;
  readonly premiumTaxCredit?: FederalPremiumTaxCreditInput;
  readonly unsupportedCreditClaims?: readonly FederalUnsupportedCreditClaim[];
}

export interface FederalCreditLedgerLine {
  readonly creditId: FederalCreditId;
  readonly status: FederalCreditOutcomeStatus;
  readonly qualifyingCount: number;
  readonly maximumCreditCents: number;
  readonly amountBeforeLimitationCents: number;
  readonly nonrefundableRequestedCents: number;
  readonly refundableRequestedCents: number;
  readonly nonrefundableAppliedCents: number;
  readonly refundableAppliedCents: number;
  readonly taxLiabilityLimitationCents: number;
  /** Credit amount produced by the applicable earned-income phase-in before any later limitation. */
  readonly phaseInAmountCents: number;
  readonly phaseOutReductionCents: number;
  readonly unusedNonrefundableCents: number;
  readonly reason: string;
  readonly formWorksheet: string;
  readonly ruleIds: readonly string[];
  readonly authorityIds: readonly string[];
}

export interface FederalCreditAccuracyResult {
  /** Tax arithmetic status; this is deliberately not a released filing result. */
  readonly status: 'needs_review' | 'unsupported';
  readonly finalTaxLiabilityReleased: false;
  readonly outputs: {
    readonly incomeTaxAvailableForPhase6CreditsCents: number;
    readonly nonrefundableCreditsAppliedCents: number;
    readonly incomeTaxAfterPhase6CreditsCents: number | null;
    readonly totalRefundableCreditsCents: number;
    readonly otherFederalTaxesCents: number;
    readonly returnTaxAfterCreditsCents: number | null;
    readonly withholdingCents: number;
    readonly estimatedTaxPaymentsCents: number;
    /** Form 8962 line 29 carried to Schedule 2/other federal taxes. */
    readonly premiumTaxCreditRepaymentCents: number;
    readonly totalPaymentsCents: number | null;
    readonly balanceDueCents: number | null;
    readonly refundCents: number | null;
  };
  readonly premiumTaxCreditReconciliation: FederalPremiumTaxCreditReconciliation | null;
  readonly creditLedger: readonly FederalCreditLedgerLine[];
  readonly blockers: readonly string[];
  readonly releaseBlockers: readonly string[];
  readonly trace?: {
    readonly schemaVersion: '1.0';
    readonly engineId: 'federal-credit-accuracy';
    readonly engineVersion: 'phase6.4.0';
    readonly taxYear: number;
    readonly inputFingerprint: string;
    readonly evaluatedRuleIds: readonly string[];
    readonly authorityIds: readonly string[];
    readonly ordering: readonly FederalCreditId[];
  };
}

const FEDERAL_JURISDICTION = { country: 'US' } as const;

export const FEDERAL_CREDIT_AUTHORITIES: readonly TaxAccuracyAuthority[] = deepFreeze([
  {
    id: 'irs.schedule-8812.2025', kind: 'irs_instruction',
    title: 'Schedule 8812 (Form 1040), Credits for Qualifying Children and Other Dependents, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1040s8--2025.pdf',
    locator: 'Part I lines 1–14; Part II-A lines 16–27', jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: '2025 form, created 2025-07-30', publishedAt: '2025-12-19', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '6936462d67e2309d14a795aa0b88ef613cc6d79617431cfda3a2edf44aea52db',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040s8--2025.pdf',
  },
  {
    id: 'irs.schedule-8812-instructions.2025', kind: 'irs_instruction',
    title: 'Instructions for Schedule 8812 (Form 1040), tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040s8--2025.pdf',
    locator: 'CTC/ACTC/ODC identifying-number requirements; Schedule 8812 and Credit Limit Worksheets A/B',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 instructions', publishedAt: '2026-01-23', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'bb9788cdf068f9d3a666b2fc351b6bd963e1e848f295d0d01df63848628e1794',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040s8--2025.pdf',
  },
  {
    id: 'irs.eitc-inflation.2025', kind: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2024-40, 2025 inflation-adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/pub/irs-irbs/irb24-45.pdf',
    locator: 'Section 3.06, Earned Income Credit: earned-income, maximum-credit, phaseout, and investment-income amounts',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Rev. Proc. 2024-40', publishedAt: '2024-10-22', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'fdf2fd0c5cdc2ac067bb3cf2de99c7f637e10e6db7c84f157479b02ceac4f304',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/irb24-45.pdf',
  },
  {
    id: 'irs.form-1040-instructions.eic.2025', kind: 'irs_instruction',
    title: '2025 Instructions for Form 1040, EIC Worksheet B and Earned Income Credit Table',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040gi--2025.pdf',
    locator: 'EIC Worksheet B Step 1 excludes filers filing Form 2555; Step 4 age question: at least 25 but under 65, with 2025 DOB bounds after 1960-12-31 and before 2001-01-02; Steps 1–3 and the separated-spouse rule; worksheet pages 47–48; Earned Income Credit Table pages 49–60',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 instructions', publishedAt: '2026-01-15', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '482e9c487c608f1bbeaceef35bc3c0933e8b35443cfff447e4279d590468364a',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf',
  },
  {
    id: 'irs.pub-501.2025.filing-status-age-blind', kind: 'irs_publication',
    title: 'Publication 501, Dependents, Standard Deduction, and Filing Information, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2025.pdf',
    locator: 'Qualifying-child age test, including January 1 birthday examples for ages 19 and 24',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2025)', publishedAt: '2026-02-04', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
  {
    id: 'irs.pub596.eitc.2025', kind: 'irs_publication',
    title: 'Publication 596 (2025), Earned Income Credit (EIC)',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p596--2025.pdf',
    locator: 'Rule 8 qualifying-child tests; Rule 11 childless age test: age 25 reached the day before the 25th birthday, age 65 reached on the 65th birthday, and deceased-spouse age-at-death rules; child lived with filer in the 50 states/DC for over half the year, subject to temporary-absence, birth/death, placement, and extended-active-duty rules; Rule 14 taxpayer/spouse U.S. home test',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 publication', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '29e8c6695912318253743210fcd68aaa10ad874c76edcab4aa7dc4b23ff51dbf',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p596--2025.pdf',
  },
  {
    id: 'irs.eitc-inflation.2026', kind: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2025-32, 2026 inflation-adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/pub/irs-irbs/irb25-45.pdf',
    locator: 'Section 3.05 child tax credit; Section 3.06 earned income credit and excessive-investment-income limit',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Rev. Proc. 2025-32', publishedAt: '2025-10-09', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '42a181be1a584c05821e725806efa720550b05e35708fbc2b0b6190b10c8270d',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/irb25-45.pdf',
  },
  {
    id: 'irs.form-2441.2025', kind: 'irs_instruction',
    title: 'Form 2441, Child and Dependent Care Expenses, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f2441--2025.pdf',
    locator: 'Part II lines 2–11; Part III dependent-care-benefit coordination',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 form', publishedAt: '2025-04-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '6c3c2d19163fa4c4de829abf9a89b43f08b4f4f3cb169740fc7da43e914269ce',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f2441--2025.pdf',
  },
  {
    id: 'irs.form-2441-instructions.2025', kind: 'irs_instruction',
    title: 'Instructions for Form 2441, Child and Dependent Care Expenses, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i2441--2025.pdf',
    locator: 'Worksheet A for 2024 expenses paid in 2025; qualifying persons, qualified expenses, work requirements, earned-income limitation, applicable-percentage table, and Credit Limit Worksheet',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 instructions', publishedAt: '2025-03-18', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '86f0669e78b1dc00bfb99e956673d4fccee9e40d6c44d53623dd08e62567fd39',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i2441--2025.pdf',
  },
  {
    id: 'irs.form-8863.2025', kind: 'irs_instruction',
    title: 'Form 8863, Education Credits, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8863--2025.pdf',
    locator: 'Part I refundable AOTC and Part II nonrefundable education credit; Part III per-student computations',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 form', publishedAt: '2025-09-23', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'a251a1cfbd613d5dd81646b276b1cc3562d7efb8bed969491eada7c8eb0d8e00',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f8863--2025.pdf',
  },
  {
    id: 'irs.form-8863-instructions.2025', kind: 'irs_instruction',
    title: 'Instructions for Form 8863, Education Credits, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8863--2025.pdf',
    locator: 'MAGI phaseout tables, student eligibility, adjusted qualified expenses, refundable AOTC limitations, and Credit Limit Worksheet',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 instructions', publishedAt: '2025-09-16', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '195cfd5e93892f0db4162c5b8882236c4d27b26e2934ed99493743ceccf9ea29',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i8863--2025.pdf',
  },
  {
    id: 'irs.form-8880.2025', kind: 'irs_instruction',
    title: 'Form 8880, Credit for Qualified Retirement Savings Contributions, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8880--2025.pdf',
    locator: 'Lines 1–12; contribution caps, filing-status rate table, and tax-liability limitation',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 form', publishedAt: '2025-11-04', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'ba2b28770bc82d318ab0b884e56a572771030ce1a3ec80d85bafd2eea3a2778e',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f8880--2025.pdf',
  },
  {
    id: 'irs.form-8962.2025', kind: 'irs_instruction',
    title: 'Form 8962, Premium Tax Credit, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8962--2025.pdf',
    locator: 'Part I lines 1–8b; Part II lines 10–29, monthly PTC, APTC reconciliation, and repayment',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 form, created 2025-03-25', publishedAt: '2026-01-07', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: 'dc7d2c6b566cac66badae721e2ce47ac47bb4e8b71aafb01721ff7368d803099',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f8962--2025.pdf',
  },
  {
    id: 'irs.form-8962-instructions.2025', kind: 'irs_instruction',
    title: 'Instructions for Form 8962, Premium Tax Credit, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8962--2025.pdf',
    locator: 'Tables 1-1 through 1-3 (2024 poverty guidelines); Worksheet 2 and Table 2; lines 8a/8b; monthly lines 12–23; lines 24–29 and Table 5; applicable-taxpayer, MFS, and below-100%-FPL requirements',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 instructions', publishedAt: '2026-01-29', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: 'f4ac86ada178e8aaaf98124b3450cad0cd5d84f7b16bcadd2dd47910e07bf9a2',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i8962--2025.pdf',
  },
  {
    id: 'irs.form-1095-a.2025', kind: 'irs_instruction',
    title: 'Form 1095-A, Health Insurance Marketplace Statement, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1095a--2025.pdf',
    locator: 'Part III columns A/B/C, monthly lines 21–32 and annual line 33',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 form', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: 'df83be599d3bdcda826862aa5125868c2f481191a53c8417ed5fba91eccc7473',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1095a--2025.pdf',
  },
  {
    id: 'irs.form-1095-a-instructions.2025', kind: 'irs_instruction',
    title: 'Instructions for Form 1095-A, Health Insurance Marketplace Statement, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1095a--2025.pdf',
    locator: 'Part III columns A/B/C, corrected and void statements, monthly and annual totals',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '2025 instructions', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: '6bc30a974c86df473721922f8baa47689b1327f90be5b542f9fc6c9e70213f99',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1095a--2025.pdf',
  },
]);

const CREDIT_RULES = [
  ['2025', 'dependent-credits', ['irs.schedule-8812.2025', 'irs.schedule-8812-instructions.2025'], 'schedule-8812-child-credit-phaseout-limit-and-actc-v1'],
  ['2026', 'dependent-credits', ['irs.schedule-8812.2025', 'irs.schedule-8812-instructions.2025', 'irs.eitc-inflation.2026'], 'schedule-8812-2026-indexed-child-credit-v1'],
  ['2025', 'earned-income-credit', ['irs.eitc-inflation.2025', 'irs.form-1040-instructions.eic.2025', 'irs.pub-501.2025.filing-status-age-blind', 'irs.pub596.eitc.2025'], 'form-1040-eic-table-exact-and-eligibility-v6'],
  ['2026', 'earned-income-credit', ['irs.eitc-inflation.2026'], 'statutory-eitc-2026-table-pending-v1'],
  ['2025', 'dependent-care-credit', ['irs.form-2441.2025', 'irs.form-2441-instructions.2025'], 'form-2441-graduated-rate-expense-and-work-limit-v1'],
  ['2025', 'education-credits', ['irs.form-8863.2025', 'irs.form-8863-instructions.2025'], 'form-8863-aotc-llc-and-phaseout-v1'],
  ['2025', 'savers-credit', ['irs.form-8880.2025', 'irs.form-1040-instructions.eic.2025'], 'form-8880-filing-status-table-contribution-cap-v2'],
  ['2025', 'premium-tax-credit', ['irs.form-8962.2025', 'irs.form-8962-instructions.2025', 'irs.form-1095-a.2025', 'irs.form-1095-a-instructions.2025'], 'form-8962-monthly-ptc-aptc-reconciliation-and-repayment-v2'],
  ['2025', 'credit-ordering', ['irs.form-2441.2025', 'irs.form-8863.2025', 'irs.form-8880.2025', 'irs.schedule-8812.2025'], 'form-1040-nonrefundable-credit-limit-order-v1'],
] as const;

export const FEDERAL_CREDIT_RULES: readonly TaxRuleDefinition[] = deepFreeze(
  CREDIT_RULES.map(([taxYear, suffix, authorityIds, formulaId]) => ({
    id: `federal.${taxYear}.credits.${suffix}`,
    taxYear: Number(taxYear),
    jurisdiction: FEDERAL_JURISDICTION,
    effectiveStart: `${taxYear}-01-01`,
    expirationDate: `${taxYear}-12-31`,
    version: `${taxYear}.1.0`,
    status: 'under_review' as const,
    authorityIds,
    dependencies: suffix === 'credit-ordering' ? [
      `federal.${taxYear}.credits.dependent-care-credit`,
      `federal.${taxYear}.credits.education-credits`,
      `federal.${taxYear}.credits.savers-credit`,
      `federal.${taxYear}.credits.dependent-credits`,
    ] : [],
    implementation: {
      module: '@/engines/tax/accuracy/federal-credit-accuracy',
      formulaId,
      precisionPolicy: 'integer cents; Form 1040 EITC table entries use source-defined whole-dollar lookup rows; no floating-point interpolation',
    },
  })),
);

const TAX_YEAR_PARAMETERS = deepFreeze({
  2025: {
    childCreditCents: 220_000,
    actcPerChildLimitCents: 170_000,
    otherDependentCreditCents: 50_000,
    ctcPhaseoutStartCents: { married_jointly: 40_000_000, other: 20_000_000 },
    eitcInvestmentIncomeLimitCents: 1_195_000,
    eitc: {
      0: { earnedIncomeCents: 849_000, maximumCreditCents: 64_900, phaseoutStart: { other: 1_062_000, married_jointly: 1_773_000 }, phaseoutEnd: { other: 1_910_400, married_jointly: 2_621_400 }, phaseInRateNumerator: 765, phaseInRateDenominator: 10_000, phaseOutRateNumerator: 765, phaseOutRateDenominator: 10_000 },
      1: { earnedIncomeCents: 1_273_000, maximumCreditCents: 432_800, phaseoutStart: { other: 2_335_000, married_jointly: 3_047_000 }, phaseoutEnd: { other: 5_043_400, married_jointly: 5_755_400 }, phaseInRateNumerator: 34, phaseInRateDenominator: 100, phaseOutRateNumerator: 1598, phaseOutRateDenominator: 10_000 },
      2: { earnedIncomeCents: 1_788_000, maximumCreditCents: 715_200, phaseoutStart: { other: 2_335_000, married_jointly: 3_047_000 }, phaseoutEnd: { other: 5_731_000, married_jointly: 6_443_000 }, phaseInRateNumerator: 40, phaseInRateDenominator: 100, phaseOutRateNumerator: 2106, phaseOutRateDenominator: 10_000 },
      3: { earnedIncomeCents: 1_788_000, maximumCreditCents: 804_600, phaseoutStart: { other: 2_335_000, married_jointly: 3_047_000 }, phaseoutEnd: { other: 6_155_500, married_jointly: 6_867_500 }, phaseInRateNumerator: 45, phaseInRateDenominator: 100, phaseOutRateNumerator: 2106, phaseOutRateDenominator: 10_000 },
    },
  },
  2026: {
    childCreditCents: 220_000,
    actcPerChildLimitCents: 170_000,
    otherDependentCreditCents: 50_000,
    ctcPhaseoutStartCents: { married_jointly: 40_000_000, other: 20_000_000 },
    eitcInvestmentIncomeLimitCents: 1_220_000,
    eitc: {
      0: { earnedIncomeCents: 868_000, maximumCreditCents: 66_400, phaseoutStart: { other: 1_086_000, married_jointly: 1_814_000 }, phaseoutEnd: { other: 1_954_000, married_jointly: 2_682_000 }, phaseInRateNumerator: 765, phaseInRateDenominator: 10_000, phaseOutRateNumerator: 765, phaseOutRateDenominator: 10_000 },
      1: { earnedIncomeCents: 1_302_000, maximumCreditCents: 442_700, phaseoutStart: { other: 2_389_000, married_jointly: 3_116_000 }, phaseoutEnd: { other: 5_159_300, married_jointly: 5_886_300 }, phaseInRateNumerator: 34, phaseInRateDenominator: 100, phaseOutRateNumerator: 1598, phaseOutRateDenominator: 10_000 },
      2: { earnedIncomeCents: 1_829_000, maximumCreditCents: 731_600, phaseoutStart: { other: 2_389_000, married_jointly: 3_116_000 }, phaseoutEnd: { other: 5_862_900, married_jointly: 6_589_900 }, phaseInRateNumerator: 40, phaseInRateDenominator: 100, phaseOutRateNumerator: 2106, phaseOutRateDenominator: 10_000 },
      3: { earnedIncomeCents: 1_829_000, maximumCreditCents: 823_100, phaseoutStart: { other: 2_389_000, married_jointly: 3_116_000 }, phaseoutEnd: { other: 6_297_400, married_jointly: 7_024_400 }, phaseInRateNumerator: 45, phaseInRateDenominator: 100, phaseOutRateNumerator: 2106, phaseOutRateDenominator: 10_000 },
    },
  },
} as const);

const CREDIT_ORDER: readonly FederalCreditId[] = [
  'child-and-dependent-care-credit',
  'american-opportunity-credit',
  'lifetime-learning-credit',
  'savers-credit',
  'child-tax-credit',
  'credit-for-other-dependents',
  'additional-child-tax-credit',
  'earned-income-credit',
  'premium-tax-credit',
];

const AUTHORITY_BY_CREDIT: Readonly<Record<FederalCreditId, readonly string[]>> = deepFreeze({
  'child-tax-credit': ['irs.schedule-8812.2025', 'irs.schedule-8812-instructions.2025'],
  'additional-child-tax-credit': ['irs.schedule-8812.2025', 'irs.schedule-8812-instructions.2025'],
  'credit-for-other-dependents': ['irs.schedule-8812.2025', 'irs.schedule-8812-instructions.2025'],
  'earned-income-credit': ['irs.eitc-inflation.2025', 'irs.form-1040-instructions.eic.2025', 'irs.pub596.eitc.2025'],
  'child-and-dependent-care-credit': ['irs.form-2441.2025', 'irs.form-2441-instructions.2025'],
  'american-opportunity-credit': ['irs.form-8863.2025', 'irs.form-8863-instructions.2025'],
  'lifetime-learning-credit': ['irs.form-8863.2025', 'irs.form-8863-instructions.2025'],
  'savers-credit': ['irs.form-8880.2025', 'irs.form-1040-instructions.eic.2025'],
  'premium-tax-credit': ['irs.form-8962.2025', 'irs.form-8962-instructions.2025', 'irs.form-1095-a.2025', 'irs.form-1095-a-instructions.2025'],
});

const RULE_BY_CREDIT: Readonly<Record<FederalCreditId, string>> = deepFreeze({
  'child-tax-credit': 'dependent-credits',
  'additional-child-tax-credit': 'dependent-credits',
  'credit-for-other-dependents': 'dependent-credits',
  'earned-income-credit': 'earned-income-credit',
  'child-and-dependent-care-credit': 'dependent-care-credit',
  'american-opportunity-credit': 'education-credits',
  'lifetime-learning-credit': 'education-credits',
  'savers-credit': 'savers-credit',
  'premium-tax-credit': 'premium-tax-credit',
});

interface DraftCreditLine {
  creditId: FederalCreditId;
  status: FederalCreditOutcomeStatus;
  qualifyingCount: number;
  maximumCreditCents: number;
  amountBeforeLimitationCents: number;
  nonrefundableRequestedCents: number;
  refundableRequestedCents: number;
  taxLiabilityLimitationCents: number;
  phaseInAmountCents: number;
  phaseOutReductionCents: number;
  reason: string;
  formWorksheet: string;
  ruleIds: string[];
  authorityIds: string[];
}

const RELATIVE_CHILD_RELATIONSHIPS = new Set<FederalCreditRelationship>([
  'child', 'adopted_child', 'stepchild', 'eligible_foster_child', 'sibling', 'stepsibling', 'half_sibling', 'descendant',
]);

function isSafeCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isSafeSignedCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function containsOnlyFiniteNumbers(value: unknown, visited = new WeakSet<object>()): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'bigint' || typeof value === 'function' || typeof value === 'symbol') return false;
  if (value === null || typeof value !== 'object') return true;
  if (visited.has(value)) return false;
  visited.add(value);
  const entries = Array.isArray(value) ? value : Object.values(value);
  const safe = entries.every((entry) => containsOnlyFiniteNumbers(entry, visited));
  visited.delete(value);
  return safe;
}

function roundRatioHalfUp(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.floor((numerator + denominator / 2) / denominator);
}

function prorateCents(amountCents: number, numerator: number, denominator: number): number {
  return roundRatioHalfUp(amountCents * numerator, denominator);
}

function ruleId(taxYear: FederalCreditTaxYear, creditId: FederalCreditId): string {
  return `federal.${taxYear}.credits.${RULE_BY_CREDIT[creditId]}`;
}

function draftLine(
  taxYear: FederalCreditTaxYear,
  creditId: FederalCreditId,
  fields: Partial<DraftCreditLine> & Pick<DraftCreditLine, 'status' | 'reason' | 'formWorksheet'>,
): DraftCreditLine {
  return {
    creditId,
    qualifyingCount: 0,
    maximumCreditCents: 0,
    amountBeforeLimitationCents: 0,
    nonrefundableRequestedCents: 0,
    refundableRequestedCents: 0,
    taxLiabilityLimitationCents: 0,
    phaseInAmountCents: 0,
    phaseOutReductionCents: 0,
    ruleIds: [ruleId(taxYear, creditId)],
    authorityIds: [...AUTHORITY_BY_CREDIT[creditId]],
    ...fields,
  };
}

function percentageAmount(baseCents: number, numerator: number, denominator: number): number {
  return prorateCents(baseCents, numerator, denominator);
}

function makeClaimedLines(taxYear: FederalCreditTaxYear): Record<FederalCreditId, DraftCreditLine> {
  return {
    'child-tax-credit': draftLine(taxYear, 'child-tax-credit', { status: 'not_claimed', reason: 'No dependent-credit facts were supplied.', formWorksheet: 'Schedule 8812, Part I' }),
    'additional-child-tax-credit': draftLine(taxYear, 'additional-child-tax-credit', { status: 'not_claimed', reason: 'No dependent-credit facts were supplied.', formWorksheet: 'Schedule 8812, Part II-A' }),
    'credit-for-other-dependents': draftLine(taxYear, 'credit-for-other-dependents', { status: 'not_claimed', reason: 'No dependent-credit facts were supplied.', formWorksheet: 'Schedule 8812, Part I' }),
    'earned-income-credit': draftLine(taxYear, 'earned-income-credit', { status: 'not_claimed', reason: 'No EITC facts were supplied.', formWorksheet: 'Form 1040 EIC Worksheet and EIC Table' }),
    'child-and-dependent-care-credit': draftLine(taxYear, 'child-and-dependent-care-credit', { status: 'not_claimed', reason: 'No dependent-care facts were supplied.', formWorksheet: 'Form 2441, Part II' }),
    'american-opportunity-credit': draftLine(taxYear, 'american-opportunity-credit', { status: 'not_claimed', reason: 'No education-credit facts were supplied.', formWorksheet: 'Form 8863, Parts I–III' }),
    'lifetime-learning-credit': draftLine(taxYear, 'lifetime-learning-credit', { status: 'not_claimed', reason: 'No education-credit facts were supplied.', formWorksheet: 'Form 8863, Parts II–III' }),
    'savers-credit': draftLine(taxYear, 'savers-credit', { status: 'not_claimed', reason: 'No Saver’s Credit facts were supplied.', formWorksheet: 'Form 8880' }),
    'premium-tax-credit': draftLine(taxYear, 'premium-tax-credit', {
      status: 'not_claimed',
      reason: 'No Form 1095-A/Form 8962 facts were supplied.',
      formWorksheet: 'Form 8962, Parts I–III',
      ...(taxYear === 2025 ? {} : { ruleIds: [], authorityIds: [] }),
    }),
  };
}

function appendUnique(target: string[], value: string): void {
  if (!target.includes(value)) target.push(value);
}

function validateDependentShape(
  dependent: FederalCreditDependentInput,
  blockers: string[],
  label: string,
  context: 'dependency' | 'eitc' = 'dependency',
): void {
  if (!dependent.personId.trim()) blockers.push(`${label} must have a non-empty personId.`);
  if (!Number.isSafeInteger(dependent.ageAtYearEnd) || dependent.ageAtYearEnd < 0 || dependent.ageAtYearEnd > 125) {
    blockers.push(`${label} ageAtYearEnd must be a whole number from 0 through 125.`);
  }
  const coreBooleans: readonly [string, unknown][] = [
    ['livedWithTaxpayerMoreThanHalfYear', dependent.livedWithTaxpayerMoreThanHalfYear],
    ['ssnWorkEligibleByReturnDueDate', dependent.ssnWorkEligibleByReturnDueDate],
    ['jointReturnDisqualifiesQualifyingChild', dependent.jointReturnDisqualifiesQualifyingChild],
  ];
  const dependencyBooleans: readonly [string, unknown][] = [
    ['providedMoreThanHalfOwnSupport', dependent.providedMoreThanHalfOwnSupport],
    ['claimedAsDependent', dependent.claimedAsDependent],
    ['dependentStatusVerified', dependent.dependentStatusVerified],
    ['isUsCitizenNationalOrResidentAlien', dependent.isUsCitizenNationalOrResidentAlien],
    ['tinValidByReturnDueDate', dependent.tinValidByReturnDueDate],
  ];
  const booleans = context === 'eitc' ? coreBooleans : [...coreBooleans, ...dependencyBooleans];
  for (const [field, value] of booleans) {
    if (typeof value !== 'boolean') blockers.push(`${label} ${field} must be explicitly verified as true or false.`);
  }
  if (context === 'eitc') {
    if (typeof dependent.isMarriedAtYearEnd !== 'boolean') {
      blockers.push(`${label} isMarriedAtYearEnd must be explicitly resolved for the EITC married-child rule.`);
    } else if (dependent.isMarriedAtYearEnd
      && (typeof dependent.eitcMarriedChildRuleVerified !== 'boolean'
        || typeof dependent.eitcMarriedChildRuleSatisfied !== 'boolean')) {
      blockers.push(`${label} requires a verified Pub. 596 married-child rule result.`);
    }
  }
  if (
    dependent.fullTimeStudentAtLeastFiveMonths !== undefined
    && typeof dependent.fullTimeStudentAtLeastFiveMonths !== 'boolean'
  ) blockers.push(`${label} fullTimeStudentAtLeastFiveMonths must be a boolean when supplied.`);
  if (
    dependent.permanentlyAndTotallyDisabled !== undefined
    && typeof dependent.permanentlyAndTotallyDisabled !== 'boolean'
  ) blockers.push(`${label} permanentlyAndTotallyDisabled must be a boolean when supplied.`);
  if (
    dependent.eitcClaimRightVerified !== undefined
    && typeof dependent.eitcClaimRightVerified !== 'boolean'
  ) blockers.push(`${label} eitcClaimRightVerified must be a boolean when supplied.`);
  if (
    dependent.eitcClaimRightEligible !== undefined
    && typeof dependent.eitcClaimRightEligible !== 'boolean'
  ) blockers.push(`${label} eitcClaimRightEligible must be a boolean when supplied.`);
}

function isValidSection152eClaimAuthorization(
  value: unknown,
  taxYear: FederalCreditTaxYear,
): value is Section152eClaimAuthorization {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.getPrototypeOf(value) !== Object.prototype) return false;
  const authorization = value as Partial<Section152eClaimAuthorization>;
  const keys = Object.keys(value);
  const allowedBenefits = authorization.allowedBenefits;
  return authorization.status === 'eligible'
    && authorization.taxYear === taxYear
    && authorization.claimantRole === 'noncustodial_parent'
    && authorization.ruleId === `federal.${taxYear}.dependents.qualifying-child-section152e`
    && keys.length === 5
    && ['status', 'taxYear', 'claimantRole', 'ruleId', 'allowedBenefits'].every((key) => keys.includes(key))
    && Array.isArray(allowedBenefits)
    && allowedBenefits.length === SECTION152E_NONCUSTODIAL_PARENT_BENEFIT_SCOPE.length
    && SECTION152E_NONCUSTODIAL_PARENT_BENEFIT_SCOPE.every((benefit, index) => allowedBenefits[index] === benefit);
}

function isCtcQualifyingChild(dependent: FederalCreditDependentInput, taxYear: FederalCreditTaxYear): boolean {
  const hasSection152eClaimRight = isValidSection152eClaimAuthorization(
    dependent.section152eClaimAuthorization,
    taxYear,
  );
  return dependent.ageAtYearEnd < 17
    && RELATIVE_CHILD_RELATIONSHIPS.has(dependent.relationship)
    && (dependent.livedWithTaxpayerMoreThanHalfYear || hasSection152eClaimRight)
    && !dependent.providedMoreThanHalfOwnSupport
    && dependent.claimedAsDependent
    && dependent.dependentStatusVerified
    && dependent.isUsCitizenNationalOrResidentAlien
    && !dependent.jointReturnDisqualifiesQualifyingChild;
}

function calculateDependentCredits(
  input: FederalCreditAccuracyInput,
  lines: Record<FederalCreditId, DraftCreditLine>,
  blockers: string[],
): void {
  const facts = input.dependents;
  if (!facts) return;
  const ctcId: FederalCreditId = 'child-tax-credit';
  const odcId: FederalCreditId = 'credit-for-other-dependents';
  const actcId: FederalCreditId = 'additional-child-tax-credit';
  lines[ctcId] = draftLine(input.taxYear, ctcId, { status: 'needs_review', reason: 'Dependent facts are being evaluated.', formWorksheet: 'Schedule 8812, Part I' });
  lines[odcId] = draftLine(input.taxYear, odcId, { status: 'needs_review', reason: 'Dependent facts are being evaluated.', formWorksheet: 'Schedule 8812, Part I' });
  lines[actcId] = draftLine(input.taxYear, actcId, { status: 'needs_review', reason: 'ACTC facts are being evaluated.', formWorksheet: 'Schedule 8812, Part II-A' });

  const localBlockers: string[] = [];
  if (!facts.identity || facts.identity.identityFactsVerified !== true) {
    localBlockers.push('Schedule 8812 taxpayer and spouse identification-number eligibility facts are not verified.');
  } else {
    const identityFields: ReadonlyArray<readonly [string, unknown]> = [
      ['taxpayerSsnWorkEligibleByDueDate', facts.identity.taxpayerSsnWorkEligibleByDueDate],
      ['taxpayerTinValidByDueDate', facts.identity.taxpayerTinValidByDueDate],
      ...(input.filingStatus === 'married_jointly'
        ? [
          ['spouseSsnWorkEligibleByDueDate', facts.identity.spouseSsnWorkEligibleByDueDate],
          ['spouseTinValidByDueDate', facts.identity.spouseTinValidByDueDate],
        ] as const
        : []),
    ];
    for (const [field, value] of identityFields) {
      if (typeof value !== 'boolean') localBlockers.push(`Schedule 8812 ${field} must be explicitly resolved.`);
    }
  }
  const ids = new Set<string>();
  facts.dependents.forEach((dependent, index) => {
    validateDependentShape(dependent, localBlockers, `Dependent ${index + 1}`);
    if (dependent.section152eClaimAuthorization != null
      && !isValidSection152eClaimAuthorization(dependent.section152eClaimAuthorization, input.taxYear)) {
      localBlockers.push(`Dependent ${dependent.personId} has an invalid, mismatched-year, or unsupported IRC § 152(e) credit authorization.`);
    }
    if (dependent.dependentStatusVerified !== true) {
      localBlockers.push(`Schedule 8812 dependency tests and any tie-breaker for ${dependent.personId} are not verified.`);
    }
    if (ids.has(dependent.personId)) localBlockers.push(`Duplicate dependent personId ${dependent.personId} must be resolved before Schedule 8812 arithmetic.`);
    ids.add(dependent.personId);
  });
  if (!isSafeCents(facts.modifiedAgiCents)) localBlockers.push('Schedule 8812 modified AGI must be a safe non-negative integer-cent amount.');
  if (facts.modifiedAgiWorksheetVerified !== true) localBlockers.push('Schedule 8812 modified AGI worksheet facts are not verified.');
  if (!isSafeCents(facts.actcEarnedIncomeCents)) localBlockers.push('Schedule 8812 earned income must be a safe non-negative integer-cent amount.');
  if (facts.actcEarnedIncomeWorksheetVerified !== true) localBlockers.push('Schedule 8812 Earned Income Worksheet facts are not verified.');
  if (typeof facts.form2555Filed !== 'boolean') localBlockers.push('Form 2555 filing status must be explicitly supplied for the ACTC determination.');
  if (facts.alternativeActcAmountCents !== undefined && !isSafeCents(facts.alternativeActcAmountCents)) {
    localBlockers.push('Schedule 8812 alternative ACTC worksheet amount must be safe integer cents when supplied.');
  }
  if (facts.alternativeActcWorksheetVerified !== undefined && typeof facts.alternativeActcWorksheetVerified !== 'boolean') {
    localBlockers.push('Schedule 8812 alternative ACTC worksheet verification must be explicitly true or false.');
  }
  if (localBlockers.length > 0) {
    localBlockers.forEach((blocker) => appendUnique(blockers, blocker));
    lines[ctcId].reason = 'Schedule 8812 eligibility or modified-AGI facts are incomplete; no dependent credit was applied.';
    lines[odcId].reason = 'Schedule 8812 eligibility or identification facts are incomplete; no dependent credit was applied.';
    lines[actcId].reason = 'Schedule 8812 ACTC worksheet facts are incomplete; no refundable amount was applied.';
    return;
  }

  const identity = facts.identity;
  const jointIdentityForCtc = input.filingStatus !== 'married_jointly'
    || (
      (identity.taxpayerSsnWorkEligibleByDueDate || identity.spouseSsnWorkEligibleByDueDate === true)
      && identity.taxpayerTinValidByDueDate
      && identity.spouseTinValidByDueDate === true
    );
  const taxpayerIdentityForCtc = input.filingStatus === 'married_jointly'
    ? jointIdentityForCtc
    : identity.taxpayerSsnWorkEligibleByDueDate;
  const odcTaxpayerIdentity = identity.taxpayerTinValidByDueDate
    && (input.filingStatus !== 'married_jointly' || identity.spouseTinValidByDueDate === true);

  let qualifyingChildren = 0;
  let otherDependents = 0;
  for (const dependent of facts.dependents) {
    const childQualifiesByFacts = isCtcQualifyingChild(dependent, input.taxYear);
    if (childQualifiesByFacts && dependent.ssnWorkEligibleByReturnDueDate && taxpayerIdentityForCtc) {
      qualifyingChildren += 1;
      continue;
    }
    const canBeOtherDependent = dependent.dependentStatusVerified
      && dependent.claimedAsDependent
      && dependent.isUsCitizenNationalOrResidentAlien
      && dependent.tinValidByReturnDueDate
      && odcTaxpayerIdentity;
    if (canBeOtherDependent) otherDependents += 1;
  }

  const parameters = TAX_YEAR_PARAMETERS[input.taxYear];
  const ctcBeforePhaseout = qualifyingChildren * parameters.childCreditCents;
  const odcBeforePhaseout = otherDependents * parameters.otherDependentCreditCents;
  const totalBeforePhaseout = ctcBeforePhaseout + odcBeforePhaseout;
  const modifiedAgiDollars = roundCentsToWholeDollar(facts.modifiedAgiCents);
  const thresholdCents = input.filingStatus === 'married_jointly'
    ? parameters.ctcPhaseoutStartCents.married_jointly
    : parameters.ctcPhaseoutStartCents.other;
  const excessCents = Math.max(0, modifiedAgiDollars - thresholdCents);
  const thousands = Math.ceil(excessCents / 100_000);
  const phaseoutCents = thousands * 5_000;
  const afterPhaseoutCents = Math.max(0, totalBeforePhaseout - phaseoutCents);
  lines[ctcId] = draftLine(input.taxYear, ctcId, {
    status: totalBeforePhaseout > 0 ? 'calculated' : 'ineligible',
    qualifyingCount: qualifyingChildren + otherDependents,
    maximumCreditCents: totalBeforePhaseout,
    amountBeforeLimitationCents: afterPhaseoutCents,
    nonrefundableRequestedCents: afterPhaseoutCents,
    phaseOutReductionCents: Math.min(totalBeforePhaseout, phaseoutCents),
    reason: totalBeforePhaseout > 0
      ? 'This is the combined Schedule 8812 CTC and ODC amount after the joint $50-per-$1,000 phaseout; the separate ODC ledger row is informational and is not applied a second time.'
      : 'No dependent satisfied the Schedule 8812 eligibility and identification-number requirements.',
    formWorksheet: 'Schedule 8812, Part I, lines 4–14',
  });
  lines[odcId] = draftLine(input.taxYear, odcId, {
    status: otherDependents > 0 ? 'calculated' : 'ineligible',
    qualifyingCount: otherDependents,
    maximumCreditCents: odcBeforePhaseout,
    amountBeforeLimitationCents: 0,
    nonrefundableRequestedCents: 0,
    phaseOutReductionCents: Math.min(totalBeforePhaseout, phaseoutCents),
    reason: otherDependents > 0
      ? `Informational component: ${otherDependents} other dependent(s) at $500 each before the combined Schedule 8812 phaseout; counted once on the child-tax-credit ledger row.`
      : 'No other dependent satisfied the verified dependency, U.S.-residency, and TIN requirements.',
    formWorksheet: 'Schedule 8812, Part I, lines 6–14',
  });

  const actcPossible = afterPhaseoutCents > 0 && qualifyingChildren > 0;
  if (!actcPossible) {
    lines[actcId] = draftLine(input.taxYear, actcId, {
      status: 'ineligible', qualifyingCount: qualifyingChildren,
      reason: 'There is no unused Schedule 8812 credit or no qualifying child with a valid SSN for ACTC.',
      formWorksheet: 'Schedule 8812, Part II-A',
    });
    return;
  }
  if (facts.form2555Filed) {
    lines[actcId] = draftLine(input.taxYear, actcId, {
      status: 'ineligible', qualifyingCount: qualifyingChildren,
      reason: 'A taxpayer who files Form 2555 cannot claim the ACTC.',
      formWorksheet: 'Schedule 8812, Part II-A',
    });
    return;
  }
  lines[actcId] = draftLine(input.taxYear, actcId, {
    status: 'calculated',
    qualifyingCount: qualifyingChildren,
    maximumCreditCents: Math.min(afterPhaseoutCents, qualifyingChildren * parameters.actcPerChildLimitCents),
    amountBeforeLimitationCents: 0,
    refundableRequestedCents: 0,
    phaseInAmountCents: percentageAmount(Math.max(0, facts.actcEarnedIncomeCents - 250_000), 15, 100),
    reason: 'ACTC is calculated after the nonrefundable Schedule 8812 amount is limited by tax liability.',
    formWorksheet: 'Schedule 8812, Part II-A and, when required, Part II-B',
  });
}

function finalizeAdditionalChildTaxCredit(
  input: FederalCreditAccuracyInput,
  lines: Record<FederalCreditId, DraftCreditLine>,
  appliedByCredit: ReadonlyMap<FederalCreditId, number>,
  blockers: string[],
): void {
  const actcId: FederalCreditId = 'additional-child-tax-credit';
  const actc = lines[actcId];
  const facts = input.dependents;
  if (actc.status !== 'calculated' || !facts) return;

  const childCredit = lines['child-tax-credit'];
  const unusedSchedule8812Credit = Math.max(
    0,
    childCredit.nonrefundableRequestedCents - (appliedByCredit.get('child-tax-credit') ?? 0),
  );
  const refundableCap = Math.min(unusedSchedule8812Credit, actc.maximumCreditCents);
  const earnedIncomeOverThreshold = Math.max(0, facts.actcEarnedIncomeCents - 250_000);
  const earnedIncomeMethod = Math.min(refundableCap, percentageAmount(earnedIncomeOverThreshold, 15, 100));
  let amount = earnedIncomeMethod;

  // Schedule 8812 Part II-B can increase the standard 15% method for a
  // taxpayer with at least three qualifying children. If it could change the
  // result, require its separately prepared worksheet instead of silently
  // assuming that the standard method is the only available computation.
  if (actc.qualifyingCount >= 3 && earnedIncomeMethod < refundableCap) {
    if (
      facts.alternativeActcWorksheetVerified !== true
      || !isSafeCents(facts.alternativeActcAmountCents)
    ) {
      appendUnique(blockers, 'Schedule 8812 Part II-B may increase the 3-or-more-child ACTC; its alternative worksheet amount must be verified before refund arithmetic can be finalized.');
      actc.status = 'needs_review';
      actc.reason = 'The standard earned-income method was computed, but the potentially higher 3-or-more-child Part II-B result is not verified.';
      return;
    }
    amount = Math.max(earnedIncomeMethod, Math.min(refundableCap, facts.alternativeActcAmountCents));
  } else if (
    facts.alternativeActcAmountCents !== undefined
    && facts.alternativeActcWorksheetVerified !== true
  ) {
    appendUnique(blockers, 'A supplied Schedule 8812 alternative ACTC amount must have a verified Part II-B worksheet.');
    actc.status = 'needs_review';
    actc.reason = 'An alternative ACTC amount was supplied without a verified worksheet.';
    return;
  }

  actc.amountBeforeLimitationCents = amount;
  actc.refundableRequestedCents = amount;
  actc.phaseInAmountCents = Math.min(
    refundableCap,
    percentageAmount(earnedIncomeOverThreshold, 15, 100),
  );
  actc.reason = actc.qualifyingCount >= 3 && facts.alternativeActcWorksheetVerified === true
    ? 'Schedule 8812 ACTC is limited to unused CTC/ODC, the per-child ACTC cap, and the greater verified Part II-A/Part II-B method.'
    : 'Schedule 8812 ACTC is limited to unused CTC/ODC, the per-child ACTC cap, and 15% of earned income above $2,500.';
  if (amount === 0) actc.status = 'ineligible';
}

function isEitcQualifyingChild(
  dependent: FederalCreditDependentInput,
  taxpayerDateOfBirth: string,
  spouseDateOfBirth: string | undefined,
  taxYear: number,
): boolean {
  const childAge = determineAgeForTaxYear(dependent.dateOfBirth!, taxYear).taxAgeAtYearEnd!;
  // Pub. 596 separates the year-end under-19/under-24 threshold from the
  // requirement that the child be younger than the taxpayer (or either joint
  // filer). Compare verified birth dates for that relative-age relationship;
  // completed year-end ages can be equal even when one person is younger.
  const youngerThanClaimant = dependent.dateOfBirth! > taxpayerDateOfBirth
    || (spouseDateOfBirth !== undefined && dependent.dateOfBirth! > spouseDateOfBirth);
  const ageTest = dependent.permanentlyAndTotallyDisabled === true
    || (
      youngerThanClaimant
      && (
        childAge < 19
        || (
          childAge < 24
          && dependent.fullTimeStudentAtLeastFiveMonths === true
        )
      )
    );
  // Pub. 596 Rule 8 uses relationship, age, residency, and joint-return tests;
  // the dependency support test is not an EITC qualifying-child test.
  return dependent.eitcClaimRightVerified === true
    && dependent.eitcClaimRightEligible === true
    && RELATIVE_CHILD_RELATIONSHIPS.has(dependent.relationship)
    && ageTest
    && dependent.livedWithTaxpayerMoreThanHalfYear
    && dependent.eitcUsResidencyTestVerified === true
    && dependent.eitcLivedWithTaxpayerInUnitedStatesMoreThanHalfYear === true
    && (dependent.isMarriedAtYearEnd !== true
      || (dependent.eitcMarriedChildRuleVerified === true && dependent.eitcMarriedChildRuleSatisfied === true))
    && !dependent.jointReturnDisqualifiesQualifyingChild;
}

export function lookupFederalEitcCreditFrom2025TableCents(
  amountCents: number,
  children: 0 | 1 | 2 | 3,
  filingGroup: 'other' | 'married_jointly',
): number {
  if (!isSafeCents(amountCents)) throw new Error('EITC table amount must be safe non-negative integer cents.');
  if (amountCents === 0) return 0;
  const parameters = TAX_YEAR_PARAMETERS[2025].eitc[children];
  const roundedAmount = roundCentsToWholeDollar(amountCents);
  const endpoint = parameters.phaseoutEnd[filingGroup];
  if (roundedAmount >= endpoint) return 0;
  const rowIndex = Math.floor(roundedAmount / 5_000);
  const columnIndex = filingGroup === 'married_jointly' ? children + 4 : children;
  const creditDollars = eitcTable2025.creditsDollars[rowIndex]?.[columnIndex];
  if (!Number.isSafeInteger(creditDollars) || creditDollars < 0) {
    throw new Error(`2025 EITC table has no verified row for whole-dollar income ${roundedAmount / 100}.`);
  }
  return creditDollars * 100;
}

function isValidEitcBirthDate(value: unknown, taxYear: number): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || year > taxYear || month < 1 || month > 12 || day < 1) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysByMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysByMonth[month - 1];
}

function isNoChildEitcAgeEligible(dateOfBirth: string, taxYear: number): boolean {
  // Publication 596 Rule 11 applies an EITC-specific convention: age 25 is
  // reached the day before the 25th birthday, while age 65 is reached on the
  // 65th birthday. For 2025 this is DOB 1961-01-01 through 2001-01-01 inclusive.
  const firstEligibleBirthDate = String(taxYear - 64).padStart(4, '0') + '-01-01';
  const lastEligibleBirthDate = String(taxYear - 24).padStart(4, '0') + '-01-01';
  return dateOfBirth >= firstEligibleBirthDate && dateOfBirth <= lastEligibleBirthDate;
}

function isEitcNoChildAgeEligibleAtDeath(
  dateOfBirth: string,
  dateOfDeath: string,
  taxYear: number,
): boolean | undefined {
  const birthYear = Number(dateOfBirth.slice(0, 4));
  const yearsAtDeath = taxYear - birthYear;
  let atLeast25: boolean | undefined;
  let under65: boolean | undefined;

  if (yearsAtDeath < 25) atLeast25 = false;
  else if (yearsAtDeath > 25) atLeast25 = true;
  else {
    const twentyFifthBirthday = `${taxYear}-${dateOfBirth.slice(5)}`;
    if (dateOfBirth.slice(5) === '02-29' && !isLeapYear(taxYear)) {
      const earliestAge25Date = `${taxYear}-02-27`;
      const latestAge25Date = `${taxYear}-03-01`;
      if (dateOfDeath < earliestAge25Date) atLeast25 = false;
      else if (dateOfDeath >= latestAge25Date) atLeast25 = true;
    } else {
      atLeast25 = dateOfDeath >= previousCalendarDate(twentyFifthBirthday);
    }
  }

  if (yearsAtDeath < 65) under65 = true;
  else if (yearsAtDeath > 65) under65 = false;
  else {
    const sixtyFifthBirthday = `${taxYear}-${dateOfBirth.slice(5)}`;
    if (dateOfBirth.slice(5) === '02-29' && !isLeapYear(taxYear)) {
      const earliestAge65Date = `${taxYear}-02-28`;
      const latestAge65Date = `${taxYear}-03-01`;
      if (dateOfDeath < earliestAge65Date) under65 = true;
      else if (dateOfDeath >= latestAge65Date) under65 = false;
    } else {
      under65 = dateOfDeath < sixtyFifthBirthday;
    }
  }

  if (atLeast25 === undefined || under65 === undefined) return undefined;
  return atLeast25 && under65;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function previousCalendarDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day - 1));
  return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0'))
    .join('-');
}

function validateEitcDeathFacts(
  label: string,
  diedDuringYear: unknown,
  dateOfBirth: unknown,
  dateOfDeath: unknown,
  dateOfDeathVerified: unknown,
  taxYear: number,
  blockers: string[],
): boolean | undefined {
  if (typeof diedDuringYear !== 'boolean') {
    blockers.push(`EITC ${label} died-during-year fact must be explicitly resolved.`);
    return undefined;
  }
  if (!diedDuringYear) {
    if (dateOfDeath !== undefined || dateOfDeathVerified === true) {
      blockers.push(`EITC ${label} has a date-of-death fact that conflicts with the resolved not-deceased status.`);
    }
    return undefined;
  }
  if (dateOfDeathVerified !== true) {
    blockers.push(`EITC ${label} date of death must be verified when the filer died during the year.`);
  }
  if (!isValidEitcBirthDate(dateOfDeath, taxYear) || dateOfDeath!.slice(0, 4) !== String(taxYear)) {
    blockers.push(`EITC ${label} date of death must be a valid calendar date within the tax year.`);
    return undefined;
  }
  if (isValidEitcBirthDate(dateOfBirth, taxYear) && dateOfDeath < dateOfBirth) {
    blockers.push(`EITC ${label} date of death cannot be earlier than the verified date of birth.`);
    return undefined;
  }
  if (!isValidEitcBirthDate(dateOfBirth, taxYear)) return undefined;

  const ageEligible = isEitcNoChildAgeEligibleAtDeath(dateOfBirth, dateOfDeath, taxYear);
  return ageEligible;
}

function getVerifiedEitcTaxAge(dateOfBirth: unknown, taxYear: number): number | undefined {
  if (!isValidEitcBirthDate(dateOfBirth, taxYear)) return undefined;
  const age = determineAgeForTaxYear(dateOfBirth, taxYear);
  return age.status === 'known' ? age.taxAgeAtYearEnd : undefined;
}

function calculateEitc(
  input: FederalCreditAccuracyInput,
  lines: Record<FederalCreditId, DraftCreditLine>,
  blockers: string[],
): void {
  const facts = input.eitc;
  if (!facts) return;
  const id: FederalCreditId = 'earned-income-credit';
  lines[id] = draftLine(input.taxYear, id, { status: 'needs_review', reason: 'EITC facts are being evaluated.', formWorksheet: 'Form 1040 EIC Worksheet and EIC Table' });
  const localBlockers: string[] = [];
  const taxpayerAgeFromBirthDate = getVerifiedEitcTaxAge(facts.taxpayerDateOfBirth, input.taxYear);
  let spouseAgeFromBirthDate: number | undefined;
  let spouseAgeEligibleAtDeath: boolean | undefined;
  for (const [label, value] of [
    ['earned income', facts.earnedIncomeCents],
    ['AGI', facts.adjustedGrossIncomeCents],
    ['investment income', facts.investmentIncomeCents],
  ] as const) if (!isSafeCents(value)) localBlockers.push(`EITC ${label} must be a safe non-negative integer-cent amount.`);
  if (facts.earnedIncomeWorksheetVerified !== true) localBlockers.push('EITC earned-income worksheet facts are not verified.');
  if (facts.adjustedGrossIncomeWorksheetVerified !== true) localBlockers.push('EITC AGI worksheet facts are not verified.');
  if (facts.investmentIncomeWorksheetVerified !== true) localBlockers.push('EITC investment-income worksheet facts are not verified.');
  if (facts.taxpayerEligibilityFactsVerified !== true) localBlockers.push('EITC claimant eligibility facts are not verified.');
  if (facts.taxpayerDateOfBirthVerified !== true) {
    localBlockers.push('EITC taxpayer date of birth must be verified for the EITC age test.');
  }
  if (!isValidEitcBirthDate(facts.taxpayerDateOfBirth, input.taxYear)) {
    localBlockers.push('EITC taxpayer date of birth must be a valid calendar date no later than the end of the tax year.');
  } else if (taxpayerAgeFromBirthDate === undefined
    && (facts.taxpayerDiedDuringYear !== true || facts.qualifyingChildren.length > 0)) {
    localBlockers.push('EITC taxpayer age cannot be resolved from the verified date of birth under the shared family-age rule.');
  } else if (taxpayerAgeFromBirthDate !== undefined && Number.isSafeInteger(facts.taxpayerAgeAtYearEnd)
    && facts.taxpayerAgeAtYearEnd !== taxpayerAgeFromBirthDate) {
    localBlockers.push('EITC taxpayer year-end age does not reconcile to the verified date of birth.');
  }
  if (typeof facts.form2555Filed !== 'boolean') localBlockers.push('EITC Form 2555 filing status must be explicitly resolved.');
  if (input.dependents && typeof facts.form2555Filed === 'boolean'
    && input.dependents.form2555Filed !== facts.form2555Filed) {
    localBlockers.push('EITC and ACTC Form 2555 filing facts conflict and must be reconciled.');
  }
  if (facts.mainHomeResidencyTestVerified !== true) localBlockers.push('EITC main-home-in-the-United-States test facts are not verified.');
  if (isSafeCents(input.form1040AgiCents)
    && isSafeCents(facts.adjustedGrossIncomeCents)
    && facts.adjustedGrossIncomeCents !== input.form1040AgiCents) {
    localBlockers.push('EITC AGI must reconcile exactly to verified Form 1040 line 11b; modified AGI is not interchangeable.');
  }
  for (const [field, value] of [
    ['form2555Filed', facts.form2555Filed],
    ['taxpayerIsUsCitizenOrResidentForYear', facts.taxpayerIsUsCitizenOrResidentForYear],
    ['taxpayerMainHomeInUnitedStatesMoreThanHalfYear', facts.taxpayerMainHomeInUnitedStatesMoreThanHalfYear],
    ['taxpayerSsnWorkEligibleByDueDate', facts.taxpayerSsnWorkEligibleByDueDate],
    ['taxpayerCanBeClaimedAsDependent', facts.taxpayerCanBeClaimedAsDependent],
    ['taxpayerCouldBeAnotherPersonQualifyingChild', facts.taxpayerCouldBeAnotherPersonQualifyingChild],
    ['taxpayerFullTimeStudentAtLeastFiveMonths', facts.taxpayerFullTimeStudentAtLeastFiveMonths],
  ] as const) if (typeof value !== 'boolean') localBlockers.push(`EITC ${field} must be explicitly resolved.`);
  if (!Number.isSafeInteger(facts.taxpayerAgeAtYearEnd) || facts.taxpayerAgeAtYearEnd < 0 || facts.taxpayerAgeAtYearEnd > 125) localBlockers.push('EITC taxpayer age must be a whole number from 0 through 125.');
  const taxpayerAgeEligibleAtDeath = validateEitcDeathFacts(
    'taxpayer', facts.taxpayerDiedDuringYear, facts.taxpayerDateOfBirth,
    facts.taxpayerDateOfDeath, facts.taxpayerDateOfDeathVerified, input.taxYear, localBlockers,
  );
  if (input.filingStatus === 'married_jointly') {
    if (facts.spouseDateOfBirthVerified !== true) {
      localBlockers.push('Joint-return EITC spouse date of birth must be verified for the EITC age test.');
    }
    if (!isValidEitcBirthDate(facts.spouseDateOfBirth, input.taxYear)) {
      localBlockers.push('Joint-return EITC spouse date of birth must be a valid calendar date no later than the end of the tax year.');
    } else {
      spouseAgeFromBirthDate = getVerifiedEitcTaxAge(facts.spouseDateOfBirth, input.taxYear);
      if (spouseAgeFromBirthDate === undefined
        && (facts.spouseDiedDuringYear !== true || facts.qualifyingChildren.length > 0)) {
        localBlockers.push('Joint-return EITC spouse age cannot be resolved from the verified date of birth under the shared family-age rule.');
      } else if (spouseAgeFromBirthDate !== undefined && Number.isSafeInteger(facts.spouseAgeAtYearEnd)
        && facts.spouseAgeAtYearEnd !== spouseAgeFromBirthDate) {
        localBlockers.push('Joint-return EITC spouse year-end age does not reconcile to the verified date of birth.');
      }
    }
    for (const [field, value] of [
      ['spouseIsUsCitizenOrResidentForYear', facts.spouseIsUsCitizenOrResidentForYear],
      ['spouseMainHomeInUnitedStatesMoreThanHalfYear', facts.spouseMainHomeInUnitedStatesMoreThanHalfYear],
      ['spouseSsnWorkEligibleByDueDate', facts.spouseSsnWorkEligibleByDueDate],
      ['spouseCanBeClaimedAsDependent', facts.spouseCanBeClaimedAsDependent],
      ['spouseCouldBeAnotherPersonQualifyingChild', facts.spouseCouldBeAnotherPersonQualifyingChild],
      ['spouseDiedDuringYear', facts.spouseDiedDuringYear],
    ] as const) if (typeof value !== 'boolean') localBlockers.push(`Joint-return EITC ${field} must be explicitly resolved.`);
    if (!Number.isSafeInteger(facts.spouseAgeAtYearEnd) || facts.spouseAgeAtYearEnd! < 0 || facts.spouseAgeAtYearEnd! > 125) {
      localBlockers.push('Joint-return EITC spouse age must be a whole number from 0 through 125.');
    }
    spouseAgeEligibleAtDeath = validateEitcDeathFacts(
      'spouse', facts.spouseDiedDuringYear, facts.spouseDateOfBirth,
      facts.spouseDateOfDeath, facts.spouseDateOfDeathVerified, input.taxYear, localBlockers,
    );
  }
  if (input.filingStatus === 'married_separately') {
    if (facts.separatedSpouseEitcExceptionVerified !== true) {
      localBlockers.push('Married-filing-separately EITC separated-spouse exception facts are not verified.');
    } else if (typeof facts.separatedSpouseEitcExceptionSatisfied !== 'boolean') {
      localBlockers.push('Verified married-filing-separately EITC facts must resolve whether the separated-spouse exception is satisfied.');
    }
  }
  if (facts.qualifyingChildren.length > 0) {
    facts.qualifyingChildren.forEach((dependent, index) => {
      validateDependentShape(dependent, localBlockers, `EITC qualifying child ${index + 1}`, 'eitc');
      if (dependent.dateOfBirthVerified !== true) {
        localBlockers.push('EITC qualifying child ' + dependent.personId + ' date of birth must be verified for its age test.');
      }
      const childTaxAge = getVerifiedEitcTaxAge(dependent.dateOfBirth, input.taxYear);
      if (childTaxAge === undefined) {
        localBlockers.push('EITC qualifying child ' + dependent.personId + ' date of birth is missing, invalid, future-dated, or unresolved under the shared family-age rule.');
      } else if (childTaxAge !== dependent.ageAtYearEnd) {
        localBlockers.push('EITC qualifying child ' + dependent.personId + ' reported age does not reconcile to its verified date of birth.');
      }
      if (dependent.eitcUsResidencyTestVerified !== true) {
        localBlockers.push(`EITC qualifying child ${dependent.personId} U.S.-residency test facts are not verified.`);
      } else if (typeof dependent.eitcLivedWithTaxpayerInUnitedStatesMoreThanHalfYear !== 'boolean') {
        localBlockers.push(`Verified EITC qualifying child ${dependent.personId} facts must resolve the U.S.-residency test.`);
      } else if (
        dependent.eitcLivedWithTaxpayerInUnitedStatesMoreThanHalfYear === true
        && dependent.livedWithTaxpayerMoreThanHalfYear !== true
      ) {
        localBlockers.push(`EITC qualifying child ${dependent.personId} has conflicting general and U.S.-specific residency results.`);
      }
      if (dependent.eitcClaimRightVerified !== true || typeof dependent.eitcClaimRightEligible !== 'boolean') {
        localBlockers.push(`EITC child ${dependent.personId} requires verified and explicit tie-breaker/claim-right eligibility facts.`);
      }
      if (dependent.fullTimeStudentAtLeastFiveMonths === undefined && dependent.ageAtYearEnd >= 19 && dependent.ageAtYearEnd < 24 && dependent.permanentlyAndTotallyDisabled !== true) {
        localBlockers.push(`EITC child ${dependent.personId} requires a verified student-status fact at the age boundary.`);
      }
    });
  }
  if (input.taxYear === 2026) {
    localBlockers.push('The 2026 EITC statute and inflation parameters are registered, but the tax-year 2026 Form 1040 EIC table and worksheet are not yet available in this rule package; the amount is not estimated.');
  }
  if (localBlockers.length > 0) {
    localBlockers.forEach((blocker) => appendUnique(blockers, blocker));
    lines[id].reason = 'One or more EIC worksheet, eligibility, or year-specific table facts are incomplete; no EITC amount was applied.';
    return;
  }

  const filingGroup = input.filingStatus === 'married_jointly' ? 'married_jointly' : 'other';
  // Death-date age rules apply to the childless minimum-age gate. A child's
  // relative-age relationship is determined from verified dates of birth.
  const verifiedChildren = facts.qualifyingChildren.filter((dependent) => isEitcQualifyingChild(
    dependent,
    facts.taxpayerDateOfBirth!,
    input.filingStatus === 'married_jointly' ? facts.spouseDateOfBirth : undefined,
    input.taxYear,
  ));
  const childrenWithValidSsn = verifiedChildren.filter((child) => child.ssnWorkEligibleByReturnDueDate).length;
  const children = Math.min(3, childrenWithValidSsn) as 0 | 1 | 2 | 3;
  const claimantSsnValid = facts.taxpayerSsnWorkEligibleByDueDate
    && (input.filingStatus !== 'married_jointly' || facts.spouseSsnWorkEligibleByDueDate === true);
  const marriedSeparateEligible = input.filingStatus !== 'married_separately'
    || (
      children > 0
      && facts.separatedSpouseEitcExceptionVerified === true
      && facts.separatedSpouseEitcExceptionSatisfied === true
    );
  const commonEligibility = facts.taxpayerIsUsCitizenOrResidentForYear
    && !facts.form2555Filed
    && facts.taxpayerMainHomeInUnitedStatesMoreThanHalfYear
    && (input.filingStatus !== 'married_jointly' || facts.spouseIsUsCitizenOrResidentForYear === true)
    && (input.filingStatus !== 'married_jointly' || facts.spouseMainHomeInUnitedStatesMoreThanHalfYear === true)
    && claimantSsnValid
    && !facts.taxpayerCanBeClaimedAsDependent
    && !facts.taxpayerCouldBeAnotherPersonQualifyingChild
    && (input.filingStatus !== 'married_jointly'
      || (!facts.spouseCanBeClaimedAsDependent && !facts.spouseCouldBeAnotherPersonQualifyingChild))
    && marriedSeparateEligible;
  const taxpayerNoChildAgeEligible = facts.taxpayerDiedDuringYear
    ? taxpayerAgeEligibleAtDeath === true
    : isNoChildEitcAgeEligible(facts.taxpayerDateOfBirth!, input.taxYear);
  const spouseNoChildAgeEligible = facts.spouseDiedDuringYear
    ? spouseAgeEligibleAtDeath === true
    : (facts.spouseDateOfBirth
      ? isNoChildEitcAgeEligible(facts.spouseDateOfBirth, input.taxYear)
      : false);
  const noChildAgeEligible = children > 0
    || (input.filingStatus === 'married_jointly'
      ? (taxpayerNoChildAgeEligible || spouseNoChildAgeEligible)
      : taxpayerNoChildAgeEligible);
  if (children === 0 && facts.taxpayerDiedDuringYear && taxpayerAgeEligibleAtDeath === undefined) {
    appendUnique(blockers, 'EITC taxpayer age at death is unresolved; the no-child age test cannot be determined.');
  }
  if (children === 0 && input.filingStatus === 'married_jointly'
    && facts.spouseDiedDuringYear === true && spouseAgeEligibleAtDeath === undefined) {
    appendUnique(blockers, 'Joint-return EITC spouse age at death is unresolved; the no-child age test cannot be determined.');
  }
  if (blockers.length > 0) {
    lines[id].reason = 'One or more EIC worksheet, eligibility, or year-specific table facts are incomplete; no EITC amount was applied.';
    return;
  }
  const investmentLimit = TAX_YEAR_PARAMETERS[input.taxYear].eitcInvestmentIncomeLimitCents;
  const investmentEligible = facts.investmentIncomeCents <= investmentLimit;
  if (!commonEligibility || !noChildAgeEligible || !investmentEligible) {
    const reason = facts.form2555Filed
      ? 'Filing Form 2555 makes the taxpayer ineligible for the EITC.'
      : !commonEligibility
        ? 'Taxpayer identity, residency, dependency, SSN, or filing-status rules prohibit the EITC.'
      : !noChildAgeEligible
        ? 'A taxpayer without an EITC qualifying child does not meet the age requirement.'
        : 'Certain investment income exceeds the tax-year EITC limit.';
    lines[id] = draftLine(input.taxYear, id, {
      status: 'ineligible', qualifyingCount: children, reason,
      formWorksheet: 'Form 1040 EIC Worksheet, eligibility checks',
    });
    return;
  }

  const earnedAmount = lookupFederalEitcCreditFrom2025TableCents(facts.earnedIncomeCents, children, filingGroup);
  const threshold = TAX_YEAR_PARAMETERS[input.taxYear].eitc[children].phaseoutStart[filingGroup];
  const agiAmount = facts.adjustedGrossIncomeCents > threshold
    ? lookupFederalEitcCreditFrom2025TableCents(facts.adjustedGrossIncomeCents, children, filingGroup)
    : earnedAmount;
  const credit = Math.min(earnedAmount, agiAmount);
  const maximum = TAX_YEAR_PARAMETERS[input.taxYear].eitc[children].maximumCreditCents;
  const earnedIncomePhaseInThreshold = TAX_YEAR_PARAMETERS[input.taxYear].eitc[children].earnedIncomeCents;
  const roundedEarnedIncomeCents = roundCentsToWholeDollar(facts.earnedIncomeCents);
  const phaseInAmountCents = roundedEarnedIncomeCents <= earnedIncomePhaseInThreshold
    ? earnedAmount
    : maximum;
  lines[id] = draftLine(input.taxYear, id, {
    status: credit > 0 ? 'calculated' : 'ineligible',
    qualifyingCount: children,
    maximumCreditCents: maximum,
    amountBeforeLimitationCents: credit,
    refundableRequestedCents: credit,
    phaseInAmountCents,
    phaseOutReductionCents: Math.max(0, phaseInAmountCents - credit),
    reason: 'EITC uses the Form 1040 EIC Table for earned income and, when the worksheet requires it, AGI; the smaller table credit applies. EITC is refundable.',
    formWorksheet: '2025 Form 1040 Worksheet B and Earned Income Credit Table',
  });
}

function calculateDependentCare(
  input: FederalCreditAccuracyInput,
  lines: Record<FederalCreditId, DraftCreditLine>,
  blockers: string[],
): void {
  const facts = input.dependentCare;
  const priorYearFacts = input.priorYearDependentCareCredit;
  if (!facts && !priorYearFacts) return;
  const id: FederalCreditId = 'child-and-dependent-care-credit';
  lines[id] = draftLine(input.taxYear, id, { status: 'needs_review', reason: 'Form 2441 facts are being evaluated.', formWorksheet: 'Form 2441, Part II' });
  if (input.taxYear !== 2025) {
    appendUnique(blockers, 'Child and dependent care credit arithmetic is scoped to tax year 2025; the 2026 applicable-percentage law changed and its Form 2441 worksheet is not part of this package.');
    lines[id].status = 'unsupported';
    lines[id].reason = 'No 2026 Form 2441 rule package is implemented; no care credit was applied.';
    return;
  }
  if (!priorYearFacts || !isSafeCents(priorYearFacts.creditCents) || priorYearFacts.worksheetVerified !== true) {
    appendUnique(blockers, 'Form 2441 Worksheet A must be verified for prior-year expenses, including an explicit zero when none apply.');
    lines[id].reason = 'Form 2441 line 9b prior-year Worksheet A result is missing or unverified.';
    return;
  }
  const recordPriorYearOnlyCredit = () => {
    if (priorYearFacts.creditCents === 0) {
      lines[id] = draftLine(input.taxYear, id, {
        status: 'ineligible', reason: 'Verified Form 2441 Worksheet A line 9b is zero.',
        formWorksheet: 'Form 2441 line 9b, Worksheet A for 2024 expenses paid in 2025',
      });
      return;
    }
    lines[id] = draftLine(input.taxYear, id, {
      status: 'calculated',
      maximumCreditCents: priorYearFacts.creditCents,
      amountBeforeLimitationCents: priorYearFacts.creditCents,
      nonrefundableRequestedCents: priorYearFacts.creditCents,
      reason: 'Form 2441 line 9b uses the verified prior-year Worksheet A result; no current-year Part II credit was included.',
      formWorksheet: 'Form 2441 line 9b, Worksheet A for 2024 expenses paid in 2025',
    });
  };
  if (!facts) {
    if (input.filingStatus === 'married_separately') {
      appendUnique(blockers, 'Form 2441 married-filing-separately eligibility must be resolved before a prior-year line 9b credit can be applied.');
      lines[id].reason = 'Form 2441 married-filing-separately eligibility is not represented by the prior-year worksheet result.';
      return;
    }
    recordPriorYearOnlyCredit();
    return;
  }
  const localBlockers: string[] = [];
  if (!isSafeCents(facts.taxpayerEarnedIncomeCents)) localBlockers.push('Form 2441 taxpayer earned income must be a safe non-negative integer-cent amount.');
  if (input.filingStatus === 'married_jointly' && !isSafeCents(facts.spouseEarnedIncomeCents)) localBlockers.push('Form 2441 spouse earned income must be supplied on a joint return.');
  if (facts.earnedIncomeLimitWorksheetVerified !== true) localBlockers.push('Form 2441 lines 4–5 earned-income amounts are not verified, including student/disabled deemed-income rules.');
  if (input.filingStatus === 'married_separately' && typeof facts.mfsExceptionVerified !== 'boolean') localBlockers.push('Form 2441 married-filing-separately exception must be explicitly resolved.');
  if (facts.providerEligibilityAndIdentificationVerified !== true) localBlockers.push('Form 2441 care-provider eligibility and identification have not been verified.');
  if (typeof facts.providerIsEligible !== 'boolean') localBlockers.push('Form 2441 care-provider eligibility result must be explicitly true or false.');
  if (facts.workRelatedExpenseAndWorkRequirementVerified !== true) localBlockers.push('Form 2441 work-related expense and work-requirement facts have not been verified.');
  if (typeof facts.workRequirementsSatisfied !== 'boolean') localBlockers.push('Form 2441 work-requirement result must be explicitly true or false.');
  if (!isSafeCents(facts.deductibleDependentCareBenefitsCents)) localBlockers.push('Form 2441 deductible dependent-care benefits on line 24 must be safe integer cents.');
  if (!isSafeCents(facts.excludableDependentCareBenefitsCents)) localBlockers.push('Form 2441 excluded dependent-care benefits on line 25 must be safe integer cents.');
  if (facts.dependentCareBenefitsWorksheetVerified !== true) localBlockers.push('Form 2441 dependent-care-benefit worksheet facts are not verified.');
  const ids = new Set<string>();
  facts.persons.forEach((person, index) => {
    if (!person.personId.trim()) localBlockers.push(`Form 2441 qualifying person ${index + 1} needs a non-empty personId.`);
    if (ids.has(person.personId)) localBlockers.push(`Duplicate Form 2441 qualifying person ${person.personId} must be resolved.`);
    ids.add(person.personId);
    if (person.qualifyingPersonEligibilityVerified !== true) localBlockers.push(`Form 2441 qualifying-person eligibility for ${person.personId} is not verified.`);
    if (!isSafeCents(person.qualifiedWorkRelatedExpensesCents)) localBlockers.push(`Form 2441 qualified expenses for ${person.personId} must be a safe non-negative integer-cent amount.`);
  });
  if (localBlockers.length > 0) {
    localBlockers.forEach((blocker) => appendUnique(blockers, blocker));
    lines[id].reason = 'Form 2441 qualifying-person, provider, work, or benefit facts are incomplete; no credit was applied.';
    return;
  }
  if (input.filingStatus === 'married_separately' && facts.mfsExceptionVerified !== true) {
    lines[id] = draftLine(input.taxYear, id, { status: 'ineligible', reason: 'The Form 2441 married-filing-separately exception was not satisfied.', formWorksheet: 'Form 2441, line A' });
    return;
  }
  if (!facts.providerIsEligible || !facts.workRequirementsSatisfied) {
    if (priorYearFacts.creditCents > 0) {
      recordPriorYearOnlyCredit();
      return;
    }
    lines[id] = draftLine(input.taxYear, id, {
      status: 'ineligible',
      reason: !facts.providerIsEligible
        ? 'The verified care provider does not meet Form 2441 eligibility requirements.'
        : 'The verified care expenses do not meet Form 2441 work-related expense requirements.',
      formWorksheet: 'Form 2441, Part II eligibility checks',
    });
    return;
  }
  const qualifyingPersons = facts.persons.filter((person) => person.qualifyingPersonEligibilityVerified).length;
  if (qualifyingPersons === 0) {
    if (priorYearFacts.creditCents > 0) {
      recordPriorYearOnlyCredit();
      return;
    }
    lines[id] = draftLine(input.taxYear, id, { status: 'ineligible', reason: 'No Form 2441 qualifying person was established.', formWorksheet: 'Form 2441, Part II' });
    return;
  }
  const expenseCapCents = qualifyingPersons >= 2 ? 600_000 : 300_000;
  const totalQualifiedExpenses = facts.persons
    .filter((person) => person.qualifyingPersonEligibilityVerified)
    .reduce((total, person) => total + person.qualifiedWorkRelatedExpensesCents, 0);
  if (!Number.isSafeInteger(totalQualifiedExpenses)) {
    appendUnique(blockers, 'Form 2441 qualified care expenses exceed the safe aggregate-cent range.');
    lines[id].reason = 'Qualified care expenses could not be safely aggregated.';
    return;
  }
  const workIncomeLimit = input.filingStatus === 'married_jointly'
    ? Math.min(facts.taxpayerEarnedIncomeCents, facts.spouseEarnedIncomeCents!)
    : facts.taxpayerEarnedIncomeCents;
  const combinedBenefits = facts.deductibleDependentCareBenefitsCents + facts.excludableDependentCareBenefitsCents;
  if (!Number.isSafeInteger(combinedBenefits)) {
    appendUnique(blockers, 'Form 2441 Part III lines 24 and 25 exceed the safe aggregate-cent range.');
    lines[id].reason = 'Dependent-care benefits could not be safely aggregated.';
    return;
  }
  const expensesAfterBenefits = Math.max(0, Math.min(totalQualifiedExpenses, expenseCapCents) - combinedBenefits);
  const eligibleExpenses = Math.min(expensesAfterBenefits, workIncomeLimit);
  const agiCents = input.form1040AgiCents;
  if (!isSafeCents(agiCents) || input.form1040AgiLineVerified !== true) {
    appendUnique(blockers, 'Form 2441 applicable percentage requires a verified Form 1040 AGI line 11 amount.');
    lines[id].reason = 'Form 2441 AGI is not available from a verified Form 1040 line 11 calculation.';
    return;
  }
  const agiDollars = roundCentsToWholeDollar(agiCents);
  const overFirstTierCents = Math.max(0, agiDollars - 1_500_000);
  const onePercentSteps = Math.ceil(overFirstTierCents / 200_000);
  const applicablePercentageBasisPoints = Math.max(2_000, 3_500 - onePercentSteps * 100);
  const preLimit = percentageAmount(eligibleExpenses, applicablePercentageBasisPoints, 10_000);
  const totalPreLimit = preLimit + priorYearFacts.creditCents;
  const maximumCredit = percentageAmount(expenseCapCents, applicablePercentageBasisPoints, 10_000)
    + priorYearFacts.creditCents;
  if (!Number.isSafeInteger(totalPreLimit) || !Number.isSafeInteger(maximumCredit)) {
    appendUnique(blockers, 'Form 2441 line 9a and prior-year Worksheet A line 9b exceed the safe aggregate-cent range.');
    lines[id].reason = 'Dependent-care credit amounts could not be safely aggregated.';
    return;
  }
  lines[id] = draftLine(input.taxYear, id, {
    status: totalPreLimit > 0 ? 'calculated' : 'ineligible',
    qualifyingCount: qualifyingPersons,
    maximumCreditCents: maximumCredit,
    amountBeforeLimitationCents: totalPreLimit,
    nonrefundableRequestedCents: totalPreLimit,
    phaseOutReductionCents: percentageAmount(eligibleExpenses, 3_500 - applicablePercentageBasisPoints, 10_000),
    reason: 'Form 2441 subtracts Part III line 28 benefits from the qualified-expense limit before applying the Part II earned-income limit, then adds verified prior-year Worksheet A line 9b credit.',
    formWorksheet: 'Form 2441, Part II lines 3–11, Part III lines 24–31, Worksheet A',
  });
}

function educationPhaseRatio(magiCents: number, filingStatus: FederalCreditFilingStatus): { numerator: number; denominator: number } {
  const joint = filingStatus === 'married_jointly';
  const floor = joint ? 16_000_000 : 8_000_000;
  const ceiling = joint ? 18_000_000 : 9_000_000;
  const roundedMagi = roundCentsToWholeDollar(magiCents);
  if (roundedMagi <= floor) return { numerator: 1, denominator: 1 };
  if (roundedMagi >= ceiling) return { numerator: 0, denominator: 1 };
  return { numerator: Math.max(0, ceiling - roundedMagi), denominator: ceiling - floor };
}

function calculateEducation(
  input: FederalCreditAccuracyInput,
  lines: Record<FederalCreditId, DraftCreditLine>,
  blockers: string[],
): void {
  const facts = input.education;
  if (!facts) return;
  const aotcId: FederalCreditId = 'american-opportunity-credit';
  const llcId: FederalCreditId = 'lifetime-learning-credit';
  lines[aotcId] = draftLine(input.taxYear, aotcId, { status: 'needs_review', reason: 'Form 8863 facts are being evaluated.', formWorksheet: 'Form 8863, Parts I–III' });
  lines[llcId] = draftLine(input.taxYear, llcId, { status: 'needs_review', reason: 'Form 8863 facts are being evaluated.', formWorksheet: 'Form 8863, Parts II–III' });
  if (input.taxYear !== 2025) {
    appendUnique(blockers, 'Education credit arithmetic is scoped to the 2025 Form 8863; no 2026 student credit is estimated.');
    lines[aotcId].status = 'unsupported';
    lines[llcId].status = 'unsupported';
    lines[aotcId].reason = 'No tax-year 2026 Form 8863 rule package is implemented.';
    lines[llcId].reason = 'No tax-year 2026 Form 8863 rule package is implemented.';
    return;
  }
  if (!isSafeCents(facts.modifiedAgiCents)) appendUnique(blockers, 'Form 8863 modified AGI must be a safe non-negative integer-cent amount.');
  if (facts.modifiedAgiWorksheetVerified !== true) appendUnique(blockers, 'Form 8863 modified-AGI worksheet facts are not verified.');
  if (typeof facts.refundableAotcEligibilityVerified !== 'boolean' || typeof facts.taxpayerEligibleForRefundableAotc !== 'boolean') {
    appendUnique(blockers, 'Form 8863 refundable AOTC age and special-rule eligibility must be explicitly resolved.');
  }
  const ids = new Set<string>();
  let invalidStudent = false;
  for (const student of facts.students) {
    if (!student.studentId.trim()) {
      appendUnique(blockers, 'Each Form 8863 student must have a non-empty studentId.');
      invalidStudent = true;
    }
    if (ids.has(student.studentId)) {
      appendUnique(blockers, `Duplicate education student ${student.studentId} must be resolved before credit calculation.`);
      invalidStudent = true;
    }
    ids.add(student.studentId);
    if (student.eligibilityVerified !== true) {
      appendUnique(blockers, `Form 8863 eligibility facts for student ${student.studentId} are not verified.`);
      invalidStudent = true;
    }
    if (typeof student.eligibleForClaimedCredit !== 'boolean') {
      appendUnique(blockers, `Form 8863 credit eligibility result for student ${student.studentId} must be explicitly true or false.`);
      invalidStudent = true;
    }
    if (student.creditType !== 'aotc' && student.creditType !== 'llc') {
      appendUnique(blockers, `Form 8863 credit type for student ${student.studentId} must be AOTC or LLC.`);
      invalidStudent = true;
    }
    if (student.adjustedQualifiedExpensesVerified !== true || !isSafeCents(student.adjustedQualifiedExpensesCents)) {
      appendUnique(blockers, `Adjusted qualified expenses for student ${student.studentId} are not verified safe integer cents.`);
      invalidStudent = true;
    }
    if (student.creditType === 'aotc' && (!Number.isSafeInteger(student.priorAotcYearsClaimed) || student.priorAotcYearsClaimed! < 0 || student.priorAotcYearsClaimed! > 4)) {
      appendUnique(blockers, `AOTC student ${student.studentId} requires a verified prior-year AOTC count from 0 through 4.`);
      invalidStudent = true;
    }
  }
  const bothCreditsSameStudent = facts.students.some((student) => facts.students.some((other) =>
    other !== student && other.studentId === student.studentId && other.creditType !== student.creditType,
  ));
  if (bothCreditsSameStudent) {
    appendUnique(blockers, 'A student cannot receive both the AOTC and LLC on the same return.');
    invalidStudent = true;
  }
  if (input.filingStatus === 'married_separately') {
    lines[aotcId] = draftLine(input.taxYear, aotcId, { status: facts.students.some((student) => student.creditType === 'aotc') ? 'ineligible' : 'not_claimed', reason: 'Married filing separately is ineligible for the federal education credits.', formWorksheet: 'Form 8863 eligibility restrictions' });
    lines[llcId] = draftLine(input.taxYear, llcId, { status: facts.students.some((student) => student.creditType === 'llc') ? 'ineligible' : 'not_claimed', reason: 'Married filing separately is ineligible for the federal education credits.', formWorksheet: 'Form 8863 eligibility restrictions' });
    return;
  }
  if (invalidStudent || !isSafeCents(facts.modifiedAgiCents) || typeof facts.refundableAotcEligibilityVerified !== 'boolean') return;

  const ineligible = facts.students.filter((student) => !student.eligibleForClaimedCredit);
  const eligibleAotcStudents = facts.students.filter((student) => student.creditType === 'aotc' && student.eligibleForClaimedCredit && student.priorAotcYearsClaimed! < 4);
  const eligibleLlcStudents = facts.students.filter((student) => student.creditType === 'llc' && student.eligibleForClaimedCredit);
  const phase = educationPhaseRatio(facts.modifiedAgiCents, input.filingStatus);
  const aotcGross = eligibleAotcStudents.reduce((total, student) => {
    const firstTwoThousand = Math.min(student.adjustedQualifiedExpensesCents, 200_000);
    const nextTwoThousand = Math.min(Math.max(0, student.adjustedQualifiedExpensesCents - 200_000), 200_000);
    return total + firstTwoThousand + percentageAmount(nextTwoThousand, 25, 100);
  }, 0);
  const llcExpenses = eligibleLlcStudents.reduce((total, student) => total + student.adjustedQualifiedExpensesCents, 0);
  const llcGross = percentageAmount(Math.min(llcExpenses, 1_000_000), 20, 100);
  if (!Number.isSafeInteger(aotcGross + llcExpenses + llcGross)) {
    appendUnique(blockers, 'Education credit amounts exceed the safe aggregate-cent range.');
    return;
  }
  const aotcAllowed = percentageAmount(aotcGross, phase.numerator, phase.denominator);
  const llcAllowed = percentageAmount(llcGross, phase.numerator, phase.denominator);
  const aotcRefundable = facts.taxpayerEligibleForRefundableAotc
    ? percentageAmount(aotcAllowed, 40, 100)
    : 0;
  const aotcNonrefundable = aotcAllowed - aotcRefundable;
  const aotcMaximum = eligibleAotcStudents.length * 250_000;
  const llcMaximum = 200_000;
  lines[aotcId] = draftLine(input.taxYear, aotcId, {
    status: eligibleAotcStudents.length > 0 ? 'calculated' : ineligible.some((student) => student.creditType === 'aotc') ? 'ineligible' : 'not_claimed',
    qualifyingCount: eligibleAotcStudents.length,
    maximumCreditCents: aotcMaximum,
    amountBeforeLimitationCents: aotcAllowed,
    nonrefundableRequestedCents: aotcNonrefundable,
    refundableRequestedCents: aotcRefundable,
    phaseOutReductionCents: Math.max(0, aotcGross - aotcAllowed),
    reason: facts.taxpayerEligibleForRefundableAotc
      ? 'Form 8863 applies the per-student $2,500 maximum, the shared MAGI phaseout, and the 40% refundable AOTC portion.'
      : 'Form 8863 applies the per-student $2,500 maximum and MAGI phaseout; the verified under-age-24 restriction makes the AOTC nonrefundable.',
    formWorksheet: 'Form 8863, Parts I and II, lines 1–9 and Part III',
  });
  lines[llcId] = draftLine(input.taxYear, llcId, {
    status: eligibleLlcStudents.length > 0 ? 'calculated' : ineligible.some((student) => student.creditType === 'llc') ? 'ineligible' : 'not_claimed',
    qualifyingCount: eligibleLlcStudents.length,
    maximumCreditCents: llcMaximum,
    amountBeforeLimitationCents: llcAllowed,
    nonrefundableRequestedCents: llcAllowed,
    phaseOutReductionCents: Math.max(0, llcGross - llcAllowed),
    reason: 'Form 8863 caps combined Lifetime Learning expenses at $10,000, applies the 20% rate, and then applies the shared MAGI phaseout.',
    formWorksheet: 'Form 8863, Parts II and III, lines 10–19',
  });
}

function saverRate(
  agiCents: number,
  filingStatus: FederalCreditFilingStatus,
): 0 | 10 | 20 | 50 {
  const agi = roundCentsToWholeDollar(agiCents);
  if (filingStatus === 'married_jointly') {
    // Form 8880 has no 20% joint-filer band: the rate drops from 50% to 10%
    // above $47,500, then remains 10% through $79,000.
    if (agi <= 4_750_000) return 50;
    if (agi <= 7_900_000) return 10;
    return 0;
  }

  const table = filingStatus === 'head_of_household'
    ? [3_562_500, 3_825_000, 5_925_000] as const
    : [2_375_000, 2_550_000, 3_950_000] as const;
  if (agi <= table[0]) return 50;
  if (agi <= table[1]) return 20;
  if (agi <= table[2]) return 10;
  return 0;
}

function calculateSavers(
  input: FederalCreditAccuracyInput,
  lines: Record<FederalCreditId, DraftCreditLine>,
  blockers: string[],
): void {
  const facts = input.savers;
  if (!facts) return;
  const id: FederalCreditId = 'savers-credit';
  lines[id] = draftLine(input.taxYear, id, { status: 'needs_review', reason: 'Form 8880 facts are being evaluated.', formWorksheet: 'Form 8880' });
  if (input.taxYear !== 2025) {
    appendUnique(blockers, 'Saver’s Credit arithmetic is scoped to the tax-year 2025 Form 8880; the 2026 table and worksheet are not implemented.');
    lines[id].status = 'unsupported';
    lines[id].reason = 'No tax-year 2026 Saver’s Credit rule package is implemented.';
    return;
  }
  const localBlockers: string[] = [];
  if (!isSafeCents(facts.adjustedGrossIncomeCents)) localBlockers.push('Form 8880 AGI must be a safe non-negative integer-cent amount.');
  if (facts.adjustedGrossIncomeWorksheetVerified !== true) localBlockers.push('Form 8880 AGI worksheet facts are not verified.');
  if (isSafeCents(input.form1040AgiCents)
    && isSafeCents(facts.adjustedGrossIncomeCents)
    && facts.adjustedGrossIncomeCents !== input.form1040AgiCents) {
    localBlockers.push('Form 8880 AGI must reconcile exactly to verified Form 1040 line 11b.');
  }
  const ids = new Set<string>();
  facts.contributors.forEach((contributor, index) => {
    if (!contributor.personId.trim()) localBlockers.push(`Saver’s Credit contributor ${index + 1} needs a non-empty personId.`);
    if (ids.has(contributor.personId)) localBlockers.push(`Duplicate Saver’s Credit contributor ${contributor.personId} must be resolved.`);
    ids.add(contributor.personId);
    if (!isSafeCents(contributor.qualifiedContributionsAfterDistributionsCents) || contributor.contributionAndDistributionFactsVerified !== true) {
      localBlockers.push(`Form 8880 line 5 contribution/distribution amount for ${contributor.personId} must be verified safe integer cents.`);
    }
    for (const [label, value] of [
      ['age18OrOlderAtYearEnd', contributor.age18OrOlderAtYearEnd],
      ['canBeClaimedAsDependent', contributor.canBeClaimedAsDependent],
      ['fullTimeStudent', contributor.fullTimeStudent],
    ] as const) if (typeof value !== 'boolean') localBlockers.push(`Saver’s Credit ${label} for ${contributor.personId} must be explicit.`);
  });
  const roles = new Set<string>();
  for (const contributor of facts.contributors) {
    if (contributor.role !== 'taxpayer' && contributor.role !== 'spouse') {
      localBlockers.push(`Form 8880 contributor ${contributor.personId} role must be taxpayer or spouse.`);
    } else if (roles.has(contributor.role)) {
      localBlockers.push(`Form 8880 has more than one ${contributor.role} contribution record.`);
    } else {
      roles.add(contributor.role);
    }
    if (contributor.role === 'spouse' && input.filingStatus !== 'married_jointly') {
      localBlockers.push('Form 8880 spouse contributions are only valid on a married-filing-jointly return.');
    }
  }
  if (!roles.has('taxpayer')) localBlockers.push('Form 8880 requires the taxpayer contribution record, even when its amount is zero.');
  if (localBlockers.length > 0) {
    localBlockers.forEach((blocker) => appendUnique(blockers, blocker));
    lines[id].reason = 'Form 8880 contributor, contribution, distribution, or AGI facts are incomplete; no credit was applied.';
    return;
  }
  const eligible = facts.contributors.filter((contributor) => contributor.age18OrOlderAtYearEnd && !contributor.canBeClaimedAsDependent && !contributor.fullTimeStudent);
  if (eligible.length === 0) {
    lines[id] = draftLine(input.taxYear, id, { status: facts.contributors.length > 0 ? 'ineligible' : 'not_claimed', reason: 'No contributor meets the Form 8880 age, dependency, and student tests.', formWorksheet: 'Form 8880, eligibility caution' });
    return;
  }
  const rate = saverRate(facts.adjustedGrossIncomeCents, input.filingStatus);
  const contributionBase = eligible.reduce((total, contributor) =>
    total + Math.min(200_000, contributor.qualifiedContributionsAfterDistributionsCents), 0);
  if (!Number.isSafeInteger(contributionBase)) {
    appendUnique(blockers, 'Form 8880 eligible contributions exceed the safe aggregate-cent range.');
    lines[id].reason = 'Qualified contributions could not be safely aggregated.';
    return;
  }
  const amount = percentageAmount(contributionBase, rate, 100);
  lines[id] = draftLine(input.taxYear, id, {
    status: rate > 0 && amount > 0 ? 'calculated' : 'ineligible',
    qualifyingCount: eligible.length,
    maximumCreditCents: percentageAmount(eligible.length * 200_000, rate, 100),
    amountBeforeLimitationCents: amount,
    nonrefundableRequestedCents: amount,
    phaseOutReductionCents: rate === 0 ? amount : 0,
    reason: `Form 8880 applies the ${rate}% filing-status-specific AGI rate to no more than $2,000 of verified net contributions per eligible contributor.`,
    formWorksheet: 'Form 8880 lines 1–10 and filing-status rate table',
  });
}

const FEDERAL_POVERTY_LINE_2025 = {
  contiguous_us: { firstEightDollars: [15_060, 20_440, 25_820, 31_200, 36_580, 41_960, 47_340, 52_720], additionalPersonDollars: 5_380 },
  alaska: { firstEightDollars: [18_810, 25_540, 32_270, 39_000, 45_730, 52_460, 59_190, 65_920], additionalPersonDollars: 6_730 },
  hawaii: { firstEightDollars: [17_310, 23_500, 29_690, 35_880, 42_070, 48_260, 54_450, 60_640], additionalPersonDollars: 6_190 },
} as const;

function roundBigIntRatioHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

function calculateFederalPovertyLineDollars(
  familySize: number,
  area: FederalPovertyLineArea,
): number {
  const table = FEDERAL_POVERTY_LINE_2025[area];
  return familySize <= 8
    ? table.firstEightDollars[familySize - 1]!
    : table.firstEightDollars[7]! + (familySize - 8) * table.additionalPersonDollars;
}

function calculate2025PtcApplicableFigureTenThousandths(householdIncomePercent: number): number {
  if (householdIncomePercent <= 150) return ptcApplicableFigure2025.below150Figure;
  if (householdIncomePercent >= 400) return ptcApplicableFigure2025.atLeast400Figure;
  return ptcApplicableFigure2025.applicableFiguresTenThousandths[householdIncomePercent - 150]!;
}

function unsupportedPremiumTaxCredit(
  line: DraftCreditLine,
  blockers: string[],
  messages: readonly string[],
): null {
  line.status = 'unsupported';
  line.reason = 'Form 8962 facts are incomplete or include a situation outside the reviewed 2025 monthly calculation scope.';
  messages.forEach((message) => appendUnique(blockers, message));
  return null;
}

interface ValidatedPtcPolicyAllocationMonth {
  readonly month: number;
  readonly sourceEnrollmentPremiumCents: number;
  readonly sourceApplicableSlcspPremiumCents: number | null;
  readonly sourceAdvancePremiumTaxCreditCents: number;
  readonly otherTaxFamilyApplicableSlcspPremiumCents: number | null;
  readonly allocatedEnrollmentPremiumCents: number | null;
  readonly allocatedApplicableSlcspPremiumCents: number | null;
  readonly allocatedAdvancePremiumTaxCreditCents: number | null;
}

interface ValidatedPtcPolicyAllocation {
  readonly allocationReference: string;
  readonly policyGroupReference: string;
  readonly allocationSituation:
    | 'divorced_or_legally_separated_situation_1'
    | 'married_filing_separately_situation_2'
    | 'two_tax_families_situation_3'
    | 'two_tax_families_situation_4';
  readonly firstMonth: number;
  readonly lastMonth: number;
  readonly allocationBasis:
    | 'agreed'
    | 'equal_split_no_agreement'
    | 'required_equal_split_situation_2'
    | 'proportional_coverage_family_slcsp_situation_3'
    | 'proportional_enrolled_individuals';
  readonly allocationPercentage: number;
  readonly allocateEnrollmentPremium: boolean;
  readonly allocateApplicableSlcspPremium: boolean;
  readonly allocateAdvancePremiumTaxCredit: boolean;
  readonly monthlyAmounts: readonly ValidatedPtcPolicyAllocationMonth[];
}

function allocatePtcAmountToWholeDollars(amountCents: number, allocationPercentage: number): number | null {
  const allocatedWholeDollars = roundBigIntRatioHalfUp(
    BigInt(amountCents) * BigInt(allocationPercentage),
    10_000n,
  );
  const maxWholeDollars = BigInt(Number.MAX_SAFE_INTEGER) / 100n;
  if (allocatedWholeDollars < 0n || allocatedWholeDollars > maxWholeDollars) return null;
  return Number(allocatedWholeDollars) * 100;
}

function allocatePtcAmountBySlcspRatioToWholeDollars(
  amountCents: number,
  thisFamilySlcspPremiumCents: number,
  otherFamilySlcspPremiumCents: number,
): number | null {
  const totalCoverageFamilySlcspCents = BigInt(thisFamilySlcspPremiumCents)
    + BigInt(otherFamilySlcspPremiumCents);
  if (totalCoverageFamilySlcspCents <= 0n) return null;
  const allocatedWholeDollars = roundBigIntRatioHalfUp(
    BigInt(amountCents) * BigInt(thisFamilySlcspPremiumCents),
    totalCoverageFamilySlcspCents * 100n,
  );
  const maxWholeDollars = BigInt(Number.MAX_SAFE_INTEGER) / 100n;
  if (allocatedWholeDollars < 0n || allocatedWholeDollars > maxWholeDollars) return null;
  return Number(allocatedWholeDollars) * 100;
}

function validate2025PtcSharedPolicyAllocations(
  filingStatus: FederalCreditFilingStatus,
  facts: FederalPremiumTaxCreditInput,
  situation2ExceptionEligible: boolean | undefined,
  issues: string[],
): readonly ValidatedPtcPolicyAllocation[] {
  const declaredPresent = facts.sharedPolicyAllocationPresent;
  const rawAllocations = facts.sharedPolicyAllocations;
  if (rawAllocations !== undefined && !Array.isArray(rawAllocations)) {
    issues.push('Form 8962 shared-policy allocations must be a bounded array.');
    return [];
  }
  const allocations = Array.isArray(rawAllocations) ? rawAllocations as readonly unknown[] : [];

  if (
    facts.sharedPolicyAllocationFactsVerified !== undefined
    && typeof facts.sharedPolicyAllocationFactsVerified !== 'boolean'
  ) {
    issues.push('Form 8962 shared-policy allocation review must be explicitly verified as true or false.');
  }

  if (declaredPresent === true) {
    if (facts.sharedPolicyAllocationFactsVerified !== true) {
      issues.push('Form 8962 shared-policy eligibility and allocation basis facts are not verified.');
    }
    if (allocations.length === 0) {
      issues.push('Form 8962 shared-policy amounts are present but no complete policy allocation records were supplied.');
    }
  } else if (allocations.length > 0 || facts.sharedPolicyAllocationFactsVerified === true) {
    issues.push('Form 8962 shared-policy allocation records conflict with the reviewed no-allocation result.');
  }
  if (allocations.length > 4) {
    issues.push('Form 8962 supports at most four shared-policy allocation rows in this calculation.');
    return [];
  }

  const references = new Set<string>();
  const policyAllocationPeriods = new Map<string, { firstMonth: number; lastMonth: number }[]>();
  const validated: ValidatedPtcPolicyAllocation[] = [];
  allocations.forEach((value, allocationIndex) => {
    const label = `Form 8962 shared-policy allocation ${allocationIndex + 1}`;
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      issues.push(`${label} is malformed.`);
      return;
    }
    const record = value as Record<string, unknown>;
    const allowedKeys = new Set([
      'allocationReference',
      'policyGroupReference',
      'allocationSituation',
      'allocationBasis',
      'firstMonth',
      'lastMonth',
      'allocationPercentage',
      'coveredIndividualsInTaxFamily',
      'totalEnrolledIndividuals',
      'taxFamilyCountOnPolicy',
      'monthlyPolicyAmounts',
    ]);
    if (Object.keys(record).some((key) => !allowedKeys.has(key))) {
      issues.push(`${label} contains unsupported fields; policy numbers and taxpayer identifiers are not accepted.`);
    }
    if (
      typeof record.allocationReference !== 'string'
      || !/^[A-Za-z0-9_-]{1,80}$/.test(record.allocationReference)
    ) {
      issues.push(`${label} requires an opaque allocation reference of 1 to 80 letters, digits, underscores, or hyphens.`);
    } else if (references.has(record.allocationReference)) {
      issues.push(`${label} duplicates allocation reference ${record.allocationReference}.`);
    } else {
      references.add(record.allocationReference);
    }
    if (
      typeof record.policyGroupReference !== 'string'
      || !/^[A-Za-z0-9_-]{1,80}$/.test(record.policyGroupReference)
    ) {
      issues.push(`${label} requires an opaque policy-group reference of 1 to 80 letters, digits, underscores, or hyphens.`);
    }
    const allocationSituation = record.allocationSituation === 'divorced_or_legally_separated_situation_1'
      || record.allocationSituation === 'married_filing_separately_situation_2'
      || record.allocationSituation === 'two_tax_families_situation_3'
      || record.allocationSituation === 'two_tax_families_situation_4'
      ? record.allocationSituation
      : null;
    if (allocationSituation === null) {
      issues.push(`${label} is supported only for 2025 Form 8962 Table 3 Situation 1, Situation 2, Situation 3, or Situation 4.`);
    }
    if (allocationSituation !== 'two_tax_families_situation_3' && record.taxFamilyCountOnPolicy !== undefined) {
      issues.push(`${label} taxFamilyCountOnPolicy is accepted only for the bounded Situation 3 contract.`);
    }
    let allocationBasis:
      | 'agreed'
      | 'equal_split_no_agreement'
      | 'required_equal_split_situation_2'
      | 'proportional_coverage_family_slcsp_situation_3'
      | 'proportional_enrolled_individuals'
      | null = null;
    let percentage: number | null = null;
    if (record.allocationBasis === 'agreed') {
      allocationBasis = 'agreed';
      if (record.coveredIndividualsInTaxFamily !== undefined || record.totalEnrolledIndividuals !== undefined) {
        issues.push(`${label} cannot mix an agreed percentage with covered-individual count facts.`);
      }
      if (!Number.isSafeInteger(record.allocationPercentage) || (record.allocationPercentage as number) < 0 || (record.allocationPercentage as number) > 100) {
        issues.push(`${label} agreed percentage must be a whole percent from 0 through 100, inclusive.`);
      } else {
        percentage = record.allocationPercentage as number;
      }
    } else if (record.allocationBasis === 'equal_split_no_agreement') {
      allocationBasis = 'equal_split_no_agreement';
      if (allocationSituation !== 'divorced_or_legally_separated_situation_1') {
        issues.push(`${label} equal division without an agreement is supported only for Situation 1.`);
      }
      if (
        record.allocationPercentage !== undefined
        || record.coveredIndividualsInTaxFamily !== undefined
        || record.totalEnrolledIndividuals !== undefined
      ) {
        issues.push(`${label} equal division without an agreement must not include a percentage or enrolled-individual counts.`);
      }
      percentage = 50;
    } else if (record.allocationBasis === 'required_equal_split_situation_2') {
      allocationBasis = 'required_equal_split_situation_2';
      if (allocationSituation !== 'married_filing_separately_situation_2') {
        issues.push(`${label} required equal division is supported only for Form 8962 Situation 2.`);
      }
      if (
        record.allocationPercentage !== undefined
        || record.coveredIndividualsInTaxFamily !== undefined
        || record.totalEnrolledIndividuals !== undefined
      ) {
        issues.push(`${label} Situation 2 must use its required 50% split without a supplied percentage or enrolled-individual counts.`);
      }
      percentage = 50;
    } else if (record.allocationBasis === 'proportional_coverage_family_slcsp_situation_3') {
      allocationBasis = 'proportional_coverage_family_slcsp_situation_3';
      if (allocationSituation !== 'two_tax_families_situation_3') {
        issues.push(`${label} proportional coverage-family SLCSP allocation is supported only for Situation 3.`);
      }
      if (record.allocationPercentage !== undefined
        || record.coveredIndividualsInTaxFamily !== undefined
        || record.totalEnrolledIndividuals !== undefined) {
        issues.push(`${label} Situation 3 must derive its share from the reviewed applicable SLCSP premiums, not a supplied percentage or enrolled-person count.`);
      }
      if (record.taxFamilyCountOnPolicy !== 2) {
        issues.push(`${label} Situation 3 is supported only when exactly two tax families share the policy.`);
      }
    } else if (record.allocationBasis === 'proportional_enrolled_individuals') {
      allocationBasis = 'proportional_enrolled_individuals';
      if (allocationSituation !== 'two_tax_families_situation_4') {
        issues.push(`${label} proportional enrolled-individual allocation is supported only for Situation 4.`);
      }
      if (record.allocationPercentage !== undefined) {
        issues.push(`${label} proportional allocation percentage is derived from covered-individual counts and must not be supplied directly.`);
      }
      const coveredIndividuals = record.coveredIndividualsInTaxFamily;
      const totalEnrolledIndividuals = record.totalEnrolledIndividuals;
      if (
        !Number.isSafeInteger(coveredIndividuals)
        || !Number.isSafeInteger(totalEnrolledIndividuals)
        || (coveredIndividuals as number) < 1
        || (totalEnrolledIndividuals as number) < 2
        || (coveredIndividuals as number) >= (totalEnrolledIndividuals as number)
        || (totalEnrolledIndividuals as number) > 100
      ) {
        issues.push(`${label} proportional allocation requires 1 to 99 enrolled individuals in this tax family and at least one in the other tax family, out of 2 to 100 total.`);
      } else {
        percentage = Number(roundBigIntRatioHalfUp(
          BigInt(coveredIndividuals as number) * 100n,
          BigInt(totalEnrolledIndividuals as number),
        ));
      }
    } else {
      issues.push(`${label} allocation basis must be an agreed share, Situation 1 equal division, required Situation 2 equal division, Situation 3 proportional coverage-family SLCSP, or the Situation 4 proportional enrolled-individual method.`);
    }
    if (
      allocationSituation === 'married_filing_separately_situation_2'
      && record.allocationBasis !== 'required_equal_split_situation_2'
    ) {
      issues.push(`${label} Situation 2 requires its prescribed 50% allocation; an agreed or other allocation basis is not accepted.`);
    }
    if (
      allocationSituation === 'married_filing_separately_situation_2'
      && filingStatus !== 'married_separately'
      && filingStatus !== 'head_of_household'
    ) {
      issues.push(`${label} Situation 2 is supported only for married-filing-separately taxpayers or a head-of-household taxpayer with a reviewed Form 8962 Exception 1 result.`);
    }
    if (
      allocationSituation === 'married_filing_separately_situation_2'
      && (filingStatus === 'married_separately' || filingStatus === 'head_of_household')
      && situation2ExceptionEligible === undefined
    ) {
      issues.push(`${label} requires a verified Form 8962 Exception 1 or Exception 2 result before selecting the Situation 2 column rules.`);
    }
    if (
      allocationSituation === 'married_filing_separately_situation_2'
      && filingStatus === 'head_of_household'
      && situation2ExceptionEligible !== true
    ) {
      issues.push(`${label} requires a verified Form 1040 married-persons-who-live-apart head-of-household result for Form 8962 Exception 1.`);
    }
    if (
      filingStatus === 'married_separately'
      && allocationSituation !== 'married_filing_separately_situation_2'
    ) {
      issues.push(`${label} must use Form 8962 Situation 2 for a shared policy on a married-filing-separately return.`);
    }
    const allocateEnrollmentPremium = allocationSituation !== 'married_filing_separately_situation_2'
      || situation2ExceptionEligible === true;
    const allocateApplicableSlcspPremium = allocationSituation === 'divorced_or_legally_separated_situation_1'
      || allocationSituation === 'two_tax_families_situation_4';
    const allocateAdvancePremiumTaxCredit = allocationSituation !== 'two_tax_families_situation_3';
    const firstMonth = Number.isSafeInteger(record.firstMonth)
      && (record.firstMonth as number) >= 1
      && (record.firstMonth as number) <= 12
      ? record.firstMonth as number
      : null;
    const lastMonth = Number.isSafeInteger(record.lastMonth)
      && (record.lastMonth as number) >= 1
      && (record.lastMonth as number) <= 12
      ? record.lastMonth as number
      : null;
    const validPeriod = firstMonth !== null && lastMonth !== null && firstMonth <= lastMonth;
    if (!validPeriod) {
      issues.push(`${label} requires a valid inclusive Form 8962 allocation period from month 1 through month 12.`);
    }
    const policyGroupReference = typeof record.policyGroupReference === 'string'
      && /^[A-Za-z0-9_-]{1,80}$/.test(record.policyGroupReference)
      ? record.policyGroupReference
      : null;
    if (policyGroupReference !== null && validPeriod && firstMonth !== null && lastMonth !== null) {
      const periods = policyAllocationPeriods.get(policyGroupReference) ?? [];
      if (periods.some((period) => firstMonth <= period.lastMonth && period.firstMonth <= lastMonth)) {
        issues.push(`${label} overlaps another allocation period for the same shared policy.`);
      }
      periods.push({ firstMonth, lastMonth });
      policyAllocationPeriods.set(policyGroupReference, periods);
    }
    if (!Array.isArray(record.monthlyPolicyAmounts) || record.monthlyPolicyAmounts.length !== 12) {
      issues.push(`${label} requires twelve monthly Form 1095-A rows, with amounts outside the allocation period set to zero.`);
      return;
    }

    const monthlyAmounts: ValidatedPtcPolicyAllocationMonth[] = [];
    let hasAdvancePremiumTaxCredit = false;
    let situation3AllocationPercentage: number | null = null;
    let situation3SlcspRatio: { readonly numerator: bigint; readonly denominator: bigint } | null = null;
    record.monthlyPolicyAmounts.forEach((monthValue, monthIndex) => {
      const month = monthIndex + 1;
      if (typeof monthValue !== 'object' || monthValue === null || Array.isArray(monthValue)) {
        issues.push(`${label} Form 1095-A month ${month} is malformed.`);
        return;
      }
      const row = monthValue as Record<string, unknown>;
      const allowedMonthKeys = new Set([
        'month',
        'enrollmentPremiumCents',
        'applicableSlcspPremiumCents',
        'advancePremiumTaxCreditCents',
        'otherTaxFamilyApplicableSlcspPremiumCents',
      ]);
      if (Object.keys(row).some((key) => !allowedMonthKeys.has(key))) {
        issues.push(`${label} Form 1095-A month ${month} contains unsupported fields.`);
      }
      if (row.month !== month) {
        issues.push(`${label} Form 1095-A months must be in January-through-December order.`);
        return;
      }
      const isSituation3 = allocationSituation === 'two_tax_families_situation_3';
      if (
        !isSafeCents(row.enrollmentPremiumCents)
        || (isSituation3
          ? row.applicableSlcspPremiumCents !== null && !isSafeCents(row.applicableSlcspPremiumCents)
          : !isSafeCents(row.applicableSlcspPremiumCents))
        || !isSafeCents(row.advancePremiumTaxCreditCents)
      ) {
        issues.push(isSituation3
          ? `${label} no-APTC Form 1095-A month ${month} requires safe column A/C amounts; column B must be null or a safe reported amount.`
          : `${label} Form 1095-A month ${month} requires safe non-negative integer-cent column A/B/C amounts.`);
        return;
      }
      const otherFamilySlcspValue = row.otherTaxFamilyApplicableSlcspPremiumCents;
      if (isSituation3 && !isSafeCents(otherFamilySlcspValue)) {
        issues.push(`${label} Situation 3 month ${month} requires the other tax family's reviewed applicable SLCSP premium.`);
        return;
      }
      if (!isSituation3 && otherFamilySlcspValue !== undefined) {
        issues.push(`${label} only Situation 3 may include another tax family's applicable SLCSP premium.`);
      }
      const monthIsAllocated = validPeriod && firstMonth !== null && lastMonth !== null
        && month >= firstMonth && month <= lastMonth;
      if (monthIsAllocated && row.enrollmentPremiumCents === 0) {
        issues.push(`${label} requires a positive Form 1095-A column A amount in every allocated month.`);
      }
      if (isSituation3 && monthIsAllocated && row.advancePremiumTaxCreditCents !== 0) {
        issues.push(`${label} Situation 3 applies only to shared-policy months with no APTC.`);
      }
      if (!monthIsAllocated && (
        row.enrollmentPremiumCents !== 0
        || (row.applicableSlcspPremiumCents !== null && row.applicableSlcspPremiumCents !== 0)
        || row.advancePremiumTaxCreditCents !== 0
        || (isSituation3 && otherFamilySlcspValue !== 0)
      )) {
        issues.push(`${label} must not include Form 1095-A amounts outside its declared allocation period.`);
      }
      const sourceEnrollmentPremiumCents = roundCentsToWholeDollar(row.enrollmentPremiumCents);
      const sourceApplicableSlcspPremiumCents = isSafeCents(row.applicableSlcspPremiumCents)
        ? roundCentsToWholeDollar(row.applicableSlcspPremiumCents)
        : null;
      const sourceAdvancePremiumTaxCreditCents = roundCentsToWholeDollar(row.advancePremiumTaxCreditCents);
      if (!Number.isSafeInteger(sourceEnrollmentPremiumCents)
        || (!isSituation3 && !Number.isSafeInteger(sourceApplicableSlcspPremiumCents))
        || (sourceApplicableSlcspPremiumCents !== null && !Number.isSafeInteger(sourceApplicableSlcspPremiumCents))
        || !Number.isSafeInteger(sourceAdvancePremiumTaxCreditCents)) {
        issues.push(`${label} Form 1095-A month ${month} exceeds the safe rounded whole-dollar range.`);
        return;
      }
      if (sourceAdvancePremiumTaxCreditCents > sourceEnrollmentPremiumCents) {
        issues.push(`${label} Form 1095-A month ${month} column C exceeds column A.`);
      }
      if (monthIsAllocated && sourceAdvancePremiumTaxCreditCents > 0) hasAdvancePremiumTaxCredit = true;
      let monthAllocationPercentage = percentage;
      let thisFamilySlcspPremiumCents: number | null = null;
      if (isSituation3 && monthIsAllocated) {
        const targetMonth = Array.isArray(facts.monthlyAmounts) ? facts.monthlyAmounts[monthIndex] : undefined;
        if (typeof targetMonth !== 'object'
          || targetMonth === null
          || targetMonth.month !== month
          || !isSafeCents(targetMonth.applicableSlcspPremiumCents)
          || targetMonth.applicableSlcspPremiumCents === 0
          || (otherFamilySlcspValue as number) === 0) {
          issues.push(`${label} Situation 3 month ${month} requires positive reviewed applicable SLCSP premiums for both tax families.`);
        } else {
          const targetFamilySlcspPremiumCents = targetMonth.applicableSlcspPremiumCents;
          const otherFamilySlcspPremiumCents = otherFamilySlcspValue as number;
          const totalCoverageFamilySlcspCents = BigInt(targetFamilySlcspPremiumCents)
            + BigInt(otherFamilySlcspPremiumCents);
          thisFamilySlcspPremiumCents = targetFamilySlcspPremiumCents;
          monthAllocationPercentage = Number(roundBigIntRatioHalfUp(
            BigInt(targetFamilySlcspPremiumCents) * 100n,
            totalCoverageFamilySlcspCents,
          ));
          if (situation3SlcspRatio === null) {
            situation3SlcspRatio = {
              numerator: BigInt(targetFamilySlcspPremiumCents),
              denominator: totalCoverageFamilySlcspCents,
            };
            situation3AllocationPercentage = monthAllocationPercentage;
          } else if (situation3SlcspRatio.numerator * totalCoverageFamilySlcspCents
            !== BigInt(targetFamilySlcspPremiumCents) * situation3SlcspRatio.denominator) {
            issues.push(`${label} Situation 3 percentage changes within the declared period; use separate nonoverlapping rows for the affected months.`);
          }
        }
      }
      const allocatedEnrollmentPremiumCents = !allocateEnrollmentPremium
        ? null
        : !monthIsAllocated
          ? 0
          : isSituation3
            && thisFamilySlcspPremiumCents !== null
            && isSafeCents(otherFamilySlcspValue)
            ? allocatePtcAmountBySlcspRatioToWholeDollars(
              sourceEnrollmentPremiumCents,
              thisFamilySlcspPremiumCents,
              otherFamilySlcspValue,
            )
            : monthAllocationPercentage === null
              ? null
              : allocatePtcAmountToWholeDollars(sourceEnrollmentPremiumCents, monthAllocationPercentage);
      const allocatedApplicableSlcspPremiumCents = percentage === null || !allocateApplicableSlcspPremium
        || sourceApplicableSlcspPremiumCents === null
        ? null
        : allocatePtcAmountToWholeDollars(sourceApplicableSlcspPremiumCents, percentage);
      const allocatedAdvancePremiumTaxCreditCents = !allocateAdvancePremiumTaxCredit
        ? null
        : monthAllocationPercentage === null
        ? null
        : allocatePtcAmountToWholeDollars(sourceAdvancePremiumTaxCreditCents, monthAllocationPercentage);
      if (
        (allocateEnrollmentPremium && allocatedEnrollmentPremiumCents === null)
        || (allocateApplicableSlcspPremium && allocatedApplicableSlcspPremiumCents === null)
        || (allocateAdvancePremiumTaxCredit && allocatedAdvancePremiumTaxCreditCents === null)
      ) {
        issues.push(`${label} Form 1095-A month ${month} allocated amount exceeds the safe whole-dollar range.`);
        return;
      }
      monthlyAmounts.push({
        month,
        sourceEnrollmentPremiumCents,
        sourceApplicableSlcspPremiumCents,
        sourceAdvancePremiumTaxCreditCents,
        otherTaxFamilyApplicableSlcspPremiumCents: isSituation3 && isSafeCents(otherFamilySlcspValue)
          ? otherFamilySlcspValue
          : null,
        allocatedEnrollmentPremiumCents,
        allocatedApplicableSlcspPremiumCents,
        allocatedAdvancePremiumTaxCreditCents,
      });
    });
    if (
      monthlyAmounts.length === 12
      && allocationSituation === 'two_tax_families_situation_4'
      && !hasAdvancePremiumTaxCredit
    ) {
      issues.push(`${label} Situation 4 requires advance premium tax credit paid for a shared-policy individual in at least one month.`);
    }
    if (
      monthlyAmounts.length === 12
      && allocationSituation === 'two_tax_families_situation_3'
      && monthlyAmounts.some((month) => month.month >= (firstMonth ?? 1)
        && month.month <= (lastMonth ?? 12)
        && month.sourceAdvancePremiumTaxCreditCents > 0)
    ) {
      issues.push(`${label} Situation 3 cannot allocate a policy month with APTC.`);
    }
    if (
      monthlyAmounts.length === 12
      && typeof record.allocationReference === 'string'
      && allocationSituation !== null
      && policyGroupReference !== null
      && validPeriod
      && firstMonth !== null
      && lastMonth !== null
      && (percentage !== null || allocationSituation === 'two_tax_families_situation_3')
    ) {
      validated.push({
        allocationReference: record.allocationReference,
        policyGroupReference,
        allocationSituation,
        firstMonth,
        lastMonth,
        allocationBasis: allocationBasis ?? 'agreed',
        allocationPercentage: percentage ?? situation3AllocationPercentage ?? 0,
        allocateEnrollmentPremium,
        allocateApplicableSlcspPremium,
        allocateAdvancePremiumTaxCredit,
        monthlyAmounts,
      });
    }
  });

  return validated;
}

function resolve2025MfsException2Eligibility(
  facts: FederalPtcMfsException2ReviewFacts | undefined,
  issues: string[],
): boolean | undefined {
  if (typeof facts !== 'object' || facts === null || Array.isArray(facts)) {
    issues.push('Married-filing-separately Form 8962 Exception 2 facts must be explicitly reviewed.');
    return undefined;
  }
  if (Object.keys(facts).some((key) => ![
    'reviewVerified',
    'livingApartWhenReturnFiled',
    'exceptionBasis',
    'form8962CertificationMade',
    'priorUseHistoryVerified',
    'priorUseHistory',
  ].includes(key))) {
    issues.push('Form 8962 Exception 2 review contains unsupported fields.');
  }
  if (facts.reviewVerified !== true) {
    issues.push('Form 8962 married-filing-separately Exception 2 facts are not verified.');
    return undefined;
  }

  if (typeof facts.livingApartWhenReturnFiled !== 'boolean') {
    issues.push('Form 8962 Exception 2 living-apart-at-filing fact must be explicitly resolved.');
  }
  if (!['domestic_abuse', 'spousal_abandonment', 'none'].includes(facts.exceptionBasis)) {
    issues.push('Form 8962 Exception 2 basis must be resolved as domestic abuse, spousal abandonment, or none.');
  }
  if (typeof facts.form8962CertificationMade !== 'boolean') {
    issues.push('Form 8962 Exception 2 certification-box fact must be explicitly resolved.');
  }
  if (issues.length > 0) return undefined;

  // Each condition is necessary. If one is false, the Exception 2 result is
  // false without needing the prior-year history to change that outcome.
  if (
    facts.livingApartWhenReturnFiled !== true
    || facts.exceptionBasis === 'none'
    || facts.form8962CertificationMade !== true
  ) return false;

  if (facts.priorUseHistoryVerified !== true) {
    issues.push('Form 8962 Exception 2 prior three-year use history is not verified.');
    return undefined;
  }
  const expectedPriorTaxYears = [2022, 2023, 2024] as const;
  if (!Array.isArray(facts.priorUseHistory) || facts.priorUseHistory.length !== expectedPriorTaxYears.length) {
    issues.push('Form 8962 Exception 2 requires verified prior-use results for tax years 2022, 2023, and 2024.');
    return undefined;
  }
  for (let index = 0; index < expectedPriorTaxYears.length; index += 1) {
    const priorUse = facts.priorUseHistory[index] as unknown;
    if (typeof priorUse !== 'object' || priorUse === null || Array.isArray(priorUse)) {
      issues.push(`Form 8962 Exception 2 prior-use fact for tax year ${expectedPriorTaxYears[index]} is malformed.`);
      continue;
    }
    const record = priorUse as Record<string, unknown>;
    if (record.taxYear !== expectedPriorTaxYears[index] || typeof record.claimedUsingException2 !== 'boolean') {
      issues.push(`Form 8962 Exception 2 prior-use history must explicitly resolve tax year ${expectedPriorTaxYears[index]}.`);
    }
    if (Object.keys(record).some((key) => key !== 'taxYear' && key !== 'claimedUsingException2')) {
      issues.push(`Form 8962 Exception 2 prior-use fact for tax year ${expectedPriorTaxYears[index]} has unsupported fields.`);
    }
  }
  if (issues.length > 0) return undefined;

  return !facts.priorUseHistory.every(({ claimedUsingException2 }) => claimedUsingException2);
}

function resolve2025MarriedPersonsLivingApartException1Eligibility(
  facts: FederalPtcMarriedPersonsLivingApartException1ReviewFacts | undefined,
  issues: string[],
): boolean | undefined {
  if (typeof facts !== 'object' || facts === null || Array.isArray(facts)) {
    issues.push('Form 8962 Exception 1 requires a reviewed Form 1040 married-persons-who-live-apart head-of-household result.');
    return undefined;
  }
  if (Object.keys(facts).some((key) => ![
    'reviewVerified',
    'qualifiesForHeadOfHouseholdUnderMarriedPersonsLivingApartRule',
  ].includes(key))) {
    issues.push('Form 8962 Exception 1 review contains unsupported fields.');
  }
  if (facts.reviewVerified !== true) {
    issues.push('Form 1040 married-persons-who-live-apart head-of-household result is not verified for Form 8962 Exception 1.');
    return undefined;
  }
  if (typeof facts.qualifiesForHeadOfHouseholdUnderMarriedPersonsLivingApartRule !== 'boolean') {
    issues.push('Form 8962 Exception 1 requires an explicit true or false married-persons-who-live-apart head-of-household result.');
    return undefined;
  }
  return facts.qualifiesForHeadOfHouseholdUnderMarriedPersonsLivingApartRule;
}

function calculatePremiumTaxCredit(
  filingStatus: FederalCreditFilingStatus,
  facts: FederalPremiumTaxCreditInput,
  line: DraftCreditLine,
  blockers: string[],
): FederalPremiumTaxCreditReconciliation | null {
  const issues: string[] = [];
  if (!isSafeSignedCents(facts.householdModifiedAgiCents)) {
    issues.push('Form 8962 line 3 household MAGI must be a safe signed integer-cent amount.');
  }
  if (facts.householdModifiedAgiWorksheetVerified !== true) {
    issues.push('Form 8962 line 3 household MAGI must be reconciled through both modified-AGI worksheets.');
  }
  if (!Number.isSafeInteger(facts.taxFamilySize) || facts.taxFamilySize < 1 || facts.taxFamilySize > 100) {
    issues.push('Form 8962 line 1 tax family size must be a verified whole number from 1 through 100.');
  }
  if (facts.taxFamilySizeVerified !== true) issues.push('Form 8962 tax family size is not verified against the return family.');
  if (!Object.prototype.hasOwnProperty.call(FEDERAL_POVERTY_LINE_2025, facts.povertyLineArea)) {
    issues.push('Form 8962 line 4 requires a supported contiguous-U.S., Alaska, or Hawaii poverty-line area.');
  }
  if (facts.povertyLineAreaVerified !== true) issues.push('Form 8962 line 4 poverty-line area is not reconciled for state-of-residence and joint-filer rules.');
  if (facts.applicableTaxpayerEligibilityVerified !== true) {
    issues.push('Form 8962 applicable-taxpayer eligibility must be verified, including household income, dependent, lawful-presence, coverage, and marital-status tests.');
  }
  if (typeof facts.applicableTaxpayerEligible !== 'boolean') {
    issues.push('Form 8962 applicable-taxpayer eligibility must have an explicit true or false result.');
  }
  if (facts.marketplaceStatementsReconciled !== true) {
    issues.push('Form 1095-A statements must be reconciled, including corrected/void forms, tax/coverage family, and applicable SLCSP amounts.');
  }
  if (facts.coverageEligibilityAndPremiumPaymentVerified !== true) {
    issues.push('Qualified-plan, monthly coverage, minimum-essential-coverage, employer/Medicaid eligibility, and premium-payment rules must be verified.');
  }
  if (facts.monthlyAmountsVerified !== true || !Array.isArray(facts.monthlyAmounts) || facts.monthlyAmounts.length !== 12) {
    issues.push('Form 8962 monthly method requires twelve verified Form 1095-A amount records in January-through-December order.');
  }
  const requiredBooleanFacts: readonly [string, unknown][] = [
    ['sharedPolicyAllocationPresent', facts.sharedPolicyAllocationPresent],
    ['alternativeCalculationForYearOfMarriageElected', facts.alternativeCalculationForYearOfMarriageElected],
    ['healthReimbursementArrangementPresent', facts.healthReimbursementArrangementPresent],
    ['selfEmployedHealthInsuranceDeductionClaimed', facts.selfEmployedHealthInsuranceDeductionClaimed],
    ['nonLawfullyPresentCoveredIndividual', facts.nonLawfullyPresentCoveredIndividual],
  ];
  for (const [name, value] of requiredBooleanFacts) {
    if (typeof value !== 'boolean') issues.push(`Form 8962 ${name} must be explicitly reviewed as true or false.`);
  }
  const mfsException2Eligible = filingStatus === 'married_separately'
    ? resolve2025MfsException2Eligibility(facts.mfsException2ReviewFacts, issues)
    : undefined;
  const situation2Declared = Array.isArray(facts.sharedPolicyAllocations)
    && facts.sharedPolicyAllocations.some((allocation) =>
      typeof allocation === 'object'
      && allocation !== null
      && allocation.allocationSituation === 'married_filing_separately_situation_2',
    );
  const livingApartException1Eligible = filingStatus === 'head_of_household' && situation2Declared
    ? resolve2025MarriedPersonsLivingApartException1Eligibility(
      facts.marriedPersonsLivingApartException1ReviewFacts,
      issues,
    )
    : undefined;
  const situation2ExceptionEligible = filingStatus === 'married_separately'
    ? mfsException2Eligible
    : filingStatus === 'head_of_household'
      ? livingApartException1Eligible
      : undefined;
  const sharedPolicyAllocations = validate2025PtcSharedPolicyAllocations(
    filingStatus,
    facts,
    situation2ExceptionEligible,
    issues,
  );
  if (facts.alternativeCalculationForYearOfMarriageElected === true) issues.push('Form 8962 Part V alternative calculation for the year of marriage is not implemented.');
  if (facts.healthReimbursementArrangementPresent === true) issues.push('QSEHRA/ICHRA premium and PTC adjustments require unsupported Publication 974 worksheets.');
  if (facts.selfEmployedHealthInsuranceDeductionClaimed === true) issues.push('Self-employed health-insurance deduction/PTC coordination under Publication 974 is not implemented.');
  if (facts.nonLawfullyPresentCoveredIndividual === true) issues.push('PTC and repayment treatment for a policy covering a non-lawfully-present individual is not implemented.');
  if (filingStatus === 'married_separately') {
    if (mfsException2Eligible === false && facts.applicableTaxpayerEligible === true) {
      issues.push('Form 8962 eligibility cannot be true for married filing separately when Exception 2 does not apply.');
    }
  }
  if (issues.length > 0) return unsupportedPremiumTaxCredit(line, blockers, issues);

  const roundedHouseholdMagiCents = roundCentsToWholeDollar(facts.householdModifiedAgiCents);
  if (!Number.isSafeInteger(roundedHouseholdMagiCents)) {
    return unsupportedPremiumTaxCredit(line, blockers, ['Rounded Form 8962 line 3 household MAGI exceeded the safe integer-cent range.']);
  }
  const line3Cents = Math.max(0, roundedHouseholdMagiCents);
  const line3Dollars = line3Cents / 100;
  const line4Dollars = calculateFederalPovertyLineDollars(facts.taxFamilySize, facts.povertyLineArea);
  const line4Cents = line4Dollars * 100;
  if (!Number.isSafeInteger(line4Cents) || line4Dollars <= 0) {
    return unsupportedPremiumTaxCredit(line, blockers, ['Form 8962 line 4 poverty-line amount exceeded the supported safe range.']);
  }
  const householdIncomeMoreThanFourTimesPovertyLine = BigInt(line3Dollars) > BigInt(line4Dollars) * 4n;
  const line5 = householdIncomeMoreThanFourTimesPovertyLine
    ? 401
    : Number((BigInt(line3Dollars) * 100n) / BigInt(line4Dollars));

  const roundedMonthlyRows: { month: number; enrollmentPremiumCents: number; applicableSlcspPremiumCents: number; advancePremiumTaxCreditCents: number }[] = [];
  let totalAdvancePremiumTaxCreditCents = 0;
  const mfsCannotClaimPtc = filingStatus === 'married_separately' && mfsException2Eligible === false;
  for (let monthIndex = 0; monthIndex < 12; monthIndex += 1) {
    const row = facts.monthlyAmounts[monthIndex];
    const month = monthIndex + 1;
    if (typeof row !== 'object' || row === null || row.month !== month) {
      return unsupportedPremiumTaxCredit(line, blockers, [`Form 1095-A month ${month} is missing, duplicated, or out of order.`]);
    }
    if (
      !isSafeCents(row.enrollmentPremiumCents)
      || !isSafeCents(row.applicableSlcspPremiumCents)
      || !isSafeCents(row.advancePremiumTaxCreditCents)
    ) {
      return unsupportedPremiumTaxCredit(line, blockers, [`Form 1095-A month ${month} requires safe non-negative integer-cent column A/B/C amounts.`]);
    }
    if (row.advancePremiumTaxCreditCents > row.enrollmentPremiumCents) {
      return unsupportedPremiumTaxCredit(line, blockers, [`Form 1095-A month ${month} column C advance payments exceed column A enrollment premiums.`]);
    }
    let enrollmentPremiumCents = roundCentsToWholeDollar(row.enrollmentPremiumCents);
    let applicableSlcspPremiumCents = roundCentsToWholeDollar(row.applicableSlcspPremiumCents);
    let advancePremiumTaxCreditCents = roundCentsToWholeDollar(row.advancePremiumTaxCreditCents);
    if (![enrollmentPremiumCents, applicableSlcspPremiumCents, advancePremiumTaxCreditCents].every(Number.isSafeInteger)) {
      return unsupportedPremiumTaxCredit(line, blockers, [`Rounded Form 1095-A month ${month} amount exceeded the safe integer-cent range.`]);
    }
    for (const allocation of sharedPolicyAllocations) {
      const allocated = allocation.monthlyAmounts[monthIndex];
      if (allocated!.allocatedEnrollmentPremiumCents !== null) {
        enrollmentPremiumCents += allocated!.allocatedEnrollmentPremiumCents;
      }
      if (allocated!.allocatedApplicableSlcspPremiumCents !== null) {
        applicableSlcspPremiumCents += allocated!.allocatedApplicableSlcspPremiumCents;
      }
      if (allocated!.allocatedAdvancePremiumTaxCreditCents !== null) {
        advancePremiumTaxCreditCents += allocated!.allocatedAdvancePremiumTaxCreditCents;
      }
      if (![enrollmentPremiumCents, applicableSlcspPremiumCents, advancePremiumTaxCreditCents].every(Number.isSafeInteger)) {
        return unsupportedPremiumTaxCredit(line, blockers, [`Combined Form 8962 month ${month} amounts exceed the safe integer-cent range after Part IV allocations.`]);
      }
    }
    if (!mfsCannotClaimPtc && advancePremiumTaxCreditCents > enrollmentPremiumCents) {
      return unsupportedPremiumTaxCredit(line, blockers, [`Form 1095-A month ${month} column C advance payments exceed column A enrollment premiums.`]);
    }
    if (!mfsCannotClaimPtc && enrollmentPremiumCents === 0 && (applicableSlcspPremiumCents > 0 || advancePremiumTaxCreditCents > 0)) {
      return unsupportedPremiumTaxCredit(line, blockers, [`Form 1095-A month ${month} has SLCSP or advance amounts without enrollment premiums; special coverage treatment is not implemented.`]);
    }
    totalAdvancePremiumTaxCreditCents += advancePremiumTaxCreditCents;
    if (!Number.isSafeInteger(totalAdvancePremiumTaxCreditCents)) {
      return unsupportedPremiumTaxCredit(line, blockers, ['Form 1095-A annual advance payments exceed the safe integer-cent range.']);
    }
    roundedMonthlyRows.push({ month, enrollmentPremiumCents, applicableSlcspPremiumCents, advancePremiumTaxCreditCents });
  }

  let applicableFigureTenThousandths: number | null = null;
  let annualContributionCents: number | null = null;
  let monthlyContributionCents: number | null = null;
  const eligibleToClaimPtc = facts.applicableTaxpayerEligible;
  if (line5 < 100 && eligibleToClaimPtc) {
    const path = facts.belowPovertyLineEligibilityPath;
    if (
      facts.belowPovertyLineEligibilityVerified !== true
      || (path !== 'marketplace_estimated_income_at_least_100_percent' && path !== 'lawfully_present_not_medicaid_eligible')
    ) {
      return unsupportedPremiumTaxCredit(line, blockers, ['Household income below 100% of the federal poverty line requires a verified 2025 Form 8962 eligibility exception.']);
    }
    if (path === 'marketplace_estimated_income_at_least_100_percent' && totalAdvancePremiumTaxCreditCents === 0) {
      return unsupportedPremiumTaxCredit(line, blockers, ['The below-poverty Marketplace-estimate exception requires advance PTC for at least one coverage month.']);
    }
  }
  if (eligibleToClaimPtc) {
    applicableFigureTenThousandths = calculate2025PtcApplicableFigureTenThousandths(line5);
    const annualContributionDollarsBig = roundBigIntRatioHalfUp(
      BigInt(line3Dollars) * BigInt(applicableFigureTenThousandths),
      BigInt(ptcApplicableFigure2025.percentageScale),
    );
    const monthlyContributionDollarsBig = roundBigIntRatioHalfUp(annualContributionDollarsBig, 12n);
    const maximumDollarBig = BigInt(Number.MAX_SAFE_INTEGER) / 100n;
    if (annualContributionDollarsBig > maximumDollarBig || monthlyContributionDollarsBig > maximumDollarBig) {
      return unsupportedPremiumTaxCredit(line, blockers, ['Form 8962 lines 8a/8b exceed the safe integer-cent range.']);
    }
    annualContributionCents = Number(annualContributionDollarsBig) * 100;
    monthlyContributionCents = Number(monthlyContributionDollarsBig) * 100;
  } else {
    line.status = 'ineligible';
  }

  const monthlyOutputs: FederalPremiumTaxCreditMonthOutput[] = [];
  let annualPremiumTaxCreditCents = 0;
  for (const row of roundedMonthlyRows) {
    const maximumMonthlyCreditCents = eligibleToClaimPtc && monthlyContributionCents !== null
      ? Math.max(0, row.applicableSlcspPremiumCents - monthlyContributionCents)
      : 0;
    const premiumTaxCreditCents = eligibleToClaimPtc
      ? Math.min(row.enrollmentPremiumCents, maximumMonthlyCreditCents)
      : 0;
    annualPremiumTaxCreditCents += premiumTaxCreditCents;
    if (!Number.isSafeInteger(annualPremiumTaxCreditCents)) {
      return unsupportedPremiumTaxCredit(line, blockers, ['Form 8962 annual premium tax credit exceeds the safe integer-cent range.']);
    }
    monthlyOutputs.push({
      month: row.month,
      enrollmentPremiumCents: mfsCannotClaimPtc ? null : row.enrollmentPremiumCents,
      applicableSlcspPremiumCents: mfsCannotClaimPtc ? null : row.applicableSlcspPremiumCents,
      monthlyContributionAmountCents: monthlyContributionCents,
      maximumMonthlyCreditCents,
      premiumTaxCreditCents,
      advancePremiumTaxCreditCents: row.advancePremiumTaxCreditCents,
    });
  }

  const netPremiumTaxCreditCents = Math.max(0, annualPremiumTaxCreditCents - totalAdvancePremiumTaxCreditCents);
  const hasExcessAdvancePremiumTaxCredit = totalAdvancePremiumTaxCreditCents > annualPremiumTaxCreditCents;
  const excessAdvancePremiumTaxCreditCents = hasExcessAdvancePremiumTaxCredit
    ? totalAdvancePremiumTaxCreditCents - annualPremiumTaxCreditCents
    : 0;
  const repaymentLimitCents = !hasExcessAdvancePremiumTaxCredit || line5 >= 400
    ? null
    : line5 < 200
      ? (filingStatus === 'single' ? 37_500 : 75_000)
      : line5 < 300
        ? (filingStatus === 'single' ? 97_500 : 195_000)
        : (filingStatus === 'single' ? 162_500 : 325_000);
  const excessAdvanceRepaymentCents = hasExcessAdvancePremiumTaxCredit
    ? repaymentLimitCents === null
      ? excessAdvancePremiumTaxCreditCents
      : Math.min(excessAdvancePremiumTaxCreditCents, repaymentLimitCents)
    : null;

  line.status = eligibleToClaimPtc ? 'calculated' : 'ineligible';
  line.qualifyingCount = mfsCannotClaimPtc
    ? roundedMonthlyRows.filter((month) => month.advancePremiumTaxCreditCents > 0).length
    : monthlyOutputs.filter((month) => typeof month.enrollmentPremiumCents === 'number' && month.enrollmentPremiumCents > 0).length;
  line.maximumCreditCents = annualPremiumTaxCreditCents;
  line.amountBeforeLimitationCents = netPremiumTaxCreditCents;
  line.refundableRequestedCents = netPremiumTaxCreditCents;
  const repaymentTrace = excessAdvanceRepaymentCents === null
    ? 'there is no excess APTC, so Form 8962 lines 27–29 are blank'
    : `line 29 excess advance repayment is ${excessAdvanceRepaymentCents} cents`;
  line.reason = eligibleToClaimPtc
    ? `Form 8962 computes line 24 premium tax credit ${annualPremiumTaxCreditCents} cents, reconciles line 25 advance payments ${totalAdvancePremiumTaxCreditCents} cents, and allows line 26 refundable credit ${netPremiumTaxCreditCents} cents; ${repaymentTrace}.`
    : `Form 8962 taxpayer is not eligible for the PTC; line 24 is zero and verified advance payments reconcile to ${repaymentTrace}.`;

  return deepFreeze({
    taxYear: 2025,
    form8962Line1TaxFamilySize: facts.taxFamilySize,
    form8962Line3HouseholdModifiedAgiCents: line3Cents,
    form8962Line4FederalPovertyLineCents: line4Cents,
    form8962Line5HouseholdIncomePercent: line5,
    form8962Line7ApplicableFigureTenThousandths: applicableFigureTenThousandths,
    form8962Line8aAnnualContributionAmountCents: annualContributionCents,
    form8962Line8bMonthlyContributionAmountCents: monthlyContributionCents,
    form8962PartIVCompleted: sharedPolicyAllocations.length > 0,
    sharedPolicyAllocations: sharedPolicyAllocations.map((allocation) => ({
      allocationReference: allocation.allocationReference,
      policyGroupReference: allocation.policyGroupReference,
      allocationSituation: allocation.allocationSituation,
      allocationBasis: allocation.allocationBasis,
      allocationPercentage: allocation.allocationPercentage,
      formColumnEAllocationPercentageDecimal: allocation.allocateEnrollmentPremium
        ? allocation.allocationPercentage / 100
        : null,
      formColumnFAllocationPercentageDecimal: allocation.allocateApplicableSlcspPremium
        ? allocation.allocationPercentage / 100
        : null,
      formColumnGAllocationPercentageDecimal: allocation.allocateAdvancePremiumTaxCredit
        ? allocation.allocationPercentage / 100
        : null,
      firstMonth: allocation.firstMonth,
      lastMonth: allocation.lastMonth,
      monthlyAmounts: allocation.monthlyAmounts,
    })),
    monthlyAmounts: monthlyOutputs,
    form8962Line24TotalPremiumTaxCreditCents: annualPremiumTaxCreditCents,
    form8962Line25TotalAdvancePremiumTaxCreditCents: totalAdvancePremiumTaxCreditCents,
    form8962Line26NetPremiumTaxCreditCents: annualPremiumTaxCreditCents > totalAdvancePremiumTaxCreditCents
      ? netPremiumTaxCreditCents
      : annualPremiumTaxCreditCents === totalAdvancePremiumTaxCreditCents
        ? 0
        : null,
    form8962Line27ExcessAdvancePremiumTaxCreditCents: hasExcessAdvancePremiumTaxCredit
      ? excessAdvancePremiumTaxCreditCents
      : null,
    form8962Line28RepaymentLimitCents: repaymentLimitCents,
    form8962Line29ExcessAdvanceRepaymentCents: excessAdvanceRepaymentCents,
  });
}

function hasUnresolvedCalculationLine(lines: Record<FederalCreditId, DraftCreditLine>): boolean {
  return Object.values(lines).some((line) => line.status === 'needs_review' || line.status === 'unsupported');
}

function creditPriority(creditId: FederalCreditId): number {
  const index = CREDIT_ORDER.indexOf(creditId);
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}

/**
 * Runs the Phase 6 federal credit worksheets against already reconciled
 * Form 1040 tax/payment inputs. This returns a research calculation and keeps
 * its filing release status blocked until independent TAOS approval exists.
 */
export function calculateFederalCreditAccuracy(
  input: FederalCreditAccuracyInput,
): FederalCreditAccuracyResult {
  const blockers: string[] = [];
  const commonMoney: readonly [string, unknown][] = [
    ['incomeTaxAvailableForPhase6CreditsCents', input.incomeTaxAvailableForPhase6CreditsCents],
    ['form1040AgiCents', input.form1040AgiCents],
    ['otherFederalTaxesCents', input.otherFederalTaxesCents],
    ['withholdingCents', input.withholdingCents],
    ['estimatedTaxPaymentsCents', input.estimatedTaxPaymentsCents],
  ];
  for (const [field, value] of commonMoney) {
    if (!isSafeCents(value)) blockers.push(`${field} must be a safe non-negative integer-cent amount.`);
  }
  if (input.form1040AgiLineVerified !== true) blockers.push('The Form 1040 AGI line must be verified before Phase 6 credit worksheets can use it.');
  if (input.creditLimitWorksheetFactsVerified !== true) blockers.push('The Form 1040 credit-limit worksheet inputs must be verified before Phase 6 can finalize the liability.');
  if (input.federalCreditClaimInventoryVerified !== true) blockers.push('The complete federal credit claim inventory, including unsupported credit families, must be verified before Phase 6 can finalize a return.');
  const supportedTaxYear = input.taxYear === 2025 || input.taxYear === 2026;
  const validFilingStatus = [
    'single',
    'married_jointly',
    'married_separately',
    'head_of_household',
    'qualifying_surviving_spouse',
  ].includes(input.filingStatus);
  if (!supportedTaxYear) blockers.push('Federal credit rules are not registered for this tax year.');
  if (!validFilingStatus) blockers.push('Federal credit filing status is invalid.');
  for (const [index, claim] of (input.unsupportedCreditClaims ?? []).entries()) {
    if (!claim.creditId.trim()) blockers.push(`Unsupported credit claim ${index + 1} requires a creditId.`);
    if (claim.amountCents !== undefined && !isSafeCents(claim.amountCents)) blockers.push(`Unsupported credit ${claim.creditId} reported amount must be safe non-negative integer cents.`);
    if (claim.factsVerified !== undefined && typeof claim.factsVerified !== 'boolean') blockers.push(`Unsupported credit ${claim.creditId} factsVerified must be a boolean when supplied.`);
    blockers.push(`Credit ${claim.creditId} is outside the implemented Phase 6 scope; no amount was applied and final refund/balance due is withheld.`);
  }

  const lines = makeClaimedLines(input.taxYear);
  let premiumTaxCreditReconciliation: FederalPremiumTaxCreditReconciliation | null = null;
  if (supportedTaxYear && validFilingStatus) {
    calculateDependentCredits(input, lines, blockers);
    calculateEitc(input, lines, blockers);
    calculateDependentCare(input, lines, blockers);
    calculateEducation(input, lines, blockers);
    calculateSavers(input, lines, blockers);
    if (input.premiumTaxCredit !== undefined) {
      if (input.taxYear !== 2025) {
        lines['premium-tax-credit'].status = 'unsupported';
        lines['premium-tax-credit'].reason = 'The 2026 Form 8962 instructions, applicable-figure table, and poverty guidelines are not implemented.';
        appendUnique(blockers, 'Premium Tax Credit calculation is implemented only for tax year 2025; 2026 Form 8962 rules are not verified.');
      } else {
        premiumTaxCreditReconciliation = calculatePremiumTaxCredit(
          input.filingStatus,
          input.premiumTaxCredit,
          lines['premium-tax-credit'],
          blockers,
        );
      }
    }
  } else {
    Object.values(lines).forEach((line) => {
      line.status = 'unsupported';
      line.reason = 'Phase 6 did not run because the tax year or filing status is not registered.';
    });
  }

  const initiallyComplete = blockers.length === 0 && !hasUnresolvedCalculationLine(lines);
  const availableTaxCents = isSafeCents(input.incomeTaxAvailableForPhase6CreditsCents)
    ? input.incomeTaxAvailableForPhase6CreditsCents
    : 0;
  let remainingIncomeTaxCents = availableTaxCents;
  let nonrefundableCreditsAppliedCents = 0;
  const appliedByCredit = new Map<FederalCreditId, number>();
  if (initiallyComplete) {
    const nonrefundableLines = Object.values(lines)
      .filter((line) => line.status === 'calculated' && line.nonrefundableRequestedCents > 0)
      .sort((left, right) => creditPriority(left.creditId) - creditPriority(right.creditId));
    for (const line of nonrefundableLines) {
      const requested = line.nonrefundableRequestedCents;
      const applied = Math.min(remainingIncomeTaxCents, requested);
      appliedByCredit.set(line.creditId, (appliedByCredit.get(line.creditId) ?? 0) + applied);
      remainingIncomeTaxCents -= applied;
      nonrefundableCreditsAppliedCents += applied;
    }
    finalizeAdditionalChildTaxCredit(input, lines, appliedByCredit, blockers);
  }

  let calculationComplete = blockers.length === 0 && !hasUnresolvedCalculationLine(lines);
  if (!calculationComplete) {
    appliedByCredit.clear();
    remainingIncomeTaxCents = availableTaxCents;
    nonrefundableCreditsAppliedCents = 0;
  }

  const computedRefundableCreditsCents = calculationComplete
    ? Object.values(lines).reduce((total, line) => total + line.refundableRequestedCents, 0)
    : 0;
  if (calculationComplete && !Number.isSafeInteger(computedRefundableCreditsCents)) {
    appendUnique(blockers, 'Refundable federal credits exceed the safe aggregate integer-cent range.');
    calculationComplete = false;
    appliedByCredit.clear();
    remainingIncomeTaxCents = availableTaxCents;
    nonrefundableCreditsAppliedCents = 0;
  }
  const totalRefundableCreditsCents = calculationComplete ? computedRefundableCreditsCents : 0;
  const premiumTaxCreditRepaymentCents = calculationComplete
    ? premiumTaxCreditReconciliation?.form8962Line29ExcessAdvanceRepaymentCents ?? 0
    : 0;
  const baseOtherFederalTaxesCents = isSafeCents(input.otherFederalTaxesCents) ? input.otherFederalTaxesCents : 0;
  const totalOtherFederalTaxesCents = baseOtherFederalTaxesCents + premiumTaxCreditRepaymentCents;
  const finalOutputsAvailable = calculationComplete
    && isSafeCents(input.incomeTaxAvailableForPhase6CreditsCents)
    && isSafeCents(input.otherFederalTaxesCents)
    && isSafeCents(input.withholdingCents)
    && isSafeCents(input.estimatedTaxPaymentsCents)
    && Number.isSafeInteger(totalOtherFederalTaxesCents)
    && Number.isSafeInteger(input.withholdingCents + input.estimatedTaxPaymentsCents + totalRefundableCreditsCents)
    && Number.isSafeInteger(remainingIncomeTaxCents + totalOtherFederalTaxesCents);
  if (calculationComplete && !finalOutputsAvailable) {
    appendUnique(blockers, 'The final tax and payment totals exceed the safe integer-cent range or require verified common amounts.');
    calculationComplete = false;
    appliedByCredit.clear();
    remainingIncomeTaxCents = availableTaxCents;
    nonrefundableCreditsAppliedCents = 0;
  }
  const incomeTaxAfterPhase6CreditsCents = finalOutputsAvailable ? remainingIncomeTaxCents : null;
  const returnTaxAfterCreditsCents = finalOutputsAvailable
    ? remainingIncomeTaxCents + totalOtherFederalTaxesCents
    : null;
  const totalPaymentsCents = finalOutputsAvailable
    ? input.withholdingCents + input.estimatedTaxPaymentsCents + totalRefundableCreditsCents
    : null;
  const balanceDueCents = finalOutputsAvailable
    ? Math.max(0, returnTaxAfterCreditsCents! - totalPaymentsCents!)
    : null;
  const refundCents = finalOutputsAvailable
    ? Math.max(0, totalPaymentsCents! - returnTaxAfterCreditsCents!)
    : null;

  const creditLedger: FederalCreditLedgerLine[] = Object.values(lines)
    .map((line) => {
      const applied = appliedByCredit.get(line.creditId) ?? 0;
      return deepFreeze({
        ...line,
        nonrefundableAppliedCents: applied,
        refundableAppliedCents: calculationComplete ? line.refundableRequestedCents : 0,
        taxLiabilityLimitationCents: line.nonrefundableRequestedCents - applied,
        unusedNonrefundableCents: line.nonrefundableRequestedCents - applied,
        ruleIds: [...line.ruleIds],
        authorityIds: [...line.authorityIds],
      });
    })
    .sort((left, right) => creditPriority(left.creditId) - creditPriority(right.creditId));

  const evaluatedRuleIds = [...new Set(creditLedger
    .filter((line) => line.status !== 'not_claimed')
    .flatMap((line) => line.ruleIds))];
  const authorityIds = [...new Set(creditLedger
    .filter((line) => line.status !== 'not_claimed')
    .flatMap((line) => line.authorityIds))];
  const releaseBlockers = [
    'Phase 6 credit rule packages remain under review; no independent tax, engineering, and release approvals have been recorded.',
    'Independent source-backed golden locks and complete Form 1040/worksheet reconciliation are still required before filing support can be asserted.',
    'This Phase 6 engine consumes verified upstream tax, AGI, earned-income, identity, and credit-limit worksheet values; the live profile-to-return adapter is not wired to this credit contract.',
  ];
  const canonicalTrace = {
    schemaVersion: '1.0' as const,
    engineId: 'federal-credit-accuracy' as const,
    engineVersion: 'phase6.4.0' as const,
    taxYear: input.taxYear,
    inputFingerprint: createDeterministicFingerprint(input),
    evaluatedRuleIds,
    authorityIds,
    ordering: CREDIT_ORDER,
  };
  const safeTrace = supportedTaxYear && validFilingStatus && containsOnlyFiniteNumbers(input);

  return deepFreeze({
    status: blockers.length > 0 ? 'unsupported' : 'needs_review',
    finalTaxLiabilityReleased: false,
    outputs: {
      incomeTaxAvailableForPhase6CreditsCents: isSafeCents(input.incomeTaxAvailableForPhase6CreditsCents) ? input.incomeTaxAvailableForPhase6CreditsCents : 0,
      nonrefundableCreditsAppliedCents,
      incomeTaxAfterPhase6CreditsCents,
      totalRefundableCreditsCents,
      otherFederalTaxesCents: finalOutputsAvailable ? totalOtherFederalTaxesCents : baseOtherFederalTaxesCents,
      returnTaxAfterCreditsCents,
      withholdingCents: isSafeCents(input.withholdingCents) ? input.withholdingCents : 0,
      estimatedTaxPaymentsCents: isSafeCents(input.estimatedTaxPaymentsCents) ? input.estimatedTaxPaymentsCents : 0,
      premiumTaxCreditRepaymentCents: finalOutputsAvailable ? premiumTaxCreditRepaymentCents : 0,
      totalPaymentsCents,
      balanceDueCents,
      refundCents,
    },
    premiumTaxCreditReconciliation,
    creditLedger,
    blockers,
    releaseBlockers,
    ...(safeTrace ? { trace: canonicalTrace } : {}),
  });
}

export const FEDERAL_CREDIT_GOLDEN_EVIDENCE_STATUS = 'partial_independent_locks' as const;
export const FEDERAL_CREDIT_ACCURACY_RELEASE_STATUS = 'blocked' as const;
