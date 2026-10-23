import { deepFreeze } from './integrity';
import type {
  FederalCreditAccuracyInput,
  FederalCreditDependentInput,
  FederalCreditFilingStatus,
  FederalPremiumTaxCreditInput,
  FederalPremiumTaxCreditMonthInput,
  FederalPovertyLineArea,
  FederalPtcBelowPovertyEligibilityPath,
  FederalPtcMarriedPersonsLivingApartException1ReviewFacts,
  FederalPtcMfsException2ReviewFacts,
} from './federal-credit-accuracy';

export interface FederalCreditPhase6ScenarioDraft {
  readonly id: string;
  readonly title: string;
  readonly group: 'ctc' | 'actc' | 'odc' | 'eitc' | 'care' | 'education' | 'savers' | 'ptc';
  readonly input: FederalCreditAccuracyInput;
}

export interface FederalCreditPhase6PtcScenarioDraft {
  readonly id: `FED-PTC-${string}`;
  readonly title: string;
  readonly expectedPtcLineStatus: 'calculated' | 'ineligible' | 'unsupported';
  readonly input: FederalCreditAccuracyInput;
}

const SCENARIO_TITLES = [
  "One qualifying child, taxpayer fully eligible.",
  'Two qualifying children.',
  'Three or more qualifying children.',
  'Child below applicable age threshold.',
  'Child exactly at age boundary.',
  'Child one year beyond age boundary.',
  'Child meets residency requirement.',
  'Child fails residency requirement.',
  "Qualifying child is taxpayer's biological child.",
  'Qualifying child is adopted child.',
  'Qualifying child is stepchild.',
  'Qualifying child is sibling/other qualifying relationship.',
  'Child has valid SSN requirement.',
  'Child lacks required identifying documentation.',
  'One child qualifies and one child does not.',
  'MFJ with qualifying children.',
  'HoH with qualifying children.',
  'Single taxpayer with qualifying child.',
  'MFS taxpayer with qualifying child.',
  'CTC amount limited by applicable tax liability.',
  'Eligible refundable CTC taxpayer.',
  'Earned income below refundable threshold.',
  'Earned income exactly at refundable threshold.',
  'Earned income above refundable threshold.',
  'Taxpayer has insufficient income tax liability for full nonrefundable CTC.',
  'Taxpayer has sufficient liability for full nonrefundable CTC.',
  'CTC + refundable ACTC interaction.',
  'Multiple qualifying children.',
  'Partial refundable credit.',
  'Refundable amount at applicable annual limit.',
  'One qualifying other dependent.',
  'Multiple qualifying other dependents.',
  'Dependent does not satisfy child requirements but qualifies as other dependent.',
  'Dependent fails qualifying-relative requirements.',
  'Dependent has qualifying identification.',
  'Dependent fails identification requirement.',
  'CTC child + other dependent simultaneously.',
  'MFJ with other dependents.',
  'HoH with other dependents.',
  'Credit limited by applicable income phase-out.',
  'No qualifying children.',
  'One qualifying child.',
  'Two qualifying children.',
  'Three or more qualifying children.',
  'Earned income during phase-in.',
  'Income at maximum-credit region.',
  'Income entering phase-out.',
  'Income exactly at phase-out boundary.',
  'Income $1 above phase-out boundary.',
  'Income above complete phase-out.',
  'Single taxpayer.',
  'MFJ taxpayer.',
  'HoH taxpayer.',
  'MFS taxpayer.',
  'Investment income below applicable limit.',
  'Investment income exactly at applicable limit.',
  'Investment income above applicable limit.',
  'Qualifying child age boundary.',
  'Child residency boundary.',
  "Taxpayer's earned income differs substantially from AGI.",
  'W-2-only EITC taxpayer.',
  'Schedule C EITC taxpayer.',
  'W-2 + Schedule C EITC taxpayer.',
  'Negative Schedule C income.',
  'EITC phase-out using exact statutory rate.',
  'AGI at lowest rate tier.',
  'AGI exactly at first rate boundary.',
  'AGI between rate boundaries.',
  'AGI at intermediate rate.',
  'AGI at highest phase-down boundary.',
  'AGI above highest rate boundary.',
  'One qualifying dependent.',
  'Two qualifying dependents.',
  'Qualifying child below applicable age.',
  'Disabled qualifying dependent.',
  'Qualifying care expenses below limit.',
  'Expenses exactly at applicable limit.',
  'Expenses above applicable limit.',
  'Employer dependent-care benefits reduce eligible expenses.',
  'Partial employer dependent-care benefits.',
  'Married taxpayer with both spouses satisfying applicable work requirements.',
  'Married taxpayer where one spouse fails work requirement.',
  'Self-employed taxpayer.',
  'Child/dependent care credit limited by tax liability.',
  'Care expenses + CTC interaction.',
  'Eligible student for American Opportunity Tax Credit.',
  'AOTC maximum eligible expense.',
  'AOTC expense below maximum.',
  'AOTC student enrolled at least required academic level.',
  'Student beyond permitted AOTC years.',
  'Student with qualifying institution.',
  'Student attending non-qualifying institution.',
  'Qualified tuition and required expenses.',
  'Non-qualified education expenses.',
  'Scholarships reducing qualified expenses.',
  'Employer education assistance interaction.',
  'Lifetime Learning Credit taxpayer.',
  'LLC expenses below annual limit.',
  'LLC expenses above annual limit.',
  'AOTC vs LLC eligibility conflict.',
  'Multiple students in same household.',
  'MFJ education credit.',
  'MFS education-credit restriction.',
  'Education credit income phase-out.',
  'Education credit at exact phase-out boundary.',
  'Single taxpayer at 50% tier.',
  'Single taxpayer at 20% tier.',
  'Single taxpayer at 10% tier.',
  'Single taxpayer at first threshold.',
  'Single taxpayer at second threshold.',
  'Single taxpayer at third threshold.',
  'MFJ taxpayer at 50% tier.',
  'MFJ taxpayer at 20% tier.',
  'MFJ taxpayer at 10% tier.',
  'HoH taxpayer across all applicable tiers.',
  'MFS taxpayer across applicable thresholds.',
  'Qualifying retirement contribution below maximum.',
  'Contribution at maximum.',
  'Contribution above applicable amount.',
  "Saver's Credit limited by applicable tax liability.",
] as const;

function child(personId: string, overrides: Partial<FederalCreditDependentInput> = {}): FederalCreditDependentInput {
  const ageAtYearEnd = overrides.ageAtYearEnd ?? 8;
  return {
    personId,
    relationship: 'child',
    ageAtYearEnd,
    dateOfBirth: String(2025 - ageAtYearEnd).padStart(4, '0') + '-01-02',
    dateOfBirthVerified: true,
    livedWithTaxpayerMoreThanHalfYear: true,
    providedMoreThanHalfOwnSupport: false,
    claimedAsDependent: true,
    dependentStatusVerified: true,
    isUsCitizenNationalOrResidentAlien: true,
    ssnWorkEligibleByReturnDueDate: true,
    tinValidByReturnDueDate: true,
    jointReturnDisqualifiesQualifyingChild: false,
    isMarriedAtYearEnd: false,
    fullTimeStudentAtLeastFiveMonths: false,
    permanentlyAndTotallyDisabled: false,
    eitcClaimRightVerified: true,
    eitcClaimRightEligible: true,
    eitcUsResidencyTestVerified: true,
    eitcLivedWithTaxpayerInUnitedStatesMoreThanHalfYear: true,
    ...overrides,
  };
}

function dependentsFacts(
  dependents: readonly FederalCreditDependentInput[],
  overrides: Partial<NonNullable<FederalCreditAccuracyInput['dependents']>> = {},
) {
  return {
    dependents,
    identity: {
      identityFactsVerified: true,
      taxpayerSsnWorkEligibleByDueDate: true,
      taxpayerTinValidByDueDate: true,
      spouseSsnWorkEligibleByDueDate: true,
      spouseTinValidByDueDate: true,
    },
    modifiedAgiCents: 5_000_000,
    modifiedAgiWorksheetVerified: true,
    actcEarnedIncomeCents: 5_000_000,
    actcEarnedIncomeWorksheetVerified: true,
    form2555Filed: false,
    ...overrides,
  };
}

function eitcFacts(
  qualifyingChildren: readonly FederalCreditDependentInput[] = [],
  overrides: Partial<NonNullable<FederalCreditAccuracyInput['eitc']>> = {},
) {
  return {
    earnedIncomeCents: 1_000_000,
    earnedIncomeWorksheetVerified: true,
    adjustedGrossIncomeCents: 1_000_000,
    adjustedGrossIncomeWorksheetVerified: true,
    investmentIncomeCents: 0,
    investmentIncomeWorksheetVerified: true,
    taxpayerEligibilityFactsVerified: true,
    taxpayerDateOfBirth: '1990-01-02',
    taxpayerDateOfBirthVerified: true,
    spouseDateOfBirth: '1990-01-02',
    spouseDateOfBirthVerified: true,
    form2555Filed: false,
    taxpayerIsUsCitizenOrResidentForYear: true,
    spouseIsUsCitizenOrResidentForYear: true,
    taxpayerMainHomeInUnitedStatesMoreThanHalfYear: true,
    spouseMainHomeInUnitedStatesMoreThanHalfYear: true,
    mainHomeResidencyTestVerified: true,
    taxpayerSsnWorkEligibleByDueDate: true,
    spouseSsnWorkEligibleByDueDate: true,
    taxpayerCanBeClaimedAsDependent: false,
    taxpayerCouldBeAnotherPersonQualifyingChild: false,
    spouseCanBeClaimedAsDependent: false,
    spouseCouldBeAnotherPersonQualifyingChild: false,
    taxpayerAgeAtYearEnd: 35,
    spouseAgeAtYearEnd: 35,
    taxpayerFullTimeStudentAtLeastFiveMonths: false,
    taxpayerDiedDuringYear: false,
    spouseDiedDuringYear: false,
    separatedSpouseEitcExceptionVerified: true,
    separatedSpouseEitcExceptionSatisfied: true,
    qualifyingChildren,
    ...overrides,
  };
}

function careFacts(
  overrides: Partial<NonNullable<FederalCreditAccuracyInput['dependentCare']>> = {},
) {
  return {
    persons: [{ personId: 'care-1', qualifyingPersonEligibilityVerified: true, qualifiedWorkRelatedExpensesCents: 300_000 }],
    providerEligibilityAndIdentificationVerified: true,
    providerIsEligible: true,
    workRelatedExpenseAndWorkRequirementVerified: true,
    workRequirementsSatisfied: true,
    earnedIncomeLimitWorksheetVerified: true,
    taxpayerEarnedIncomeCents: 5_000_000,
    spouseEarnedIncomeCents: 5_000_000,
    deductibleDependentCareBenefitsCents: 0,
    excludableDependentCareBenefitsCents: 0,
    dependentCareBenefitsWorksheetVerified: true,
    mfsExceptionVerified: true,
    ...overrides,
  };
}

function educationFacts(
  students: NonNullable<FederalCreditAccuracyInput['education']>['students'],
  modifiedAgiCents = 5_000_000,
) {
  return {
    students,
    modifiedAgiCents,
    modifiedAgiWorksheetVerified: true,
    refundableAotcEligibilityVerified: true,
    taxpayerEligibleForRefundableAotc: true,
  };
}

function student(
  studentId: string,
  creditType: 'aotc' | 'llc' = 'aotc',
  adjustedQualifiedExpensesCents = 400_000,
  overrides: Partial<NonNullable<FederalCreditAccuracyInput['education']>['students'][number]> = {},
) {
  return {
    studentId,
    creditType,
    eligibilityVerified: true,
    eligibleForClaimedCredit: true,
    adjustedQualifiedExpensesCents,
    adjustedQualifiedExpensesVerified: true,
    ...(creditType === 'aotc' ? { priorAotcYearsClaimed: 0 } : {}),
    ...overrides,
  };
}

function saverFacts(
  filingStatus: FederalCreditFilingStatus,
  adjustedGrossIncomeCents: number,
  taxpayerContributionCents = 200_000,
  spouseContributionCents?: number,
) {
  return {
    contributors: [
      {
        personId: 'taxpayer',
        role: 'taxpayer' as const,
        qualifiedContributionsAfterDistributionsCents: taxpayerContributionCents,
        contributionAndDistributionFactsVerified: true,
        age18OrOlderAtYearEnd: true,
        canBeClaimedAsDependent: false,
        fullTimeStudent: false,
      },
      ...(filingStatus === 'married_jointly' && spouseContributionCents !== undefined
        ? [{
          personId: 'spouse',
          role: 'spouse' as const,
          qualifiedContributionsAfterDistributionsCents: spouseContributionCents,
          contributionAndDistributionFactsVerified: true,
          age18OrOlderAtYearEnd: true,
          canBeClaimedAsDependent: false,
          fullTimeStudent: false,
        }]
        : []),
    ],
    adjustedGrossIncomeCents,
    adjustedGrossIncomeWorksheetVerified: true,
  };
}

function baseInput(
  overrides: Partial<FederalCreditAccuracyInput> = {},
): FederalCreditAccuracyInput {
  const form1040AgiCents = overrides.form1040AgiCents
    ?? overrides.eitc?.adjustedGrossIncomeCents
    ?? overrides.savers?.adjustedGrossIncomeCents
    ?? 5_000_000;
  const priorYearDependentCareCredit = overrides.priorYearDependentCareCredit
    ?? (overrides.dependentCare ? { creditCents: 0, worksheetVerified: true } : undefined);
  return {
    taxYear: 2025,
    filingStatus: 'single',
    incomeTaxAvailableForPhase6CreditsCents: 1_000_000,
    creditLimitWorksheetFactsVerified: true,
    federalCreditClaimInventoryVerified: true,
    form1040AgiLineVerified: true,
    otherFederalTaxesCents: 0,
    withholdingCents: 0,
    estimatedTaxPaymentsCents: 0,
    priorYearDependentCareCredit,
    ...overrides,
    form1040AgiCents,
  };
}

function scenarioInput(index: number): { group: FederalCreditPhase6ScenarioDraft['group']; input: FederalCreditAccuracyInput } {
  const number = index + 1;
  if (number <= 20) {
    const count = number === 2 ? 2 : number === 3 ? 3 : number === 15 ? 2 : 1;
    const status: FederalCreditFilingStatus = number === 16 ? 'married_jointly'
      : number === 17 ? 'head_of_household'
        : number === 19 ? 'married_separately' : 'single';
    const children = Array.from({ length: count }, (_, childIndex) => child(`child-${childIndex + 1}`));
    if (number === 4) children[0] = child('child-1', { ageAtYearEnd: 16 });
    if (number === 5) children[0] = child('child-1', { ageAtYearEnd: 17 });
    if (number === 6) children[0] = child('child-1', { ageAtYearEnd: 18 });
    if (number === 8) children[0] = child('child-1', { livedWithTaxpayerMoreThanHalfYear: false });
    if (number === 10) children[0] = child('child-1', { relationship: 'adopted_child' });
    if (number === 11) children[0] = child('child-1', { relationship: 'stepchild' });
    if (number === 12) children[0] = child('child-1', { relationship: 'sibling' });
    if (number === 13) children[0] = child('child-1', { ssnWorkEligibleByReturnDueDate: true });
    if (number === 14) children[0] = child('child-1', { ssnWorkEligibleByReturnDueDate: false, tinValidByReturnDueDate: false });
    if (number === 15) children[1] = child('child-2', { ageAtYearEnd: 18, claimedAsDependent: false });
    return {
      group: 'ctc',
      input: baseInput({
        filingStatus: status,
        incomeTaxAvailableForPhase6CreditsCents: number === 20 ? 100_000 : 1_000_000,
        form1040AgiCents: number === 40 ? 20_000_100 : 5_000_000,
        dependents: dependentsFacts(children, {
          modifiedAgiCents: number === 40 ? 20_000_100 : 5_000_000,
          actcEarnedIncomeCents: 5_000_000,
          ...(children.length >= 3 ? { alternativeActcAmountCents: 600_000, alternativeActcWorksheetVerified: true } : {}),
        }),
      }),
    };
  }
  if (number <= 30) {
    const offsets = [2_000_000, 249_999, 250_000, 250_100, 500_000, 2_000_000, 2_000_000, 2_000_000, 350_000, 2_000_000];
    const childrenCount = number === 28 ? 4 : number === 27 ? 1 : 1;
    const children = Array.from({ length: childrenCount }, (_, childIndex) => child(`actc-${childIndex + 1}`));
    const tax = number === 25 ? 100_000 : number === 26 ? 10_000_000 : number === 21 || number === 28 || number === 30 ? 0 : 50_000;
    return {
      group: 'actc',
      input: baseInput({
        incomeTaxAvailableForPhase6CreditsCents: tax,
        dependents: dependentsFacts(children, {
          actcEarnedIncomeCents: offsets[number - 21],
          ...(childrenCount >= 3 ? { alternativeActcAmountCents: 600_000, alternativeActcWorksheetVerified: true } : {}),
        }),
      }),
    };
  }
  if (number <= 40) {
    const count = number === 32 || number === 37 ? 2 : 1;
    const people = Array.from({ length: count }, (_, personIndex) => child(`other-${personIndex + 1}`, {
      relationship: 'other',
      ageAtYearEnd: 21,
      ssnWorkEligibleByReturnDueDate: false,
    }));
    if (number === 34) people[0] = child('other-1', { relationship: 'other', ageAtYearEnd: 21, claimedAsDependent: false });
    if (number === 36) people[0] = child('other-1', { relationship: 'other', ageAtYearEnd: 21, tinValidByReturnDueDate: false });
    if (number === 37) people[0] = child('child-1');
    const status: FederalCreditFilingStatus = number === 38 ? 'married_jointly' : number === 39 ? 'head_of_household' : 'single';
    const highMagi = number === 40 ? 20_000_100 : 5_000_000;
    return {
      group: 'odc',
      input: baseInput({
        filingStatus: status,
        form1040AgiCents: highMagi,
        dependents: dependentsFacts(people, { modifiedAgiCents: highMagi }),
      }),
    };
  }
  if (number <= 65) {
    const offset = number - 41;
    let childrenCount = number === 42 ? 1 : number === 43 ? 2 : number === 44 ? 3 : 0;
    if ([46, 47, 48, 49, 50, 54, 59, 60, 65].includes(number)) childrenCount = 1;
    const children = Array.from({ length: childrenCount }, (_, childIndex) => child(`eitc-child-${childIndex + 1}`));
    const status: FederalCreditFilingStatus = number === 52 ? 'married_jointly'
      : number === 53 ? 'head_of_household'
        : number === 54 ? 'married_separately' : 'single';
    const earnings = [500_000, 1_000_000, 2_000_000, 3_000_000, 2_455_00, 1_275_000, 2_335_000, 2_335_000, 2_335_100, 5_500_000,
      500_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000,
      500_000, 500_000, 1_000_000, 1_000_000, 1_000_000];
    let earned = earnings[offset] ?? 1_000_000;
    let agi = earned;
    let investment = 0;
    if (number === 49) { earned = 2_335_100; agi = 2_335_100; }
    if (number === 50) { earned = 5_100_000; agi = 5_100_000; }
    if (number === 55) investment = 1_194_900;
    if (number === 56) investment = 1_195_000;
    if (number === 57) investment = 1_195_100;
    if (number === 58) children[0] = child('eitc-child-1', { ageAtYearEnd: 19, fullTimeStudentAtLeastFiveMonths: false });
    if (number === 59) children[0] = child('eitc-child-1', {
      livedWithTaxpayerMoreThanHalfYear: false,
      eitcLivedWithTaxpayerInUnitedStatesMoreThanHalfYear: false,
    });
    if (number === 60) { earned = 1_000_000; agi = 2_400_000; }
    if (number === 64) earned = 0;
    return {
      group: 'eitc',
      input: baseInput({
        filingStatus: status,
        form1040AgiCents: agi,
        eitc: eitcFacts(children, {
          earnedIncomeCents: earned,
          adjustedGrossIncomeCents: agi,
          investmentIncomeCents: investment,
          taxpayerDateOfBirth: number === 58 ? '2006-01-02' : '1990-01-02',
          taxpayerAgeAtYearEnd: number === 58 ? 19 : 35,
          separatedSpouseEitcExceptionVerified: status === 'married_separately',
          separatedSpouseEitcExceptionSatisfied: status === 'married_separately',
        }),
      }),
    };
  }
  if (number <= 85) {
    const agis = [0, 1_500_000, 1_600_000, 1_700_000, 4_300_000, 5_000_000];
    const peopleCount = number === 73 || number === 85 ? 2 : 1;
    const people = Array.from({ length: peopleCount }, (_, personIndex) => ({
      personId: `care-${personIndex + 1}`,
      qualifyingPersonEligibilityVerified: true,
      qualifiedWorkRelatedExpensesCents: number === 76 ? 200_000 : number === 78 ? 500_000 : 300_000,
    }));
    if (number === 75) people[0] = { ...people[0], qualifyingPersonEligibilityVerified: true };
    if (number === 79) people[0] = { ...people[0], qualifiedWorkRelatedExpensesCents: 300_000 };
    if (number === 80) people[0] = { ...people[0], qualifiedWorkRelatedExpensesCents: 200_000 };
    const agi = number <= 71 ? (agis[number - 66] ?? 0) : 5_000_000;
    const status: FederalCreditFilingStatus = number === 81 || number === 82 ? 'married_jointly' : 'single';
    return {
      group: 'care',
      input: baseInput({
        filingStatus: status,
        form1040AgiCents: agi,
        incomeTaxAvailableForPhase6CreditsCents: number === 84 ? 1_000 : 1_000_000,
        dependentCare: careFacts({
          persons: people,
          taxpayerEarnedIncomeCents: 5_000_000,
          spouseEarnedIncomeCents: number === 82 ? 0 : 5_000_000,
          excludableDependentCareBenefitsCents: number === 79 ? 150_000 : number === 80 ? 50_000 : 0,
        }),
        ...(number === 85 ? { dependents: dependentsFacts([child('care-child')]) } : {}),
      }),
    };
  }
  if (number <= 105) {
    let students = [student('student-1')];
    const magis = { 104: 8_500_000, 105: 9_000_000 } as Record<number, number>;
    const modifiedAgi = magis[number] ?? 5_000_000;
    const status: FederalCreditFilingStatus = number === 102 ? 'married_jointly' : number === 103 ? 'married_separately' : 'single';
    if (number === 87) students = [student('student-1', 'aotc', 400_000)];
    if (number === 88) students = [student('student-1', 'aotc', 250_000)];
    if (number === 90) students = [student('student-1', 'aotc', 400_000, { priorAotcYearsClaimed: 4 })];
    if (number === 92) students = [student('student-1', 'aotc', 400_000, { eligibleForClaimedCredit: false })];
    if (number === 94) students = [student('student-1', 'aotc', 0)];
    if (number === 95 || number === 96) students = [student('student-1', 'aotc', 300_000)];
    if (number === 97 || number === 98 || number === 99) students = [student('student-1', 'llc', number === 99 ? 1_500_000 : 500_000)];
    if (number === 100) students = [student('student-1', 'aotc'), student('student-1', 'llc')];
    if (number === 101) students = [student('student-1'), student('student-2', 'llc', 300_000)];
    return {
      group: 'education',
      input: baseInput({
        filingStatus: status,
        form1040AgiCents: modifiedAgi,
        education: educationFacts(students, modifiedAgi),
      }),
    };
  }
  const filingStatus: FederalCreditFilingStatus = [112, 113, 114].includes(number)
    ? 'married_jointly'
    : number === 115 ? 'head_of_household'
      : number === 116 ? 'married_separately' : 'single';
  const agiByScenario: Record<number, number> = {
    106: 2_000_000, 107: 2_400_000, 108: 3_000_000, 109: 2_375_000,
    110: 2_550_000, 111: 3_950_000, 112: 4_500_000, 113: 4_900_000,
    114: 7_000_000, 115: 4_000_000, 116: 2_550_000,
  };
  return {
    group: 'savers',
    input: baseInput({
      filingStatus,
      form1040AgiCents: agiByScenario[number] ?? 2_000_000,
      incomeTaxAvailableForPhase6CreditsCents: number === 120 ? 1_000 : 1_000_000,
      savers: saverFacts(
        filingStatus,
        agiByScenario[number] ?? 2_000_000,
        number === 117 ? 100_000 : number === 119 ? 400_000 : 200_000,
        filingStatus === 'married_jointly' ? 200_000 : undefined,
      ),
    }),
  };
}

export const FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS: readonly FederalCreditPhase6ScenarioDraft[] = deepFreeze(
  SCENARIO_TITLES.map((title, index) => {
    const result = scenarioInput(index);
    return {
      id: `FED-CREDIT-${String(index + 1).padStart(3, '0')}`,
      title,
      group: result.group,
      input: result.input,
    };
  }),
);

export const FEDERAL_CREDIT_PHASE6_BASE_SCENARIO_COUNT = FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS.length;

function ptcDraftInput(options: {
  readonly taxYear?: 2025 | 2026;
  readonly filingStatus?: FederalCreditFilingStatus;
  readonly householdModifiedAgiCents: number;
  readonly taxFamilySize?: number;
  readonly povertyLineArea?: FederalPovertyLineArea;
  readonly applicableTaxpayerEligible?: boolean;
  readonly belowPovertyLineEligibilityPath?: FederalPtcBelowPovertyEligibilityPath;
  readonly belowPovertyLineEligibilityVerified?: boolean;
  readonly marriedPersonsLivingApartException1ReviewFacts?: FederalPtcMarriedPersonsLivingApartException1ReviewFacts;
  readonly mfsException2ReviewFacts?: FederalPtcMfsException2ReviewFacts;
  readonly monthlyAmounts?: readonly FederalPremiumTaxCreditMonthInput[];
  readonly premiumTaxCreditOverrides?: Partial<FederalPremiumTaxCreditInput>;
}): FederalCreditAccuracyInput {
  const filingStatus = options.filingStatus ?? 'single';
  const monthlyAmounts = options.monthlyAmounts ?? Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    enrollmentPremiumCents: 100_000,
    applicableSlcspPremiumCents: 90_000,
    advancePremiumTaxCreditCents: 40_000,
  }));
  const premiumTaxCredit: FederalPremiumTaxCreditInput = {
    householdModifiedAgiCents: options.householdModifiedAgiCents,
    householdModifiedAgiWorksheetVerified: true,
    taxFamilySize: options.taxFamilySize ?? 1,
    taxFamilySizeVerified: true,
    povertyLineArea: options.povertyLineArea ?? 'contiguous_us',
    povertyLineAreaVerified: true,
    applicableTaxpayerEligibilityVerified: true,
    applicableTaxpayerEligible: options.applicableTaxpayerEligible ?? true,
    ...(options.belowPovertyLineEligibilityPath !== undefined ? {
      belowPovertyLineEligibilityPath: options.belowPovertyLineEligibilityPath,
    } : {}),
    ...(options.belowPovertyLineEligibilityVerified !== undefined ? {
      belowPovertyLineEligibilityVerified: options.belowPovertyLineEligibilityVerified,
    } : {}),
    ...(filingStatus === 'married_separately' && options.mfsException2ReviewFacts !== undefined ? {
      mfsException2ReviewFacts: options.mfsException2ReviewFacts,
    } : {}),
    ...(filingStatus === 'head_of_household' && options.marriedPersonsLivingApartException1ReviewFacts !== undefined ? {
      marriedPersonsLivingApartException1ReviewFacts: options.marriedPersonsLivingApartException1ReviewFacts,
    } : {}),
    marketplaceStatementsReconciled: true,
    coverageEligibilityAndPremiumPaymentVerified: true,
    monthlyAmounts,
    monthlyAmountsVerified: true,
    sharedPolicyAllocationPresent: false,
    alternativeCalculationForYearOfMarriageElected: false,
    healthReimbursementArrangementPresent: false,
    selfEmployedHealthInsuranceDeductionClaimed: false,
    nonLawfullyPresentCoveredIndividual: false,
    ...options.premiumTaxCreditOverrides,
  };

  return baseInput({
    taxYear: options.taxYear ?? 2025,
    filingStatus,
    form1040AgiCents: options.householdModifiedAgiCents,
    premiumTaxCredit,
  });
}

function ptcScenario(
  id: `FED-PTC-${string}`,
  title: string,
  expectedPtcLineStatus: FederalCreditPhase6PtcScenarioDraft['expectedPtcLineStatus'],
  input: FederalCreditAccuracyInput,
): FederalCreditPhase6PtcScenarioDraft {
  return { id, title, expectedPtcLineStatus, input };
}

const zeroCoverageMonth: FederalPremiumTaxCreditMonthInput = {
  month: 12,
  enrollmentPremiumCents: 0,
  applicableSlcspPremiumCents: 0,
  advancePremiumTaxCreditCents: 0,
};

export const FEDERAL_CREDIT_PHASE6_PTC_SCENARIOS: readonly FederalCreditPhase6PtcScenarioDraft[] = deepFreeze([
  ptcScenario('FED-PTC-001', 'Exactly 100% FPL with PTC equal to advance payments.', 'calculated', ptcDraftInput({
    householdModifiedAgiCents: 1_506_000,
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1, enrollmentPremiumCents: 100_000,
      applicableSlcspPremiumCents: 90_000, advancePremiumTaxCreditCents: 90_000,
    })),
  })),
  ptcScenario('FED-PTC-002', 'Monthly PTC is capped by the enrollment premium.', 'calculated', ptcDraftInput({
    householdModifiedAgiCents: 6_500_000,
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1, enrollmentPremiumCents: 100_000,
      applicableSlcspPremiumCents: 180_000, advancePremiumTaxCreditCents: 0,
    })),
  })),
  ptcScenario('FED-PTC-003', 'SLCSP premium below the monthly contribution produces no PTC.', 'calculated', ptcDraftInput({
    householdModifiedAgiCents: 6_500_000,
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1, enrollmentPremiumCents: 100_000,
      applicableSlcspPremiumCents: 40_000, advancePremiumTaxCreditCents: 0,
    })),
  })),
  ptcScenario('FED-PTC-004', 'A zero-coverage December leaves the other eleven monthly calculations intact.', 'calculated', ptcDraftInput({
    householdModifiedAgiCents: 6_500_000,
    monthlyAmounts: [
      ...Array.from({ length: 11 }, (_, index) => ({
        month: index + 1, enrollmentPremiumCents: 100_000,
        applicableSlcspPremiumCents: 90_000, advancePremiumTaxCreditCents: 40_000,
      })),
      zeroCoverageMonth,
    ],
  })),
  ptcScenario('FED-PTC-005', 'Alaska poverty guideline applies to a one-person tax family.', 'calculated', ptcDraftInput({
    householdModifiedAgiCents: 1_881_000,
    povertyLineArea: 'alaska',
  })),
  ptcScenario('FED-PTC-006', 'Hawaii poverty guideline applies to a one-person tax family.', 'calculated', ptcDraftInput({
    householdModifiedAgiCents: 1_731_000,
    povertyLineArea: 'hawaii',
  })),
  ptcScenario('FED-PTC-007', 'Poverty guideline adds the amount for each person above family size eight.', 'calculated', ptcDraftInput({
    householdModifiedAgiCents: 5_810_000,
    taxFamilySize: 9,
  })),
  ptcScenario('FED-PTC-008', 'Below-poverty Marketplace estimate exception with APTC.', 'calculated', ptcDraftInput({
    householdModifiedAgiCents: 1_000_000,
    belowPovertyLineEligibilityPath: 'marketplace_estimated_income_at_least_100_percent',
    belowPovertyLineEligibilityVerified: true,
  })),
  ptcScenario('FED-PTC-009', 'Below-poverty lawful-presence and Medicaid-status exception without APTC.', 'calculated', ptcDraftInput({
    householdModifiedAgiCents: 1_000_000,
    belowPovertyLineEligibilityPath: 'lawfully_present_not_medicaid_eligible',
    belowPovertyLineEligibilityVerified: true,
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1, enrollmentPremiumCents: 100_000,
      applicableSlcspPremiumCents: 90_000, advancePremiumTaxCreditCents: 0,
    })),
  })),
  ptcScenario('FED-PTC-010', 'Below-poverty income without a verified eligibility exception is blocked.', 'unsupported', ptcDraftInput({
    householdModifiedAgiCents: 1_000_000,
  })),
  ptcScenario('FED-PTC-011', 'Verified MFS Exception 2 permits an otherwise eligible taxpayer to claim PTC.', 'calculated', ptcDraftInput({
    filingStatus: 'married_separately',
    householdModifiedAgiCents: 2_997_000,
    mfsException2ReviewFacts: {
      reviewVerified: true,
      livingApartWhenReturnFiled: true,
      exceptionBasis: 'domestic_abuse',
      form8962CertificationMade: true,
      priorUseHistoryVerified: true,
      priorUseHistory: [
        { taxYear: 2022, claimedUsingException2: false },
        { taxYear: 2023, claimedUsingException2: false },
        { taxYear: 2024, claimedUsingException2: false },
      ],
    },
  })),
  ptcScenario('FED-PTC-012', 'Verified MFS taxpayer without Exception 2 is ineligible and reconciles APTC repayment.', 'ineligible', ptcDraftInput({
    filingStatus: 'married_separately',
    householdModifiedAgiCents: 2_997_000,
    applicableTaxpayerEligible: false,
    mfsException2ReviewFacts: {
      reviewVerified: true,
      livingApartWhenReturnFiled: false,
      exceptionBasis: 'none',
      form8962CertificationMade: false,
      priorUseHistoryVerified: false,
      priorUseHistory: [],
    },
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1, enrollmentPremiumCents: 100_000,
      applicableSlcspPremiumCents: 90_000, advancePremiumTaxCreditCents: 90_000,
    })),
  })),
  ptcScenario('FED-PTC-013', 'MFS Exception 2 cannot be treated as false until the exception facts are verified.', 'unsupported', ptcDraftInput({
    filingStatus: 'married_separately',
    householdModifiedAgiCents: 2_997_000,
    applicableTaxpayerEligible: false,
  })),
  ptcScenario('FED-PTC-014', 'Shared-policy allocation without verified Situation 4 records is blocked.', 'unsupported', ptcDraftInput({
    householdModifiedAgiCents: 6_500_000,
    premiumTaxCreditOverrides: { sharedPolicyAllocationPresent: true },
  })),
  ptcScenario('FED-PTC-015', 'Unreconciled corrected or void Marketplace statements are blocked.', 'unsupported', ptcDraftInput({
    householdModifiedAgiCents: 6_500_000,
    premiumTaxCreditOverrides: { marketplaceStatementsReconciled: false },
  })),
  ptcScenario('FED-PTC-016', '2026 PTC rules remain unsupported until exact-year forms and tables are reviewed.', 'unsupported', ptcDraftInput({
    taxYear: 2026,
    householdModifiedAgiCents: 6_500_000,
  })),
  ptcScenario('FED-PTC-017', 'Out-of-order monthly rows are rejected.', 'unsupported', ptcDraftInput({
    householdModifiedAgiCents: 6_500_000,
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index === 0 ? 2 : index === 1 ? 1 : index + 1,
      enrollmentPremiumCents: 100_000, applicableSlcspPremiumCents: 90_000,
      advancePremiumTaxCreditCents: 40_000,
    })),
  })),
  ptcScenario('FED-PTC-018', 'Monthly APTC still above enrollment premiums after whole-dollar rounding is rejected.', 'unsupported', ptcDraftInput({
    householdModifiedAgiCents: 6_500_000,
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1, enrollmentPremiumCents: 100_000,
      applicableSlcspPremiumCents: 90_000, advancePremiumTaxCreditCents: 100_100,
    })),
  })),
  ptcScenario('FED-PTC-019', 'Non-boolean runtime eligibility cannot enter PTC arithmetic.', 'unsupported', ptcDraftInput({
    householdModifiedAgiCents: 6_500_000,
    premiumTaxCreditOverrides: { applicableTaxpayerEligible: 'true' as never },
  })),
  ptcScenario('FED-PTC-020', 'Self-employed health-insurance coordination is blocked pending Publication 974.', 'unsupported', ptcDraftInput({
    householdModifiedAgiCents: 6_500_000,
    premiumTaxCreditOverrides: { selfEmployedHealthInsuranceDeductionClaimed: true },
  })),
  ptcScenario('FED-PTC-021', 'MFS Situation 2 allocates APTC only and leaves monthly columns A through E blank.', 'ineligible', ptcDraftInput({
    filingStatus: 'married_separately',
    householdModifiedAgiCents: 6_024_000,
    applicableTaxpayerEligible: false,
    mfsException2ReviewFacts: {
      reviewVerified: true,
      livingApartWhenReturnFiled: false,
      exceptionBasis: 'none',
      form8962CertificationMade: false,
      priorUseHistoryVerified: true,
      priorUseHistory: [
        { taxYear: 2022, claimedUsingException2: false },
        { taxYear: 2023, claimedUsingException2: false },
        { taxYear: 2024, claimedUsingException2: false },
      ],
    },
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      enrollmentPremiumCents: 0,
      applicableSlcspPremiumCents: 0,
      advancePremiumTaxCreditCents: 0,
    })),
    premiumTaxCreditOverrides: {
      sharedPolicyAllocationPresent: true,
      sharedPolicyAllocationFactsVerified: true,
      sharedPolicyAllocations: [{
        allocationReference: 'mfs-situation2-ordinary',
        policyGroupReference: 'mfs-policy-ordinary',
        allocationSituation: 'married_filing_separately_situation_2',
        allocationBasis: 'required_equal_split_situation_2',
        firstMonth: 1,
        lastMonth: 12,
        monthlyPolicyAmounts: Array.from({ length: 12 }, (_, index) => ({
          month: index + 1,
          enrollmentPremiumCents: 100_000,
          applicableSlcspPremiumCents: 0,
          advancePremiumTaxCreditCents: 50_000,
        })),
      }],
    },
  })),
  ptcScenario('FED-PTC-022', 'MFS Situation 2 with Exception 2 allocates columns A and C but uses the coverage-family SLCSP.', 'calculated', ptcDraftInput({
    filingStatus: 'married_separately',
    householdModifiedAgiCents: 2_997_000,
    mfsException2ReviewFacts: {
      reviewVerified: true,
      livingApartWhenReturnFiled: true,
      exceptionBasis: 'domestic_abuse',
      form8962CertificationMade: true,
      priorUseHistoryVerified: true,
      priorUseHistory: [
        { taxYear: 2022, claimedUsingException2: false },
        { taxYear: 2023, claimedUsingException2: false },
        { taxYear: 2024, claimedUsingException2: false },
      ],
    },
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      enrollmentPremiumCents: 0,
      applicableSlcspPremiumCents: 60_000,
      advancePremiumTaxCreditCents: 0,
    })),
    premiumTaxCreditOverrides: {
      sharedPolicyAllocationPresent: true,
      sharedPolicyAllocationFactsVerified: true,
      sharedPolicyAllocations: [{
        allocationReference: 'mfs-situation2-exception2',
        policyGroupReference: 'mfs-policy-exception2',
        allocationSituation: 'married_filing_separately_situation_2',
        allocationBasis: 'required_equal_split_situation_2',
        firstMonth: 1,
        lastMonth: 12,
        monthlyPolicyAmounts: Array.from({ length: 12 }, (_, index) => ({
          month: index + 1,
          enrollmentPremiumCents: index < 10 ? 83_200 : 84_000,
          applicableSlcspPremiumCents: 100_000,
          advancePremiumTaxCreditCents: index < 10 ? 54_200 : 54_000,
        })),
      }],
    },
  })),
  ptcScenario('FED-PTC-023', 'Head-of-household Exception 1 Situation 2 allocates columns A and C but uses the coverage-family SLCSP.', 'calculated', ptcDraftInput({
    filingStatus: 'head_of_household',
    householdModifiedAgiCents: 2_997_000,
    marriedPersonsLivingApartException1ReviewFacts: {
      reviewVerified: true,
      qualifiesForHeadOfHouseholdUnderMarriedPersonsLivingApartRule: true,
    },
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      enrollmentPremiumCents: 0,
      applicableSlcspPremiumCents: 60_000,
      advancePremiumTaxCreditCents: 0,
    })),
    premiumTaxCreditOverrides: {
      sharedPolicyAllocationPresent: true,
      sharedPolicyAllocationFactsVerified: true,
      sharedPolicyAllocations: [{
        allocationReference: 'hoh-exception1-situation2',
        policyGroupReference: 'hoh-exception1-policy',
        allocationSituation: 'married_filing_separately_situation_2',
        allocationBasis: 'required_equal_split_situation_2',
        firstMonth: 1,
        lastMonth: 12,
        monthlyPolicyAmounts: Array.from({ length: 12 }, (_, index) => ({
          month: index + 1,
          enrollmentPremiumCents: index < 10 ? 83_200 : 84_000,
          applicableSlcspPremiumCents: 70_000,
          advancePremiumTaxCreditCents: index < 10 ? 54_200 : 54_000,
        })),
      }],
    },
  })),
  ptcScenario('FED-PTC-024', 'No-APTC Situation 3 allocates enrollment premiums by the two coverage families’ applicable SLCSP premiums.', 'calculated', ptcDraftInput({
    householdModifiedAgiCents: 1_506_000,
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      enrollmentPremiumCents: 0,
      applicableSlcspPremiumCents: 100_000,
      advancePremiumTaxCreditCents: 0,
    })),
    premiumTaxCreditOverrides: {
      sharedPolicyAllocationPresent: true,
      sharedPolicyAllocationFactsVerified: true,
      sharedPolicyAllocations: [{
        allocationReference: 'situation3-no-aptc',
        policyGroupReference: 'situation3-shared-policy',
        allocationSituation: 'two_tax_families_situation_3',
        allocationBasis: 'proportional_coverage_family_slcsp_situation_3',
        taxFamilyCountOnPolicy: 2,
        firstMonth: 1,
        lastMonth: 12,
        monthlyPolicyAmounts: Array.from({ length: 12 }, (_, index) => ({
          month: index + 1,
          enrollmentPremiumCents: 120_000,
          applicableSlcspPremiumCents: 150_000,
          advancePremiumTaxCreditCents: 0,
          otherTaxFamilyApplicableSlcspPremiumCents: 50_000,
        })),
      }],
    },
  })),
]);

export const FEDERAL_CREDIT_PHASE6_PTC_SCENARIO_COUNT = FEDERAL_CREDIT_PHASE6_PTC_SCENARIOS.length;

export interface FederalCreditPhase6InteractionScenario {
  readonly id: `CREDIT-X-${string}`;
  readonly title: string;
  readonly input: FederalCreditAccuracyInput;
}

const interactionChild = (personId: string) => child(personId, { eitcClaimRightVerified: true });
const interactionAotc = student('education-aotc', 'aotc', 400_000);
const interactionLlc = student('education-llc', 'llc', 500_000);

export const FEDERAL_CREDIT_PHASE6_INTERACTION_SCENARIOS: readonly FederalCreditPhase6InteractionScenario[] = deepFreeze([
  {
    id: 'CREDIT-X-001', title: 'Worksheet earned income with two qualifying children: EITC + CTC + ACTC.',
    input: baseInput({
      incomeTaxAvailableForPhase6CreditsCents: 100_000,
      dependents: dependentsFacts([interactionChild('child-1'), interactionChild('child-2')], { actcEarnedIncomeCents: 1_800_000 }),
      eitc: eitcFacts([interactionChild('child-1'), interactionChild('child-2')], {
        earnedIncomeCents: 1_800_000, adjustedGrossIncomeCents: 1_800_000,
      }),
    }),
  },
  {
    id: 'CREDIT-X-002', title: 'Schedule C worksheet result and SE tax context with EITC + CTC.',
    input: baseInput({
      otherFederalTaxesCents: 500_000,
      dependents: dependentsFacts([interactionChild('child-1')], { actcEarnedIncomeCents: 1_500_000 }),
      eitc: eitcFacts([interactionChild('child-1')], {
        earnedIncomeCents: 1_500_000, adjustedGrossIncomeCents: 1_500_000,
      }),
    }),
  },
  {
    id: 'CREDIT-X-003', title: 'W-2 worksheet, dependent care, and CTC apply to the same return.',
    input: baseInput({
      form1040AgiCents: 4_000_000,
      dependents: dependentsFacts([interactionChild('child-1')]),
      dependentCare: careFacts({ persons: [{
        personId: 'child-1', qualifyingPersonEligibilityVerified: true, qualifiedWorkRelatedExpensesCents: 300_000,
      }] }),
    }),
  },
  {
    id: 'CREDIT-X-004', title: 'Education nonrefundable amount is ordered before the Saver’s Credit.',
    input: baseInput({
      form1040AgiCents: 2_375_000,
      education: educationFacts([interactionAotc]),
      savers: saverFacts('single', 2_375_000),
    }),
  },
  {
    id: 'CREDIT-X-005', title: 'QBI-adjusted tax worksheet result feeds the EITC/CTC credit stage.',
    input: baseInput({
      incomeTaxAvailableForPhase6CreditsCents: 300_000,
      dependents: dependentsFacts([interactionChild('child-1')]),
      eitc: eitcFacts([interactionChild('child-1')], {
        earnedIncomeCents: 1_000_000, adjustedGrossIncomeCents: 1_200_000,
      }),
    }),
  },
  {
    id: 'CREDIT-X-006', title: 'High AGI with NIIT and nonrefundable credits uses separate tax and AGI inputs.',
    input: baseInput({
      form1040AgiCents: 25_000_000,
      incomeTaxAvailableForPhase6CreditsCents: 1_000_000,
      otherFederalTaxesCents: 2_000_000,
      dependentCare: careFacts(),
      education: educationFacts([interactionLlc], 25_000_000),
    }),
  },
  {
    id: 'CREDIT-X-007', title: 'Zero pre-credit income tax with refundable EITC and ACTC.',
    input: baseInput({
      incomeTaxAvailableForPhase6CreditsCents: 0,
      dependents: dependentsFacts([interactionChild('child-1')], { actcEarnedIncomeCents: 500_000 }),
      eitc: eitcFacts([interactionChild('child-1')], {
        earnedIncomeCents: 500_000, adjustedGrossIncomeCents: 500_000,
      }),
    }),
  },
  {
    id: 'CREDIT-X-008', title: 'Care, AOTC, LLC, Saver’s Credit, and CTC are capped against one remaining-tax balance.',
    input: baseInput({
      incomeTaxAvailableForPhase6CreditsCents: 300_000,
      dependents: dependentsFacts([interactionChild('child-1')]),
      dependentCare: careFacts(),
      education: educationFacts([interactionAotc, interactionLlc]),
      savers: saverFacts('single', 5_000_000),
    }),
  },
  {
    id: 'CREDIT-X-009', title: 'Two children, care, education, EITC, and CTC recompute from the same verified child facts.',
    input: baseInput({
      form1040AgiCents: 2_000_000,
      incomeTaxAvailableForPhase6CreditsCents: 500_000,
      dependents: dependentsFacts([interactionChild('child-1'), interactionChild('child-2')], { actcEarnedIncomeCents: 2_000_000 }),
      eitc: eitcFacts([interactionChild('child-1'), interactionChild('child-2')], {
        earnedIncomeCents: 2_000_000, adjustedGrossIncomeCents: 2_000_000,
      }),
      dependentCare: careFacts({ persons: [
        { personId: 'child-1', qualifyingPersonEligibilityVerified: true, qualifiedWorkRelatedExpensesCents: 300_000 },
        { personId: 'child-2', qualifyingPersonEligibilityVerified: true, qualifiedWorkRelatedExpensesCents: 300_000 },
      ] }),
      education: educationFacts([interactionAotc]),
    }),
  },
  {
    id: 'CREDIT-X-010', title: 'MFJ two-earner return coordinates multiple children, credits, Saver contributions, and withholding.',
    input: baseInput({
      filingStatus: 'married_jointly',
      incomeTaxAvailableForPhase6CreditsCents: 1_500_000,
      form1040AgiCents: 5_000_000,
      withholdingCents: 600_000,
      estimatedTaxPaymentsCents: 100_000,
      dependents: dependentsFacts([interactionChild('child-1'), interactionChild('child-2')]),
      eitc: eitcFacts([interactionChild('child-1'), interactionChild('child-2')], {
        earnedIncomeCents: 3_000_000, adjustedGrossIncomeCents: 5_000_000,
      }),
      dependentCare: careFacts({ taxpayerEarnedIncomeCents: 4_000_000, spouseEarnedIncomeCents: 4_000_000 }),
      education: educationFacts([interactionAotc], 5_000_000),
      savers: saverFacts('married_jointly', 5_000_000, 200_000, 200_000),
    }),
  },
]);

/** These inputs exercise the documented branches; they are not independent golden locks. */
export const FEDERAL_CREDIT_PHASE6_GOLDEN_EVIDENCE_STATUS = 'missing_independent_locks' as const;
