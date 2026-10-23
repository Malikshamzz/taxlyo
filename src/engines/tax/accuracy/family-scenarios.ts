import { createDeterministicFingerprint, deepFreeze } from './integrity';
import { FEDERAL_FAMILY_FIXTURE_FINGERPRINTS } from './family-fixture-fingerprints';
import {
  propagateFederalFamilyStatus,
  resolveFederalFamilyStatus,
  type DependentClassification,
  type FamilyDependentFacts,
  type FamilyFilingStatus,
  type FederalFamilyFacts,
  type FederalFamilyStatusResolution,
  type FederalFilingStatusPropagation,
} from './family-status';
import { getFederalFamilyRuleIds, getTaxAccuracyRule } from './rule-registry';

export type FederalFamilyScenarioCategory =
  | 'filing-status'
  | 'dependency'
  | 'head-of-household'
  | 'surviving-spouse'
  | 'age'
  | 'boundary';

export interface FederalFamilyScenarioExpected {
  resolutionStatus: 'resolved' | 'needs_review' | 'unsupported';
  filingStatus?: FamilyFilingStatus;
  taxpayerAge65?: boolean;
  dependentClassifications?: Readonly<Record<string, DependentClassification>>;
  propagation?: {
    status: 'supported' | 'unsupported';
    engineFilingStatus?: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household';
    standardDeductionCents?: number;
    additionalStandardDeductionCents?: number;
  };
}

export interface FederalFamilyGoldenScenario {
  id: string;
  baseScenarioId?: string;
  schemaVersion: '1.0';
  revision: number;
  title: string;
  taxYear: 2024 | 2025 | 2026;
  jurisdiction: 'US-FEDERAL';
  category: FederalFamilyScenarioCategory;
  facts: FederalFamilyFacts;
  expected: FederalFamilyScenarioExpected;
  requiredRuleIds: readonly string[];
  authorityIds: readonly string[];
  classification: 'normal' | 'boundary' | 'invalid_or_ineligible';
  boundary?: {
    dimension: string;
    relation: 'below' | 'exact' | 'above' | 'zero' | 'maximum' | 'invalid';
    threshold: string;
  };
  tags: readonly string[];
  fixtureFingerprint: string;
}

export interface FederalFamilyScenarioRunResult {
  scenarioId: string;
  passed: boolean;
  differences: readonly string[];
  resolution: FederalFamilyStatusResolution;
  propagation: FederalFilingStatusPropagation;
}

type FactsOverrides = {
  taxpayer?: Partial<FederalFamilyFacts['taxpayer']>;
  spouse?: FederalFamilyFacts['spouse'];
  marital?: Partial<FederalFamilyFacts['marital']>;
  household?: Partial<FederalFamilyFacts['household']>;
  dependents?: readonly FamilyDependentFacts[];
  requestedFilingStatus?: FamilyFilingStatus;
};

const BASE_TAXPAYER = {
  dateOfBirth: '1991-06-15',
  isBlind: false,
  citizenship: 'us_citizen',
  canBeClaimedAsDependent: false,
  hasValidTaxpayerIdentification: true,
  hasValidSocialSecurityNumber: true,
} as const;

const BASE_MARITAL = {
  maritalStatusAtYearEnd: 'unmarried',
  spouseDeathDate: null,
  remarriageDate: null,
  filesJointReturn: false,
  livedApartFromSpouseLastSixMonths: false,
  spouseWasNonresidentAlien: false,
  electedToTreatNonresidentSpouseAsResident: false,
  spouseItemizesDeductions: false,
  eligibleToFileJointInYearOfSpouseDeath: null,
} as const;

function factsFor(taxYear: 2024 | 2025 | 2026, overrides: FactsOverrides = {}): FederalFamilyFacts {
  return {
    taxYear,
    jurisdiction: { country: 'US' },
    taxpayer: { ...BASE_TAXPAYER, ...overrides.taxpayer },
    spouse: overrides.spouse ?? null,
    marital: { ...BASE_MARITAL, ...overrides.marital },
    household: {
      taxpayerPaidHomeCostsCents: null,
      totalHomeCostsCents: null,
      ...overrides.household,
    },
    dependents: overrides.dependents ?? [],
    requestedFilingStatus: overrides.requestedFilingStatus,
  };
}

function spouse(dateOfBirth = '1992-05-20', isBlind = false) {
  return {
    dateOfBirth,
    isBlind,
    citizenship: 'us_citizen' as const,
    hasValidTaxpayerIdentification: true,
    hasValidSocialSecurityNumber: true,
  };
}

function dependent(
  id: string,
  overrides: Partial<FamilyDependentFacts> = {},
): FamilyDependentFacts {
  return {
    id,
    relationship: 'son',
    dateOfBirth: '2015-06-10',
    // Golden scenarios model an affirmatively alive household member unless a
    // death-year case overrides this fact. Persisted profiles keep NULL as
    // unresolved and therefore remain blocked until the fact is supplied.
    wasAliveAtTaxYearEnd: true,
    // These controlled fixtures explicitly rule out special residency
    // exceptions unless a scenario names one; live profile NULLs stay open.
    qualifyingChildResidencyException: 'none',
    citizenship: 'us_citizen',
    residencyNightsWithTaxpayer: 365,
    isFullTimeStudent: false,
    fullTimeStudentMonths: 0,
    isPermanentlyAndTotallyDisabled: false,
    totalSupportCents: 1_000_000,
    supportProvidedByTaxpayerCents: 900_000,
    supportProvidedByMemberCents: 0,
    grossIncomeCents: 0,
    filedJointReturn: false,
    jointReturnOnlyForRefund: false,
    hasValidTaxpayerIdentification: true,
    relationshipValidUnderLocalLaw: true,
    isQualifyingChildOfAnotherTaxpayer: false,
    isDesignatedClaimantUnderMultipleSupportAgreement: false,
    ...overrides,
  };
}

function qualifyingParent(id = 'parent', overrides: Partial<FamilyDependentFacts> = {}) {
  return dependent(id, {
    relationship: 'parent',
    dateOfBirth: '1950-06-15',
    residencyNightsWithTaxpayer: 0,
    isFullTimeStudent: false,
    fullTimeStudentMonths: 0,
    ...overrides,
  });
}

function homeCosts(paid = 600_000, total = 1_000_000) {
  return { taxpayerPaidHomeCostsCents: paid, totalHomeCostsCents: total };
}

function expectedPropagation(
  engineFilingStatus: NonNullable<FederalFamilyScenarioExpected['propagation']>['engineFilingStatus'],
  standardDeductionCents: number,
  additionalStandardDeductionCents = 0,
): FederalFamilyScenarioExpected['propagation'] {
  return {
    status: 'supported',
    engineFilingStatus,
    standardDeductionCents,
    additionalStandardDeductionCents,
  };
}

function expectedResolved(
  filingStatus: FamilyFilingStatus,
  propagation: FederalFamilyScenarioExpected['propagation'],
  options: Omit<FederalFamilyScenarioExpected, 'resolutionStatus' | 'filingStatus' | 'propagation'> = {},
): FederalFamilyScenarioExpected {
  return {
    resolutionStatus: 'resolved',
    filingStatus,
    propagation,
    ...options,
  };
}

function authoritiesFor(taxYear: 2024 | 2025 | 2026): readonly string[] {
  const authorities = [
    'usc.26.7703.marital-status',
    'usc.26.2.filing-status-special-rules',
    'usc.26.152.dependents',
    'usc.26.63.additional-standard-deduction',
    'irs.pub.501.filing-status-dependents',
    `irs.rev-proc.${taxYear}.inflation-adjustments`,
  ];
  if (taxYear >= 2025) {
    authorities.push(
      'irs.pub.554.enhanced-senior-deduction',
      'irs.schedule-1-a.2025.enhanced-senior-deduction',
    );
  }
  return authorities;
}

type ScenarioDraft = Omit<FederalFamilyGoldenScenario, 'schemaVersion' | 'revision' | 'requiredRuleIds' | 'authorityIds' | 'fixtureFingerprint'>;

function makeScenario(draft: ScenarioDraft): FederalFamilyGoldenScenario {
  const scenario = {
    ...draft,
    schemaVersion: '1.0' as const,
    revision: 1,
    requiredRuleIds: getFederalFamilyRuleIds(draft.taxYear),
    authorityIds: authoritiesFor(draft.taxYear),
  };
  const fixtureFingerprint = (FEDERAL_FAMILY_FIXTURE_FINGERPRINTS as Readonly<Record<string, string>>)[draft.id];
  if (!fixtureFingerprint) {
    throw new Error(`No checked-in fixture fingerprint is registered for family scenario ${draft.id}.`);
  }
  return deepFreeze({
    ...scenario,
    fixtureFingerprint,
  });
}

const SINGLE_STANDARD_2026 = 1_610_000;
const HOH_STANDARD_2026 = 2_415_000;
const JOINT_STANDARD_2026 = 3_220_000;
const SINGLE_AGE_BLIND_ADD_2026 = 205_000;
const MARRIED_AGE_BLIND_ADD_2026 = 165_000;

const child = (id = 'child', overrides: Partial<FamilyDependentFacts> = {}) => dependent(id, overrides);
const marriedJoint = (options: FactsOverrides = {}) => factsFor(2026, {
  ...options,
  spouse: options.spouse ?? spouse(),
  marital: { maritalStatusAtYearEnd: 'married', filesJointReturn: true, ...options.marital },
});
const marriedSeparate = (options: FactsOverrides = {}) => factsFor(2026, {
  ...options,
  spouse: options.spouse ?? spouse(),
  marital: { maritalStatusAtYearEnd: 'married', filesJointReturn: false, spouseItemizesDeductions: false, ...options.marital },
});
const hoh = (dependents: readonly FamilyDependentFacts[] = [child()], overrides: FactsOverrides = {}) => factsFor(2026, {
  ...overrides,
  dependents,
  household: { ...homeCosts(), ...overrides.household },
});
const qss = (dependents: readonly FamilyDependentFacts[] = [child()], overrides: FactsOverrides = {}) => factsFor(2026, {
  ...overrides,
  dependents,
  household: { ...homeCosts(), ...overrides.household },
  marital: {
    maritalStatusAtYearEnd: 'widowed',
    spouseDeathDate: '2025-06-15',
    eligibleToFileJointInYearOfSpouseDeath: true,
    ...overrides.marital,
  },
});

const BASE_SCENARIOS: readonly FederalFamilyGoldenScenario[] = [
  makeScenario({ id: 'FED-FAM-001', title: 'Single taxpayer, age 35, never married, no dependents', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: factsFor(2026), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['single', 'no-dependents'] }),
  makeScenario({ id: 'FED-FAM-002', title: 'Single taxpayer, age 35, no income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: factsFor(2026), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['single', 'zero-income'] }),
  makeScenario({ id: 'FED-FAM-003', title: 'Single taxpayer with W-2 income only', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: factsFor(2026), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['single', 'w2'] }),
  makeScenario({ id: 'FED-FAM-004', title: 'Single taxpayer with Schedule C income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: factsFor(2026), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['single', 'schedule-c'] }),
  makeScenario({ id: 'FED-FAM-005', title: 'Single taxpayer with investment income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: factsFor(2026), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['single', 'investment-income'] }),
  makeScenario({ id: 'FED-FAM-006', title: 'No-income taxpayer with a qualifying dependent', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: hoh([child('fam006-child')]), expected: expectedResolved('head_of_household', expectedPropagation('head_of_household', HOH_STANDARD_2026), { dependentClassifications: { 'fam006-child': 'qualifying_child' } }), classification: 'normal', tags: ['no-income', 'qualifying-dependent', 'income-independent'] }),
  makeScenario({ id: 'FED-FAM-007', title: 'Taxpayer legally married on December 31', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedJoint(), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['married-at-year-end'] }),
  makeScenario({ id: 'FED-FAM-008', title: 'Taxpayer married during tax year and still married December 31', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedJoint(), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['married-during-year'] }),
  makeScenario({ id: 'FED-FAM-009', title: 'Married taxpayer, spouse has no income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedJoint(), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['married', 'spouse-zero-income'] }),
  makeScenario({ id: 'FED-FAM-010', title: 'Married taxpayer, spouse has zero taxable income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedSeparate(), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['married', 'mfs', 'spouse-zero-income'] }),

  makeScenario({ id: 'FED-FAM-011', title: 'MFJ, both spouses have W-2 income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedJoint(), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['mfj', 'w2'] }),
  makeScenario({ id: 'FED-FAM-012', title: 'MFJ, only spouse A has income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedJoint(), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['mfj', 'one-income'] }),
  makeScenario({ id: 'FED-FAM-013', title: 'MFJ, only spouse B has income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedJoint(), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['mfj', 'one-income'] }),
  makeScenario({ id: 'FED-FAM-014', title: 'MFJ, one spouse has W-2 and Schedule C income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedJoint(), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['mfj', 'w2', 'schedule-c'] }),
  makeScenario({ id: 'FED-FAM-015', title: 'MFJ, both spouses have Schedule C businesses', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedJoint(), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['mfj', 'schedule-c'] }),
  makeScenario({ id: 'FED-FAM-016', title: 'MFJ, investment income only', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedJoint(), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['mfj', 'investment-income'] }),
  makeScenario({ id: 'FED-FAM-017', title: 'MFJ with dependents', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'dependency', facts: marriedJoint({ dependents: [child('fam017-child')] }), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026), { dependentClassifications: { 'fam017-child': 'qualifying_child' } }), classification: 'normal', tags: ['mfj', 'dependent'] }),
  makeScenario({ id: 'FED-FAM-018', title: 'MFJ with no dependents', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedJoint(), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['mfj', 'no-dependents'] }),
  makeScenario({ id: 'FED-FAM-019', title: 'MFJ where one spouse is age 65 or older', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: marriedJoint({ taxpayer: { dateOfBirth: '1961-12-31' } }), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026 + MARRIED_AGE_BLIND_ADD_2026, MARRIED_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'normal', tags: ['mfj', 'age-65'] }),
  makeScenario({ id: 'FED-FAM-020', title: 'MFJ where both spouses are age 65 or older', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: marriedJoint({ taxpayer: { dateOfBirth: '1961-12-31' }, spouse: spouse('1960-01-01') }), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026 + (2 * MARRIED_AGE_BLIND_ADD_2026), 2 * MARRIED_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'normal', tags: ['mfj', 'both-age-65'] }),

  makeScenario({ id: 'FED-FAM-021', title: 'MFS, spouse has income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedSeparate(), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['mfs', 'spouse-income'] }),
  makeScenario({ id: 'FED-FAM-022', title: 'MFS, spouse has no income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedSeparate(), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['mfs', 'spouse-zero-income'] }),
  makeScenario({ id: 'FED-FAM-023', title: 'MFS with one dependent', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'dependency', facts: marriedSeparate({ dependents: [child('fam023-child')] }), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026), { dependentClassifications: { 'fam023-child': 'qualifying_child' } }), classification: 'normal', tags: ['mfs', 'dependent'] }),
  makeScenario({ id: 'FED-FAM-024', title: 'MFS with multiple dependents', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'dependency', facts: marriedSeparate({ dependents: [child('fam024-child-a'), child('fam024-child-b', { dateOfBirth: '2014-01-15' })] }), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026), { dependentClassifications: { 'fam024-child-a': 'qualifying_child', 'fam024-child-b': 'qualifying_child' } }), classification: 'normal', tags: ['mfs', 'multiple-dependents'] }),
  makeScenario({ id: 'FED-FAM-025', title: 'MFS with investment income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedSeparate(), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['mfs', 'investment-income'] }),
  makeScenario({ id: 'FED-FAM-026', title: 'MFS with Schedule C income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedSeparate(), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['mfs', 'schedule-c'] }),
  makeScenario({ id: 'FED-FAM-027', title: 'MFS with capital gains', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedSeparate(), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['mfs', 'capital-gains'] }),
  makeScenario({ id: 'FED-FAM-028', title: 'MFS with retirement income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedSeparate(), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['mfs', 'retirement-income'] }),
  makeScenario({ id: 'FED-FAM-029', title: 'MFS taxpayer age 65 or older', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: marriedSeparate({ taxpayer: { dateOfBirth: '1961-12-31' } }), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026 + MARRIED_AGE_BLIND_ADD_2026, MARRIED_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'normal', tags: ['mfs', 'age-65'] }),
  makeScenario({ id: 'FED-FAM-030', title: 'MFS taxpayer with spouse living separately for part of year', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'filing-status', facts: marriedSeparate({ marital: { livedApartFromSpouseLastSixMonths: false } }), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026)), classification: 'normal', tags: ['mfs', 'living-apart'] }),

  makeScenario({ id: 'FED-FAM-031', title: 'Unmarried taxpayer with qualifying child', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'head-of-household', facts: hoh([child('fam031-child')]), expected: expectedResolved('head_of_household', expectedPropagation('head_of_household', HOH_STANDARD_2026), { dependentClassifications: { 'fam031-child': 'qualifying_child' } }), classification: 'normal', tags: ['hoh', 'qualifying-child'] }),
  makeScenario({ id: 'FED-FAM-032', title: 'Unmarried taxpayer with qualifying relative', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'head-of-household', facts: hoh([qualifyingParent('fam032-parent')]), expected: expectedResolved('head_of_household', expectedPropagation('head_of_household', HOH_STANDARD_2026), { dependentClassifications: { 'fam032-parent': 'qualifying_relative' } }), classification: 'normal', tags: ['hoh', 'qualifying-relative'] }),
  makeScenario({ id: 'FED-FAM-033', title: 'Taxpayer supports household but has no qualifying person', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'head-of-household', facts: factsFor(2026, { household: homeCosts() }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026)), classification: 'invalid_or_ineligible', tags: ['hoh', 'no-qualifying-person'] }),
  makeScenario({ id: 'FED-FAM-034', title: 'Taxpayer provides more than half of household costs', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'head-of-household', facts: hoh([child('fam034-child')], { household: homeCosts(600_000, 1_000_000) }), expected: expectedResolved('head_of_household', expectedPropagation('head_of_household', HOH_STANDARD_2026)), classification: 'normal', tags: ['hoh', 'home-costs-above-half'] }),
  makeScenario({ id: 'FED-FAM-035', title: 'Taxpayer provides less than half of household costs', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'head-of-household', facts: hoh([child('fam035-child')], { household: homeCosts(499_999, 1_000_000) }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026)), classification: 'invalid_or_ineligible', tags: ['hoh', 'home-costs-below-half'] }),
  makeScenario({ id: 'FED-FAM-036', title: 'Qualifying child lives with taxpayer for required period', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'head-of-household', facts: hoh([child('fam036-child', { residencyNightsWithTaxpayer: 183 })]), expected: expectedResolved('head_of_household', expectedPropagation('head_of_household', HOH_STANDARD_2026), { dependentClassifications: { 'fam036-child': 'qualifying_child' } }), classification: 'normal', tags: ['hoh', 'residency-threshold'] }),
  makeScenario({ id: 'FED-FAM-037', title: 'Child below qualifying residency threshold', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'head-of-household', facts: hoh([child('fam037-child', { residencyNightsWithTaxpayer: 182 })]), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026)), classification: 'invalid_or_ineligible', tags: ['hoh', 'residency-below-threshold'] }),
  makeScenario({ id: 'FED-FAM-038', title: 'Taxpayer supports qualifying parent outside the home', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'head-of-household', facts: hoh([qualifyingParent('fam038-parent')]), expected: expectedResolved('head_of_household', expectedPropagation('head_of_household', HOH_STANDARD_2026), { dependentClassifications: { 'fam038-parent': 'qualifying_relative' } }), classification: 'normal', tags: ['hoh', 'parent-not-in-home'] }),
  makeScenario({ id: 'FED-FAM-039', title: 'Taxpayer supports parent who does not meet qualifying-person requirements', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'head-of-household', facts: hoh([qualifyingParent('fam039-parent', { grossIncomeCents: 530_000 })]), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026), { dependentClassifications: { 'fam039-parent': 'not_qualified' } }), classification: 'invalid_or_ineligible', tags: ['hoh', 'parent-gross-income-limit'] }),
  makeScenario({ id: 'FED-FAM-040', title: 'Head of household with Schedule C income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'head-of-household', facts: hoh([child('fam040-child')]), expected: expectedResolved('head_of_household', expectedPropagation('head_of_household', HOH_STANDARD_2026)), classification: 'normal', tags: ['hoh', 'schedule-c'] }),

  makeScenario({ id: 'FED-FAM-041', title: 'Spouse died during prior tax year, qualifying child exists', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'surviving-spouse', facts: qss([child('fam041-child')]), expected: expectedResolved('qualifying_surviving_spouse', expectedPropagation('married_jointly', JOINT_STANDARD_2026), { dependentClassifications: { 'fam041-child': 'qualifying_child' } }), classification: 'normal', tags: ['qss', 'prior-year-death'] }),
  makeScenario({ id: 'FED-FAM-042', title: 'Spouse died during prior tax year, no qualifying child', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'surviving-spouse', facts: qss([]), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026)), classification: 'invalid_or_ineligible', tags: ['qss', 'no-child'] }),
  makeScenario({ id: 'FED-FAM-043', title: 'Qualifying surviving spouse with W-2 income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'surviving-spouse', facts: qss([child('fam043-child')]), expected: expectedResolved('qualifying_surviving_spouse', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['qss', 'w2'] }),
  makeScenario({ id: 'FED-FAM-044', title: 'Qualifying surviving spouse with Schedule C income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'surviving-spouse', facts: qss([child('fam044-child')]), expected: expectedResolved('qualifying_surviving_spouse', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['qss', 'schedule-c'] }),
  makeScenario({ id: 'FED-FAM-045', title: 'Qualifying surviving spouse with investment income', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'surviving-spouse', facts: qss([child('fam045-child')]), expected: expectedResolved('qualifying_surviving_spouse', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'normal', tags: ['qss', 'investment-income'] }),
  makeScenario({ id: 'FED-FAM-046', title: 'Qualifying surviving spouse with dependent child', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'surviving-spouse', facts: qss([child('fam046-child')]), expected: expectedResolved('qualifying_surviving_spouse', expectedPropagation('married_jointly', JOINT_STANDARD_2026), { dependentClassifications: { 'fam046-child': 'qualifying_child' } }), classification: 'normal', tags: ['qss', 'dependent-child'] }),
  makeScenario({ id: 'FED-FAM-047', title: 'Attempted qualifying surviving spouse outside permitted years', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'surviving-spouse', facts: qss([child('fam047-child')], { marital: { spouseDeathDate: '2023-06-15' }, requestedFilingStatus: 'qualifying_surviving_spouse' }), expected: { resolutionStatus: 'needs_review', propagation: { status: 'unsupported' } }, classification: 'invalid_or_ineligible', tags: ['qss', 'outside-two-years', 'invalid-request'] }),
  makeScenario({ id: 'FED-FAM-048', title: 'Surviving spouse remarries', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'surviving-spouse', facts: marriedJoint({ marital: { remarriageDate: '2026-03-01' } }), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026)), classification: 'invalid_or_ineligible', tags: ['qss', 'remarried'] }),

  makeScenario({ id: 'FED-FAM-049', title: 'Taxpayer age 64', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: factsFor(2026, { taxpayer: { dateOfBirth: '1962-01-02' } }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026), { taxpayerAge65: false }), classification: 'normal', tags: ['age-64'] }),
  makeScenario({ id: 'FED-FAM-050', title: 'Taxpayer turns 65 during tax year', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: factsFor(2026, { taxpayer: { dateOfBirth: '1961-12-31' } }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026 + SINGLE_AGE_BLIND_ADD_2026, SINGLE_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'normal', tags: ['turns-65'] }),
  makeScenario({ id: 'FED-FAM-051', title: 'Taxpayer reaches age 65 on applicable statutory date', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: factsFor(2026, { taxpayer: { dateOfBirth: '1962-01-01' } }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026 + SINGLE_AGE_BLIND_ADD_2026, SINGLE_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'boundary', tags: ['age-65', 'statutory-date'] }),
  makeScenario({ id: 'FED-FAM-052', title: 'Taxpayer age 66', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: factsFor(2026, { taxpayer: { dateOfBirth: '1960-06-15' } }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026 + SINGLE_AGE_BLIND_ADD_2026, SINGLE_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'normal', tags: ['age-66'] }),
  makeScenario({ id: 'FED-FAM-053', title: 'Taxpayer age 67', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: factsFor(2026, { taxpayer: { dateOfBirth: '1959-06-15' } }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026 + SINGLE_AGE_BLIND_ADD_2026, SINGLE_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'normal', tags: ['age-67'] }),
  makeScenario({ id: 'FED-FAM-054', title: 'Taxpayer age 70', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: factsFor(2026, { taxpayer: { dateOfBirth: '1956-06-15' } }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026 + SINGLE_AGE_BLIND_ADD_2026, SINGLE_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'normal', tags: ['age-70'] }),
  makeScenario({ id: 'FED-FAM-055', title: 'MFJ where only spouse A is age 65 or older', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: marriedJoint({ taxpayer: { dateOfBirth: '1961-12-31' } }), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026 + MARRIED_AGE_BLIND_ADD_2026, MARRIED_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'normal', tags: ['mfj', 'one-age-65'] }),
  makeScenario({ id: 'FED-FAM-056', title: 'MFJ where both spouses are age 65 or older', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: marriedJoint({ taxpayer: { dateOfBirth: '1961-12-31' }, spouse: spouse('1960-12-31') }), expected: expectedResolved('married_jointly', expectedPropagation('married_jointly', JOINT_STANDARD_2026 + (2 * MARRIED_AGE_BLIND_ADD_2026), 2 * MARRIED_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'normal', tags: ['mfj', 'both-age-65'] }),
  makeScenario({ id: 'FED-FAM-057', title: 'MFS taxpayer age 65 or older', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: marriedSeparate({ taxpayer: { dateOfBirth: '1961-12-31' } }), expected: expectedResolved('married_separately', expectedPropagation('married_separately', SINGLE_STANDARD_2026 + MARRIED_AGE_BLIND_ADD_2026, MARRIED_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'normal', tags: ['mfs', 'age-65'] }),
  makeScenario({ id: 'FED-FAM-058', title: 'Taxpayer one day before age-65 eligibility date', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: factsFor(2026, { taxpayer: { dateOfBirth: '1962-01-02' } }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026), { taxpayerAge65: false }), classification: 'boundary', tags: ['age-boundary', 'below'] }),
  makeScenario({ id: 'FED-FAM-059', title: 'Taxpayer on age-65 eligibility date', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: factsFor(2026, { taxpayer: { dateOfBirth: '1962-01-01' } }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026 + SINGLE_AGE_BLIND_ADD_2026, SINGLE_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'boundary', tags: ['age-boundary', 'exact'] }),
  makeScenario({ id: 'FED-FAM-060', title: 'Taxpayer one day after age-65 eligibility date', taxYear: 2026, jurisdiction: 'US-FEDERAL', category: 'age', facts: factsFor(2026, { taxpayer: { dateOfBirth: '1961-12-31' } }), expected: expectedResolved('single', expectedPropagation('single', SINGLE_STANDARD_2026 + SINGLE_AGE_BLIND_ADD_2026, SINGLE_AGE_BLIND_ADD_2026), { taxpayerAge65: true }), classification: 'boundary', tags: ['age-boundary', 'above'] }),
] as const;

function ageBoundaryScenarios(): readonly FederalFamilyGoldenScenario[] {
  const years = [2024, 2025, 2026] as const;
  return years.flatMap((taxYear) => {
    const birthYear = taxYear - 64;
    const baseStandard = taxYear === 2024 ? 1_460_000 : taxYear === 2025 ? 1_575_000 : SINGLE_STANDARD_2026;
    const ageAddition = taxYear === 2024 ? 195_000 : taxYear === 2025 ? 200_000 : SINGLE_AGE_BLIND_ADD_2026;
    const cases: ReadonlyArray<{
      suffix: string;
      title: string;
      dateOfBirth: string;
      age65: boolean | undefined;
      standardDeduction: number | undefined;
      relation: 'below' | 'exact' | 'above' | 'zero' | 'maximum' | 'invalid';
    }> = [
      { suffix: 'BELOW', title: 'Age 64 immediately below the statutory threshold', dateOfBirth: `${birthYear}-01-02`, age65: false, standardDeduction: baseStandard, relation: 'below' },
      { suffix: 'EXACT', title: 'Age 65 on the statutory day-before-birthday threshold', dateOfBirth: `${birthYear}-01-01`, age65: true, standardDeduction: baseStandard + ageAddition, relation: 'exact' },
      { suffix: 'ABOVE', title: 'Age 65 above the threshold', dateOfBirth: `${birthYear - 1}-12-31`, age65: true, standardDeduction: baseStandard + ageAddition, relation: 'above' },
      { suffix: 'ZERO', title: 'Newborn taxpayer age zero', dateOfBirth: `${taxYear}-12-31`, age65: false, standardDeduction: baseStandard, relation: 'zero' },
      { suffix: 'MAXIMUM', title: 'Very old taxpayer', dateOfBirth: '1900-01-01', age65: true, standardDeduction: baseStandard + ageAddition, relation: 'maximum' },
      { suffix: 'INVALID', title: 'Date of birth after tax-year end', dateOfBirth: `${taxYear + 1}-01-01`, age65: undefined, standardDeduction: undefined, relation: 'invalid' },
    ];
    return cases.map((entry) => makeScenario({
      id: `FED-FAM-AGE-${taxYear}-${entry.suffix}`,
      baseScenarioId: 'FED-FAM-050',
      title: `${entry.title} (${taxYear})`,
      taxYear,
      jurisdiction: 'US-FEDERAL',
      category: 'boundary',
      facts: factsFor(taxYear, { taxpayer: { dateOfBirth: entry.dateOfBirth } }),
      expected: entry.relation === 'invalid'
        ? { resolutionStatus: 'needs_review', propagation: { status: 'unsupported' } }
        : expectedResolved('single', expectedPropagation('single', entry.standardDeduction!, entry.age65 ? ageAddition : 0), { taxpayerAge65: entry.age65 }),
      classification: entry.relation === 'invalid' ? 'invalid_or_ineligible' : 'boundary',
      boundary: { dimension: 'age 65', relation: entry.relation, threshold: 'IRC §63(f) day before 65th birthday' },
      tags: ['generated-boundary', 'age', String(taxYear)],
    }));
  });
}

function childResidencyBoundaryScenarios(): readonly FederalFamilyGoldenScenario[] {
  const cases: ReadonlyArray<{
    suffix: string;
    nights: number;
    expectedStatus: 'resolved' | 'needs_review';
    expectedFilingStatus?: FamilyFilingStatus;
    dependentClassification?: DependentClassification;
    relation: 'below' | 'exact' | 'above' | 'zero' | 'maximum' | 'invalid';
  }> = [
    { suffix: 'BELOW', nights: 182, expectedStatus: 'resolved', expectedFilingStatus: 'single', dependentClassification: 'qualifying_relative', relation: 'below' },
    { suffix: 'EXACT', nights: 183, expectedStatus: 'resolved', expectedFilingStatus: 'head_of_household', dependentClassification: 'qualifying_child', relation: 'exact' },
    { suffix: 'ABOVE', nights: 184, expectedStatus: 'resolved', expectedFilingStatus: 'head_of_household', dependentClassification: 'qualifying_child', relation: 'above' },
    { suffix: 'ZERO', nights: 0, expectedStatus: 'resolved', expectedFilingStatus: 'single', dependentClassification: 'qualifying_relative', relation: 'zero' },
    { suffix: 'MAXIMUM', nights: 365, expectedStatus: 'resolved', expectedFilingStatus: 'head_of_household', dependentClassification: 'qualifying_child', relation: 'maximum' },
    { suffix: 'INVALID', nights: 366, expectedStatus: 'needs_review', relation: 'invalid' },
  ];
  return cases.map((entry) => makeScenario({
    id: `FED-FAM-RESIDENCY-2026-${entry.suffix}`,
    baseScenarioId: 'FED-FAM-036',
    title: `Qualifying-child residency ${entry.relation} boundary`,
    taxYear: 2026,
    jurisdiction: 'US-FEDERAL',
    category: 'boundary',
    facts: hoh([child('residency-child', { residencyNightsWithTaxpayer: entry.nights })]),
    expected: entry.expectedStatus === 'needs_review'
      ? { resolutionStatus: 'needs_review', propagation: { status: 'unsupported' } }
      : expectedResolved(entry.expectedFilingStatus!, expectedPropagation(entry.expectedFilingStatus! === 'head_of_household' ? 'head_of_household' : 'single', entry.expectedFilingStatus === 'head_of_household' ? HOH_STANDARD_2026 : SINGLE_STANDARD_2026), { dependentClassifications: { 'residency-child': entry.dependentClassification! } }),
    classification: entry.relation === 'invalid' ? 'invalid_or_ineligible' : 'boundary',
    boundary: { dimension: 'qualifying-child residency nights', relation: entry.relation, threshold: 'more than 182.5 nights in 2026' },
    tags: ['generated-boundary', 'dependency', 'residency'],
  }));
}

function qualifyingRelativeIncomeBoundaryScenarios(): readonly FederalFamilyGoldenScenario[] {
  const values: Record<2024 | 2025 | 2026, { below: number; exact: number; above: number; standard: number; hoh: number }> = {
    2024: { below: 504_999, exact: 505_000, above: 505_001, standard: 1_460_000, hoh: 2_190_000 },
    2025: { below: 519_999, exact: 520_000, above: 520_001, standard: 1_575_000, hoh: 2_362_500 },
    2026: { below: 529_999, exact: 530_000, above: 530_001, standard: SINGLE_STANDARD_2026, hoh: HOH_STANDARD_2026 },
  };
  const descriptors: ReadonlyArray<{
    suffix: string;
    select: (value: typeof values[2024]) => number;
    relation: 'below' | 'exact' | 'above' | 'zero' | 'maximum' | 'invalid';
    classification: DependentClassification | undefined;
    filingStatus?: FamilyFilingStatus;
  }> = [
    { suffix: 'BELOW', select: (value) => value.below, relation: 'below', classification: 'qualifying_relative', filingStatus: 'head_of_household' },
    { suffix: 'EXACT', select: (value) => value.exact, relation: 'exact', classification: 'not_qualified', filingStatus: 'single' },
    { suffix: 'ABOVE', select: (value) => value.above, relation: 'above', classification: 'not_qualified', filingStatus: 'single' },
    { suffix: 'ZERO', select: () => 0, relation: 'zero', classification: 'qualifying_relative', filingStatus: 'head_of_household' },
    { suffix: 'MAXIMUM', select: () => Number.MAX_SAFE_INTEGER, relation: 'maximum', classification: 'not_qualified', filingStatus: 'single' },
    { suffix: 'INVALID', select: () => -1, relation: 'invalid', classification: undefined },
  ];
  return ([2024, 2025, 2026] as const).flatMap((taxYear) => descriptors.map((descriptor) => {
    const value = values[taxYear];
    const dependentId = `qr-income-${taxYear}`;
    const facts = factsFor(taxYear, {
      dependents: [qualifyingParent(dependentId, { grossIncomeCents: descriptor.select(value) })],
      household: homeCosts(),
    });
    const isHoh = descriptor.filingStatus === 'head_of_household';
    return makeScenario({
      id: `FED-FAM-QR-INCOME-${taxYear}-${descriptor.suffix}`,
      baseScenarioId: 'FED-FAM-032',
      title: `Qualifying-relative gross income ${descriptor.relation} boundary (${taxYear})`,
      taxYear,
      jurisdiction: 'US-FEDERAL',
      category: 'boundary',
      facts,
      expected: descriptor.relation === 'invalid'
        ? { resolutionStatus: 'needs_review', propagation: { status: 'unsupported' } }
        : expectedResolved(descriptor.filingStatus!, expectedPropagation(isHoh ? 'head_of_household' : 'single', isHoh ? value.hoh : value.standard), { dependentClassifications: { [dependentId]: descriptor.classification! } }),
      classification: descriptor.relation === 'invalid' ? 'invalid_or_ineligible' : 'boundary',
      boundary: { dimension: 'qualifying-relative gross income', relation: descriptor.relation, threshold: `$${value.exact / 100}` },
      tags: ['generated-boundary', 'qualifying-relative', 'gross-income', String(taxYear)],
    });
  }));
}

function householdCostBoundaryScenarios(): readonly FederalFamilyGoldenScenario[] {
  const cases: ReadonlyArray<{
    suffix: string;
    paid: number;
    total: number;
    relation: 'below' | 'exact' | 'above' | 'zero' | 'maximum' | 'invalid';
    filingStatus?: FamilyFilingStatus;
  }> = [
    { suffix: 'BELOW', paid: 499_999, total: 1_000_000, relation: 'below', filingStatus: 'single' },
    { suffix: 'EXACT', paid: 500_000, total: 1_000_000, relation: 'exact', filingStatus: 'single' },
    { suffix: 'ABOVE', paid: 500_001, total: 1_000_000, relation: 'above', filingStatus: 'head_of_household' },
    { suffix: 'ZERO', paid: 0, total: 1_000_000, relation: 'zero', filingStatus: 'single' },
    { suffix: 'MAXIMUM', paid: 1_000_000, total: 1_000_000, relation: 'maximum', filingStatus: 'head_of_household' },
    { suffix: 'INVALID', paid: 1_000_001, total: 1_000_000, relation: 'invalid' },
  ];
  return cases.map((entry) => makeScenario({
    id: `FED-FAM-HOME-COST-2026-${entry.suffix}`,
    baseScenarioId: 'FED-FAM-034',
    title: `Household-cost share ${entry.relation} boundary`,
    taxYear: 2026,
    jurisdiction: 'US-FEDERAL',
    category: 'boundary',
    facts: hoh([child('home-cost-child')], { household: homeCosts(entry.paid, entry.total) }),
    expected: entry.relation === 'invalid'
      ? { resolutionStatus: 'needs_review', propagation: { status: 'unsupported' } }
      : expectedResolved(entry.filingStatus!, expectedPropagation(entry.filingStatus === 'head_of_household' ? 'head_of_household' : 'single', entry.filingStatus === 'head_of_household' ? HOH_STANDARD_2026 : SINGLE_STANDARD_2026)),
    classification: entry.relation === 'invalid' ? 'invalid_or_ineligible' : 'boundary',
    boundary: { dimension: 'taxpayer home-cost share', relation: entry.relation, threshold: 'more than 50 percent' },
    tags: ['generated-boundary', 'head-of-household', 'home-costs'],
  }));
}

function supportBoundaryScenarios(): readonly FederalFamilyGoldenScenario[] {
  const cases: ReadonlyArray<{
    suffix: string;
    provided: number;
    total: number;
    relation: 'below' | 'exact' | 'above' | 'zero' | 'maximum' | 'invalid';
    filingStatus?: FamilyFilingStatus;
    classification?: DependentClassification;
  }> = [
    { suffix: 'BELOW', provided: 499_999, total: 1_000_000, relation: 'below', filingStatus: 'single', classification: 'not_qualified' },
    { suffix: 'EXACT', provided: 500_000, total: 1_000_000, relation: 'exact', filingStatus: 'single', classification: 'not_qualified' },
    { suffix: 'ABOVE', provided: 500_001, total: 1_000_000, relation: 'above', filingStatus: 'head_of_household', classification: 'qualifying_relative' },
    { suffix: 'ZERO', provided: 0, total: 1_000_000, relation: 'zero', filingStatus: 'single', classification: 'not_qualified' },
    { suffix: 'MAXIMUM', provided: 9_000_000_000, total: 10_000_000_000, relation: 'maximum', filingStatus: 'head_of_household', classification: 'qualifying_relative' },
    { suffix: 'INVALID', provided: 1_000_001, total: 1_000_000, relation: 'invalid' },
  ];
  return cases.map((entry) => makeScenario({
    id: `FED-FAM-SUPPORT-2026-${entry.suffix}`,
    baseScenarioId: 'FED-FAM-032',
    title: `Qualifying-relative taxpayer support ${entry.relation} boundary`,
    taxYear: 2026,
    jurisdiction: 'US-FEDERAL',
    category: 'boundary',
    facts: hoh([qualifyingParent('support-parent', { supportProvidedByTaxpayerCents: entry.provided, totalSupportCents: entry.total })]),
    expected: entry.relation === 'invalid'
      ? { resolutionStatus: 'needs_review', propagation: { status: 'unsupported' } }
      : expectedResolved(entry.filingStatus!, expectedPropagation(entry.filingStatus === 'head_of_household' ? 'head_of_household' : 'single', entry.filingStatus === 'head_of_household' ? HOH_STANDARD_2026 : SINGLE_STANDARD_2026), { dependentClassifications: { 'support-parent': entry.classification! } }),
    classification: entry.relation === 'invalid' ? 'invalid_or_ineligible' : 'boundary',
    boundary: { dimension: 'qualifying-relative taxpayer support', relation: entry.relation, threshold: 'more than 50 percent' },
    tags: ['generated-boundary', 'qualifying-relative', 'support'],
  }));
}

function studentBoundaryScenarios(): readonly FederalFamilyGoldenScenario[] {
  const cases: ReadonlyArray<{
    suffix: string;
    months: number;
    relation: 'below' | 'exact' | 'above' | 'zero' | 'maximum' | 'invalid';
    classification?: DependentClassification;
  }> = [
    { suffix: 'BELOW', months: 4, relation: 'below', classification: 'qualifying_relative' },
    { suffix: 'EXACT', months: 5, relation: 'exact', classification: 'qualifying_child' },
    { suffix: 'ABOVE', months: 6, relation: 'above', classification: 'qualifying_child' },
    { suffix: 'ZERO', months: 0, relation: 'zero', classification: 'qualifying_relative' },
    { suffix: 'MAXIMUM', months: 12, relation: 'maximum', classification: 'qualifying_child' },
    { suffix: 'INVALID', months: 13, relation: 'invalid' },
  ];
  return cases.map((entry) => makeScenario({
    id: `FED-FAM-STUDENT-2026-${entry.suffix}`,
    baseScenarioId: 'FED-FAM-036',
    title: `Full-time-student month ${entry.relation} boundary`,
    taxYear: 2026,
    jurisdiction: 'US-FEDERAL',
    category: 'boundary',
    facts: hoh([child('student-child', {
      dateOfBirth: '2004-06-15',
      isFullTimeStudent: entry.relation === 'zero' ? false : true,
      fullTimeStudentMonths: entry.months,
    })]),
    expected: entry.relation === 'invalid'
      ? { resolutionStatus: 'needs_review', propagation: { status: 'unsupported' } }
      : expectedResolved('head_of_household', expectedPropagation('head_of_household', HOH_STANDARD_2026), { dependentClassifications: { 'student-child': entry.classification! } }),
    classification: entry.relation === 'invalid' ? 'invalid_or_ineligible' : 'boundary',
    boundary: { dimension: 'full-time student calendar months', relation: entry.relation, threshold: 'five calendar months' },
    tags: ['generated-boundary', 'qualifying-child', 'student'],
  }));
}

export const FEDERAL_FAMILY_GOLDEN_SCENARIOS: readonly FederalFamilyGoldenScenario[] = deepFreeze([
  ...BASE_SCENARIOS,
  ...ageBoundaryScenarios(),
  ...childResidencyBoundaryScenarios(),
  ...qualifyingRelativeIncomeBoundaryScenarios(),
  ...householdCostBoundaryScenarios(),
  ...supportBoundaryScenarios(),
  ...studentBoundaryScenarios(),
]);

export function validateFederalFamilyGoldenScenarios(): readonly string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const expectedBaseIds = Array.from({ length: 60 }, (_, index) => `FED-FAM-${String(index + 1).padStart(3, '0')}`);
  for (const scenario of FEDERAL_FAMILY_GOLDEN_SCENARIOS) {
    if (ids.has(scenario.id)) errors.push(`Duplicate family scenario ID ${scenario.id}.`);
    ids.add(scenario.id);
    if (!Object.isFrozen(scenario) || !Object.isFrozen(scenario.facts)) {
      errors.push(`Family scenario ${scenario.id} is not immutable.`);
    }
    const fixtureBody = Object.fromEntries(
      Object.entries(scenario).filter(([key]) => key !== 'fixtureFingerprint'),
    );
    const actualFingerprint = createDeterministicFingerprint(fixtureBody);
    if (scenario.fixtureFingerprint !== actualFingerprint) {
      errors.push(`Family scenario ${scenario.id} fingerprint does not match its immutable contents.`);
    }
    const missingRules = scenario.requiredRuleIds.filter((id) => !getTaxAccuracyRule(id));
    if (missingRules.length > 0) errors.push(`Family scenario ${scenario.id} references unregistered rules: ${missingRules.join(', ')}.`);
  }
  for (const baseId of expectedBaseIds) {
    if (!ids.has(baseId)) errors.push(`Required base family scenario ${baseId} is missing.`);
  }
  for (const manifestId of Object.keys(FEDERAL_FAMILY_FIXTURE_FINGERPRINTS)) {
    if (!ids.has(manifestId)) errors.push(`Family fixture fingerprint manifest has no scenario ${manifestId}.`);
  }
  return errors;
}

function compareOptional<T>(
  differences: string[],
  label: string,
  expected: T | undefined,
  actual: T | undefined,
): void {
  if (expected !== undefined && actual !== expected) {
    differences.push(`${label}: expected ${String(expected)}, actual ${String(actual)}.`);
  }
}

/** Executes a family golden scenario without using expected results as engine input. */
export function runFederalFamilyGoldenScenario(
  scenario: FederalFamilyGoldenScenario,
): FederalFamilyScenarioRunResult {
  const differences: string[] = [];
  const resolution = resolveFederalFamilyStatus(scenario.facts);
  const propagation = propagateFederalFamilyStatus(scenario.facts, resolution);
  compareOptional(differences, 'Resolution status', scenario.expected.resolutionStatus, resolution.status);
  compareOptional(differences, 'Filing status', scenario.expected.filingStatus, resolution.filingStatus);
  compareOptional(differences, 'Taxpayer age-65 status', scenario.expected.taxpayerAge65, resolution.taxpayerAge.isAge65OrOlderForTaxYear);
  for (const [dependentId, expectedClassification] of Object.entries(scenario.expected.dependentClassifications ?? {})) {
    const actual = resolution.dependents.find((dependent) => dependent.dependentId === dependentId)?.classification;
    compareOptional(differences, `Dependent ${dependentId} classification`, expectedClassification, actual);
  }
  const expectedPropagation = scenario.expected.propagation;
  if (expectedPropagation) {
    compareOptional(differences, 'Propagation status', expectedPropagation.status, propagation.status);
    compareOptional(differences, 'Federal schedule filing status', expectedPropagation.engineFilingStatus, propagation.engineFilingStatus);
    compareOptional(differences, 'Standard deduction cents', expectedPropagation.standardDeductionCents, propagation.standardDeductionCents);
    compareOptional(differences, 'Additional standard deduction cents', expectedPropagation.additionalStandardDeductionCents, propagation.additionalStandardDeductionCents);
  }
  const trace = resolution.trace;
  if (!trace) {
    differences.push('Resolution calculation trace is unavailable.');
  } else {
    const traceRules = new Set(trace.evaluatedRules.map((rule) => rule.ruleId));
    const traceAuthorities = new Set(trace.authorityIds);
    for (const ruleId of scenario.requiredRuleIds) {
      if (!traceRules.has(ruleId)) differences.push(`Trace is missing required rule ${ruleId}.`);
    }
    for (const authorityId of scenario.authorityIds) {
      if (!traceAuthorities.has(authorityId)) differences.push(`Trace is missing required authority ${authorityId}.`);
    }
  }
  return { scenarioId: scenario.id, passed: differences.length === 0, differences, resolution, propagation };
}

export function runFederalFamilyGoldenSuite(): readonly FederalFamilyScenarioRunResult[] {
  return FEDERAL_FAMILY_GOLDEN_SCENARIOS.map(runFederalFamilyGoldenScenario);
}
