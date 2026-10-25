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
import {
  QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE,
  resolveQualifyingChildTiebreaker,
  type QualifyingChildTiebreakerClaimant,
  type QualifyingChildTiebreakerResult,
} from './qualifying-child-tiebreaker';
import {
  resolveQualifyingChildSection152e,
  type QualifyingChildSection152eFacts,
  type QualifyingChildSection152eResult,
} from './qualifying-child-section152e';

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

export type QualifyingChildResidencyException =
  | 'none'
  | 'adoption_or_foster_placement'
  | 'required_birth_hospital_stay'
  | 'temporary_absence'
  | 'kidnapping'
  | 'divorced_or_separated_parents';

export type QualifyingChildPlacementType = 'lawful_adoption' | 'eligible_foster';

export type QualifyingChildTemporaryAbsenceReason =
  | 'illness'
  | 'education'
  | 'business'
  | 'vacation'
  | 'military_service'
  | 'juvenile_facility';

export interface QualifyingChildTemporaryAbsencePeriod {
  /** Inclusive local calendar date for the first uncounted residency night. */
  firstNight: string;
  /** Inclusive local calendar date for the last uncounted residency night. */
  lastNight: string;
  /** Identifies which member of the taxpayer/dependent household was away from home. */
  absentPerson: 'taxpayer' | 'dependent' | 'both';
  reason: QualifyingChildTemporaryAbsenceReason;
  /** Whether a return to the home is reasonably expected; required for QC residence and HOH/QSS absence treatment. */
  returnExpected: boolean | null;
  /** HOH/QSS temporary-absence condition, distinct from the qualifying-child residency test. */
  homeMaintained: boolean | null;
}

export interface QualifyingChildKidnappingFacts {
  kidnappingDate: string | null;
  returnDate: string | null;
  /** Date the child was determined dead; separate from any reported date of death. */
  deathDeterminationDate?: string | null;
  lawEnforcementPresumesNonFamilyKidnapping: boolean | null;
  /** Exact taxpayer-home/company nights before the kidnapping date in its tax year. */
  nightsWithTaxpayerBeforeKidnapping: number | null;
  /** Exact taxpayer-home/company nights after the return date in its tax year. */
  nightsWithTaxpayerAfterReturn: number | null;
}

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
  /** Current-return Form 1040 line 11 AGI in whole dollars; never inferred from profile gross income. */
  adjustedGrossIncomeDollars?: number | null;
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
  /** Required in a death year to determine the shorter qualifying-child residency window. */
  dateOfDeath?: string | null;
  /** Required when born during the tax year; null must not be assumed to mean the child survived year end. */
  wasAliveAtTaxYearEnd?: boolean | null;
  /** Unresolved when null; used only when the ordinary residency threshold is not met. */
  qualifyingChildResidencyException?: QualifyingChildResidencyException | null;
  qualifyingChildPlacementType?: QualifyingChildPlacementType | null;
  qualifyingChildPlacementDate?: string | null;
  /** Exact taxpayer-home nights after a qualifying adoption or foster placement. */
  residencyNightsWithTaxpayerSincePlacement?: number | null;
  /** Facts needed to apply the required post-birth hospital-stay rule. */
  qualifyingChildRequiredHospitalStay?: boolean | null;
  qualifyingChildHospitalFirstNight?: string | null;
  qualifyingChildFirstNightHomeAfterHospital?: string | null;
  /** Hospital nights already included because the child slept in the taxpayer's company. */
  qualifyingChildHospitalNightsWithTaxpayer?: number | null;
  qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization?: boolean | null;
  /** Uncounted nights covered by a qualifying temporary absence; profile adapters leave review unset. */
  qualifyingChildTemporaryAbsencePeriods?: readonly QualifyingChildTemporaryAbsencePeriod[] | null;
  qualifyingChildTemporaryAbsenceEvidenceReviewed?: boolean | null;
  /** Bounded taxpayer-reported kidnapping facts; evidence review stays internal. */
  qualifyingChildKidnappingFacts?: QualifyingChildKidnappingFacts | null;
  qualifyingChildKidnappingEvidenceReviewed?: boolean | null;
  /** Internal review that this child otherwise qualifies as an HOH qualifying person. */
  qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed?: boolean | null;
  /** Internal review of the QSS child test, including its listed dependent-test exceptions. */
  qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed?: boolean | null;
  /** Internal-only finding that the child met every QR test in the pre-kidnapping part-year. */
  qualifyingRelativeKidnappingPrePeriodReviewed?: boolean | null;
  /** Internal-only finding that the child met every QR test in the post-return part-year. */
  qualifyingRelativeKidnappingReturnPeriodReviewed?: boolean | null;
  /** Exact nights for the §152(c)(4) comparison; only needed when both nonjoint parents claim. */
  qualifyingChildTiebreakerNightsWithTaxpayer?: number | null;
  qualifyingChildOtherClaimantsInventoryComplete?: boolean | null;
  /** Competing return units, including their separately resolved qualifying-child status. */
  qualifyingChildOtherClaimants?: readonly QualifyingChildTiebreakerClaimant[] | null;
  /** Biological/adoptive parent counts for the current taxpayer and joint-return spouse. */
  isTaxpayerBiologicalOrAdoptiveParent?: boolean | null;
  isSpouseBiologicalOrAdoptiveParent?: boolean | null;
  /** Separately reviewed § 152(e) facts; profile claims alone never populate this. */
  qualifyingChildSection152eFacts?: QualifyingChildSection152eFacts | null;
  citizenship: FamilyCitizenshipStatus | null;
  /** Exact nights with the taxpayer at home or in the taxpayer's company, excluding listed temporary-absence nights. */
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
  /** Age used by IRS year-end age tests, including the January 1 birthday convention. */
  taxAgeAtYearEnd?: number;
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
  qualifyingChildTiebreaker?: QualifyingChildTiebreakerResult | null;
  qualifyingChildSection152e?: QualifyingChildSection152eResult | null;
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
  netInvestmentIncomeTaxThresholdCents?: number;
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

/**
 * Last calendar tax year for which the kidnapped-child treatment may apply.
 * IRC § 152(f)(6)(D) and Treas. Reg. § 1.152-4(e)(3) end it after the earlier
 * of the year the child would attain 18 and the year death is determined.
 * Returns null for invalid or contradictory date facts.
 */
export function getKidnappedChildTreatmentLastTaxYear(
  dateOfBirth: string | null,
  deathDeterminationDate: string | null | undefined,
): number | null {
  if (dateOfBirth === null || dateToUtcMs(dateOfBirth) === undefined) return null;
  const age18Year = Number(dateOfBirth.slice(0, 4)) + 18;
  if (deathDeterminationDate == null) return age18Year;
  const birthMs = dateToUtcMs(dateOfBirth);
  const determinationMs = dateToUtcMs(deathDeterminationDate);
  if (birthMs === undefined || determinationMs === undefined || determinationMs < birthMs) return null;
  return Math.min(age18Year, Number(deathDeterminationDate.slice(0, 4)));
}

const KIDNAPPING_RETURN_DEATH_DETERMINATION_REVIEW_REASON =
  'A return date and death-determination date are both reported for one kidnapping record; dedicated chronology review is required.';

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

function qualifyingChildResidencyPeriodDays(
  dependent: FamilyDependentFacts,
  taxYear: number,
): number | undefined {
  const yearStartMs = dateToUtcMs(`${taxYear}-01-01`);
  const yearEndMs = dateToUtcMs(endOfTaxYear(taxYear));
  const birthDate = dependent.dateOfBirth;
  if (yearStartMs === undefined || yearEndMs === undefined || birthDate === null) return undefined;

  const birthMs = dateToUtcMs(birthDate);
  if (birthMs === undefined || birthMs > yearEndMs) return undefined;
  const deathDate = dependent.dateOfDeath ?? null;
  let periodEndMs = yearEndMs;
  if (deathDate !== null) {
    const deathMs = dateToUtcMs(deathDate);
    if (
      deathMs === undefined
      || deathMs < yearStartMs
      || deathMs > yearEndMs
      || deathMs < birthMs
      || dependent.wasAliveAtTaxYearEnd === true
    ) return undefined;
    periodEndMs = deathMs;
  } else if (dependent.wasAliveAtTaxYearEnd === false) {
    return undefined;
  }

  const periodStartMs = Math.max(yearStartMs, birthMs);
  if (periodStartMs > periodEndMs) return undefined;
  if (deathDate === null && periodStartMs === yearStartMs && dependent.wasAliveAtTaxYearEnd === true) {
    return daysInTaxYear(taxYear);
  }
  if (deathDate === null && dependent.wasAliveAtTaxYearEnd !== true) return undefined;

  // Publication 501 applies the same "time alive" residency window to children
  // born or who died during the year. The age test remains a separate statutory
  // year-end test; this interval is used only for residency and QSS home-period
  // checks. Date-only facts use inclusive civil days so the result is timezone
  // independent and an invalid or contradictory death fact stays unresolved.
  return Math.floor((periodEndMs - periodStartMs) / (24 * 60 * 60 * 1_000)) + 1;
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
 * Returns both calendar age and IRS year-end tax age. A January 1 birthday is
 * treated as the next age at the prior December 31 for year-end age tests.
 * Age 65 is reached the day before the 65th birthday. The function accepts an
 * ISO local civil date and never relies on the host machine's time zone or
 * today's date.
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
  const taxAgeAtYearEnd = calendarAgeAtYearEnd + (dateOfBirth.endsWith('-01-01') ? 1 : 0);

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
    taxAgeAtYearEnd,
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

function hasRequiredBirthHospitalStayBeforePlacement(
  dependent: FamilyDependentFacts,
  taxYear: number,
  placementDateMs: number,
): boolean {
  const birthDate = dependent.dateOfBirth;
  const birthMs = birthDate === null ? undefined : dateToUtcMs(birthDate);
  const hospitalFirstNight = dependent.qualifyingChildHospitalFirstNight ?? null;
  const hospitalFirstNightMs = hospitalFirstNight === null ? undefined : dateToUtcMs(hospitalFirstNight);
  const firstHomeNight = dependent.qualifyingChildFirstNightHomeAfterHospital ?? null;
  const firstHomeNightMs = firstHomeNight === null ? undefined : dateToUtcMs(firstHomeNight);
  const yearEndMs = dateToUtcMs(endOfTaxYear(taxYear));
  const nextYearStartMs = dateToUtcMs(`${taxYear + 1}-01-01`);
  if (dependent.qualifyingChildRequiredHospitalStay !== true
    || dependent.qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization !== true
    || birthDate === null || birthMs === undefined || !birthDate.startsWith(`${taxYear}-`)
    || hospitalFirstNightMs === undefined || firstHomeNightMs === undefined
    || yearEndMs === undefined || nextYearStartMs === undefined) {
    return false;
  }

  const latestAllowedHospitalStartMs = birthMs + (24 * 60 * 60 * 1_000);
  const hospitalNightsWithTaxpayer = dependent.qualifyingChildHospitalNightsWithTaxpayer;
  const hospitalStayNights = Math.floor((firstHomeNightMs - hospitalFirstNightMs) / (24 * 60 * 60 * 1_000));
  return hospitalFirstNightMs >= birthMs
    && hospitalFirstNightMs <= latestAllowedHospitalStartMs
    && hospitalFirstNightMs <= yearEndMs
    && firstHomeNightMs > hospitalFirstNightMs
    && firstHomeNightMs <= nextYearStartMs
    // The hospitalization and placement periods must be disjoint. This lets
    // the placement rule stand on its own without extending it by hospital days.
    && firstHomeNightMs <= placementDateMs
    && hospitalNightsWithTaxpayer != null
    && Number.isInteger(hospitalNightsWithTaxpayer)
    && hospitalNightsWithTaxpayer >= 0
    && hospitalNightsWithTaxpayer <= hospitalStayNights;
}

function evaluateQualifyingChildResidency(
  dependent: FamilyDependentFacts,
  facts: FederalFamilyFacts,
): {
  status: 'met' | 'not_met' | 'needs_review';
  reason: string;
  wholeHomePeriodStatus: 'met' | 'not_met' | 'needs_review';
  headOfHouseholdPeriodStatus: 'met' | 'not_met' | 'needs_review';
} {
  const nights = dependent.residencyNightsWithTaxpayer;
  const nightsAreValid = nights !== null
    && Number.isInteger(nights)
    && nights >= 0
    && nights <= daysInTaxYear(facts.taxYear);
  const ordinaryPeriodDays = qualifyingChildResidencyPeriodDays(dependent, facts.taxYear);
  const exception = dependent.qualifyingChildResidencyException ?? null;
  const placementFactsPresent = dependent.qualifyingChildPlacementType != null
    || dependent.qualifyingChildPlacementDate != null
    || dependent.residencyNightsWithTaxpayerSincePlacement != null;
  const hospitalFactsPresent = dependent.qualifyingChildRequiredHospitalStay != null
    || dependent.qualifyingChildHospitalFirstNight != null
    || dependent.qualifyingChildFirstNightHomeAfterHospital != null
    || dependent.qualifyingChildHospitalNightsWithTaxpayer != null
    || dependent.qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization != null;
  const temporaryAbsencePeriods = dependent.qualifyingChildTemporaryAbsencePeriods ?? null;
  const temporaryAbsenceFactsPresent = temporaryAbsencePeriods !== null
    || dependent.qualifyingChildTemporaryAbsenceEvidenceReviewed != null;
  const kidnappingFacts = dependent.qualifyingChildKidnappingFacts ?? null;
  const kidnappingFactsPresent = kidnappingFacts !== null
    || dependent.qualifyingChildKidnappingEvidenceReviewed != null;
  const hasOrdinaryWindow = nightsAreValid
    && ordinaryPeriodDays !== undefined
    && nights! <= ordinaryPeriodDays;
  const ordinaryResidencyMet = hasOrdinaryWindow && nights! > ordinaryPeriodDays! / 2;
  const ordinaryWholeHomePeriodMet = hasOrdinaryWindow && nights === ordinaryPeriodDays;

  const needsReview = (reason: string) => ordinaryResidencyMet
    ? {
      status: 'met' as const,
      reason: 'Dependent met the ordinary qualifying-child residency period.',
      wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' as const : 'needs_review' as const,
      headOfHouseholdPeriodStatus: ordinaryResidencyMet ? 'met' as const : 'needs_review' as const,
    }
    : {
      status: 'needs_review' as const,
      reason,
      wholeHomePeriodStatus: 'needs_review' as const,
      headOfHouseholdPeriodStatus: 'needs_review' as const,
    };

  if (nights !== null && !nightsAreValid) {
    return needsReview('Exact dependent residency nights must be an integer within the tax year.');
  }
  if (exception === null) {
    if (temporaryAbsenceFactsPresent || kidnappingFactsPresent) {
      return needsReview('Special residency records were supplied without selecting the matching qualifying-child residency exception.');
    }
    if (ordinaryResidencyMet) {
      return {
        status: 'met',
        reason: 'Dependent met the ordinary qualifying-child residency period.',
        wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' : 'needs_review',
        headOfHouseholdPeriodStatus: 'met',
      };
    }
    return needsReview('The qualifying-child residency threshold was not met; the applicable residency exception must be identified or ruled out.');
  }
  if (exception === 'none') {
    if (placementFactsPresent || hospitalFactsPresent || temporaryAbsenceFactsPresent || kidnappingFactsPresent) {
      return needsReview('Residency exception facts were supplied while the qualifying-child residency exception is recorded as none.');
    }
    if (!nightsAreValid || ordinaryPeriodDays === undefined) {
      return needsReview('The ordinary qualifying-child residency period cannot be determined from the dependent facts.');
    }
    if (nights! > ordinaryPeriodDays) {
      return needsReview('Dependent residency nights exceed the days in the applicable qualifying-child residency period.');
    }
    return {
      status: ordinaryResidencyMet ? 'met' : 'not_met',
      reason: ordinaryResidencyMet
        ? 'Dependent met the ordinary qualifying-child residency period.'
        : dependent.dateOfBirth?.startsWith(`${facts.taxYear}-`) || dependent.dateOfDeath != null
          ? 'Dependent did not live with the taxpayer for more than half of the time alive during the tax year.'
          : 'Dependent did not live with the taxpayer for more than half of the tax year.',
      wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' : 'not_met',
      headOfHouseholdPeriodStatus: ordinaryResidencyMet ? 'met' : 'not_met',
    };
  }

  if (exception === 'required_birth_hospital_stay') {
    if (placementFactsPresent || kidnappingFactsPresent || dependent.qualifyingChildSection152eFacts != null) {
      return needsReview('A required post-birth hospital stay combined with another residency exception needs a dedicated interaction analysis.');
    }
    if (facts.taxYear < 2024 || facts.taxYear > 2026) {
      return needsReview('The required post-birth hospital-stay rule is supported only for tax years 2024 through 2026 with retained year-specific sources.');
    }
    const dateOfBirth = dependent.dateOfBirth;
    const birthMs = dateOfBirth === null ? undefined : dateToUtcMs(dateOfBirth);
    const dateOfDeath = dependent.dateOfDeath ?? null;
    const deathMs = dateOfDeath === null ? undefined : dateToUtcMs(dateOfDeath);
    const hospitalFirstNight = dependent.qualifyingChildHospitalFirstNight ?? null;
    const hospitalFirstNightMs = hospitalFirstNight === null ? undefined : dateToUtcMs(hospitalFirstNight);
    const firstHomeNight = dependent.qualifyingChildFirstNightHomeAfterHospital ?? null;
    const firstHomeNightMs = firstHomeNight === null ? undefined : dateToUtcMs(firstHomeNight);
    const yearEndMs = dateToUtcMs(endOfTaxYear(facts.taxYear));
    const nextYearStartMs = dateToUtcMs(`${facts.taxYear + 1}-01-01`);
    if (dateOfBirth === null || birthMs === undefined || !dateOfBirth.startsWith(`${facts.taxYear}-`)) {
      return needsReview('The required hospital-stay exception is limited to a child born during the tax year.');
    }
    if (dateOfDeath === null
      ? dependent.wasAliveAtTaxYearEnd !== true
      : deathMs === undefined || !dateOfDeath.startsWith(`${facts.taxYear}-`) || dependent.wasAliveAtTaxYearEnd !== false) {
      return needsReview('Valid, consistent birth-year death and year-end liveness facts are required to apply the required hospital-stay rule.');
    }
    if (!ordinaryResidencyMet && (!nightsAreValid || ordinaryPeriodDays === undefined || nights! > ordinaryPeriodDays)) {
      return needsReview('The child’s non-hospital residency nights must be valid and within the time-alive period.');
    }
    if (dependent.qualifyingChildRequiredHospitalStay !== true
      || dependent.qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization !== true) {
      return needsReview('A required hospital stay and evidence that the child would have resided with the taxpayer but for the hospitalization are required.');
    }
    if (hospitalFirstNightMs === undefined || firstHomeNightMs === undefined
      || yearEndMs === undefined || nextYearStartMs === undefined) {
      return needsReview('Valid first-hospital-night and first-home-night dates are required for the birth-hospitalization rule.');
    }
    const latestAllowedHospitalStartMs = birthMs + (24 * 60 * 60 * 1_000);
    if (hospitalFirstNightMs < birthMs || hospitalFirstNightMs > latestAllowedHospitalStartMs
      || hospitalFirstNightMs > yearEndMs) {
      return needsReview('The required hospital stay must begin with the first night after birth in the evaluated tax year.');
    }
    if (firstHomeNightMs <= hospitalFirstNightMs || firstHomeNightMs > nextYearStartMs) {
      return needsReview('The first night at the taxpayer’s main home must follow the hospital stay and occur no later than January 1 after the tax year.');
    }
    if (deathMs !== undefined && firstHomeNightMs >= deathMs) {
      return needsReview('The first night at the taxpayer’s home after discharge must precede the child’s death date; death during the hospital stay or on the first home-night date remains review-only.');
    }
    const hospitalStayNights = Math.floor((firstHomeNightMs - hospitalFirstNightMs) / (24 * 60 * 60 * 1_000));
    const hospitalNightsWithTaxpayer = dependent.qualifyingChildHospitalNightsWithTaxpayer;
    if (hospitalNightsWithTaxpayer === null || hospitalNightsWithTaxpayer === undefined
      || !Number.isInteger(hospitalNightsWithTaxpayer) || hospitalNightsWithTaxpayer < 0
      || hospitalNightsWithTaxpayer > hospitalStayNights) {
      return needsReview('Exact hospital nights the child spent in the taxpayer’s company are required and cannot exceed the required stay.');
    }
    if (!nightsAreValid || ordinaryPeriodDays === undefined || nights! > ordinaryPeriodDays) {
      return needsReview('Exact nights the child otherwise lived with the taxpayer must be within the time-alive period.');
    }
    if (hospitalNightsWithTaxpayer > nights!) {
      return needsReview('Hospital nights already counted with the taxpayer cannot exceed the taxpayer-residency night total.');
    }
    if (hospitalStayNights > ordinaryPeriodDays) {
      return needsReview('Required hospital-stay nights exceed the child’s time-alive period in the tax year.');
    }
    const hospitalNightsNotAlreadyCounted = hospitalStayNights - hospitalNightsWithTaxpayer;
    let temporaryAbsenceNights = 0;
    let qualifyingTemporaryAbsenceNights = 0;
    let unresolvedTemporaryAbsenceNights = 0;
    let homeEligibleTemporaryAbsenceNights = 0;
    let possibleHomeTemporaryAbsenceNights = 0;
    if (temporaryAbsenceFactsPresent) {
      if (!temporaryAbsencePeriods || temporaryAbsencePeriods.length === 0 || temporaryAbsencePeriods.length > 32) {
        return needsReview('One to 32 temporary-absence periods after the required hospital stay are required.');
      }
      if (dependent.qualifyingChildTemporaryAbsenceEvidenceReviewed !== true) {
        return needsReview('The post-hospital temporary-absence dates, special circumstances, expected return, and source facts require independent evidence review.');
      }
      let previousLastNightMs: number | undefined;
      for (const period of temporaryAbsencePeriods) {
        const firstNightMs = dateToUtcMs(period.firstNight);
        const lastNightMs = dateToUtcMs(period.lastNight);
        if (firstNightMs === undefined || lastNightMs === undefined
          || firstNightMs <= firstHomeNightMs || lastNightMs > yearEndMs || lastNightMs < firstNightMs) {
          return needsReview('Post-hospital temporary-absence nights must be valid nights after the child’s first night at the taxpayer’s home and within the tax year.');
        }
        if (deathMs !== undefined && lastNightMs >= deathMs) {
          return needsReview('Post-hospital temporary-absence nights on or after the child’s death date remain review-only.');
        }
        if (previousLastNightMs !== undefined && firstNightMs <= previousLastNightMs) {
          return needsReview('Post-hospital temporary-absence periods cannot overlap or be out of order.');
        }
        if (!['taxpayer', 'dependent', 'both'].includes(period.absentPerson)) {
          return needsReview('Each post-hospital temporary-absence period must identify whether the taxpayer, dependent, or both were away.');
        }
        if (![
          'illness', 'education', 'business', 'vacation', 'military_service', 'juvenile_facility',
        ].includes(period.reason)) {
          return needsReview('Post-hospital temporary-absence reason is outside the supported special-circumstance list.');
        }
        const periodNights = Math.floor((lastNightMs - firstNightMs) / (24 * 60 * 60 * 1_000)) + 1;
        temporaryAbsenceNights += periodNights;
        if (period.returnExpected === true) {
          qualifyingTemporaryAbsenceNights += periodNights;
          if (period.homeMaintained === true) homeEligibleTemporaryAbsenceNights += periodNights;
        } else if (period.returnExpected === null) {
          unresolvedTemporaryAbsenceNights += periodNights;
        }
        if (period.returnExpected !== false && period.homeMaintained !== false) {
          possibleHomeTemporaryAbsenceNights += periodNights;
        }
        previousLastNightMs = lastNightMs;
      }
    }
    const totalRecordedResidencyNights = nights! + hospitalNightsNotAlreadyCounted + temporaryAbsenceNights;
    if (totalRecordedResidencyNights > ordinaryPeriodDays) {
      return needsReview('Actual residency, uncounted required hospital, and recorded temporary-absence nights exceed the child’s time-alive period.');
    }
    const deemedNightsWithTaxpayer = nights! + hospitalNightsNotAlreadyCounted;
    const definiteResidencyNights = deemedNightsWithTaxpayer + qualifyingTemporaryAbsenceNights;
    const possibleResidencyNights = definiteResidencyNights + unresolvedTemporaryAbsenceNights;
    const residencyThreshold = ordinaryPeriodDays / 2;
    const residencyMet = definiteResidencyNights > residencyThreshold;
    if (!residencyMet && possibleResidencyNights > residencyThreshold) {
      return needsReview('The post-hospital temporary-absence return expectation must be resolved before qualifying-child residency can be determined.');
    }
    const definiteHomeNights = deemedNightsWithTaxpayer + homeEligibleTemporaryAbsenceNights;
    const possibleHomeNights = deemedNightsWithTaxpayer + possibleHomeTemporaryAbsenceNights;
    const headOfHouseholdPeriodStatus = definiteHomeNights > residencyThreshold
      ? 'met'
      : possibleHomeNights > residencyThreshold
        ? 'needs_review'
        : 'not_met';
    const wholeHomePeriodStatus = definiteHomeNights === ordinaryPeriodDays
      ? 'met'
      : possibleHomeNights === ordinaryPeriodDays
        ? 'needs_review'
        : 'not_met';
    return {
      status: ordinaryResidencyMet || residencyMet ? 'met' : 'not_met',
      reason: residencyMet
        ? `Dependent met the qualifying-child residency period after applying the required hospital stay and ${qualifyingTemporaryAbsenceNights} reviewed temporary-absence nights.`
        : 'Dependent did not live with the taxpayer for more than half of the time alive after applying the required hospital stay and reviewed temporary absences.',
      wholeHomePeriodStatus,
      headOfHouseholdPeriodStatus,
    };
  }

  if (exception === 'kidnapping') {
    if (placementFactsPresent || hospitalFactsPresent || temporaryAbsenceFactsPresent
      || dependent.qualifyingChildSection152eFacts != null) {
      return needsReview('Kidnapping combined with another qualifying-child residency exception needs a dedicated interaction analysis.');
    }
    if (facts.taxYear < 2024 || facts.taxYear > 2026) {
      return needsReview('The kidnapped-child residency rule is supported only for retained event-year sources and evaluated tax years 2024 through 2026.');
    }
    if (!kidnappingFacts || dependent.qualifyingChildKidnappingEvidenceReviewed !== true) {
      return needsReview('Kidnapping dates, law-enforcement status, applicable period nights, and supporting evidence require independent review.');
    }
    const kidnappingDate = kidnappingFacts.kidnappingDate;
    const kidnappingDateMs = kidnappingDate === null ? undefined : dateToUtcMs(kidnappingDate);
    const returnDate = kidnappingFacts.returnDate;
    const returnDateMs = returnDate === null ? undefined : dateToUtcMs(returnDate);
    const deathDeterminationDate = kidnappingFacts.deathDeterminationDate ?? null;
    const deathDeterminationMs = deathDeterminationDate === null ? undefined : dateToUtcMs(deathDeterminationDate);
    const birthDate = dependent.dateOfBirth;
    const birthDateMs = birthDate === null ? undefined : dateToUtcMs(birthDate);
    const yearStartMs = dateToUtcMs(`${facts.taxYear}-01-01`);
    const yearEndMs = dateToUtcMs(endOfTaxYear(facts.taxYear));
    const dayMs = 24 * 60 * 60 * 1_000;
    if (kidnappingDate === null || birthDate === null
      || kidnappingDateMs === undefined || birthDateMs === undefined
      || yearStartMs === undefined || yearEndMs === undefined
      || (returnDate !== null && returnDateMs === undefined)
      || (deathDeterminationDate !== null && deathDeterminationMs === undefined)) {
      return needsReview('Valid kidnapping, birth, return, and any death-determination dates are required.');
    }
    if (kidnappingDateMs < birthDateMs
      || (returnDateMs !== undefined && returnDateMs < kidnappingDateMs)
      || (deathDeterminationMs !== undefined && deathDeterminationMs < kidnappingDateMs)) {
      return needsReview('The kidnapping date must follow birth, and any return or death-determination date must not precede kidnapping.');
    }
    if (!nightsAreValid) {
      return needsReview('Exact residency nights are required before kidnapping-period nights can be reconciled.');
    }
    if (dependent.qualifyingChildKidnappingFacts?.lawEnforcementPresumesNonFamilyKidnapping == null) {
      return needsReview('Law-enforcement presumption that a nonfamily member committed the kidnapping is required.');
    }
    if (dependent.qualifyingChildKidnappingFacts.lawEnforcementPresumesNonFamilyKidnapping === false) {
      return {
        status: ordinaryResidencyMet ? 'met' : 'not_met',
        reason: ordinaryResidencyMet
          ? 'Dependent met the ordinary qualifying-child residency period; the kidnapped-child exception does not apply.'
          : 'Law-enforcement authorities do not presume a nonfamily kidnapping, so the kidnapped-child residency exception does not apply.',
        wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' : nightsAreValid ? 'not_met' : 'needs_review',
        headOfHouseholdPeriodStatus: ordinaryResidencyMet ? 'met' : nightsAreValid ? 'not_met' : 'needs_review',
      };
    }
    if (returnDate !== null && deathDeterminationDate !== null) {
      return needsReview(KIDNAPPING_RETURN_DEATH_DETERMINATION_REVIEW_REASON);
    }

    const kidnappingYear = Number(kidnappingDate.slice(0, 4));
    const returnYear = returnDate === null ? undefined : Number(returnDate.slice(0, 4));
    const age18Year = Number(birthDate.slice(0, 4)) + 18;
    const lastTreatmentTaxYear = getKidnappedChildTreatmentLastTaxYear(birthDate, deathDeterminationDate);
    if (lastTreatmentTaxYear === null) {
      return needsReview('A valid death-determination date on or after birth is required when one is reported.');
    }
    if (kidnappingYear < 2024 || kidnappingYear > 2026) {
      return needsReview('A retained exact-year authority is required for the tax year in which the kidnapping occurred.');
    }
    if (facts.taxYear < kidnappingYear) {
      if (ordinaryResidencyMet) {
        return {
          status: 'met',
          reason: 'The kidnapping occurred after this tax year and the child met the ordinary qualifying-child residency test.',
          wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' : 'not_met',
          headOfHouseholdPeriodStatus: 'met',
        };
      }
      if (nightsAreValid && ordinaryPeriodDays !== undefined) {
        return {
          status: 'not_met',
          reason: 'The kidnapping occurred after this tax year and the child did not meet the ordinary qualifying-child residency test.',
          wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' : 'not_met',
          headOfHouseholdPeriodStatus: 'not_met',
        };
      }
      return needsReview('The kidnapping occurred after this tax year; ordinary residency nights are required.');
    }
    if (facts.taxYear > lastTreatmentTaxYear) {
      const determinationYear = deathDeterminationDate === null ? undefined : Number(deathDeterminationDate.slice(0, 4));
      const cutoffDescription = determinationYear !== undefined && determinationYear < age18Year
        ? `the year death was determined (${determinationYear})`
        : `the year the child would have attained age 18 (${age18Year})`;
      if (determinationYear !== undefined
        && facts.taxYear > determinationYear
        && returnDate === null) {
        return {
          status: 'not_met',
          reason: `The kidnapped-child exception ended after ${cutoffDescription}; a child determined dead in an earlier year cannot meet the current-year qualifying-child residency test.`,
          wholeHomePeriodStatus: 'not_met',
          headOfHouseholdPeriodStatus: 'not_met',
        };
      }
      if (nightsAreValid && ordinaryPeriodDays !== undefined && nights! <= ordinaryPeriodDays) {
        return {
          status: ordinaryResidencyMet ? 'met' : 'not_met',
          reason: ordinaryResidencyMet
            ? `The kidnapped-child exception has ended after ${cutoffDescription}; the child met the ordinary qualifying-child residency test.`
            : `The kidnapped-child exception has ended after ${cutoffDescription}; the child did not meet the ordinary qualifying-child residency test.`,
          wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' : 'not_met',
          headOfHouseholdPeriodStatus: ordinaryResidencyMet ? 'met' : 'not_met',
        };
      }
      return needsReview(`The kidnapped-child exception ended after ${cutoffDescription}; exact ordinary residency facts are required for this later tax year.`);
    }
    if (dependent.dateOfDeath != null || dependent.wasAliveAtTaxYearEnd !== true) {
      return needsReview('Kidnapping combined with an unresolved year-end liveness or death-year residency fact needs dedicated interaction review.');
    }
    if (ordinaryPeriodDays === undefined) {
      return needsReview('The ordinary qualifying-child residency period cannot be determined for this tax year.');
    }
    if (returnYear !== undefined && facts.taxYear > returnYear) {
      if (ordinaryResidencyMet) {
        return {
          status: 'met',
          reason: 'The child returned before this tax year and met the ordinary qualifying-child residency test.',
          wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' : 'not_met',
          headOfHouseholdPeriodStatus: 'met',
        };
      }
      if (nightsAreValid && ordinaryPeriodDays !== undefined) {
        return {
          status: 'not_met',
          reason: 'The child returned before this tax year and did not meet the ordinary qualifying-child residency test.',
          wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' : 'not_met',
          headOfHouseholdPeriodStatus: 'not_met',
        };
      }
      return needsReview('The child returned before this tax year; exact ordinary residency nights are required after the special missing-child period ends.');
    }

    // The missing-year and return-year rules both depend on the qualifying
    // pre-kidnapping residence test in the event year. Recheck that source-year
    // fact for every later year; never infer it from current-year nights.
    // A same-year birth adds a separate time-alive interaction that this rule
    // package has not independently reconciled, so it remains review-only.
    if (Number(birthDate.slice(0, 4)) === kidnappingYear) {
      return needsReview('A child born in the kidnapping year requires a separate time-alive and pre-kidnapping period reconciliation.');
    }
    const kidnappingYearStartMs = dateToUtcMs(`${kidnappingYear}-01-01`);
    if (kidnappingYearStartMs === undefined) {
      return needsReview('The kidnapping-year calendar cannot be determined.');
    }
    const preKidnappingDays = Math.floor((kidnappingDateMs - kidnappingYearStartMs) / dayMs);
    const preKidnappingNights = kidnappingFacts.nightsWithTaxpayerBeforeKidnapping;
    if (preKidnappingNights === null || !Number.isInteger(preKidnappingNights)
      || preKidnappingNights < 0 || preKidnappingNights > preKidnappingDays
      || (facts.taxYear === kidnappingYear && preKidnappingNights > nights!)) {
      return needsReview('Exact taxpayer-home nights before kidnapping must fit within the pre-kidnapping part of the kidnapping year.');
    }
    const preKidnappingPeriodMet = preKidnappingDays > 0
      && preKidnappingNights > preKidnappingDays / 2;

    let kidnappingResidencyMet: boolean;
    if (facts.taxYear === kidnappingYear) {
      if (returnYear === facts.taxYear) {
        const returnMs = returnDateMs!;
        const postReturnDays = Math.floor((yearEndMs - returnMs) / dayMs);
        const postReturnNights = dependent.qualifyingChildKidnappingFacts.nightsWithTaxpayerAfterReturn;
        if (postReturnNights === null || !Number.isInteger(postReturnNights)
          || postReturnNights < 0 || postReturnNights > postReturnDays
          || postReturnNights > nights!
          || preKidnappingNights + postReturnNights > nights!) {
          return needsReview('Exact taxpayer-home nights following return must fit within that partial-year window and total residency count.');
        }
        kidnappingResidencyMet = preKidnappingPeriodMet
          && postReturnDays > 0
          && postReturnNights > postReturnDays / 2;
      } else {
        kidnappingResidencyMet = preKidnappingPeriodMet;
      }
    } else if (returnYear === facts.taxYear) {
      const returnMs = returnDateMs!;
      const postReturnDays = Math.floor((yearEndMs - returnMs) / dayMs);
      const postReturnNights = dependent.qualifyingChildKidnappingFacts.nightsWithTaxpayerAfterReturn;
      if (postReturnNights === null || !Number.isInteger(postReturnNights)
        || postReturnNights < 0 || postReturnNights > postReturnDays
        || postReturnNights > nights!) {
        return needsReview('Exact taxpayer-home nights following return must fit within the post-return part of that tax year.');
      }
      kidnappingResidencyMet = preKidnappingPeriodMet
        && postReturnDays > 0
        && postReturnNights > postReturnDays / 2;
    } else {
      // The child is missing for this full tax year, between the kidnapping
      // year and any later return year, within the statutory age boundary.
      kidnappingResidencyMet = preKidnappingPeriodMet
        && (returnYear === undefined || facts.taxYear < returnYear);
    }

    return {
      status: ordinaryResidencyMet || kidnappingResidencyMet ? 'met' : 'not_met',
      reason: ordinaryResidencyMet
        ? 'Dependent met the ordinary qualifying-child residency period.'
        : kidnappingResidencyMet
          ? 'Dependent met the kidnapped-child residency rule for the applicable missing/partial year.'
          : 'The reviewed pre-kidnapping or post-return residency period did not exceed half of that partial tax year.',
      wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' : 'needs_review',
      // The separate kidnapped-child HOH/QSS tests are never inferred from
      // this qualifying-child residence result; each has its own review gate.
      headOfHouseholdPeriodStatus: ordinaryResidencyMet ? 'met' : 'needs_review',
    };
  }

  if (exception === 'temporary_absence') {
    if (placementFactsPresent || hospitalFactsPresent || kidnappingFactsPresent
      || dependent.qualifyingChildSection152eFacts != null) {
      return needsReview('Temporary absence combined with another qualifying-child residency exception needs a dedicated interaction analysis.');
    }
    // Proposed REG-137604-07 § 1.152-4(c)(2)–(3)(ii)(D) provides the temporary-
    // absence and night-count rules. Its preamble says taxpayers may choose the
    // proposed rules in any open taxable year while final regulations are pending. When a child is born or dies during
    // the year, § 1.152-4(d)(1) limits that same residency test to the portion
    // of the year the child was alive, so absence nights are bounded to that
    // window. Other exception combinations remain gated above.
    if (!nightsAreValid || ordinaryPeriodDays === undefined) {
      return needsReview('Exact ordinary residency nights are required before temporary-absence nights can be added.');
    }
    if (!temporaryAbsencePeriods || temporaryAbsencePeriods.length === 0 || temporaryAbsencePeriods.length > 32) {
      return needsReview('One to 32 bounded temporary-absence periods are required.');
    }
    if (dependent.qualifyingChildTemporaryAbsenceEvidenceReviewed !== true) {
      return needsReview('The temporary-absence period, listed special circumstance, and residency-night count require independent evidence review.');
    }

    const dayMs = 24 * 60 * 60 * 1_000;
    const yearStartMs = dateToUtcMs(`${facts.taxYear}-01-01`);
    const yearEndMs = dateToUtcMs(endOfTaxYear(facts.taxYear));
    const birthMs = dependent.dateOfBirth === null ? undefined : dateToUtcMs(dependent.dateOfBirth);
    const deathMs = dependent.dateOfDeath == null ? undefined : dateToUtcMs(dependent.dateOfDeath);
    if (yearStartMs === undefined || yearEndMs === undefined || birthMs === undefined
      || (dependent.dateOfDeath != null && deathMs === undefined)) {
      return needsReview('The child’s birth/death dates must define a valid lifetime window before temporary-absence nights can be counted.');
    }
    const lifetimeStartMs = Math.max(yearStartMs, birthMs);
    const lifetimeEndMs = deathMs ?? yearEndMs;
    const birthDateIsInTaxYear = birthMs >= yearStartMs && birthMs <= yearEndMs;
    const deathDateIsInTaxYear = deathMs !== undefined;
    // Date-only birth/death facts cannot identify whether an absence night on
    // the event date was within the child's lifetime. Keep those boundary
    // nights unresolved instead of guessing which side of the event they fall.
    const firstPermittedNightMs = birthDateIsInTaxYear ? lifetimeStartMs + dayMs : lifetimeStartMs;
    const lastPermittedNightMs = deathDateIsInTaxYear ? lifetimeEndMs - dayMs : lifetimeEndMs;
    if (firstPermittedNightMs > lastPermittedNightMs) {
      return needsReview('No temporary-absence nights can be located strictly inside the child’s lifetime window.');
    }
    const periodStartMs = yearStartMs;
    const periodEndMs = yearEndMs;
    let temporaryAbsenceNights = 0;
    let qualifyingTemporaryAbsenceNights = 0;
    let unresolvedTemporaryAbsenceNights = 0;
    let homeEligibleTemporaryAbsenceNights = 0;
    let possibleHomeTemporaryAbsenceNights = 0;
    let previousLastNightMs: number | undefined;
    for (const period of temporaryAbsencePeriods) {
      const firstNightMs = dateToUtcMs(period.firstNight);
      const lastNightMs = dateToUtcMs(period.lastNight);
      if (firstNightMs === undefined || lastNightMs === undefined
        || firstNightMs < periodStartMs || lastNightMs > periodEndMs || lastNightMs < firstNightMs) {
        return needsReview('Temporary-absence dates must be valid, ordered nights within the evaluated tax year.');
      }
      if (firstNightMs < firstPermittedNightMs || lastNightMs > lastPermittedNightMs) {
        return needsReview('Temporary-absence nights on or outside a birth/death boundary cannot be assigned to the child’s lifetime period from date-only facts.');
      }
      if (previousLastNightMs !== undefined && firstNightMs <= previousLastNightMs) {
        return needsReview('Temporary-absence periods cannot overlap or be out of order.');
      }
      if (!['taxpayer', 'dependent', 'both'].includes(period.absentPerson)) {
        return needsReview('Each temporary-absence period must identify whether the taxpayer, dependent, or both were away.');
      }
      if (![
        'illness', 'education', 'business', 'vacation', 'military_service', 'juvenile_facility',
      ].includes(period.reason)) {
        return needsReview('Temporary-absence reason is outside the supported Publication 501 special-circumstance list.');
      }
      const nights = Math.floor((lastNightMs - firstNightMs) / dayMs) + 1;
      temporaryAbsenceNights += nights;
      if (period.returnExpected === true) {
        qualifyingTemporaryAbsenceNights += nights;
        if (period.homeMaintained === true) homeEligibleTemporaryAbsenceNights += nights;
      } else if (period.returnExpected === null) {
        unresolvedTemporaryAbsenceNights += nights;
      }
      if (period.returnExpected !== false && period.homeMaintained !== false) {
        possibleHomeTemporaryAbsenceNights += nights;
      }
      previousLastNightMs = lastNightMs;
    }
    const totalRecordedResidencyNights = nights! + temporaryAbsenceNights;
    if (temporaryAbsenceNights <= 0 || totalRecordedResidencyNights > ordinaryPeriodDays) {
      return needsReview('Temporary-absence nights must be positive and cannot make total qualifying-child residency nights exceed the applicable lifetime period.');
    }

    const definiteResidencyNights = nights! + qualifyingTemporaryAbsenceNights;
    const possibleResidencyNights = definiteResidencyNights + unresolvedTemporaryAbsenceNights;
    const residencyThreshold = ordinaryPeriodDays / 2;
    const residencyMet = definiteResidencyNights > residencyThreshold;
    if (!residencyMet && possibleResidencyNights > residencyThreshold) {
      return needsReview('The return-to-home expectation for temporary-absence nights must be resolved before qualifying-child residency can be determined.');
    }
    const homeDeemedResidencyNights = nights! + homeEligibleTemporaryAbsenceNights;
    const headOfHouseholdStatus = homeDeemedResidencyNights > ordinaryPeriodDays / 2
      ? 'met'
      : nights! + possibleHomeTemporaryAbsenceNights > ordinaryPeriodDays / 2
        ? 'needs_review'
        : 'not_met';
    const possibleHomePeriodNights = nights! + possibleHomeTemporaryAbsenceNights;
    const wholeHomePeriodStatus = homeDeemedResidencyNights === ordinaryPeriodDays
      ? 'met'
      : possibleHomePeriodNights === ordinaryPeriodDays
        ? 'needs_review'
        : 'not_met';
    return {
      status: residencyMet ? 'met' : 'not_met',
      reason: residencyMet
        ? `Dependent met the qualifying-child residency period after applying ${qualifyingTemporaryAbsenceNights} reviewed temporary-absence nights within the applicable lifetime period.`
        : 'Dependent did not live with the taxpayer for more than half the applicable lifetime period after applying reviewed temporary absences.',
      wholeHomePeriodStatus,
      headOfHouseholdPeriodStatus: headOfHouseholdStatus,
    };
  }

  if (exception !== 'adoption_or_foster_placement') {
    const exceptionName = 'Divorced-or-separated-parent release and custody facts';
    if (ordinaryResidencyMet) {
      return {
        status: 'met',
        reason: 'Dependent met the ordinary qualifying-child residency period.',
        wholeHomePeriodStatus: ordinaryWholeHomePeriodMet ? 'met' : 'needs_review',
        headOfHouseholdPeriodStatus: 'met',
      };
    }
    return needsReview(`${exceptionName} need a dedicated rule evaluation before qualifying-child residency can be determined.`);
  }

  if (kidnappingFactsPresent || dependent.qualifyingChildSection152eFacts != null) {
    return needsReview('Adoption or foster placement combined with kidnapping or an IRC § 152(e) claim needs a dedicated interaction analysis.');
  }
  // Proposed REG-137604-07 § 1.152-4(d)(2) supplies the post-placement
  // qualifying-child residency period. Its preamble says taxpayers may elect
  // to apply the proposal in any open taxable year. When the child dies in
  // that year, § 1.152-4(d)(1) shortens the applicable period to the time alive;
  // the placement window is therefore the intersection of those two periods.
  // Reviewed temporary absences may count within that window under proposed
  // § 1.152-4(c)(2)–(3)(ii)(D). These calculations remain review-only.
  const placementType = dependent.qualifyingChildPlacementType ?? null;
  if (placementType === null) {
    return needsReview('The qualifying adoption or eligible foster-placement basis is required.');
  }
  if (placementType === 'eligible_foster' && dependent.relationship !== 'foster_child') {
    return needsReview('An eligible foster-placement exception needs a foster-child relationship classification.');
  }
  const placementDate = dependent.qualifyingChildPlacementDate ?? null;
  const placementMs = placementDate === null ? undefined : dateToUtcMs(placementDate);
  const yearStartMs = dateToUtcMs(`${facts.taxYear}-01-01`);
  const yearEndMs = dateToUtcMs(endOfTaxYear(facts.taxYear));
  const birthMs = dependent.dateOfBirth === null ? undefined : dateToUtcMs(dependent.dateOfBirth);
  if (placementMs === undefined) {
    return needsReview('A real placement date is required to apply the adopted-or-foster-child residency rule.');
  }
  if (yearStartMs === undefined || yearEndMs === undefined || placementMs < yearStartMs || placementMs > yearEndMs) {
    return needsReview('The adoption or foster-placement date must fall in the tax year being evaluated.');
  }
  if (birthMs === undefined || placementMs < birthMs) {
    return needsReview('The placement date must be on or after a valid date of birth.');
  }
  const dateOfDeath = dependent.dateOfDeath ?? null;
  const deathMs = dateOfDeath === null ? undefined : dateToUtcMs(dateOfDeath);
  if (dateOfDeath === null) {
    if (dependent.wasAliveAtTaxYearEnd !== true) {
      return needsReview('Year-end liveness must be confirmed when no death date is recorded for the placement period.');
    }
  } else if (deathMs === undefined
    || !dateOfDeath.startsWith(`${facts.taxYear}-`)
    || dependent.wasAliveAtTaxYearEnd !== false
    || deathMs < placementMs) {
    return needsReview('A placement-period death case requires a valid death date in the tax year, after placement, with consistent year-end liveness facts.');
  }
  if (hospitalFactsPresent
    && !hasRequiredBirthHospitalStayBeforePlacement(dependent, facts.taxYear, placementMs)) {
    return needsReview('A birth-hospital stay may be combined with placement only when the reviewed required stay ends before the legal placement period begins.');
  }
  const placementPeriodEndMs = deathMs ?? yearEndMs;
  const placementPeriodDays = Math.floor((placementPeriodEndMs - placementMs) / (24 * 60 * 60 * 1_000)) + 1;
  const placementNights = dependent.residencyNightsWithTaxpayerSincePlacement;
  if (placementNights === null || placementNights === undefined || !Number.isInteger(placementNights) || placementNights < 0) {
    return needsReview('Exact taxpayer-home nights since adoption or foster placement are required.');
  }
  if (placementNights > placementPeriodDays) {
    return needsReview('Taxpayer-home nights since placement exceed the days in the placement period.');
  }
  if (!nightsAreValid || placementNights > nights!) {
    return needsReview('Taxpayer-home nights since placement cannot exceed the complete tax-year residency count.');
  }
  const hospitalNightsWithTaxpayer = hospitalFactsPresent
    ? dependent.qualifyingChildHospitalNightsWithTaxpayer
    : 0;
  if (hospitalNightsWithTaxpayer == null || placementNights + hospitalNightsWithTaxpayer > nights!) {
    return needsReview('Disjoint hospital and post-placement taxpayer-home nights cannot exceed the complete tax-year residency count.');
  }
  let qualifyingPlacementAbsenceNights = 0;
  let unresolvedPlacementAbsenceNights = 0;
  let homeEligiblePlacementAbsenceNights = 0;
  let possibleHomePlacementAbsenceNights = 0;
  const placementPeriodEndDescription = deathMs === undefined ? 'year end' : 'the child’s death date';
  if (temporaryAbsenceFactsPresent) {
    if (facts.taxYear < 2024 || facts.taxYear > 2026) {
      return needsReview('Source-bound adoption or foster-placement temporary-absence rules are supported only for tax years 2024 through 2026.');
    }
    if (!temporaryAbsencePeriods || temporaryAbsencePeriods.length === 0 || temporaryAbsencePeriods.length > 32) {
      return needsReview('One to 32 bounded temporary-absence periods are required for the post-placement period.');
    }
    if (dependent.qualifyingChildTemporaryAbsenceEvidenceReviewed !== true) {
      return needsReview('Post-placement temporary-absence dates, special circumstances, return expectations, and residency-night counts require independent evidence review.');
    }
    const dayMs = 24 * 60 * 60 * 1_000;
    let totalPlacementAbsenceNights = 0;
    let previousLastNightMs: number | undefined;
    for (const period of temporaryAbsencePeriods) {
      const firstNightMs = dateToUtcMs(period.firstNight);
      const lastNightMs = dateToUtcMs(period.lastNight);
      if (firstNightMs === undefined || lastNightMs === undefined
        || firstNightMs < placementMs || lastNightMs > placementPeriodEndMs || lastNightMs < firstNightMs) {
        return needsReview(`Post-placement temporary-absence nights must be valid, ordered nights from the placement date through ${placementPeriodEndDescription}.`);
      }
      if (deathMs !== undefined && lastNightMs >= deathMs) {
        return needsReview('Post-placement temporary-absence nights on or after the child’s death date remain review-only.');
      }
      if (previousLastNightMs !== undefined && firstNightMs <= previousLastNightMs) {
        return needsReview('Post-placement temporary-absence periods cannot overlap or be out of order.');
      }
      if (!['taxpayer', 'dependent', 'both'].includes(period.absentPerson)) {
        return needsReview('Each post-placement temporary-absence period must identify whether the taxpayer, dependent, or both were away.');
      }
      if (![
        'illness', 'education', 'business', 'vacation', 'military_service', 'juvenile_facility',
      ].includes(period.reason)) {
        return needsReview('Post-placement temporary-absence reason is outside the supported special-circumstance list.');
      }
      const absenceNights = Math.floor((lastNightMs - firstNightMs) / dayMs) + 1;
      totalPlacementAbsenceNights += absenceNights;
      if (period.returnExpected === true) {
        qualifyingPlacementAbsenceNights += absenceNights;
        if (period.homeMaintained === true) homeEligiblePlacementAbsenceNights += absenceNights;
      } else if (period.returnExpected !== false) {
        unresolvedPlacementAbsenceNights += absenceNights;
      }
      if (period.returnExpected !== false && period.homeMaintained !== false) {
        possibleHomePlacementAbsenceNights += absenceNights;
      }
      previousLastNightMs = lastNightMs;
    }
    if (placementNights + totalPlacementAbsenceNights > placementPeriodDays) {
      return needsReview('Post-placement home nights and temporary-absence nights exceed the days in the placement period.');
    }
  }
  const definitePlacementResidencyNights = placementNights + qualifyingPlacementAbsenceNights;
  const possiblePlacementResidencyNights = definitePlacementResidencyNights + unresolvedPlacementAbsenceNights;
  const placementResidencyMet = definitePlacementResidencyNights > placementPeriodDays / 2;
  if (!placementResidencyMet && possiblePlacementResidencyNights > placementPeriodDays / 2) {
    return needsReview('The post-placement temporary-absence return expectation must be resolved before qualifying-child residency can be determined.');
  }
  const homeDeemedPlacementNights = placementNights + homeEligiblePlacementAbsenceNights;
  const possibleHomePlacementNights = placementNights + possibleHomePlacementAbsenceNights;
  const headOfHouseholdPeriodStatus = homeDeemedPlacementNights > placementPeriodDays / 2
    ? 'met'
    : possibleHomePlacementNights > placementPeriodDays / 2
      ? 'needs_review'
      : 'not_met';
  const wholeHomePeriodStatus = homeDeemedPlacementNights === placementPeriodDays
    ? 'met'
    : possibleHomePlacementNights === placementPeriodDays
      ? 'needs_review'
      : 'not_met';
  return {
    status: ordinaryResidencyMet || placementResidencyMet ? 'met' : 'not_met',
    reason: placementResidencyMet
      ? `Dependent met the adopted-or-foster-child residency period since placement after applying ${qualifyingPlacementAbsenceNights} reviewed temporary-absence nights.`
      : ordinaryResidencyMet
        ? 'Dependent met the ordinary qualifying-child residency period.'
        : 'Dependent did not live in the taxpayer’s main home for more than half the time since placement.',
    wholeHomePeriodStatus,
    headOfHouseholdPeriodStatus: placementResidencyMet ? headOfHouseholdPeriodStatus : ordinaryResidencyMet ? 'met' : headOfHouseholdPeriodStatus,
  };
}

function evaluateQualifyingChild(
  dependent: FamilyDependentFacts,
  facts: FederalFamilyFacts,
  taxpayerAge: FamilyAgeDetermination,
  spouseAge: FamilyAgeDetermination | undefined,
): {
  classification: 'qualifying_child' | 'not_qualified' | 'needs_review';
  reasons: string[];
  residency: ReturnType<typeof evaluateQualifyingChildResidency>;
} {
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
    const childAge = dependentAge.taxAgeAtYearEnd!;
    const taxpayerTaxAge = taxpayerAge.taxAgeAtYearEnd!;
    const spouseTaxAge = spouseAge?.status === 'known' ? spouseAge.taxAgeAtYearEnd : undefined;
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
      const youngerThanTaxpayer = childAge < taxpayerTaxAge;
      const youngerThanSpouse = spouseTaxAge !== undefined && childAge < spouseTaxAge;
      if (!youngerThanTaxpayer && !youngerThanSpouse) {
        failures.push('Dependent is not younger than the taxpayer or joint-filing spouse.');
      }
    }
  }

  const bornDuringTaxYear = dependent.dateOfBirth?.startsWith(`${facts.taxYear}-`) ?? false;
  const deathDate = dependent.dateOfDeath ?? null;
  const deathDeterminationDate = dependent.qualifyingChildKidnappingFacts?.deathDeterminationDate ?? null;
  const kidnappingReturnDate = dependent.qualifyingChildKidnappingFacts?.returnDate ?? null;
  const determinedDeadBeforeTaxYearWithoutReturn = dependent.qualifyingChildResidencyException === 'kidnapping'
    && dependent.qualifyingChildKidnappingEvidenceReviewed === true
    && deathDeterminationDate !== null
    && dateToUtcMs(deathDeterminationDate) !== undefined
    && Number(deathDeterminationDate.slice(0, 4)) < facts.taxYear
    && kidnappingReturnDate === null;
  if (deathDate !== null) {
    const deathMs = dateToUtcMs(deathDate);
    const birthMs = dependent.dateOfBirth === null ? undefined : dateToUtcMs(dependent.dateOfBirth);
    if (deathMs === undefined) {
      missing.push('A dependent death date must be a real ISO calendar date.');
    } else if (!deathDate.startsWith(`${facts.taxYear}-`)) {
      missing.push('A dependent death date must fall in the tax year being evaluated.');
    } else if (birthMs === undefined || deathMs < birthMs) {
      missing.push('A dependent death date must be on or after a valid date of birth.');
    }
    // The time-alive qualifying-child residency rule is in final 26 C.F.R.
    // § 1.152-2(d)(1), whose retained source is effective for 2026. This narrow
    // formula does not depend on an unpublished 2026 Publication 501. Other
    // 2026 exception paths remain gated on their own year-specific evidence.
    if (dependent.wasAliveAtTaxYearEnd === true) {
      missing.push('A dependent cannot have a death date during the tax year and also be recorded alive at year end.');
    }
  } else if (dependent.wasAliveAtTaxYearEnd === false && !determinedDeadBeforeTaxYearWithoutReturn) {
    missing.push('A dependent recorded as deceased by year end needs a verified death date in the tax year to determine the residency period.');
  } else if (bornDuringTaxYear && dependent.wasAliveAtTaxYearEnd !== true) {
    missing.push('Whether the child was alive at the end of the tax year is required for the birth-year residency test.');
  }
  const residency = evaluateQualifyingChildResidency(dependent, facts);
  if (residency.status === 'needs_review') missing.push(residency.reason);
  if (residency.status === 'not_met') failures.push(residency.reason);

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

  if (dependent.isQualifyingChildOfAnotherTaxpayer === null) {
    missing.push('Whether the dependent meets the qualifying-child tests for another taxpayer is required.');
  }

  if (failures.length > 0) return { classification: 'not_qualified', reasons: failures, residency };
  if (missing.length > 0) return { classification: 'needs_review', reasons: missing, residency };
  return { classification: 'qualifying_child', reasons: ['All modeled qualifying-child tests passed.'], residency };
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
  if (dependent.isQualifyingChildOfAnotherTaxpayer === true) {
    return { classification: 'not_qualified', reasons: ['A person who is a qualifying child of another taxpayer cannot be this taxpayer’s qualifying relative.'] };
  }
  if (dependent.isQualifyingChildOfAnotherTaxpayer === null) {
    return { classification: 'needs_review', reasons: ['Whether the person is a qualifying child of any other taxpayer must be resolved before qualifying-relative status can be determined.'] };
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

  const ordinaryResult = failures.length > 0
    ? { classification: 'not_qualified' as const, reasons: failures }
    : missing.length > 0
      ? { classification: 'needs_review' as const, reasons: missing }
      : { classification: 'qualifying_relative' as const, reasons: ['All modeled qualifying-relative tests passed.'] };
  if (ordinaryResult.classification === 'qualifying_relative') return ordinaryResult;
  const kidnappingRelative = evaluateKidnappedChildQualifyingRelative(dependent, facts, qualifyingChild);
  return kidnappingRelative ?? ordinaryResult;
}

function evaluateKidnappedChildQualifyingRelative(
  dependent: FamilyDependentFacts,
  facts: FederalFamilyFacts,
  qualifyingChild: ReturnType<typeof evaluateQualifyingChild>,
): { classification: 'qualifying_relative' | 'not_qualified' | 'needs_review'; reasons: string[] } | null {
  const exception = dependent.qualifyingChildResidencyException ?? null;
  const kidnappingFacts = dependent.qualifyingChildKidnappingFacts ?? null;
  if (exception !== 'kidnapping' && kidnappingFacts === null) return null;
  if (exception !== 'kidnapping') {
    return {
      classification: 'needs_review',
      reasons: ['Kidnapping facts were supplied without selecting the matching residency exception.'],
    };
  }
  if (!kidnappingFacts || dependent.qualifyingChildKidnappingEvidenceReviewed !== true) {
    return {
      classification: 'needs_review',
      reasons: ['Kidnapping presumption and dates require independent evidence review before applying the qualifying-relative exception.'],
    };
  }
  if (facts.taxYear < 2024 || facts.taxYear > 2026) {
    return {
      classification: 'needs_review',
      reasons: ['The kidnapped-child qualifying-relative rule is supported only for retained event-year authorities and evaluated tax years 2024 through 2026.'],
    };
  }
  const childOfTaxpayer = dependent.relationship === 'son'
    || dependent.relationship === 'daughter'
    || dependent.relationship === 'stepson'
    || dependent.relationship === 'stepdaughter'
    || dependent.relationship === 'foster_child';
  if (!childOfTaxpayer) {
    return null;
  }
  if (dependent.isQualifyingChildOfAnotherTaxpayer === true) {
    return {
      classification: 'not_qualified',
      reasons: ['The child is a qualifying child of another taxpayer and cannot be this taxpayer’s qualifying relative.'],
    };
  }
  if (dependent.isQualifyingChildOfAnotherTaxpayer !== false
    || qualifyingChild.classification === 'qualifying_child') {
    return {
      classification: 'needs_review',
      reasons: ['Qualifying-child status for this taxpayer and every other taxpayer must be resolved before the qualifying-relative kidnapping rule can apply.'],
    };
  }
  if (qualifyingChild.classification === 'needs_review') {
    return {
      classification: 'needs_review',
      reasons: ['The separate qualifying-child tests must resolve to not qualified before the kidnapped-child qualifying-relative exception can apply.'],
    };
  }
  const kidnappingDate = kidnappingFacts.kidnappingDate;
  const returnDate = kidnappingFacts.returnDate;
  const deathDeterminationDate = kidnappingFacts.deathDeterminationDate ?? null;
  const birthDate = dependent.dateOfBirth;
  const kidnappingDateMs = kidnappingDate === null ? undefined : dateToUtcMs(kidnappingDate);
  const returnDateMs = returnDate === null ? undefined : dateToUtcMs(returnDate);
  const deathDeterminationMs = deathDeterminationDate === null ? undefined : dateToUtcMs(deathDeterminationDate);
  const birthDateMs = birthDate === null ? undefined : dateToUtcMs(birthDate);
  if (kidnappingDate === null || birthDate === null
    || kidnappingDateMs === undefined || birthDateMs === undefined
    || (returnDate !== null && returnDateMs === undefined)
    || (deathDeterminationDate !== null && deathDeterminationMs === undefined)
    || kidnappingFacts.lawEnforcementPresumesNonFamilyKidnapping === null) {
    return {
      classification: 'needs_review',
      reasons: ['Valid kidnapping/birth/return dates and a law-enforcement nonfamily-kidnapping presumption are required.'],
    };
  }
  if (kidnappingFacts.lawEnforcementPresumesNonFamilyKidnapping === false) {
    return null;
  }
  if (returnDate !== null && deathDeterminationDate !== null) {
    return {
      classification: 'needs_review',
      reasons: [KIDNAPPING_RETURN_DEATH_DETERMINATION_REVIEW_REASON],
    };
  }
  if (kidnappingDateMs < birthDateMs
    || (returnDateMs !== undefined && returnDateMs < kidnappingDateMs)
    || (deathDeterminationMs !== undefined && deathDeterminationMs < kidnappingDateMs)) {
    return {
      classification: 'needs_review',
      reasons: ['The kidnapping date must follow birth and any return date must not precede kidnapping.'],
    };
  }
  const kidnappingYear = Number(kidnappingDate.slice(0, 4));
  const returnYear = returnDate === null ? undefined : Number(returnDate.slice(0, 4));
  const lastTreatmentTaxYear = getKidnappedChildTreatmentLastTaxYear(birthDate, deathDeterminationDate);
  if (lastTreatmentTaxYear === null) {
    return {
      classification: 'needs_review',
      reasons: ['A valid death-determination date on or after birth is required when one is reported.'],
    };
  }
  if (kidnappingYear < 2024 || kidnappingYear > 2026) {
    return {
      classification: 'needs_review',
      reasons: ['An exact-year authority is not retained for the kidnapping event year.'],
    };
  }
  const kidnappingYearStartMs = dateToUtcMs(`${kidnappingYear}-01-01`);
  if (kidnappingYearStartMs === undefined) {
    return {
      classification: 'needs_review',
      reasons: ['The kidnapping-year calendar could not be determined for the pre-event qualifying-relative review.'],
    };
  }
  if (Math.floor((kidnappingDateMs - kidnappingYearStartMs) / (24 * 60 * 60 * 1_000)) === 0) {
    return {
      classification: 'not_qualified',
      reasons: ['There is no pre-kidnapping portion of the tax year on January 1, so the qualifying-relative carryover predicate is not met.'],
    };
  }
  if (facts.taxYear < kidnappingYear) {
    return null;
  }
  if (facts.taxYear > lastTreatmentTaxYear) {
    const determinationYear = deathDeterminationDate === null ? undefined : Number(deathDeterminationDate.slice(0, 4));
    if (determinationYear !== undefined
      && facts.taxYear > determinationYear
      && returnDate === null) {
      return {
        classification: 'not_qualified',
        reasons: [`The kidnapped-child qualifying-relative rule ended after death was determined in ${determinationYear}; it does not carry into a later tax year.`],
      };
    }
    return null;
  }
  if (dependent.dateOfDeath != null || dependent.wasAliveAtTaxYearEnd === false) {
    return {
      classification: 'needs_review',
      reasons: ['A date of death or deceased-by-year-end record requires the distinct statutory determination-of-death date before applying the kidnapping duration.'],
    };
  }
  if (dependent.wasAliveAtTaxYearEnd !== true) {
    return {
      classification: 'needs_review',
      reasons: ['Year-end liveness is required before applying the missing-child qualifying-relative rule.'],
    };
  }
  if (returnYear !== undefined && facts.taxYear > returnYear) return null;

  if (facts.taxYear === returnYear
    && dependent.qualifyingRelativeKidnappingReturnPeriodReviewed !== true) {
    return {
      classification: 'needs_review',
      reasons: ['Independent review must establish all qualifying-relative tests for the portion of the return year after the child returned.'],
    };
  }
  if (dependent.qualifyingRelativeKidnappingPrePeriodReviewed !== true) {
    return {
      classification: 'needs_review',
      reasons: ['Independent review must establish all qualifying-relative tests for the portion of the kidnapping year before the child was kidnapped.'],
    };
  }
  const citizenship = isEligibleCitizenship(dependent.citizenship);
  if (dependent.relationshipValidUnderLocalLaw === null
    || citizenship === null
    || dependent.hasValidTaxpayerIdentification === null
    || dependent.isDesignatedClaimantUnderMultipleSupportAgreement === null
    || dependent.filedJointReturn === null
    || (dependent.filedJointReturn === true && dependent.jointReturnOnlyForRefund === null)) {
    return {
      classification: 'needs_review',
      reasons: ['The independent kidnapped-child finding does not replace local-law relationship, citizenship, identification, joint-return, or multiple-support dependent limitations.'],
    };
  }
  if (dependent.relationshipValidUnderLocalLaw === false
    || citizenship === false
    || dependent.hasValidTaxpayerIdentification === false
    || dependent.isDesignatedClaimantUnderMultipleSupportAgreement === true
    || (dependent.filedJointReturn === true && dependent.jointReturnOnlyForRefund === false)) {
    return {
      classification: 'not_qualified',
      reasons: ['The dependent fails a separate dependent eligibility test that the kidnapped-child qualifying-relative rule does not waive.'],
    };
  }
  return {
    classification: 'qualifying_relative',
    reasons: [
      'The child met all qualifying-relative tests in the reviewed pre-kidnapping portion and the kidnapped-child rule carries qualifying-relative status through the missing period.',
      ...(facts.taxYear === returnYear
        ? ['The child also met all qualifying-relative tests in the reviewed post-return portion of the return year.']
        : []),
    ],
  };
}

function evaluateKidnappedChildFilingStatusReview(
  dependent: FamilyDependentFacts,
  facts: FederalFamilyFacts,
  residency: ReturnType<typeof evaluateQualifyingChildResidency>,
  filingStatus: 'head_of_household' | 'qualifying_surviving_spouse',
): boolean | null | undefined {
  const kidnappingFacts = dependent.qualifyingChildKidnappingFacts ?? null;
  if (dependent.qualifyingChildResidencyException !== 'kidnapping' && kidnappingFacts === null) return undefined;
  if (dependent.qualifyingChildResidencyException !== 'kidnapping') return null;
  if (facts.taxYear !== 2024 && facts.taxYear !== 2025 && facts.taxYear !== 2026) return null;
  if (!kidnappingFacts) return null;

  const kidnappingDate = kidnappingFacts.kidnappingDate;
  const birthDate = dependent.dateOfBirth;
  const kidnappingDateMs = kidnappingDate === null ? undefined : dateToUtcMs(kidnappingDate);
  const birthDateMs = birthDate === null ? undefined : dateToUtcMs(birthDate);
  const returnDate = kidnappingFacts.returnDate;
  const returnDateMs = returnDate === null ? undefined : dateToUtcMs(returnDate);
  const deathDeterminationDate = kidnappingFacts.deathDeterminationDate ?? null;
  const deathDeterminationMs = deathDeterminationDate === null ? undefined : dateToUtcMs(deathDeterminationDate);
  if (kidnappingDateMs === undefined || birthDateMs === undefined
    || (returnDate !== null && returnDateMs === undefined)
    || (deathDeterminationDate !== null && deathDeterminationMs === undefined)
    || kidnappingDateMs < birthDateMs
    || (returnDateMs !== undefined && returnDateMs < kidnappingDateMs)
    || (deathDeterminationMs !== undefined && deathDeterminationMs < kidnappingDateMs)) return null;

  const kidnappingYear = Number(kidnappingDate!.slice(0, 4));
  const returnYear = returnDate === null ? undefined : Number(returnDate.slice(0, 4));
  const lastTreatmentTaxYear = getKidnappedChildTreatmentLastTaxYear(birthDate, deathDeterminationDate);
  if (lastTreatmentTaxYear === null) return null;
  if (kidnappingYear !== 2024 && kidnappingYear !== 2025 && kidnappingYear !== 2026) return null;
  if (kidnappingFacts.lawEnforcementPresumesNonFamilyKidnapping !== false
    && returnDate !== null && deathDeterminationDate !== null) return null;
  if (facts.taxYear < kidnappingYear || facts.taxYear > lastTreatmentTaxYear
    || (returnYear !== undefined && facts.taxYear > returnYear)) return undefined;
  if (kidnappingFacts.lawEnforcementPresumesNonFamilyKidnapping === false) return undefined;
  if (kidnappingFacts.lawEnforcementPresumesNonFamilyKidnapping !== true
    || dependent.qualifyingChildKidnappingEvidenceReviewed !== true
    || dependent.dateOfDeath != null
    || dependent.wasAliveAtTaxYearEnd !== true) return null;
  if (residency.status === 'not_met') return false;
  if (residency.status !== 'met') return null;

  const reviewed = filingStatus === 'head_of_household'
    ? dependent.qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed
    : dependent.qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed;
  return typeof reviewed === 'boolean' ? reviewed : null;
}

function resolveDependent(
  dependent: FamilyDependentFacts,
  facts: FederalFamilyFacts,
  taxpayerAge: FamilyAgeDetermination,
  spouseAge: FamilyAgeDetermination | undefined,
): DependentDetermination {
  const qualifyingChildBase = evaluateQualifyingChild(dependent, facts, taxpayerAge, spouseAge);
  let qualifyingChildTiebreaker: QualifyingChildTiebreakerResult | null = null;
  const usesSection152e = dependent.qualifyingChildResidencyException === 'divorced_or_separated_parents'
    || dependent.qualifyingChildSection152eFacts != null;
  const qualifyingChildSection152e = usesSection152e
    ? resolveQualifyingChildSection152e({
      taxYear: facts.taxYear,
      facts: dependent.qualifyingChildSection152eFacts ?? null,
    })
    : null;
  let qualifyingChildClassification: ReturnType<typeof evaluateQualifyingChild>['classification'] = qualifyingChildBase.classification;
  let qualifyingChildReasons = qualifyingChildBase.reasons;

  if (dependent.isQualifyingChildOfAnotherTaxpayer === true
    && (qualifyingChildBase.classification === 'qualifying_child'
      || (qualifyingChildBase.classification === 'needs_review'
        && dependent.qualifyingChildResidencyException === 'divorced_or_separated_parents'))) {
    if (usesSection152e) {
      qualifyingChildClassification = 'needs_review';
      qualifyingChildReasons = [qualifyingChildSection152e?.reason
        ?? 'The divorced/separated-parent claim is governed by IRC § 152(e), not the ordinary § 152(c)(4) tiebreaker.'];
    } else {
      const tiebreaker = resolveFamilyQualifyingChildTiebreaker(dependent, facts);
      qualifyingChildTiebreaker = tiebreaker;
      if (tiebreaker.status === 'needs_review') {
        qualifyingChildClassification = 'needs_review';
        qualifyingChildReasons = [tiebreaker.reason];
      } else if (tiebreaker.currentTaxpayerMayTreatChildAsQualifyingChild === true) {
        qualifyingChildClassification = 'qualifying_child';
        qualifyingChildReasons = [tiebreaker.reason];
      } else {
        qualifyingChildClassification = 'not_qualified';
        qualifyingChildReasons = [tiebreaker.reason];
      }
    }
  }

  const qualifyingChild = {
    ...qualifyingChildBase,
    classification: qualifyingChildClassification,
    reasons: qualifyingChildReasons,
  };
  const qualifyingRelative = evaluateQualifyingRelative(dependent, facts, qualifyingChildBase);
  let classification: DependentClassification = qualifyingChild.classification === 'qualifying_child'
    ? 'qualifying_child'
    : qualifyingRelative.classification === 'qualifying_relative'
      ? 'qualifying_relative'
      : qualifyingChild.classification === 'needs_review' || qualifyingRelative.classification === 'needs_review'
        ? 'needs_review'
        : 'not_qualified';
  if (qualifyingChildSection152e?.status === 'applies') classification = 'needs_review';

  const reasons = qualifyingChildSection152e?.status === 'applies'
    ? [
      qualifyingChildSection152e.reason,
      'The other qualifying-child and dependent tests, plus tax-year return composition, must be resolved separately.',
    ]
    : classification === 'qualifying_child'
    ? qualifyingChild.reasons
    : classification === 'qualifying_relative'
      ? qualifyingRelative.reasons
      : [...qualifyingChild.reasons, ...qualifyingRelative.reasons];
  const residencyNights = dependent.residencyNightsWithTaxpayer;
  const residencyPeriodDays = qualifyingChildResidencyPeriodDays(dependent, facts.taxYear);
  const ordinaryHomeOfTaxpayerMoreThanHalf: boolean | null = residencyNights !== null
    && residencyPeriodDays !== undefined
    && residencyNights <= residencyPeriodDays
    && residencyNights > residencyPeriodDays / 2;
  const kidnappedChildHohReview = evaluateKidnappedChildFilingStatusReview(
    dependent,
    facts,
    qualifyingChildBase.residency,
    'head_of_household',
  );
  const homeOfTaxpayerMoreThanHalf: boolean | null = dependent.qualifyingChildResidencyException === 'temporary_absence'
    || dependent.qualifyingChildResidencyException === 'required_birth_hospital_stay'
    ? qualifyingChildBase.residency.headOfHouseholdPeriodStatus === 'met'
      ? true
      : qualifyingChildBase.residency.headOfHouseholdPeriodStatus === 'not_met'
        ? false
        : null
    : dependent.qualifyingChildResidencyException === 'kidnapping'
      ? ordinaryHomeOfTaxpayerMoreThanHalf === true
        ? true
        : kidnappedChildHohReview !== undefined
          ? kidnappedChildHohReview
          : qualifyingChildBase.residency.headOfHouseholdPeriodStatus === 'met'
            ? true
            : qualifyingChildBase.residency.headOfHouseholdPeriodStatus === 'not_met'
              ? false
              : null
      : classification === 'qualifying_child' || ordinaryHomeOfTaxpayerMoreThanHalf;
  // A qualifying child may meet the residency test through the statutory
  // adoption/foster-placement period even when the ordinary calendar-year
  // count is below half. Carry that already-resolved test into HOH eligibility.
  const custodialParentRetainsHohPath = qualifyingChildSection152e?.status === 'applies'
    && qualifyingChildSection152e.currentTaxpayerRole === 'custodial_parent'
    && qualifyingChildBase.classification === 'qualifying_child';
  const qualifyingPerson = qualifyingChildSection152e?.status === 'applies'
    && qualifyingChildSection152e.currentTaxpayerRole === 'noncustodial_parent'
    ? false
    : custodialParentRetainsHohPath
      ? true
    : kidnappedChildHohReview === true
      ? QUALIFYING_PERSON_RELATIONSHIPS.has(dependent.relationship)
    : classification === 'qualifying_child'
    ? homeOfTaxpayerMoreThanHalf
    : classification === 'qualifying_relative'
      ? dependent.relationship === 'parent' || (QUALIFYING_PERSON_RELATIONSHIPS.has(dependent.relationship) && homeOfTaxpayerMoreThanHalf)
      : classification === 'needs_review'
        ? null
        : false;
  const kidnappedChildQssReview = evaluateKidnappedChildFilingStatusReview(
    dependent,
    facts,
    qualifyingChildBase.residency,
    'qualifying_surviving_spouse',
  );
  const isQssChildRelationship = QUALIFYING_SURVIVING_SPOUSE_CHILD_RELATIONSHIPS.has(dependent.relationship);
  const canClaimQssChildAsDependent = classification === 'qualifying_child'
    || classification === 'qualifying_relative';
  const survivingSpouseChild = !isQssChildRelationship
    ? false
    : kidnappedChildQssReview === true
      ? true
      : canClaimQssChildAsDependent && qualifyingChildBase.residency.wholeHomePeriodStatus === 'met'
        ? true
        : kidnappedChildQssReview !== undefined
          ? kidnappedChildQssReview
          : classification === 'needs_review' || qualifyingChildBase.residency.wholeHomePeriodStatus === 'needs_review'
            ? null
            : false;

  return {
    dependentId: dependent.id,
    classification,
    reasons,
    isQualifyingPersonForHeadOfHousehold: qualifyingPerson,
    isQualifyingChildForSurvivingSpouse: survivingSpouseChild,
    qualifyingChildTiebreaker,
    qualifyingChildSection152e,
  };
}

function resolveFamilyQualifyingChildTiebreaker(
  dependent: FamilyDependentFacts,
  facts: FederalFamilyFacts,
): QualifyingChildTiebreakerResult {
  if (dependent.qualifyingChildResidencyException === 'divorced_or_separated_parents') {
    return {
      status: 'needs_review',
      currentTaxpayerMayTreatChildAsQualifyingChild: null,
      benefitScope: QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE,
      reason: 'The divorced/separated-parent release under IRC §152(e) is a separate rule from the ordinary multiple-taxpayer tiebreaker and needs its own custody, release, and benefit-scope facts.',
    };
  }
  if (dependent.qualifyingChildResidencyException === 'kidnapping'
    || dependent.qualifyingChildKidnappingFacts != null) {
    return {
      status: 'needs_review',
      currentTaxpayerMayTreatChildAsQualifyingChild: null,
      benefitScope: QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE,
      reason: 'The kidnapped-child residency exception is not yet reconciled to each competing return’s IRC §152(c)(4) custody-night totals and benefit-specific treatment.',
    };
  }
  if ((dependent.qualifyingChildTemporaryAbsencePeriods?.length ?? 0) > 0) {
    return {
      status: 'needs_review',
      currentTaxpayerMayTreatChildAsQualifyingChild: null,
      benefitScope: QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE,
      reason: 'Temporary-absence nights are not yet reconciled to each competing return’s IRC §152(c)(4) custody-night totals.',
    };
  }

  const jointReturn = facts.marital.filesJointReturn;
  const taxpayerIsParent = dependent.isTaxpayerBiologicalOrAdoptiveParent ?? null;
  const spouseIsParent = dependent.isSpouseBiologicalOrAdoptiveParent ?? null;
  if (jointReturn === null || taxpayerIsParent === null || (jointReturn && spouseIsParent === null)) {
    return {
      status: 'needs_review',
      currentTaxpayerMayTreatChildAsQualifyingChild: null,
      benefitScope: QUALIFYING_CHILD_TIEBREAKER_BENEFIT_SCOPE,
      reason: 'Current-return biological/adoptive parent status and joint-return facts are required for the qualifying-child tiebreaker.',
    };
  }

  const currentParentCount = Number(taxpayerIsParent) + (jointReturn ? Number(spouseIsParent) : 0);
  const currentJointReturnOfBothParents = jointReturn && currentParentCount === 2;
  const currentNights = dependent.qualifyingChildTiebreakerNightsWithTaxpayer ?? null;

  return resolveQualifyingChildTiebreaker({
    taxYear: facts.taxYear,
    otherClaimantsInventoryComplete: dependent.qualifyingChildOtherClaimantsInventoryComplete ?? null,
    currentTaxpayer: {
      id: 'current-taxpayer-return',
      qualifiesAsQualifyingChild: true,
      parentCount: currentParentCount as 0 | 1 | 2,
      jointReturnOfBothParents: currentJointReturnOfBothParents,
      claimsChild: true,
      adjustedGrossIncomeDollars: facts.taxpayer.adjustedGrossIncomeDollars ?? null,
      nightsWithChild: currentNights,
    },
    otherClaimants: dependent.qualifyingChildOtherClaimants ?? null,
  });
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
    const dependentTaxpayerExceptionReviewed = facts.dependents.some((dependent) => (
      dependent.qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed === true
      && dependentResults.some((result) => result.dependentId === dependent.id
        && result.isQualifyingPersonForHeadOfHousehold === true)
    ));
    if (!dependentTaxpayerExceptionReviewed) {
      return { status: 'needs_review', blocker: 'Dependent-taxpayer exceptions require a dedicated head-of-household analysis.' };
    }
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
  if (!dependentResults.some((dependent) => dependent.isQualifyingChildForSurvivingSpouse === true)) {
    if (dependentResults.some((dependent) => dependent.isQualifyingChildForSurvivingSpouse === null)) {
      return { status: 'needs_review', blocker: 'Qualifying child status is incomplete for surviving-spouse eligibility.' };
    }
    return { status: 'ineligible', blocker: 'No qualifying child or stepchild lived in the home for the entire applicable period.' };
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
  if (hoh.status === 'needs_review' && survivingSpouse.status !== 'eligible' && hoh.blocker) blockers.push(hoh.blocker);
  if (survivingSpouse.status === 'needs_review' && survivingSpouse.blocker) blockers.push(survivingSpouse.blocker);
  if (dependentResults.some((dependent) => dependent.classification === 'needs_review')) {
    blockers.push('At least one dependent’s eligibility facts are incomplete.');
  }

  let eligibleFilingStatuses: FamilyFilingStatus[] = [];
  let preferred: FamilyFilingStatus | undefined;

  if (marital.status === 'unmarried') {
    if (survivingSpouse.status === 'eligible') {
      eligibleFilingStatuses = [
        'qualifying_surviving_spouse',
        ...(hoh.status === 'eligible' ? ['head_of_household' as const] : []),
        'single',
      ];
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
  const isQualifyingSurvivingSpouse = resolution.filingStatus === 'qualifying_surviving_spouse';
  // QSS uses joint rates and the joint basic deduction, but several Form 1040
  // provisions explicitly list QSS with a different threshold/status group.
  const additionalMedicareThresholdCents = isQualifyingSurvivingSpouse
    ? rules.payrollTax.additionalMedicareThresholds.single * 100
    : rules.payrollTax.additionalMedicareThresholds[scheduleStatus] * 100;
  const netInvestmentIncomeTaxThresholdCents = rules.payrollTax.additionalMedicareThresholds[scheduleStatus] * 100;
  const childTaxCreditPhaseoutStartCents = isQualifyingSurvivingSpouse
    ? rules.childTaxCredit.phaseoutStart.single * 100
    : rules.childTaxCredit.phaseoutStart[scheduleStatus] * 100;
  const saversCreditStatus = isQualifyingSurvivingSpouse ? 'single' : scheduleStatus;
  const trace = createFamilyTrace(facts, [
    { key: 'resolvedFilingStatus', label: 'Resolved filing status', displayValue: resolution.filingStatus },
    { key: 'downstreamFilingStatus', label: 'Federal rule schedule status', displayValue: scheduleStatus },
    { key: 'additionalStandardDeductionBoxes', label: 'Age/blind standard-deduction boxes', displayValue: additionalBoxCount },
    { key: 'additionalStandardDeduction', label: 'Additional standard deduction', amountCents: additionalStandardDeductionCents },
    { key: 'standardDeduction', label: 'Standard deduction', amountCents: standardDeductionCents },
    { key: 'additionalMedicareThreshold', label: 'Form 8959 Additional Medicare threshold', amountCents: additionalMedicareThresholdCents },
    { key: 'netInvestmentIncomeTaxThreshold', label: 'Form 8960 NIIT threshold', amountCents: netInvestmentIncomeTaxThresholdCents },
    { key: 'childTaxCreditPhaseoutStart', label: 'Schedule 8812 CTC phaseout start', amountCents: childTaxCreditPhaseoutStartCents },
  ], filingStatusMapping ? [filingStatusMapping] : []);

  return {
    status: 'supported',
    engineFilingStatus: scheduleStatus,
    filingStatusMapping,
    standardDeductionCents,
    additionalStandardDeductionCents,
    ordinaryIncomeFirstBracketLimitCents: (rules.ordinaryIncomeBrackets[scheduleStatus][0]?.limit ?? 0) * 100,
    capitalGainsZeroRateLimitCents: rules.capitalGains[scheduleStatus].zeroRateLimit * 100,
    additionalMedicareThresholdCents,
    netInvestmentIncomeTaxThresholdCents,
    childTaxCreditPhaseoutStartCents,
    eitcNoChildrenPhaseoutEndCents: noChildrenEitc.phaseoutEnd[scheduleStatus === 'married_jointly' && !isQualifyingSurvivingSpouse ? 'married_jointly' : 'other'] * 100,
    amtExemptionCents: rules.amt.exemption[scheduleStatus] * 100,
    saversCreditTopTierMaxAgiCents: (rules.saversCredit.tiers[0]?.maxAgi[saversCreditStatus] ?? 0) * 100,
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
