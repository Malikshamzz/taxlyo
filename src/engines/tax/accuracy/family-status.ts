import {
  getFederalTaxRules,
  SUPPORTED_FEDERAL_TAX_YEARS,
  type FilingStatus as FederalScheduleFilingStatus,
} from '@/data/tax';
import { createDeterministicFingerprint, deepFreeze } from './integrity';
import {
  createTaxRuleSetFingerprint,
  getFederalFamilyRuleIds,
  getTaxAccuracyRule,
} from './rule-registry';
import type {
  TaxCalculationTraceV1,
  TaxTraceRuleEvaluation,
  TaxTraceValue,
} from './types';

/** Filing statuses recognized by the taxpayer-facts layer. */
export type FamilyFilingStatus =
  | 'single'
  | 'married_jointly'
  | 'married_separately'
  | 'head_of_household'
  | 'qualifying_surviving_spouse';

export type FamilyResolutionStatus = 'resolved' | 'needs_review' | 'unsupported';

export type FamilyCitizenshipStatus =
  | 'us_citizen'
  | 'us_national'
  | 'resident_alien'
  | 'nonresident_alien';

/**
 * This is a legal fact, not a selected filing status.  A UI selection belongs
 * in `requestedFilingStatus` and is validated against these facts.
 */
export type MaritalStatusAtYearEnd =
  | 'unmarried'
  | 'married'
  | 'divorced'
  | 'legally_separated'
  | 'widowed'
  | 'unknown';

export type FamilyRelationship =
  | 'spouse'
  | 'son'
  | 'daughter'
  | 'stepson'
  | 'stepdaughter'
  | 'foster_child'
  | 'sibling'
  | 'parent'
  | 'grandparent'
  | 'grandchild'
  | 'niece'
  | 'nephew'
  | 'uncle'
  | 'aunt'
  | 'other_relative'
  | 'none_of_above';

export interface FamilyTaxpayerFacts {
  dateOfBirth: string | null;
  isBlind: boolean | null;
  citizenship: FamilyCitizenshipStatus | null;
  canBeClaimedAsDependent: boolean | null;
  /** Required only when a deduction or credit has an identification test. */
  hasValidTaxpayerIdentification: boolean | null;
  /**
   * Verified under the deduction's statutory standard (employment-valid and
   * issued before the return due date); this deliberately is not an ITIN/TIN
   * proxy.
   */
  hasValidSocialSecurityNumber: boolean | null;
}

export interface FamilySpouseFacts {
  dateOfBirth: string | null;
  isBlind: boolean | null;
  citizenship: FamilyCitizenshipStatus | null;
  hasValidTaxpayerIdentification: boolean | null;
  hasValidSocialSecurityNumber: boolean | null;
}

export interface FamilyDependentFacts {
  id: string;
  relationship: FamilyRelationship;
  dateOfBirth: string | null;
  citizenship: FamilyCitizenshipStatus | null;
  /** Exact nights, not a lossy “months in home” approximation. */
  residencyNightsWithTaxpayer: number | null;
  isFullTimeStudent: boolean | null;
  fullTimeStudentMonths: number | null;
  isPermanentlyAndTotallyDisabled: boolean | null;
  totalSupportCents: number | null;
  supportProvidedByTaxpayerCents: number | null;
  supportProvidedByMemberCents: number | null;
  grossIncomeCents: number | null;
  filedJointReturn: boolean | null;
  jointReturnOnlyForRefund: boolean | null;
  hasValidTaxpayerIdentification: boolean | null;
  relationshipValidUnderLocalLaw: boolean | null;
  isQualifyingChildOfAnotherTaxpayer: boolean | null;
  isDesignatedClaimantUnderMultipleSupportAgreement: boolean | null;
}

export interface FamilyMaritalFacts {
  maritalStatusAtYearEnd: MaritalStatusAtYearEnd;
  spouseDeathDate: string | null;
  remarriageDate: string | null;
  /** The actual election, not a filing-status default. */
  filesJointReturn: boolean | null;
  livedApartFromSpouseLastSixMonths: boolean | null;
  spouseWasNonresidentAlien: boolean | null;
  electedToTreatNonresidentSpouseAsResident: boolean | null;
  spouseItemizesDeductions: boolean | null;
  eligibleToFileJointInYearOfSpouseDeath: boolean | null;
}

export interface FamilyHomeFacts {
  taxpayerPaidHomeCostsCents: number | null;
  totalHomeCostsCents: number | null;
}

export interface FederalFamilyFacts {
  taxYear: number;
  jurisdiction?: { country: string; stateCode?: string };
  taxpayer: FamilyTaxpayerFacts;
  spouse: FamilySpouseFacts | null;
  marital: FamilyMaritalFacts;
  household: FamilyHomeFacts;
  dependents: readonly FamilyDependentFacts[];
  requestedFilingStatus?: FamilyFilingStatus;
}

export interface FamilyAgeDetermination {
  status: 'known' | 'needs_review';
  dateOfBirth: string | null;
  calendarAgeAtYearEnd?: number;
  age65Date?: string;
  isAge65OrOlderForTaxYear?: boolean;
  reason?: string;
}

export type DependentClassification =
  | 'qualifying_child'
  | 'qualifying_relative'
  | 'not_qualified'
  | 'needs_review';

export interface DependentDetermination {
  dependentId: string;
  classification: DependentClassification;
  reasons: readonly string[];
  isQualifyingPersonForHeadOfHousehold: boolean | null;
  isQualifyingChildForSurvivingSpouse: boolean | null;
}

export interface FederalFilingStatusPropagation {
  status: 'supported' | 'unsupported';
  engineFilingStatus?: FederalScheduleFilingStatus;
  /** Explicitly records the lawful QSS-to-joint schedule mapping when used. */
  filingStatusMapping?: string;
  standardDeductionCents?: number;
  additionalStandardDeductionCents?: number;
  ordinaryIncomeFirstBracketLimitCents?: number;
  capitalGainsZeroRateLimitCents?: number;
  additionalMedicareThresholdCents?: number;
  childTaxCreditPhaseoutStartCents?: number;
  eitcNoChildrenPhaseoutEndCents?: number;
  amtExemptionCents?: number;
  saversCreditTopTierMaxAgiCents?: number;
  blockers: readonly string[];
  trace?: TaxCalculationTraceV1;
}

/** The explicit MAGI input required by Schedule 1-A Part V. */
export interface FederalEnhancedSeniorDeductionInput {
  /**
   * MAGI in cents before the enhanced senior deduction.  This adapter uses the
   * IRS whole-dollar Schedule 1-A path, so cents require an explicit caller
   * rounding policy rather than a hidden approximation.
   */
  modifiedAdjustedGrossIncomeCents: number | null;
}

export interface FederalEnhancedSeniorDeduction {
  status: 'supported' | 'needs_review' | 'unsupported';
  availableForTaxYear: boolean;
  eligibleIndividualCount?: number;
  maximumDeductionCents?: number;
  modifiedAdjustedGrossIncomeCents?: number;
  phaseoutStartCents?: number;
  phaseoutReductionPerIndividualCents?: number;
  deductionCents?: number;
  reasons: readonly string[];
  trace?: TaxCalculationTraceV1;
}

export interface FederalFamilyStatusResolution {
  status: FamilyResolutionStatus;
  filingStatus?: FamilyFilingStatus;
  eligibleFilingStatuses: readonly FamilyFilingStatus[];
  taxpayerAge: FamilyAgeDetermination;
  spouseAge?: FamilyAgeDetermination;
  dependents: readonly DependentDetermination[];
  homeCostPercentage?: number;
  blockers: readonly string[];
  warnings: readonly string[];
  trace?: TaxCalculationTraceV1;
}

interface YearFamilyRules {
  qualifyingRelativeGrossIncomeLimitCents: number;
  qualifyingRelativeAuthorityId: string;
  /**
   * Section 63(f) amounts in cents. `unmarried` applies to single and head of
   * household filers; it does not apply to a qualifying surviving spouse.
   */
  additionalStandardDeductionCents: {
    married: number;
    unmarried: number;
  };
  enhancedSeniorDeduction?: {
    maximumPerEligibleIndividualCents: number;
    phaseoutStartCents: {
      marriedJointly: number;
      other: number;
    };
    phaseoutRateNumerator: number;
    phaseoutRateDenominator: number;
  };
}

/**
 * Year data is immutable and sourced from the corresponding revenue procedure.
 * It is deliberately a data registry—not a calendar-year switch hidden inside
 * the eligibility algorithm.
 */
export const FEDERAL_FAMILY_YEAR_RULES: Readonly<Record<2024 | 2025 | 2026, YearFamilyRules>> = deepFreeze({
  2024: {
    qualifyingRelativeGrossIncomeLimitCents: 505_000,
    qualifyingRelativeAuthorityId: 'irs.rev-proc.2024.inflation-adjustments',
    additionalStandardDeductionCents: {
      married: 155_000,
      unmarried: 195_000,
    },
  },
  2025: {
    qualifyingRelativeGrossIncomeLimitCents: 520_000,
    qualifyingRelativeAuthorityId: 'irs.rev-proc.2025.inflation-adjustments',
    additionalStandardDeductionCents: {
      married: 160_000,
      unmarried: 200_000,
    },
    enhancedSeniorDeduction: {
      maximumPerEligibleIndividualCents: 600_000,
      phaseoutStartCents: { marriedJointly: 15_000_000, other: 7_500_000 },
      phaseoutRateNumerator: 6,
      phaseoutRateDenominator: 100,
    },
  },
  2026: {
    qualifyingRelativeGrossIncomeLimitCents: 530_000,
    qualifyingRelativeAuthorityId: 'irs.rev-proc.2026.inflation-adjustments',
    additionalStandardDeductionCents: {
      married: 165_000,
      unmarried: 205_000,
    },
    enhancedSeniorDeduction: {
      maximumPerEligibleIndividualCents: 600_000,
      phaseoutStartCents: { marriedJointly: 15_000_000, other: 7_500_000 },
      phaseoutRateNumerator: 6,
      phaseoutRateDenominator: 100,
    },
  },
});

const QUALIFYING_CHILD_RELATIONSHIPS = new Set<FamilyRelationship>([
  'son',
  'daughter',
  'stepson',
  'stepdaughter',
  'foster_child',
  'sibling',
  'grandchild',
  'niece',
  'nephew',
]);

const RELATED_QUALIFYING_RELATIVE_RELATIONSHIPS = new Set<FamilyRelationship>([
  'son',
  'daughter',
  'stepson',
  'stepdaughter',
  'foster_child',
  'sibling',
  'parent',
  'grandparent',
  'grandchild',
  'niece',
  'nephew',
  'uncle',
  'aunt',
]);

const QUALIFYING_PERSON_RELATIONSHIPS = new Set<FamilyRelationship>([
  'son',
  'daughter',
  'stepson',
  'stepdaughter',
  'foster_child',
  'sibling',
  'parent',
  'grandparent',
  'grandchild',
  'niece',
  'nephew',
  'uncle',
  'aunt',
]);

const QUALIFYING_SURVIVING_SPOUSE_CHILD_RELATIONSHIPS = new Set<FamilyRelationship>([
  'son',
  'daughter',
  'stepson',
  'stepdaughter',
]);

const FEDERAL_FAMILY_JURISDICTION = { country: 'US' } as const;

function isSupportedTaxYear(taxYear: number): taxYear is 2024 | 2025 | 2026 {
  return SUPPORTED_FEDERAL_TAX_YEARS.some((year) => year === taxYear);
}

function dateToUtcMs(value: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [yearText, monthText, dayText] = value.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.getTime()
    : undefined;
}

function utcMsToDate(value: number): string {
  const date = new Date(value);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function addYearsThenSubtractOneDay(date: string, years: number): string | undefined {
  if (date.endsWith('-02-29')) {
    // The Code does not supply a universal Feb. 29 anniversary convention here.
    // A deterministic engine must surface that legal fact for review, not invent one.
    return undefined;
  }
  const start = dateToUtcMs(date);
  if (start === undefined) return undefined;
  const anniversary = new Date(start);
  anniversary.setUTCFullYear(anniversary.getUTCFullYear() + years);
  anniversary.setUTCDate(anniversary.getUTCDate() - 1);
  return utcMsToDate(anniversary.getTime());
}

function endOfTaxYear(taxYear: number): string {
  return `${taxYear}-12-31`;
}

function daysInTaxYear(taxYear: number): number {
  const firstDay = Date.UTC(taxYear, 0, 1);
  const firstDayOfNextYear = Date.UTC(taxYear + 1, 0, 1);
  return (firstDayOfNextYear - firstDay) / (24 * 60 * 60 * 1_000);
}

function isEligibleCitizenship(value: FamilyCitizenshipStatus | null): boolean | null {
  if (value === null) return null;
  return value === 'us_citizen' || value === 'us_national' || value === 'resident_alien';
}

function isValidCents(value: number | null): value is number {
  return value !== null && Number.isSafeInteger(value) && value >= 0;
}

function familyRulesFor(taxYear: number): YearFamilyRules | undefined {
  return isSupportedTaxYear(taxYear) ? FEDERAL_FAMILY_YEAR_RULES[taxYear] : undefined;
}

/**
 * IRC-related age logic: a person reaches age 65 on the day before their 65th
 * birthday.  It accepts an ISO local civil date and never relies on the host
 * machine's time zone or today's date.
 */
export function determineAgeForTaxYear(
  dateOfBirth: string | null,
  taxYear: number,
): FamilyAgeDetermination {
  if (dateOfBirth === null) {
    return {
      status: 'needs_review',
      dateOfBirth,
      reason: 'Date of birth is required to determine age-based tax eligibility.',
    };
  }

  const birthMs = dateToUtcMs(dateOfBirth);
  if (birthMs === undefined) {
    return {
      status: 'needs_review',
      dateOfBirth,
      reason: 'Date of birth must be a real ISO calendar date.',
    };
  }

  const age65Date = addYearsThenSubtractOneDay(dateOfBirth, 65);
  if (!age65Date) {
    return {
      status: 'needs_review',
      dateOfBirth,
      reason: 'A February 29 date of birth needs a jurisdiction-specific anniversary determination.',
    };
  }

  const [birthYear] = dateOfBirth.split('-').map(Number);
  const lastDay = `${taxYear}-12-31`;
  // At December 31, a valid date of birth that is not after the tax year has
  // always reached its calendar-year anniversary.  Do not infer this from an
  // income amount or from the machine clock.
  const calendarAgeAtYearEnd = taxYear - birthYear;

  if (birthMs > dateToUtcMs(lastDay)!) {
    return {
      status: 'needs_review',
      dateOfBirth,
      reason: 'Date of birth cannot be after the end of the tax year.',
    };
  }

  return {
    status: 'known',
    dateOfBirth,
    calendarAgeAtYearEnd,
    age65Date,
    isAge65OrOlderForTaxYear: age65Date <= lastDay,
  };
}

function requiredBoolean(
  value: boolean | null,
  label: string,
  missing: string[],
): boolean | undefined {
  if (value === null) {
    missing.push(`${label} is required.`);
    return undefined;
  }
  return value;
}

function evaluateQualifyingChild(
  dependent: FamilyDependentFacts,
  facts: FederalFamilyFacts,
  taxpayerAge: FamilyAgeDetermination,
  spouseAge: FamilyAgeDetermination | undefined,
): { classification: 'qualifying_child' | 'not_qualified' | 'needs_review'; reasons: string[] } {
  const failures: string[] = [];
  const missing: string[] = [];

  if (!QUALIFYING_CHILD_RELATIONSHIPS.has(dependent.relationship)) {
    failures.push('Relationship does not meet the qualifying-child relationship test.');
  }

  if (requiredBoolean(dependent.relationshipValidUnderLocalLaw, 'Relationship validity under local law', missing) === false) {
    failures.push('The relationship is not valid under applicable local law.');
  }

  const citizenship = isEligibleCitizenship(dependent.citizenship);
  if (citizenship === null) missing.push('Dependent citizenship or resident status is required.');
  if (citizenship === false) failures.push('Dependent does not meet the citizen or resident test.');

  const dependentAge = determineAgeForTaxYear(dependent.dateOfBirth, facts.taxYear);
  if (dependentAge.status !== 'known') {
    missing.push(dependentAge.reason ?? 'Dependent age cannot be determined.');
  } else if (taxpayerAge.status !== 'known') {
    missing.push('Taxpayer age is required for the qualifying-child younger-than-taxpayer test.');
  } else {
    const childAge = dependentAge.calendarAgeAtYearEnd!;
    const taxpayerCalendarAge = taxpayerAge.calendarAgeAtYearEnd!;
    const spouseCalendarAge = spouseAge?.status === 'known' ? spouseAge.calendarAgeAtYearEnd : undefined;
    const permanentlyDisabled = requiredBoolean(
      dependent.isPermanentlyAndTotallyDisabled,
      'Permanent and total disability status',
      missing,
    );
    const isUnderNineteen = childAge < 19;
    const student = requiredBoolean(dependent.isFullTimeStudent, 'Full-time student status', missing);
    const studentMonths = dependent.fullTimeStudentMonths;
    const isQualifiedStudent = student === true && studentMonths !== null && studentMonths >= 5 && childAge < 24;

    if (student === true && (studentMonths === null || !Number.isInteger(studentMonths) || studentMonths < 0 || studentMonths > 12)) {
      missing.push('Full-time student months must be an integer from 0 through 12.');
    }

    if (permanentlyDisabled !== true && !isUnderNineteen && !isQualifiedStudent) {
      failures.push('Dependent does not meet the qualifying-child age or student test.');
    }

    if (permanentlyDisabled !== true) {
      const youngerThanTaxpayer = childAge < taxpayerCalendarAge;
      const youngerThanSpouse = spouseCalendarAge !== undefined && childAge < spouseCalendarAge;
      if (!youngerThanTaxpayer && !youngerThanSpouse) {
        failures.push('Dependent is not younger than the taxpayer or joint-filing spouse.');
      }
    }
  }

  const residencyNights = dependent.residencyNightsWithTaxpayer;
  if (residencyNights === null || !Number.isInteger(residencyNights) || residencyNights < 0 || residencyNights > daysInTaxYear(facts.taxYear)) {
    missing.push('Exact dependent residency nights must be an integer within the tax year.');
  } else if (residencyNights <= daysInTaxYear(facts.taxYear) / 2) {
    failures.push('Dependent did not live with the taxpayer for more than half of the tax year.');
  }

  if (!isValidCents(dependent.totalSupportCents) || !isValidCents(dependent.supportProvidedByMemberCents)) {
    missing.push('Total support and support provided by the dependent are required.');
  } else if (dependent.totalSupportCents === 0) {
    missing.push('Total support must be greater than zero.');
  } else if (dependent.supportProvidedByMemberCents > dependent.totalSupportCents) {
    missing.push('Dependent-provided support cannot exceed total support.');
  } else if (dependent.supportProvidedByMemberCents > dependent.totalSupportCents / 2) {
    failures.push('Dependent provided more than half of their own support.');
  }

  const filedJointReturn = requiredBoolean(dependent.filedJointReturn, 'Dependent joint-return status', missing);
  if (filedJointReturn === true) {
    if (dependent.jointReturnOnlyForRefund === null) {
      missing.push('Whether the joint return was only to claim a refund is required.');
    } else if (!dependent.jointReturnOnlyForRefund) {
      failures.push('Dependent filed a joint return that was not solely for a refund claim.');
    }
  }

  if (requiredBoolean(dependent.hasValidTaxpayerIdentification, 'Dependent taxpayer-identification status', missing) === false) {
    failures.push('Dependent lacks the required taxpayer-identification status for a claim.');
  }

  const claimedByOther = requiredBoolean(
    dependent.isQualifyingChildOfAnotherTaxpayer,
    'Whether the dependent is a qualifying child of another taxpayer',
    missing,
  );
  if (claimedByOther === true) {
    missing.push('A qualifying-child tiebreaker analysis is required because another taxpayer may claim this dependent.');
  }

  if (failures.length > 0) return { classification: 'not_qualified', reasons: failures };
  if (missing.length > 0) return { classification: 'needs_review', reasons: missing };
  return { classification: 'qualifying_child', reasons: ['All modeled qualifying-child tests passed.'] };
}

function evaluateQualifyingRelative(
  dependent: FamilyDependentFacts,
  facts: FederalFamilyFacts,
  qualifyingChild: ReturnType<typeof evaluateQualifyingChild>,
): { classification: 'qualifying_relative' | 'not_qualified' | 'needs_review'; reasons: string[] } {
  const failures: string[] = [];
  const missing: string[] = [];
  const rules = familyRulesFor(facts.taxYear);

  if (!rules) return { classification: 'needs_review', reasons: ['No year-specific qualifying-relative rules are loaded.'] };
  if (qualifyingChild.classification === 'qualifying_child') {
    return { classification: 'not_qualified', reasons: ['A qualifying child cannot also be a qualifying relative.'] };
  }
  if (qualifyingChild.classification === 'needs_review') {
    return {
      classification: 'needs_review',
      reasons: ['Qualifying-child status must be resolved before qualifying-relative status can be determined.'],
    };
  }

  if (dependent.relationship === 'spouse') {
    failures.push('A spouse cannot be a qualifying relative.');
  } else if (!RELATED_QUALIFYING_RELATIVE_RELATIONSHIPS.has(dependent.relationship)) {
    const residencyNights = dependent.residencyNightsWithTaxpayer;
    if (residencyNights === null || !Number.isInteger(residencyNights)) {
      missing.push('All-year household residency is required for an unrelated qualifying-relative analysis.');
    } else if (residencyNights !== daysInTaxYear(facts.taxYear)) {
      failures.push('Dependent did not live with the taxpayer for the entire tax year.');
    }
    if (dependent.relationship === 'other_relative') {
      missing.push('The exact relationship is required to determine whether all-year residency may be waived.');
    }
  }

  if (requiredBoolean(dependent.relationshipValidUnderLocalLaw, 'Relationship validity under local law', missing) === false) {
    failures.push('The relationship is not valid under applicable local law.');
  }

  const citizenship = isEligibleCitizenship(dependent.citizenship);
  if (citizenship === null) missing.push('Dependent citizenship or resident status is required.');
  if (citizenship === false) failures.push('Dependent does not meet the citizen or resident test.');

  if (!isValidCents(dependent.grossIncomeCents)) {
    missing.push('Dependent gross income is required.');
  } else if (dependent.grossIncomeCents >= rules.qualifyingRelativeGrossIncomeLimitCents) {
    failures.push(`Dependent gross income is not below the ${facts.taxYear} qualifying-relative limit.`);
  }

  if (!isValidCents(dependent.totalSupportCents) || !isValidCents(dependent.supportProvidedByTaxpayerCents)) {
    missing.push('Total support and taxpayer-provided support are required.');
  } else if (dependent.totalSupportCents === 0) {
    missing.push('Total support must be greater than zero.');
  } else if (dependent.supportProvidedByTaxpayerCents > dependent.totalSupportCents) {
    missing.push('Taxpayer-provided support cannot exceed total support.');
  } else if (dependent.supportProvidedByTaxpayerCents <= dependent.totalSupportCents / 2) {
    failures.push('Taxpayer did not provide more than half of the dependent’s total support.');
  }

  const filedJointReturn = requiredBoolean(dependent.filedJointReturn, 'Dependent joint-return status', missing);
  if (filedJointReturn === true) {
    if (dependent.jointReturnOnlyForRefund === null) {
      missing.push('Whether the joint return was only to claim a refund is required.');
    } else if (!dependent.jointReturnOnlyForRefund) {
      failures.push('Dependent filed a joint return that was not solely for a refund claim.');
    }
  }

  if (requiredBoolean(dependent.hasValidTaxpayerIdentification, 'Dependent taxpayer-identification status', missing) === false) {
    failures.push('Dependent lacks the required taxpayer-identification status for a claim.');
  }

  if (dependent.isDesignatedClaimantUnderMultipleSupportAgreement === true) {
    missing.push('Multiple-support agreement treatment needs its dedicated claimant and consent facts.');
  } else if (dependent.isDesignatedClaimantUnderMultipleSupportAgreement === null) {
    missing.push('Multiple-support agreement status is required.');
  }

  if (failures.length > 0) return { classification: 'not_qualified', reasons: failures };
  if (missing.length > 0) return { classification: 'needs_review', reasons: missing };
  return { classification: 'qualifying_relative', reasons: ['All modeled qualifying-relative tests passed.'] };
}

function resolveDependent(
  dependent: FamilyDependentFacts,
  facts: FederalFamilyFacts,
  taxpayerAge: FamilyAgeDetermination,
  spouseAge: FamilyAgeDetermination | undefined,
): DependentDetermination {
  const qualifyingChild = evaluateQualifyingChild(dependent, facts, taxpayerAge, spouseAge);
  const qualifyingRelative = evaluateQualifyingRelative(dependent, facts, qualifyingChild);
  const classification = qualifyingChild.classification === 'qualifying_child'
    ? 'qualifying_child'
    : qualifyingRelative.classification === 'qualifying_relative'
      ? 'qualifying_relative'
      : qualifyingChild.classification === 'needs_review' || qualifyingRelative.classification === 'needs_review'
        ? 'needs_review'
        : 'not_qualified';

  const reasons = classification === 'qualifying_child'
    ? qualifyingChild.reasons
    : classification === 'qualifying_relative'
      ? qualifyingRelative.reasons
      : [...qualifyingChild.reasons, ...qualifyingRelative.reasons];
  const residencyNights = dependent.residencyNightsWithTaxpayer;
  const homeOfTaxpayerMoreThanHalf = residencyNights !== null && residencyNights > daysInTaxYear(facts.taxYear) / 2;
  const qualifyingPerson = classification === 'qualifying_child'
    ? homeOfTaxpayerMoreThanHalf
    : classification === 'qualifying_relative'
      ? dependent.relationship === 'parent' || (QUALIFYING_PERSON_RELATIONSHIPS.has(dependent.relationship) && homeOfTaxpayerMoreThanHalf)
      : classification === 'needs_review'
        ? null
        : false;
  const survivingSpouseChild = classification === 'qualifying_child'
    ? QUALIFYING_SURVIVING_SPOUSE_CHILD_RELATIONSHIPS.has(dependent.relationship) && residencyNights === daysInTaxYear(facts.taxYear)
    : classification === 'needs_review'
      ? null
      : false;

  return {
    dependentId: dependent.id,
    classification,
    reasons,
    isQualifyingPersonForHeadOfHousehold: qualifyingPerson,
    isQualifyingChildForSurvivingSpouse: survivingSpouseChild,
  };
}

function homeCostResult(home: FamilyHomeFacts): {
  status: 'eligible' | 'ineligible' | 'needs_review';
  percentage?: number;
  reason?: string;
} {
  if (!isValidCents(home.taxpayerPaidHomeCostsCents) || !isValidCents(home.totalHomeCostsCents)) {
    return { status: 'needs_review', reason: 'Taxpayer and total home costs are required.' };
  }
  if (home.totalHomeCostsCents === 0) {
    return { status: 'needs_review', reason: 'Total home costs must be greater than zero.' };
  }
  if (home.taxpayerPaidHomeCostsCents > home.totalHomeCostsCents) {
    return { status: 'needs_review', reason: 'Taxpayer-paid home costs cannot exceed total home costs.' };
  }
  const percentage = home.taxpayerPaidHomeCostsCents / home.totalHomeCostsCents;
  return percentage > 0.5
    ? { status: 'eligible', percentage }
    : { status: 'ineligible', percentage, reason: 'Taxpayer did not pay more than half of home costs.' };
}

function maritalStatusEvaluation(facts: FederalFamilyFacts): {
  status: 'unmarried' | 'married' | 'needs_review';
  blockers: string[];
} {
  const { maritalStatusAtYearEnd, spouseDeathDate } = facts.marital;
  const blockers: string[] = [];
  if (maritalStatusAtYearEnd === 'unknown') {
    return { status: 'needs_review', blockers: ['Legal marital status at the end of the tax year is required.'] };
  }
  if (maritalStatusAtYearEnd === 'widowed') {
    if (spouseDeathDate === null || dateToUtcMs(spouseDeathDate) === undefined) {
      blockers.push('Spouse date of death is required for a widowed taxpayer.');
    } else if (spouseDeathDate >= `${facts.taxYear}-01-01`) {
      blockers.push('A spouse who died during the tax year is treated as married for that tax year.');
    }
    return blockers.length > 0 ? { status: 'needs_review', blockers } : { status: 'unmarried', blockers };
  }
  if (maritalStatusAtYearEnd === 'unmarried' || maritalStatusAtYearEnd === 'divorced' || maritalStatusAtYearEnd === 'legally_separated') {
    return { status: 'unmarried', blockers };
  }
  return { status: 'married', blockers };
}

function consideredUnmarriedForHeadOfHousehold(
  facts: FederalFamilyFacts,
  dependentResults: readonly DependentDetermination[],
): { status: 'yes' | 'no' | 'needs_review'; blocker?: string } {
  const marital = maritalStatusEvaluation(facts);
  if (marital.status === 'needs_review') return { status: 'needs_review', blocker: marital.blockers[0] };
  if (marital.status === 'unmarried') return { status: 'yes' };

  const nonresidentSpouse = facts.marital.spouseWasNonresidentAlien;
  const choseResidentTreatment = facts.marital.electedToTreatNonresidentSpouseAsResident;
  if (nonresidentSpouse === true) {
    if (choseResidentTreatment === null) {
      return { status: 'needs_review', blocker: 'Resident-treatment election for a nonresident spouse is required.' };
    }
    if (!choseResidentTreatment) return { status: 'yes' };
  }

  if (facts.marital.filesJointReturn === null) {
    return { status: 'needs_review', blocker: 'Joint-return election is required for a married head-of-household analysis.' };
  }
  if (facts.marital.filesJointReturn) return { status: 'no' };
  if (facts.marital.livedApartFromSpouseLastSixMonths === null) {
    return { status: 'needs_review', blocker: 'Last-six-months living-apart fact is required for a married head-of-household analysis.' };
  }
  if (!facts.marital.livedApartFromSpouseLastSixMonths) return { status: 'no' };
  if (!dependentResults.some((dependent) => dependent.classification === 'qualifying_child' && dependent.isQualifyingPersonForHeadOfHousehold === true)) {
    return { status: 'no' };
  }
  return { status: 'yes' };
}

function canFileHeadOfHousehold(
  facts: FederalFamilyFacts,
  dependentResults: readonly DependentDetermination[],
): { status: 'eligible' | 'ineligible' | 'needs_review'; blocker?: string } {
  if (facts.taxpayer.canBeClaimedAsDependent === null) {
    return { status: 'needs_review', blocker: 'Whether the taxpayer can be claimed as a dependent is required.' };
  }
  if (facts.taxpayer.canBeClaimedAsDependent) {
    return { status: 'needs_review', blocker: 'Dependent-taxpayer exceptions require a dedicated head-of-household analysis.' };
  }
  const unmarried = consideredUnmarriedForHeadOfHousehold(facts, dependentResults);
  if (unmarried.status === 'needs_review') return { status: 'needs_review', blocker: unmarried.blocker };
  if (unmarried.status === 'no') return { status: 'ineligible', blocker: 'Taxpayer is married and not considered unmarried for head of household.' };
  if (!dependentResults.some((dependent) => dependent.isQualifyingPersonForHeadOfHousehold === true)) {
    if (dependentResults.some((dependent) => dependent.isQualifyingPersonForHeadOfHousehold === null)) {
      return { status: 'needs_review', blocker: 'Qualifying-person status is incomplete.' };
    }
    return { status: 'ineligible', blocker: 'No qualifying person supports head-of-household status.' };
  }
  const home = homeCostResult(facts.household);
  if (home.status === 'needs_review') return { status: 'needs_review', blocker: home.reason };
  if (home.status === 'ineligible') return { status: 'ineligible', blocker: home.reason };
  return { status: 'eligible' };
}

function canFileQualifyingSurvivingSpouse(
  facts: FederalFamilyFacts,
  dependentResults: readonly DependentDetermination[],
): { status: 'eligible' | 'ineligible' | 'needs_review'; blocker?: string } {
  if (facts.marital.maritalStatusAtYearEnd !== 'widowed') return { status: 'ineligible' };
  const deathDate = facts.marital.spouseDeathDate;
  if (deathDate === null || dateToUtcMs(deathDate) === undefined) {
    return { status: 'needs_review', blocker: 'Spouse date of death is required for qualifying-surviving-spouse status.' };
  }
  const deathYear = Number(deathDate.slice(0, 4));
  if (facts.taxYear - deathYear < 1 || facts.taxYear - deathYear > 2) {
    return { status: 'ineligible', blocker: 'Spouse death is outside the two tax years preceding this return.' };
  }
  if (facts.marital.remarriageDate !== null) {
    if (dateToUtcMs(facts.marital.remarriageDate) === undefined) {
      return { status: 'needs_review', blocker: 'Remarriage date must be a real ISO calendar date.' };
    }
    if (facts.marital.remarriageDate <= endOfTaxYear(facts.taxYear)) {
      return { status: 'ineligible', blocker: 'Taxpayer remarried before the end of the tax year.' };
    }
  }
  if (facts.marital.eligibleToFileJointInYearOfSpouseDeath === null) {
    return { status: 'needs_review', blocker: 'Eligibility to file jointly in the year of spouse death is required.' };
  }
  if (!facts.marital.eligibleToFileJointInYearOfSpouseDeath) {
    return { status: 'ineligible', blocker: 'Taxpayer was not entitled to file jointly in the year of spouse death.' };
  }
  if (facts.taxpayer.canBeClaimedAsDependent === null) {
    return { status: 'needs_review', blocker: 'Whether taxpayer can be claimed as a dependent is required.' };
  }
  if (facts.taxpayer.canBeClaimedAsDependent) {
    return { status: 'ineligible', blocker: 'A taxpayer who can be claimed as a dependent is not eligible in this modeled surviving-spouse path.' };
  }
  if (!dependentResults.some((dependent) => dependent.isQualifyingChildForSurvivingSpouse === true)) {
    if (dependentResults.some((dependent) => dependent.isQualifyingChildForSurvivingSpouse === null)) {
      return { status: 'needs_review', blocker: 'Qualifying child status is incomplete for surviving-spouse eligibility.' };
    }
    return { status: 'ineligible', blocker: 'No qualifying child or stepchild lived in the home for the entire tax year.' };
  }
  const home = homeCostResult(facts.household);
  if (home.status === 'needs_review') return { status: 'needs_review', blocker: home.reason };
  if (home.status === 'ineligible') return { status: 'ineligible', blocker: home.reason };
  return { status: 'eligible' };
}

function createFamilyTrace(
  facts: FederalFamilyFacts,
  values: readonly TaxTraceValue[],
  warnings: readonly string[],
): TaxCalculationTraceV1 | undefined {
  const ruleIds = getFederalFamilyRuleIds(facts.taxYear);
  const rules = ruleIds.map((id) => getTaxAccuracyRule(id));
  if (rules.some((rule) => !rule)) return undefined;
  const evaluations: readonly TaxTraceRuleEvaluation[] = rules.map((rule) => ({
    ruleId: rule!.id,
    ruleVersion: rule!.version,
    formulaId: rule!.implementation.formulaId,
    outcome: 'applied',
    authorityIds: rule!.authorityIds,
  }));
  const resolvedRules = rules as NonNullable<(typeof rules)[number]>[];
  return {
    schemaVersion: '1.0',
    engineId: 'federal-family-status-v1',
    engineVersion: '1.0.0',
    taxYear: facts.taxYear,
    jurisdiction: facts.jurisdiction?.country === 'US'
      ? { country: 'US', stateCode: facts.jurisdiction.stateCode }
      : FEDERAL_FAMILY_JURISDICTION,
    inputFingerprint: createDeterministicFingerprint(facts),
    ruleSetFingerprint: createTaxRuleSetFingerprint(resolvedRules),
    precisionPolicy: 'integer cents for support and household amounts; exact ISO civil dates for age and residency facts',
    evaluatedRules: evaluations,
    intermediateValues: values,
    authorityIds: [...new Set(evaluations.flatMap((evaluation) => evaluation.authorityIds))],
    warnings,
  };
}

function selectFilingStatus(
  preferred: FamilyFilingStatus,
  eligible: readonly FamilyFilingStatus[],
  requested: FamilyFilingStatus | undefined,
): { filingStatus?: FamilyFilingStatus; blocker?: string } {
  if (requested === undefined) return { filingStatus: preferred };
  if (!eligible.includes(requested)) {
    return { blocker: `Requested filing status ${requested} is not supported by the established taxpayer facts.` };
  }
  return { filingStatus: requested };
}

/**
 * Resolves taxpayer and household facts before any downstream calculation.
 * It has no default “single” branch for unknown marriage, household, or age
 * data: insufficient facts remain visible to the caller as `needs_review`.
 */
export function resolveFederalFamilyStatus(facts: FederalFamilyFacts): FederalFamilyStatusResolution {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const taxpayerAge = determineAgeForTaxYear(facts.taxpayer.dateOfBirth, facts.taxYear);
  const spouseAge = facts.spouse ? determineAgeForTaxYear(facts.spouse.dateOfBirth, facts.taxYear) : undefined;

  if (facts.jurisdiction && (facts.jurisdiction.country !== 'US' || facts.jurisdiction.stateCode)) {
    blockers.push('The federal family-status resolver only supports U.S. federal facts.');
  }
  if (!isSupportedTaxYear(facts.taxYear)) {
    blockers.push(`Tax year ${facts.taxYear} has no registered family-status rule set.`);
  }
  const taxpayerCitizenship = isEligibleCitizenship(facts.taxpayer.citizenship);
  if (taxpayerCitizenship === null) blockers.push('Taxpayer citizenship or resident status is required.');
  if (taxpayerCitizenship === false) blockers.push('Nonresident-alien federal filing status requires a dedicated supported path.');
  if (blockers.length > 0) {
    const trace = isSupportedTaxYear(facts.taxYear)
      ? createFamilyTrace(facts, [
          { key: 'resolutionStatus', label: 'Family-status resolution', displayValue: 'unsupported' },
        ], blockers)
      : undefined;
    return {
      status: 'unsupported',
      eligibleFilingStatuses: [],
      taxpayerAge,
      spouseAge,
      dependents: [],
      blockers,
      warnings,
      trace,
    };
  }

  const dependentResults = facts.dependents.map((dependent) => resolveDependent(dependent, facts, taxpayerAge, spouseAge));
  const marital = maritalStatusEvaluation(facts);
  if (marital.status === 'needs_review') blockers.push(...marital.blockers);
  if (taxpayerAge.status !== 'known') blockers.push(taxpayerAge.reason ?? 'Taxpayer age cannot be determined.');
  if (facts.spouse && spouseAge?.status !== 'known') blockers.push(spouseAge?.reason ?? 'Spouse age cannot be determined.');

  const home = homeCostResult(facts.household);
  const homeCostPercentage = home.percentage;
  const hoh = canFileHeadOfHousehold(facts, dependentResults);
  const survivingSpouse = canFileQualifyingSurvivingSpouse(facts, dependentResults);
  if (hoh.status === 'needs_review' && hoh.blocker) blockers.push(hoh.blocker);
  if (survivingSpouse.status === 'needs_review' && survivingSpouse.blocker) blockers.push(survivingSpouse.blocker);
  if (dependentResults.some((dependent) => dependent.classification === 'needs_review')) {
    blockers.push('At least one dependent’s eligibility facts are incomplete.');
  }

  let eligibleFilingStatuses: FamilyFilingStatus[] = [];
  let preferred: FamilyFilingStatus | undefined;

  if (marital.status === 'unmarried') {
    if (survivingSpouse.status === 'eligible') {
      eligibleFilingStatuses = ['qualifying_surviving_spouse', 'head_of_household', 'single'];
      preferred = 'qualifying_surviving_spouse';
    } else if (hoh.status === 'eligible') {
      eligibleFilingStatuses = ['head_of_household', 'single'];
      preferred = 'head_of_household';
    } else {
      eligibleFilingStatuses = ['single'];
      preferred = 'single';
    }
  } else if (marital.status === 'married') {
    if (facts.marital.filesJointReturn === null) {
      blockers.push('Joint-return election is required for a married taxpayer.');
    } else if (facts.marital.filesJointReturn) {
      if (facts.marital.spouseWasNonresidentAlien === true && facts.marital.electedToTreatNonresidentSpouseAsResident !== true) {
        blockers.push('A joint return with a nonresident spouse requires a documented resident-treatment election.');
      } else {
        eligibleFilingStatuses = ['married_jointly'];
        preferred = 'married_jointly';
      }
    } else if (hoh.status === 'eligible') {
      eligibleFilingStatuses = ['head_of_household', 'married_separately'];
      preferred = 'head_of_household';
    } else {
      eligibleFilingStatuses = ['married_separately'];
      preferred = 'married_separately';
    }
  }

  const selection = preferred ? selectFilingStatus(preferred, eligibleFilingStatuses, facts.requestedFilingStatus) : {};
  if (selection.blocker) blockers.push(selection.blocker);
  if (blockers.length > 0) {
    const trace = createFamilyTrace(facts, [
      { key: 'taxpayerAge65', label: 'Taxpayer is age 65 or older', displayValue: taxpayerAge.isAge65OrOlderForTaxYear },
      { key: 'homeCostPercentage', label: 'Taxpayer share of home costs', displayValue: homeCostPercentage },
      { key: 'resolutionStatus', label: 'Family-status resolution', displayValue: 'needs_review' },
    ], blockers);
    return {
      status: 'needs_review',
      eligibleFilingStatuses,
      taxpayerAge,
      spouseAge,
      dependents: dependentResults,
      homeCostPercentage,
      blockers: [...new Set(blockers)],
      warnings,
      trace,
    };
  }

  const filingStatus = selection.filingStatus!;
  const trace = createFamilyTrace(facts, [
    { key: 'taxpayerAge65', label: 'Taxpayer is age 65 or older', displayValue: taxpayerAge.isAge65OrOlderForTaxYear },
    { key: 'spouseAge65', label: 'Spouse is age 65 or older', displayValue: spouseAge?.isAge65OrOlderForTaxYear },
    { key: 'qualifyingDependentCount', label: 'Qualifying dependent count', displayValue: dependentResults.filter((dependent) => dependent.classification === 'qualifying_child' || dependent.classification === 'qualifying_relative').length },
    { key: 'homeCostPercentage', label: 'Taxpayer share of home costs', displayValue: homeCostPercentage },
    { key: 'filingStatus', label: 'Resolved filing status', displayValue: filingStatus },
  ], warnings);

  return {
    status: 'resolved',
    filingStatus,
    eligibleFilingStatuses,
    taxpayerAge,
    spouseAge,
    dependents: dependentResults,
    homeCostPercentage,
    blockers: [],
    warnings,
    trace,
  };
}

function toFederalScheduleStatus(status: FamilyFilingStatus): FederalScheduleFilingStatus {
  return status === 'qualifying_surviving_spouse' ? 'married_jointly' : status;
}

function knownAgeOrBlock(age: FamilyAgeDetermination | undefined, label: string, blockers: string[]): boolean | undefined {
  if (!age || age.status !== 'known' || age.isAge65OrOlderForTaxYear === undefined) {
    blockers.push(`${label} age cannot be propagated because date-of-birth facts are incomplete.`);
    return undefined;
  }
  return age.isAge65OrOlderForTaxYear;
}

/**
 * Selects status-sensitive values from the existing federal rule data after a
 * status has been established.  A qualifying surviving spouse mapping is
 * explicit because §1 schedules and §63 standard deduction treat it as joint.
 */
export function propagateFederalFamilyStatus(
  facts: FederalFamilyFacts,
  resolution = resolveFederalFamilyStatus(facts),
): FederalFilingStatusPropagation {
  const blockers: string[] = [];
  if (resolution.status !== 'resolved' || !resolution.filingStatus) {
    return { status: 'unsupported', blockers: ['Filing status must be resolved before downstream rules are selected.'] };
  }
  if (!isSupportedTaxYear(facts.taxYear)) {
    return { status: 'unsupported', blockers: [`Tax year ${facts.taxYear} has no registered federal rule set.`] };
  }
  if (facts.taxpayer.canBeClaimedAsDependent === true) {
    return {
      status: 'unsupported',
      blockers: ['Dependent standard-deduction rules require their own fully traced adapter.'],
    };
  }
  if (facts.taxpayer.canBeClaimedAsDependent === null) {
    return { status: 'unsupported', blockers: ['Whether taxpayer can be claimed as a dependent is required.'] };
  }
  if (facts.taxpayer.isBlind === null) blockers.push('Taxpayer blindness fact is required.');

  const taxpayerAge65 = knownAgeOrBlock(resolution.taxpayerAge, 'Taxpayer', blockers);
  const scheduleStatus = toFederalScheduleStatus(resolution.filingStatus);
  let spouseAge65: boolean | undefined;
  let spouseBlind: boolean | undefined;
  if (scheduleStatus === 'married_jointly' && resolution.filingStatus === 'married_jointly') {
    spouseAge65 = knownAgeOrBlock(resolution.spouseAge, 'Spouse', blockers);
    if (!facts.spouse) {
      blockers.push('Spouse facts are required for a joint-return age/blind deduction.');
    } else if (facts.spouse.isBlind === null) {
      blockers.push('Spouse blindness fact is required for a joint-return age/blind deduction.');
    } else {
      spouseBlind = facts.spouse.isBlind;
    }
  }
  if (scheduleStatus === 'married_separately') {
    if (facts.marital.spouseItemizesDeductions === null) {
      blockers.push('Whether the spouse itemizes is required for married-filing-separately standard deduction treatment.');
    } else if (facts.marital.spouseItemizesDeductions) {
      blockers.push('The married-filing-separately itemized-deduction path is not covered by this standard-deduction propagation adapter.');
    }
  }
  if (resolution.filingStatus === 'qualifying_surviving_spouse' && (facts.taxpayer.isBlind || taxpayerAge65)) {
    blockers.push('Age/blind treatment involving a deceased spouse requires a dedicated qualifying-surviving-spouse deduction path.');
  }
  if (blockers.length > 0) return { status: 'unsupported', blockers };

  const rules = getFederalTaxRules(facts.taxYear);
  const filingStatusMapping = resolution.filingStatus === 'qualifying_surviving_spouse'
    ? 'qualifying_surviving_spouse maps explicitly to married_jointly for federal rate schedules and the basic standard deduction.'
    : undefined;
  const familyRules = familyRulesFor(facts.taxYear);
  if (!familyRules) {
    return { status: 'unsupported', blockers: [`Tax year ${facts.taxYear} has no registered family-status rule set.`] };
  }
  const additionalBoxCount = Number(taxpayerAge65 ?? false)
    + Number(facts.taxpayer.isBlind ?? false)
    + Number(spouseAge65 ?? false)
    + Number(spouseBlind ?? false);
  const additionalAmountCents = (scheduleStatus === 'single' || scheduleStatus === 'head_of_household')
    ? familyRules.additionalStandardDeductionCents.unmarried
    : familyRules.additionalStandardDeductionCents.married;
  const additionalStandardDeductionCents = additionalBoxCount * additionalAmountCents;
  const standardDeductionCents = (rules.standardDeductions[scheduleStatus] * 100) + additionalStandardDeductionCents;
  const noChildrenEitc = rules.earnedIncomeCredit.bandsByChildren[0];
  const trace = createFamilyTrace(facts, [
    { key: 'resolvedFilingStatus', label: 'Resolved filing status', displayValue: resolution.filingStatus },
    { key: 'downstreamFilingStatus', label: 'Federal rule schedule status', displayValue: scheduleStatus },
    { key: 'additionalStandardDeductionBoxes', label: 'Age/blind standard-deduction boxes', displayValue: additionalBoxCount },
    { key: 'additionalStandardDeduction', label: 'Additional standard deduction', amountCents: additionalStandardDeductionCents },
    { key: 'standardDeduction', label: 'Standard deduction', amountCents: standardDeductionCents },
  ], filingStatusMapping ? [filingStatusMapping] : []);

  return {
    status: 'supported',
    engineFilingStatus: scheduleStatus,
    filingStatusMapping,
    standardDeductionCents,
    additionalStandardDeductionCents,
    ordinaryIncomeFirstBracketLimitCents: (rules.ordinaryIncomeBrackets[scheduleStatus][0]?.limit ?? 0) * 100,
    capitalGainsZeroRateLimitCents: rules.capitalGains[scheduleStatus].zeroRateLimit * 100,
    additionalMedicareThresholdCents: rules.payrollTax.additionalMedicareThresholds[scheduleStatus] * 100,
    childTaxCreditPhaseoutStartCents: rules.childTaxCredit.phaseoutStart[scheduleStatus] * 100,
    eitcNoChildrenPhaseoutEndCents: noChildrenEitc.phaseoutEnd[scheduleStatus === 'married_jointly' ? 'married_jointly' : 'other'] * 100,
    amtExemptionCents: rules.amt.exemption[scheduleStatus] * 100,
    saversCreditTopTierMaxAgiCents: (rules.saversCredit.tiers[0]?.maxAgi[scheduleStatus] ?? 0) * 100,
    blockers: [],
    trace,
  };
}

function seniorDeductionTrace(
  facts: FederalFamilyFacts,
  values: readonly TaxTraceValue[],
  reasons: readonly string[],
): TaxCalculationTraceV1 | undefined {
  return createFamilyTrace(facts, values, reasons);
}

/**
 * Calculates the enhanced senior deduction introduced for tax years 2025-2028.
 *
 * This is intentionally separate from the standard-deduction propagation:
 * Schedule 1-A Part V uses MAGI, applies to itemizers too, and requires a
 * valid SSN rather than merely a taxpayer-identification number.  Missing
 * evidence returns `needs_review`; it never becomes a zero-dollar guess.
 */
export function calculateFederalEnhancedSeniorDeduction(
  facts: FederalFamilyFacts,
  input: FederalEnhancedSeniorDeductionInput,
  resolution = resolveFederalFamilyStatus(facts),
): FederalEnhancedSeniorDeduction {
  const yearRules = familyRulesFor(facts.taxYear);
  if (!yearRules) {
    return {
      status: 'unsupported',
      availableForTaxYear: false,
      reasons: [`Tax year ${facts.taxYear} has no registered federal family rule set.`],
    };
  }

  const seniorRules = yearRules.enhancedSeniorDeduction;
  if (!seniorRules) {
    return {
      status: 'supported',
      availableForTaxYear: false,
      eligibleIndividualCount: 0,
      maximumDeductionCents: 0,
      deductionCents: 0,
      reasons: ['The enhanced senior deduction is not available for this tax year.'],
      trace: seniorDeductionTrace(facts, [
        { key: 'enhancedSeniorDeductionAvailable', label: 'Enhanced senior deduction available', displayValue: false },
        { key: 'enhancedSeniorDeduction', label: 'Enhanced senior deduction', amountCents: 0 },
      ], []),
    };
  }

  if (resolution.status !== 'resolved' || !resolution.filingStatus) {
    return {
      status: 'unsupported',
      availableForTaxYear: true,
      reasons: ['Filing status must be resolved before the enhanced senior deduction is calculated.'],
    };
  }

  if (resolution.filingStatus === 'married_separately') {
    return {
      status: 'supported',
      availableForTaxYear: true,
      eligibleIndividualCount: 0,
      maximumDeductionCents: 0,
      deductionCents: 0,
      reasons: ['A married taxpayer must file jointly to claim the enhanced senior deduction.'],
      trace: seniorDeductionTrace(facts, [
        { key: 'enhancedSeniorDeductionAvailable', label: 'Enhanced senior deduction available', displayValue: true },
        { key: 'enhancedSeniorDeductionEligibleIndividuals', label: 'Eligible senior individuals', displayValue: 0 },
        { key: 'enhancedSeniorDeduction', label: 'Enhanced senior deduction', amountCents: 0 },
      ], []),
    };
  }

  const missing: string[] = [];
  let eligibleIndividualCount = 0;

  if (resolution.taxpayerAge.status !== 'known' || resolution.taxpayerAge.isAge65OrOlderForTaxYear === undefined) {
    missing.push('Taxpayer date of birth is required for the enhanced senior deduction.');
  } else if (resolution.taxpayerAge.isAge65OrOlderForTaxYear) {
    if (facts.taxpayer.hasValidSocialSecurityNumber === null) {
      missing.push('Verified taxpayer Social Security number status is required for the enhanced senior deduction.');
    } else if (facts.taxpayer.hasValidSocialSecurityNumber) {
      eligibleIndividualCount += 1;
    }
  }

  if (resolution.filingStatus === 'married_jointly') {
    if (!facts.spouse || !resolution.spouseAge) {
      missing.push('Spouse facts are required to determine all qualifying individuals on a joint return.');
    } else if (resolution.spouseAge.status !== 'known' || resolution.spouseAge.isAge65OrOlderForTaxYear === undefined) {
      missing.push('Spouse date of birth is required for the enhanced senior deduction.');
    } else if (resolution.spouseAge.isAge65OrOlderForTaxYear) {
      if (facts.spouse.hasValidSocialSecurityNumber === null) {
        missing.push('Verified spouse Social Security number status is required for the enhanced senior deduction.');
      } else if (facts.spouse.hasValidSocialSecurityNumber) {
        eligibleIndividualCount += 1;
      }
    }
  }

  if (missing.length > 0) {
    return {
      status: 'needs_review',
      availableForTaxYear: true,
      reasons: missing,
      trace: seniorDeductionTrace(facts, [
        { key: 'enhancedSeniorDeductionAvailable', label: 'Enhanced senior deduction available', displayValue: true },
      ], missing),
    };
  }

  if (eligibleIndividualCount === 0) {
    return {
      status: 'supported',
      availableForTaxYear: true,
      eligibleIndividualCount,
      maximumDeductionCents: 0,
      deductionCents: 0,
      reasons: ['No taxpayer with both the age and valid-SSN requirements is eligible for the enhanced senior deduction.'],
      trace: seniorDeductionTrace(facts, [
        { key: 'enhancedSeniorDeductionAvailable', label: 'Enhanced senior deduction available', displayValue: true },
        { key: 'enhancedSeniorDeductionEligibleIndividuals', label: 'Eligible senior individuals', displayValue: 0 },
        { key: 'enhancedSeniorDeduction', label: 'Enhanced senior deduction', amountCents: 0 },
      ], []),
    };
  }

  const modifiedAdjustedGrossIncomeCents = input.modifiedAdjustedGrossIncomeCents;
  if (!isValidCents(modifiedAdjustedGrossIncomeCents)) {
    return {
      status: 'needs_review',
      availableForTaxYear: true,
      eligibleIndividualCount,
      reasons: ['Modified adjusted gross income is required to apply the enhanced senior deduction phaseout.'],
      trace: seniorDeductionTrace(facts, [
        { key: 'enhancedSeniorDeductionEligibleIndividuals', label: 'Eligible senior individuals', displayValue: eligibleIndividualCount },
      ], ['Modified adjusted gross income is required to apply the enhanced senior deduction phaseout.']),
    };
  }
  if (modifiedAdjustedGrossIncomeCents % 100 !== 0) {
    return {
      status: 'needs_review',
      availableForTaxYear: true,
      eligibleIndividualCount,
      modifiedAdjustedGrossIncomeCents,
      reasons: ['The Schedule 1-A whole-dollar MAGI path requires an explicit cents-rounding policy before calculation.'],
      trace: seniorDeductionTrace(facts, [
        { key: 'modifiedAdjustedGrossIncome', label: 'Modified adjusted gross income', amountCents: modifiedAdjustedGrossIncomeCents },
      ], ['The Schedule 1-A whole-dollar MAGI path requires an explicit cents-rounding policy before calculation.']),
    };
  }

  const phaseoutStartCents = resolution.filingStatus === 'married_jointly'
    ? seniorRules.phaseoutStartCents.marriedJointly
    : seniorRules.phaseoutStartCents.other;
  const phaseoutExcessCents = Math.max(0, modifiedAdjustedGrossIncomeCents - phaseoutStartCents);
  const numerator = phaseoutExcessCents * seniorRules.phaseoutRateNumerator;
  if (numerator % seniorRules.phaseoutRateDenominator !== 0) {
    return {
      status: 'needs_review',
      availableForTaxYear: true,
      eligibleIndividualCount,
      modifiedAdjustedGrossIncomeCents,
      phaseoutStartCents,
      reasons: ['The phaseout produces sub-cent precision and requires an explicit statutory rounding rule.'],
    };
  }
  const phaseoutReductionPerIndividualCents = numerator / seniorRules.phaseoutRateDenominator;
  const deductionPerIndividualCents = Math.max(
    0,
    seniorRules.maximumPerEligibleIndividualCents - phaseoutReductionPerIndividualCents,
  );
  const deductionCents = deductionPerIndividualCents * eligibleIndividualCount;
  const maximumDeductionCents = seniorRules.maximumPerEligibleIndividualCents * eligibleIndividualCount;

  return {
    status: 'supported',
    availableForTaxYear: true,
    eligibleIndividualCount,
    maximumDeductionCents,
    modifiedAdjustedGrossIncomeCents,
    phaseoutStartCents,
    phaseoutReductionPerIndividualCents,
    deductionCents,
    reasons: [],
    trace: seniorDeductionTrace(facts, [
      { key: 'enhancedSeniorDeductionAvailable', label: 'Enhanced senior deduction available', displayValue: true },
      { key: 'enhancedSeniorDeductionEligibleIndividuals', label: 'Eligible senior individuals', displayValue: eligibleIndividualCount },
      { key: 'modifiedAdjustedGrossIncome', label: 'Modified adjusted gross income', amountCents: modifiedAdjustedGrossIncomeCents },
      { key: 'enhancedSeniorDeductionPhaseoutStart', label: 'Enhanced senior deduction MAGI phaseout start', amountCents: phaseoutStartCents },
      { key: 'enhancedSeniorDeductionPhaseoutReductionPerIndividual', label: 'Enhanced senior deduction phaseout reduction per individual', amountCents: phaseoutReductionPerIndividualCents },
      { key: 'enhancedSeniorDeduction', label: 'Enhanced senior deduction', amountCents: deductionCents },
    ], []),
  };
}
