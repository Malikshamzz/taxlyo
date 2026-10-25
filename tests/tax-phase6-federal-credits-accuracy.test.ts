import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  calculateFederalCreditAccuracy,
  FEDERAL_CREDIT_ACCURACY_RELEASE_STATUS,
  FEDERAL_CREDIT_AUTHORITIES,
  FEDERAL_CREDIT_GOLDEN_EVIDENCE_STATUS,
  FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS,
  FEDERAL_CREDIT_PHASE6_BASE_SCENARIO_COUNT,
  FEDERAL_CREDIT_PHASE6_PTC_SCENARIOS,
  FEDERAL_CREDIT_PHASE6_PTC_SCENARIO_COUNT,
  FEDERAL_CREDIT_PHASE6_INTERACTION_SCENARIOS,
  determineAgeForTaxYear,
  resolveQualifyingChildSection152e,
} from '@/engines/tax/accuracy';
import type {
  FederalCreditAccuracyInput,
  FederalCreditDependentInput,
  FederalCreditId,
  FederalCreditLedgerLine,
} from '@/engines/tax/accuracy';
import { PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase6-2025-independent-golden-locks';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';

function baseInput(overrides: Partial<FederalCreditAccuracyInput> = {}): FederalCreditAccuracyInput {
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

function child(overrides: Partial<FederalCreditDependentInput> = {}): FederalCreditDependentInput {
  const ageAtYearEnd = overrides.ageAtYearEnd ?? 8;
  return {
    personId: 'child-1',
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

function section152eClaimAuthorization() {
  const result = resolveQualifyingChildSection152e({
    taxYear: 2025,
    facts: {
      separationBasis: 'lived_apart_last_six_months',
      parent1: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 40_000 },
      parent2: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 25_000 },
      currentTaxpayerParent: 'parent_2',
      currentReturnIncludesBothParents: false,
      totalChildSupportCents: 1_000_000,
      supportProvidedByOneOrBothParentsCents: 700_000,
      multipleSupportAgreementApplies: false,
      custody: {
        nightsWithParent1: 210,
        nightsWithParent2: 155,
        nightsInCustodyOfEitherParent: 365,
        separationOccurredDuringTaxYear: false,
        childLivedWithBothParentsBeforeSeparation: null,
        postSeparationPeriodNights: null,
        postSeparationNightsWithParent1: null,
        postSeparationNightsWithParent2: null,
        temporaryAbsencesAllocated: true,
        nightWorkScheduleAffectsCustodialParent: false,
        childEmancipatedDuringTaxYear: false,
        nightsExcludeTimeAfterEmancipation: false,
      },
      release: {
        method: 'form_8332_or_similar_statement',
        releaseTaxYears: [2025],
        releaseAllFutureYears: false,
        releaseSignedYear: 2025,
        releaseIdentifiesThisChild: true,
        releaseContainsRequiredFormInformation: true,
        releaseOnlyPurposeIsClaimRelease: true,
        signedByCustodialParent: true,
        releaseIsUnconditional: true,
        attachedToCurrentReturn: true,
        decreeEffectiveYear: null,
        decreeStatesNoncustodialParentMayClaim: null,
        decreeStatesCustodialParentWillNotClaim: null,
        decreePagesAndSignatureAttached: null,
        decreeChangedAfter1984ToDisallowClaim: null,
        noncustodialParentSupportCents: null,
        revocationStatusReviewed: true,
        revocationPresent: false,
        revocationTaxYears: null,
        revocationNoticeYear: null,
        revocationNoticeProvidedOrReasonablyAttempted: null,
      },
      review: {
        separationStatusVerified: true,
        parentIdentityVerified: true,
        supportAmountsVerified: true,
        custodyRecordVerified: true,
        releaseAndRevocationEvidenceVerified: true,
      },
    },
  });
  if (!result.claimAuthorization) throw new Error('Expected a reviewed § 152(e) authorization for the noncustodial parent.');
  return result.claimAuthorization;
}

function dependentFacts(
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
    actcEarnedIncomeCents: 2_000_000,
    actcEarnedIncomeWorksheetVerified: true,
    form2555Filed: false,
    ...overrides,
  };
}

function credit(result: ReturnType<typeof calculateFederalCreditAccuracy>, id: FederalCreditId): FederalCreditLedgerLine {
  const line = result.creditLedger.find((entry) => entry.creditId === id);
  if (!line) throw new Error(`Missing credit ledger row ${id}`);
  return line;
}

function eitcFacts(overrides: Partial<NonNullable<FederalCreditAccuracyInput['eitc']>> = {}) {
  return {
    earnedIncomeCents: 245_500,
    earnedIncomeWorksheetVerified: true,
    adjustedGrossIncomeCents: 245_500,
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
    qualifyingChildren: [child()],
    ...overrides,
  };
}

describe('Phase 6 Federal Tax Credits Accuracy', () => {
  it('registers all 120 documented base cases by credit family without calling them golden locks', () => {
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIO_COUNT).toBe(120);
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS).toHaveLength(120);
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS[0].id).toBe('FED-CREDIT-001');
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS[119].id).toBe('FED-CREDIT-120');
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS.filter((scenario) => scenario.group === 'ctc')).toHaveLength(20);
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS.filter((scenario) => scenario.group === 'actc')).toHaveLength(10);
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS.filter((scenario) => scenario.group === 'odc')).toHaveLength(10);
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS.filter((scenario) => scenario.group === 'eitc')).toHaveLength(25);
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS.filter((scenario) => scenario.group === 'care')).toHaveLength(20);
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS.filter((scenario) => scenario.group === 'education')).toHaveLength(20);
    expect(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS.filter((scenario) => scenario.group === 'savers')).toHaveLength(15);
    expect(FEDERAL_CREDIT_GOLDEN_EVIDENCE_STATUS).toBe('partial_independent_locks');
    expect(FEDERAL_CREDIT_ACCURACY_RELEASE_STATUS).toBe('blocked');
  });

  it('registers and executes the separate 2025 PTC scope and fail-closed scenario matrix', () => {
    expect(FEDERAL_CREDIT_PHASE6_PTC_SCENARIO_COUNT).toBe(24);
    expect(FEDERAL_CREDIT_PHASE6_PTC_SCENARIOS).toHaveLength(24);
    expect(new Set(FEDERAL_CREDIT_PHASE6_PTC_SCENARIOS.map(({ id }) => id)).size).toBe(24);

    for (const scenario of FEDERAL_CREDIT_PHASE6_PTC_SCENARIOS) {
      const result = calculateFederalCreditAccuracy(scenario.input);
      const ptcLine = credit(result, 'premium-tax-credit');
      expect(ptcLine.status, scenario.id).toBe(scenario.expectedPtcLineStatus);
      if (scenario.expectedPtcLineStatus === 'unsupported') {
        expect(result.blockers.length, scenario.id).toBeGreaterThan(0);
        expect(result.premiumTaxCreditReconciliation, scenario.id).toBeNull();
        expect(result.outputs.refundCents, scenario.id).toBeNull();
      } else {
        expect(result.blockers, scenario.id).toEqual([]);
        expect(result.premiumTaxCreditReconciliation, scenario.id).not.toBeNull();
      }
    }
  });

  it('executes the matrix deterministically and leaves the duplicate AOTC/LLC claimant blocked', () => {
    const results = FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS.map((scenario) => ({
      scenario,
      result: calculateFederalCreditAccuracy(scenario.input),
    }));
    const repeated = calculateFederalCreditAccuracy(FEDERAL_CREDIT_PHASE6_BASE_SCENARIOS[0].input);
    expect(results).toHaveLength(120);
    expect(results.every(({ result }) => result.creditLedger.length === 9)).toBe(true);
    expect(results.every(({ result }) => result.trace?.inputFingerprint)).toBe(true);
    expect(results.filter(({ result }) => result.blockers.length > 0).map(({ scenario }) => scenario.id))
      .toEqual(['FED-CREDIT-100']);
    expect(repeated.trace?.inputFingerprint).toBe(results[0].result.trace?.inputFingerprint);
    expect(repeated.trace?.engineVersion).toBe('phase6.4.0');
    expect(results.find(({ scenario }) => scenario.id === 'FED-CREDIT-100')?.result.blockers)
      .toContain('A student cannot receive both the AOTC and LLC on the same return.');
    expect(results.find(({ scenario }) => scenario.id === 'FED-CREDIT-057')?.result.creditLedger
      .find((line) => line.creditId === 'earned-income-credit')?.status).toBe('ineligible');
  });

  it('runs the ten documented cross-credit interaction scenarios through one ordered ledger', () => {
    expect(FEDERAL_CREDIT_PHASE6_INTERACTION_SCENARIOS).toHaveLength(10);
    expect(new Set(FEDERAL_CREDIT_PHASE6_INTERACTION_SCENARIOS.map((scenario) => scenario.id)).size).toBe(10);
    const results = FEDERAL_CREDIT_PHASE6_INTERACTION_SCENARIOS.map((scenario) => ({
      scenario,
      result: calculateFederalCreditAccuracy(scenario.input),
    }));
    expect(results.every(({ result }) => result.blockers.length === 0)).toBe(true);
    expect(results.every(({ result }) => result.trace?.ordering.length === 9)).toBe(true);

    const limited = results.find(({ scenario }) => scenario.id === 'CREDIT-X-008')?.result;
    expect(limited).toBeDefined();
    expect(credit(limited!, 'child-and-dependent-care-credit').nonrefundableAppliedCents).toBe(60_000);
    expect(credit(limited!, 'american-opportunity-credit').nonrefundableAppliedCents).toBe(150_000);
    expect(credit(limited!, 'lifetime-learning-credit').nonrefundableAppliedCents).toBe(90_000);
    expect(credit(limited!, 'savers-credit').nonrefundableAppliedCents).toBe(0);
    expect(limited!.outputs.incomeTaxAfterPhase6CreditsCents).toBe(0);
    expect(limited!.outputs.totalRefundableCreditsCents).toBe(270_000);
  });

  it('applies the 2025 CTC phaseout, tax limitation, and post-limitation ACTC cap in Schedule 8812 order', () => {
    const result = calculateFederalCreditAccuracy(baseInput({
      incomeTaxAvailableForPhase6CreditsCents: 100_000,
      dependents: dependentFacts([child()], {
        modifiedAgiCents: 20_000_100,
        actcEarnedIncomeCents: 2_000_000,
      }),
    }));

    expect(credit(result, 'child-tax-credit')).toMatchObject({
      amountBeforeLimitationCents: 215_000,
      nonrefundableAppliedCents: 100_000,
    });
    expect(credit(result, 'additional-child-tax-credit')).toMatchObject({
      refundableRequestedCents: 115_000,
      refundableAppliedCents: 115_000,
    });
    expect(result.outputs).toMatchObject({
      nonrefundableCreditsAppliedCents: 100_000,
      totalRefundableCreditsCents: 115_000,
      incomeTaxAfterPhase6CreditsCents: 0,
      refundCents: 115_000,
      balanceDueCents: 0,
    });
  });

  it('withholds CTC, ODC, and ACTC when dependency and any Phase 1 tiebreaker are not resolved', () => {
    const result = calculateFederalCreditAccuracy(baseInput({
      incomeTaxAvailableForPhase6CreditsCents: 100_000,
      dependents: dependentFacts([child({ dependentStatusVerified: false })]),
    }));

    expect(result.blockers).toContain(
      'Schedule 8812 dependency tests and any tie-breaker for child-1 are not verified.',
    );
    expect(credit(result, 'child-tax-credit')).toMatchObject({ status: 'needs_review', qualifyingCount: 0 });
    expect(credit(result, 'credit-for-other-dependents')).toMatchObject({ status: 'needs_review', qualifyingCount: 0 });
    expect(credit(result, 'additional-child-tax-credit')).toMatchObject({
      status: 'needs_review',
      qualifyingCount: 0,
      refundableRequestedCents: 0,
      refundableAppliedCents: 0,
    });
    expect(result.outputs.nonrefundableCreditsAppliedCents).toBe(0);
    expect(result.outputs.refundCents).toBeNull();
  });

  it('allows a verified § 152(e) noncustodial-parent CTC claim without granting EITC residency', () => {
    const authorization = section152eClaimAuthorization();
    const childFacts = child({
      livedWithTaxpayerMoreThanHalfYear: false,
      section152eClaimAuthorization: authorization,
      eitcLivedWithTaxpayerInUnitedStatesMoreThanHalfYear: false,
    });
    const result = calculateFederalCreditAccuracy(baseInput({
      dependents: dependentFacts([childFacts]),
      eitc: eitcFacts({ qualifyingChildren: [childFacts] }),
    }));

    expect(result.blockers).toEqual([]);
    expect(credit(result, 'child-tax-credit')).toMatchObject({
      status: 'calculated',
      qualifyingCount: 1,
      maximumCreditCents: 220_000,
    });
    expect(credit(result, 'earned-income-credit').qualifyingCount).toBe(0);
  });

  it('rejects a mismatched-year § 152(e) authorization and still requires dependency verification', () => {
    const validAuthorization = section152eClaimAuthorization();
    const wrongYearAuthorization = { ...validAuthorization, taxYear: 2024 } as typeof validAuthorization;
    const wrongYear = calculateFederalCreditAccuracy(baseInput({
      dependents: dependentFacts([child({
        livedWithTaxpayerMoreThanHalfYear: false,
        section152eClaimAuthorization: wrongYearAuthorization,
      })]),
    }));
    expect(wrongYear.blockers).toContain(
      'Dependent child-1 has an invalid, mismatched-year, or unsupported IRC § 152(e) credit authorization.',
    );
    expect(wrongYear.outputs.refundCents).toBeNull();

    const unverifiedDependency = calculateFederalCreditAccuracy(baseInput({
      dependents: dependentFacts([child({
        livedWithTaxpayerMoreThanHalfYear: false,
        dependentStatusVerified: false,
        section152eClaimAuthorization: validAuthorization,
      })]),
    }));
    expect(unverifiedDependency.blockers).toContain(
      'Schedule 8812 dependency tests and any tie-breaker for child-1 are not verified.',
    );
    expect(credit(unverifiedDependency, 'child-tax-credit')).toMatchObject({ status: 'needs_review', qualifyingCount: 0 });
  });

  it('rejects an authorization expanded beyond the exact § 152(e) dependent-credit scope', () => {
    const validAuthorization = section152eClaimAuthorization();
    const expandedAuthorization = {
      ...validAuthorization,
      allowedBenefits: [...validAuthorization.allowedBenefits, 'earned_income_credit'],
    } as unknown as typeof validAuthorization;
    const result = calculateFederalCreditAccuracy(baseInput({
      dependents: dependentFacts([child({
        livedWithTaxpayerMoreThanHalfYear: false,
        section152eClaimAuthorization: expandedAuthorization,
      })]),
    }));

    expect(result.blockers).toContain(
      'Dependent child-1 has an invalid, mismatched-year, or unsupported IRC § 152(e) credit authorization.',
    );
    expect(credit(result, 'child-tax-credit')).toMatchObject({ status: 'needs_review', qualifyingCount: 0 });
  });

  it('preserves the indexed 2026 CTC and ACTC amounts while withholding unrelated unavailable-year credit tables', () => {
    const result = calculateFederalCreditAccuracy(baseInput({
      taxYear: 2026,
      incomeTaxAvailableForPhase6CreditsCents: 0,
      dependents: dependentFacts([child()], {
        actcEarnedIncomeCents: 2_000_000,
      }),
    }));
    expect(result.status).toBe('needs_review');
    expect(result.blockers).toEqual([]);
    expect(credit(result, 'child-tax-credit')).toMatchObject({
      maximumCreditCents: 220_000,
      nonrefundableAppliedCents: 0,
    });
    expect(credit(result, 'additional-child-tax-credit').refundableRequestedCents).toBe(170_000);
    expect(result.outputs.refundCents).toBe(170_000);
  });

  it('accepts the Phase 1 qualifying-surviving-spouse status and uses its credit-specific non-joint thresholds', () => {
    const result = calculateFederalCreditAccuracy(baseInput({
      filingStatus: 'qualifying_surviving_spouse',
      form1040AgiCents: 2_500_000,
      savers: {
        contributors: [{
          personId: 'taxpayer',
          role: 'taxpayer',
          qualifiedContributionsAfterDistributionsCents: 200_000,
          contributionAndDistributionFactsVerified: true,
          age18OrOlderAtYearEnd: true,
          canBeClaimedAsDependent: false,
          fullTimeStudent: false,
        }],
        adjustedGrossIncomeCents: 2_500_000,
        adjustedGrossIncomeWorksheetVerified: true,
      },
    }));
    expect(result.blockers).toEqual([]);
    expect(credit(result, 'savers-credit').amountBeforeLimitationCents).toBe(40_000);
  });

  it('matches the published EIC row and omits dependency-only support and citizenship tests', () => {
    const publishedRow = calculateFederalCreditAccuracy(baseInput({ eitc: eitcFacts() }));
    expect(credit(publishedRow, 'earned-income-credit').refundableRequestedCents).toBe(84_200);

    const earnedIncomePhaseInTrace = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({ qualifyingChildren: [child()], earnedIncomeCents: 1_000_000, adjustedGrossIncomeCents: 1_000_000 }),
    }));
    expect(credit(earnedIncomePhaseInTrace, 'earned-income-credit')).toMatchObject({
      phaseInAmountCents: 340_900,
      phaseOutReductionCents: 0,
    });

    const childOutsideDependencyTestsStillQualifies = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({ qualifyingChildren: [child({
        providedMoreThanHalfOwnSupport: true,
        isUsCitizenNationalOrResidentAlien: false,
      })] }),
    }));
    expect(credit(childOutsideDependencyTestsStillQualifies, 'earned-income-credit')).toMatchObject({
      qualifyingCount: 1,
      refundableRequestedCents: 84_200,
    });

    const unverifiedMarriedChild = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({ qualifyingChildren: [child({ isMarriedAtYearEnd: true })] }),
    }));
    expect(unverifiedMarriedChild.blockers).toContain(
      'EITC qualifying child 1 requires a verified Pub. 596 married-child rule result.',
    );
    expect(unverifiedMarriedChild.outputs.refundCents).toBeNull();

    const eligibleMarriedChild = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({ qualifyingChildren: [child({
        isMarriedAtYearEnd: true,
        eitcMarriedChildRuleVerified: true,
        eitcMarriedChildRuleSatisfied: true,
      })] }),
    }));
    expect(credit(eligibleMarriedChild, 'earned-income-credit').qualifyingCount).toBe(1);

    const AGIControls = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({ earnedIncomeCents: 2_000_000, adjustedGrossIncomeCents: 3_000_000 }),
    }));
    expect(credit(AGIControls, 'earned-income-credit')).toMatchObject({
      refundableRequestedCents: 326_100,
      phaseInAmountCents: 432_800,
      phaseOutReductionCents: 106_700,
    });
  });

  it('derives the deceased joint filer’s EITC age test from verified birth and death dates', () => {
    const calculateDeceasedSpouse = (dateOfBirth: string, dateOfDeath: string) => calculateFederalCreditAccuracy(baseInput({
      filingStatus: 'married_jointly',
      eitc: eitcFacts({
        qualifyingChildren: [],
        taxpayerDateOfBirth: '1955-01-02',
        spouseDateOfBirth: dateOfBirth,
        taxpayerAgeAtYearEnd: 70,
        spouseAgeAtYearEnd: dateOfBirth.startsWith('2000') ? 25 : 65,
        spouseDiedDuringYear: true,
        spouseDateOfDeath: dateOfDeath,
        spouseDateOfDeathVerified: true,
        earnedIncomeCents: 500_000,
        adjustedGrossIncomeCents: 500_000,
      }),
    }));
    expect(credit(calculateDeceasedSpouse('2000-02-14', '2025-02-13'), 'earned-income-credit').status).toBe('calculated');
    expect(credit(calculateDeceasedSpouse('2000-02-14', '2025-02-12'), 'earned-income-credit').status).toBe('ineligible');
    expect(credit(calculateDeceasedSpouse('1960-02-14', '2025-02-13'), 'earned-income-credit').status).toBe('calculated');
    expect(credit(calculateDeceasedSpouse('1960-02-14', '2025-02-14'), 'earned-income-credit').status).toBe('ineligible');

    const calculateDeceasedTaxpayer = (dateOfBirth: string, dateOfDeath: string) => calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        qualifyingChildren: [],
        taxpayerDateOfBirth: dateOfBirth,
        taxpayerAgeAtYearEnd: dateOfBirth.startsWith('2000') ? 25 : 65,
        taxpayerDiedDuringYear: true,
        taxpayerDateOfDeath: dateOfDeath,
        taxpayerDateOfDeathVerified: true,
        spouseDateOfBirth: '1955-01-02',
        spouseAgeAtYearEnd: 70,
        earnedIncomeCents: 500_000,
        adjustedGrossIncomeCents: 500_000,
      }),
    }));
    expect(credit(calculateDeceasedTaxpayer('2000-02-14', '2025-02-13'), 'earned-income-credit').status).toBe('calculated');
    expect(credit(calculateDeceasedTaxpayer('2000-02-14', '2025-02-12'), 'earned-income-credit').status).toBe('ineligible');
    expect(credit(calculateDeceasedTaxpayer('1960-02-14', '2025-02-13'), 'earned-income-credit').status).toBe('calculated');
    expect(credit(calculateDeceasedTaxpayer('1960-02-14', '2025-02-14'), 'earned-income-credit').status).toBe('ineligible');
  });

  it('requires verified, tax-year-matching dates of death and blocks unresolved leap-day thresholds', () => {
    const missingDeathDate = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({ qualifyingChildren: [], taxpayerDiedDuringYear: true }),
    }));
    expect(missingDeathDate.blockers).toContain('EITC taxpayer date of death must be verified when the filer died during the year.');
    expect(missingDeathDate.blockers).toContain('EITC taxpayer date of death must be a valid calendar date within the tax year.');

    const unresolvedLeapDay = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        qualifyingChildren: [],
        taxpayerDateOfBirth: '2000-02-29',
        taxpayerAgeAtYearEnd: 25,
        taxpayerDiedDuringYear: true,
        taxpayerDateOfDeath: '2025-02-27',
        taxpayerDateOfDeathVerified: true,
        spouseDateOfBirth: '1955-01-02',
        spouseAgeAtYearEnd: 70,
      }),
    }));
    expect(unresolvedLeapDay.blockers).toContain('EITC taxpayer age at death is unresolved; the no-child age test cannot be determined.');
    expect(credit(unresolvedLeapDay, 'earned-income-credit').status).toBe('needs_review');
    expect(unresolvedLeapDay.outputs.refundCents).toBeNull();

    const deceasedClaimantWithChild = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        taxpayerDiedDuringYear: true,
        taxpayerDateOfDeath: '2025-06-01',
        taxpayerDateOfDeathVerified: true,
        qualifyingChildren: [child()],
      }),
    }));
    expect(deceasedClaimantWithChild.blockers).toEqual([]);
    expect(credit(deceasedClaimantWithChild, 'earned-income-credit')).toMatchObject({
      status: 'calculated',
      qualifyingCount: 1,
    });
  });

  it('uses the verified EITC-specific birth-date boundaries for childless filers', () => {
    for (const authorityId of [
      'irs.form-1040-instructions.eic.2025',
      'irs.pub596.eitc.2025',
    ]) {
      const authority = FEDERAL_CREDIT_AUTHORITIES.find(({ id }) => id === authorityId);
      expect(authority).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authority!.id,
        sourceEvidenceStatus: 'verified_snapshot',
        contentSha256: authority!.sourceSnapshotSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    const calculateChildless = (dateOfBirth: string, reportedAge: number) => calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        qualifyingChildren: [],
        taxpayerDateOfBirth: dateOfBirth,
        taxpayerDateOfBirthVerified: true,
        taxpayerAgeAtYearEnd: reportedAge,
        earnedIncomeCents: 1_000_000,
        adjustedGrossIncomeCents: 1_000_000,
      }),
    }));

    const lowerBoundary = calculateChildless('2001-01-01', 25);
    expect(credit(lowerBoundary, 'earned-income-credit')).toMatchObject({
      status: 'calculated',
      maximumCreditCents: 64_900,
      refundableRequestedCents: 64_900,
    });
    expect(lowerBoundary.blockers).toEqual([]);

    const justTooYoung = calculateChildless('2001-01-02', 24);
    expect(credit(justTooYoung, 'earned-income-credit')).toMatchObject({
      status: 'ineligible',
      refundableRequestedCents: 0,
    });
    expect(justTooYoung.blockers).toEqual([]);

    const upperBoundary = calculateChildless('1961-01-01', 65);
    expect(determineAgeForTaxYear('1961-01-01', 2025)).toMatchObject({
      status: 'known',
      taxAgeAtYearEnd: 65,
    });
    expect(credit(upperBoundary, 'earned-income-credit')).toMatchObject({
      status: 'calculated',
      maximumCreditCents: 64_900,
      refundableRequestedCents: 64_900,
    });
    expect(upperBoundary.blockers).toEqual([]);

    const justTooOld = calculateChildless('1960-12-31', 65);
    expect(credit(justTooOld, 'earned-income-credit')).toMatchObject({
      status: 'ineligible',
      refundableRequestedCents: 0,
    });
    expect(justTooOld.blockers).toEqual([]);

    const unverifiedBirthDate = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        qualifyingChildren: [],
        taxpayerDateOfBirthVerified: false,
      }),
    }));
    expect(unverifiedBirthDate.blockers).toContain(
      'EITC taxpayer date of birth must be verified for the EITC age test.',
    );
    expect(unverifiedBirthDate.outputs.refundCents).toBeNull();
  });

  it('resolves EITC qualifying-child age through the verified DOB and shared January 1 convention', () => {
    const pub501 = FEDERAL_CREDIT_AUTHORITIES.find(
      ({ id }) => id === 'irs.pub-501.2025.filing-status-age-blind',
    );
    expect(pub501).toBeDefined();
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: pub501!.id,
      sourceEvidenceStatus: 'verified_snapshot',
      contentSha256: pub501!.sourceSnapshotSha256,
      immutableSnapshotRef: pub501!.immutableSnapshotRef,
    });

    const januaryFirstChild = calculateFederalCreditAccuracy(baseInput({
      form1040AgiCents: 1_000_000,
      eitc: eitcFacts({
        earnedIncomeCents: 1_000_000,
        adjustedGrossIncomeCents: 1_000_000,
        qualifyingChildren: [child({
          ageAtYearEnd: 19,
          dateOfBirth: '2007-01-01',
          fullTimeStudentAtLeastFiveMonths: false,
        })],
      }),
    }));
    expect(determineAgeForTaxYear('2007-01-01', 2025)).toMatchObject({
      status: 'known',
      calendarAgeAtYearEnd: 18,
      taxAgeAtYearEnd: 19,
    });
    expect(credit(januaryFirstChild, 'earned-income-credit')).toMatchObject({
      status: 'calculated',
      qualifyingCount: 0,
      maximumCreditCents: 64_900,
      refundableRequestedCents: 64_900,
    });
    expect(januaryFirstChild.blockers).toEqual([]);

    const januarySecondChild = calculateFederalCreditAccuracy(baseInput({
      form1040AgiCents: 1_000_000,
      eitc: eitcFacts({
        earnedIncomeCents: 1_000_000,
        adjustedGrossIncomeCents: 1_000_000,
        qualifyingChildren: [child({
          ageAtYearEnd: 18,
          dateOfBirth: '2007-01-02',
          fullTimeStudentAtLeastFiveMonths: false,
        })],
      }),
    }));
    expect(credit(januarySecondChild, 'earned-income-credit').qualifyingCount).toBe(1);

    const sameWholeYearAgeButYoungerChild = calculateFederalCreditAccuracy(baseInput({
      form1040AgiCents: 1_000_000,
      eitc: eitcFacts({
        taxpayerDateOfBirth: '2005-01-02',
        taxpayerAgeAtYearEnd: 20,
        earnedIncomeCents: 1_000_000,
        adjustedGrossIncomeCents: 1_000_000,
        qualifyingChildren: [child({
          relationship: 'sibling',
          ageAtYearEnd: 20,
          dateOfBirth: '2005-12-31',
          fullTimeStudentAtLeastFiveMonths: true,
        })],
      }),
    }));
    expect(determineAgeForTaxYear('2005-01-02', 2025).taxAgeAtYearEnd).toBe(20);
    expect(determineAgeForTaxYear('2005-12-31', 2025).taxAgeAtYearEnd).toBe(20);
    expect(credit(sameWholeYearAgeButYoungerChild, 'earned-income-credit')).toMatchObject({
      status: 'calculated',
      qualifyingCount: 1,
    });
    expect(sameWholeYearAgeButYoungerChild.blockers).toEqual([]);

    const sameWholeYearAgeButOlderChild = calculateFederalCreditAccuracy(baseInput({
      form1040AgiCents: 1_000_000,
      eitc: eitcFacts({
        taxpayerDateOfBirth: '2005-12-31',
        taxpayerAgeAtYearEnd: 20,
        earnedIncomeCents: 1_000_000,
        adjustedGrossIncomeCents: 1_000_000,
        qualifyingChildren: [child({
          relationship: 'sibling',
          ageAtYearEnd: 21,
          dateOfBirth: '2005-01-01',
          fullTimeStudentAtLeastFiveMonths: true,
        })],
      }),
    }));
    expect(credit(sameWholeYearAgeButOlderChild, 'earned-income-credit')).toMatchObject({
      status: 'ineligible',
      qualifyingCount: 0,
    });
    expect(sameWholeYearAgeButOlderChild.blockers).toEqual([]);

    const childYoungerOnlyThanJointSpouse = calculateFederalCreditAccuracy(baseInput({
      filingStatus: 'married_jointly',
      form1040AgiCents: 1_000_000,
      eitc: eitcFacts({
        taxpayerDateOfBirth: '2005-12-31',
        taxpayerAgeAtYearEnd: 20,
        spouseDateOfBirth: '2005-01-02',
        spouseAgeAtYearEnd: 20,
        earnedIncomeCents: 1_000_000,
        adjustedGrossIncomeCents: 1_000_000,
        qualifyingChildren: [child({
          relationship: 'sibling',
          ageAtYearEnd: 20,
          dateOfBirth: '2005-02-01',
          fullTimeStudentAtLeastFiveMonths: true,
        })],
      }),
    }));
    expect(credit(childYoungerOnlyThanJointSpouse, 'earned-income-credit')).toMatchObject({
      status: 'calculated',
      qualifyingCount: 1,
    });
    expect(childYoungerOnlyThanJointSpouse.blockers).toEqual([]);

    const inconsistentAge = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        qualifyingChildren: [child({
          ageAtYearEnd: 18,
          dateOfBirth: '2007-01-01',
          fullTimeStudentAtLeastFiveMonths: false,
        })],
      }),
    }));
    expect(inconsistentAge.blockers).toContain(
      'EITC qualifying child child-1 reported age does not reconcile to its verified date of birth.',
    );
    expect(inconsistentAge.outputs.refundCents).toBeNull();
  });

  it('separately enforces the EITC taxpayer and joint spouse US-home test', () => {
    const taxpayerHomeOutsideUs = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({ taxpayerMainHomeInUnitedStatesMoreThanHalfYear: false }),
    }));
    expect(credit(taxpayerHomeOutsideUs, 'earned-income-credit')).toMatchObject({
      status: 'ineligible',
      refundableRequestedCents: 0,
    });
    expect(taxpayerHomeOutsideUs.blockers).toEqual([]);

    const jointSpouseHomeOutsideUs = calculateFederalCreditAccuracy(baseInput({
      filingStatus: 'married_jointly',
      eitc: eitcFacts({ spouseMainHomeInUnitedStatesMoreThanHalfYear: false }),
    }));
    expect(credit(jointSpouseHomeOutsideUs, 'earned-income-credit')).toMatchObject({
      status: 'ineligible',
      refundableRequestedCents: 0,
    });
    expect(jointSpouseHomeOutsideUs.blockers).toEqual([]);

    const residenceUnverified = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({ mainHomeResidencyTestVerified: false }),
    }));
    expect(residenceUnverified.blockers).toContain('EITC main-home-in-the-United-States test facts are not verified.');
    expect(residenceUnverified.outputs.refundCents).toBeNull();
  });

  it('requires and enforces the Form 2555 EITC exclusion', () => {
    const form1040Authority = FEDERAL_CREDIT_AUTHORITIES.find(
      ({ id }) => id === 'irs.form-1040-instructions.eic.2025',
    );
    expect(form1040Authority?.locator).toContain('Step 1 excludes filers filing Form 2555');
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: form1040Authority!.id,
      sourceEvidenceStatus: 'verified_snapshot',
      contentSha256: form1040Authority!.sourceSnapshotSha256,
      immutableSnapshotRef: form1040Authority!.immutableSnapshotRef,
    });

    const form2555Filed = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({ form2555Filed: true }),
    }));
    expect(credit(form2555Filed, 'earned-income-credit')).toMatchObject({
      status: 'ineligible',
      amountBeforeLimitationCents: 0,
      refundableRequestedCents: 0,
      refundableAppliedCents: 0,
      reason: 'Filing Form 2555 makes the taxpayer ineligible for the EITC.',
    });
    expect(form2555Filed.blockers).toEqual([]);

    const { form2555Filed: _unresolvedForm2555Filed, ...incompleteEitcFacts } = eitcFacts();
    void _unresolvedForm2555Filed;
    const form2555NotResolved = calculateFederalCreditAccuracy(baseInput({
      eitc: incompleteEitcFacts as NonNullable<FederalCreditAccuracyInput['eitc']>,
    }));
    expect(form2555NotResolved.blockers).toContain('EITC Form 2555 filing status must be explicitly resolved.');
    expect(form2555NotResolved.outputs.refundCents).toBeNull();

    const mismatchedReturnForms = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({ form2555Filed: true }),
      dependents: dependentFacts([child()], { form2555Filed: false }),
    }));
    expect(mismatchedReturnForms.blockers).toContain(
      'EITC and ACTC Form 2555 filing facts conflict and must be reconciled.',
    );
    expect(mismatchedReturnForms.outputs.refundCents).toBeNull();
  });

  it('distinguishes an unverified MFS EITC exception from a verified exception that fails', () => {
    const verifiedExceptionFails = calculateFederalCreditAccuracy(baseInput({
      filingStatus: 'married_separately',
      eitc: eitcFacts({ separatedSpouseEitcExceptionSatisfied: false }),
    }));
    expect(credit(verifiedExceptionFails, 'earned-income-credit')).toMatchObject({
      status: 'ineligible',
      refundableRequestedCents: 0,
    });
    expect(verifiedExceptionFails.blockers).toEqual([]);

    const exceptionNotVerified = calculateFederalCreditAccuracy(baseInput({
      filingStatus: 'married_separately',
      eitc: eitcFacts({ separatedSpouseEitcExceptionVerified: false }),
    }));
    expect(exceptionNotVerified.blockers).toContain(
      'Married-filing-separately EITC separated-spouse exception facts are not verified.',
    );
    expect(exceptionNotVerified.outputs.refundCents).toBeNull();
  });

  it('requires a verified U.S. residency result for each EITC child candidate', () => {
    const childOutsideUnitedStates = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        taxpayerDateOfBirth: '2001-01-02',
        taxpayerAgeAtYearEnd: 24,
        qualifyingChildren: [child({ eitcLivedWithTaxpayerInUnitedStatesMoreThanHalfYear: false })],
      }),
    }));
    expect(credit(childOutsideUnitedStates, 'earned-income-credit')).toMatchObject({
      status: 'ineligible',
      qualifyingCount: 0,
      refundableRequestedCents: 0,
    });
    expect(childOutsideUnitedStates.blockers).toEqual([]);

    const childResidencyUnknown = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        taxpayerDateOfBirth: '2001-01-02',
        taxpayerAgeAtYearEnd: 24,
        qualifyingChildren: [child({ eitcUsResidencyTestVerified: false })],
      }),
    }));
    expect(childResidencyUnknown.blockers).toContain('EITC qualifying child child-1 U.S.-residency test facts are not verified.');
    expect(childResidencyUnknown.outputs.refundCents).toBeNull();

    const conflictingResidency = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        qualifyingChildren: [child({ livedWithTaxpayerMoreThanHalfYear: false })],
      }),
    }));
    expect(conflictingResidency.blockers).toContain(
      'EITC qualifying child child-1 has conflicting general and U.S.-specific residency results.',
    );
    expect(conflictingResidency.outputs.refundCents).toBeNull();
  });

  it('honors the EIC table special last bands on both sides of exact phaseout endpoints', () => {
    const lastPositiveBand = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        earnedIncomeCents: 5_043_300,
        adjustedGrossIncomeCents: 5_043_300,
      }),
    }));
    const atFullPhaseout = calculateFederalCreditAccuracy(baseInput({
      eitc: eitcFacts({
        earnedIncomeCents: 5_043_400,
        adjustedGrossIncomeCents: 5_043_400,
      }),
    }));
    expect(credit(lastPositiveBand, 'earned-income-credit').refundableRequestedCents).toBe(300);
    expect(credit(atFullPhaseout, 'earned-income-credit').refundableRequestedCents).toBe(0);
  });

  it('uses the Form 2441 graduated care percentage and clips the credit to tax after higher-priority credits', () => {
    const input = baseInput({
      form1040AgiCents: 1_500_000,
      incomeTaxAvailableForPhase6CreditsCents: 50_000,
      dependentCare: {
        persons: [{ personId: 'care-1', qualifyingPersonEligibilityVerified: true, qualifiedWorkRelatedExpensesCents: 300_000 }],
        providerEligibilityAndIdentificationVerified: true,
        providerIsEligible: true,
        workRelatedExpenseAndWorkRequirementVerified: true,
        workRequirementsSatisfied: true,
        earnedIncomeLimitWorksheetVerified: true,
        taxpayerEarnedIncomeCents: 5_000_000,
        deductibleDependentCareBenefitsCents: 0,
        excludableDependentCareBenefitsCents: 0,
        dependentCareBenefitsWorksheetVerified: true,
      },
    });
    const result = calculateFederalCreditAccuracy(input);
    expect(credit(result, 'child-and-dependent-care-credit')).toMatchObject({
      amountBeforeLimitationCents: 105_000,
      nonrefundableAppliedCents: 50_000,
      unusedNonrefundableCents: 55_000,
    });
    expect(result.outputs.incomeTaxAfterPhase6CreditsCents).toBe(0);
  });

  it('matches Form 2441 applicable-percentage bands at exact thresholds and immediately above them', () => {
    const cases = [
      { agiDollars: 15_000, expectedCreditCents: 105_000 },
      { agiDollars: 15_001, expectedCreditCents: 102_000 },
      { agiDollars: 17_000, expectedCreditCents: 102_000 },
      { agiDollars: 17_001, expectedCreditCents: 99_000 },
      { agiDollars: 43_000, expectedCreditCents: 63_000 },
      { agiDollars: 43_001, expectedCreditCents: 60_000 },
      { agiDollars: 50_000, expectedCreditCents: 60_000 },
    ] as const;

    for (const { agiDollars, expectedCreditCents } of cases) {
      const result = calculateFederalCreditAccuracy(baseInput({
        form1040AgiCents: agiDollars * 100,
        dependentCare: {
          persons: [{ personId: 'care-1', qualifyingPersonEligibilityVerified: true, qualifiedWorkRelatedExpensesCents: 300_000 }],
          providerEligibilityAndIdentificationVerified: true,
          providerIsEligible: true,
          workRelatedExpenseAndWorkRequirementVerified: true,
          workRequirementsSatisfied: true,
          earnedIncomeLimitWorksheetVerified: true,
          taxpayerEarnedIncomeCents: 5_000_000,
          deductibleDependentCareBenefitsCents: 0,
          excludableDependentCareBenefitsCents: 0,
          dependentCareBenefitsWorksheetVerified: true,
        },
      }));

      expect(credit(result, 'child-and-dependent-care-credit').amountBeforeLimitationCents)
        .toBe(expectedCreditCents);
    }
  });

  it('subtracts both Form 2441 benefit lines before the earned-income limit and adds verified Worksheet A line 9b', () => {
    const calculateCareCredit = (priorYearCreditCents: number) => calculateFederalCreditAccuracy(baseInput({
      form1040AgiCents: 1_500_000,
      priorYearDependentCareCredit: { creditCents: priorYearCreditCents, worksheetVerified: true },
      dependentCare: {
        persons: [{ personId: 'care-1', qualifyingPersonEligibilityVerified: true, qualifiedWorkRelatedExpensesCents: 500_000 }],
        providerEligibilityAndIdentificationVerified: true,
        providerIsEligible: true,
        workRelatedExpenseAndWorkRequirementVerified: true,
        workRequirementsSatisfied: true,
        earnedIncomeLimitWorksheetVerified: true,
        taxpayerEarnedIncomeCents: 100_000,
        deductibleDependentCareBenefitsCents: 30_000,
        excludableDependentCareBenefitsCents: 70_000,
        dependentCareBenefitsWorksheetVerified: true,
      },
    }));

    const currentYearOnly = calculateCareCredit(0);
    expect(credit(currentYearOnly, 'child-and-dependent-care-credit').amountBeforeLimitationCents).toBe(35_000);

    const withPriorYearWorksheetAmount = calculateCareCredit(7_000);
    expect(credit(withPriorYearWorksheetAmount, 'child-and-dependent-care-credit')).toMatchObject({
      amountBeforeLimitationCents: 42_000,
      nonrefundableRequestedCents: 42_000,
      status: 'calculated',
    });

    const priorYearOnly = calculateFederalCreditAccuracy(baseInput({
      priorYearDependentCareCredit: { creditCents: 70_000, worksheetVerified: true },
    }));
    expect(credit(priorYearOnly, 'child-and-dependent-care-credit')).toMatchObject({
      maximumCreditCents: 70_000,
      amountBeforeLimitationCents: 70_000,
      nonrefundableRequestedCents: 70_000,
      nonrefundableAppliedCents: 70_000,
      status: 'calculated',
      formWorksheet: 'Form 2441 line 9b, Worksheet A for 2024 expenses paid in 2025',
    });

    const priorYearWithNoEligibleCurrentCare = calculateFederalCreditAccuracy(baseInput({
      priorYearDependentCareCredit: { creditCents: 7_000, worksheetVerified: true },
      dependentCare: {
        persons: [],
        providerEligibilityAndIdentificationVerified: true,
        providerIsEligible: false,
        workRelatedExpenseAndWorkRequirementVerified: true,
        workRequirementsSatisfied: false,
        earnedIncomeLimitWorksheetVerified: true,
        taxpayerEarnedIncomeCents: 0,
        deductibleDependentCareBenefitsCents: 0,
        excludableDependentCareBenefitsCents: 0,
        dependentCareBenefitsWorksheetVerified: true,
        mfsExceptionVerified: true,
      },
    }));
    expect(credit(priorYearWithNoEligibleCurrentCare, 'child-and-dependent-care-credit')).toMatchObject({
      amountBeforeLimitationCents: 7_000,
      nonrefundableAppliedCents: 7_000,
      formWorksheet: 'Form 2441 line 9b, Worksheet A for 2024 expenses paid in 2025',
    });
  });

  it('splits AOTC refundable and nonrefundable portions while LLC remains nonrefundable', () => {
    const aotc = calculateFederalCreditAccuracy(baseInput({
      education: {
        students: [{
          studentId: 'student-1', creditType: 'aotc', eligibilityVerified: true,
          eligibleForClaimedCredit: true, adjustedQualifiedExpensesCents: 400_000,
          adjustedQualifiedExpensesVerified: true, priorAotcYearsClaimed: 0,
        }],
        modifiedAgiCents: 5_000_000,
        modifiedAgiWorksheetVerified: true,
        refundableAotcEligibilityVerified: true,
        taxpayerEligibleForRefundableAotc: true,
      },
    }));
    expect(credit(aotc, 'american-opportunity-credit')).toMatchObject({
      amountBeforeLimitationCents: 250_000,
      nonrefundableRequestedCents: 150_000,
      refundableRequestedCents: 100_000,
    });

    const llc = calculateFederalCreditAccuracy(baseInput({
      education: {
        students: [{
          studentId: 'student-1', creditType: 'llc', eligibilityVerified: true,
          eligibleForClaimedCredit: true, adjustedQualifiedExpensesCents: 1_500_000,
          adjustedQualifiedExpensesVerified: true,
        }],
        modifiedAgiCents: 5_000_000,
        modifiedAgiWorksheetVerified: true,
        refundableAotcEligibilityVerified: true,
        taxpayerEligibleForRefundableAotc: true,
      },
    }));
    expect(credit(llc, 'lifetime-learning-credit')).toMatchObject({
      amountBeforeLimitationCents: 200_000,
      nonrefundableRequestedCents: 200_000,
      refundableRequestedCents: 0,
    });
  });

  it('applies Form 8863 single and joint MAGI phaseout boundaries at cent precision', () => {
    const calculateAotcAtMagi = (
      filingStatus: 'single' | 'married_jointly',
      modifiedAgiCents: number,
    ) => calculateFederalCreditAccuracy(baseInput({
      filingStatus,
      form1040AgiCents: modifiedAgiCents,
      education: {
        students: [{
          studentId: 'phaseout-boundary-student', creditType: 'aotc',
          eligibilityVerified: true, eligibleForClaimedCredit: true,
          adjustedQualifiedExpensesCents: 400_000, adjustedQualifiedExpensesVerified: true,
          priorAotcYearsClaimed: 0,
        }],
        modifiedAgiCents,
        modifiedAgiWorksheetVerified: true,
        refundableAotcEligibilityVerified: true,
        taxpayerEligibleForRefundableAotc: true,
      },
    }));

    const singleCases = [
      [8_000_000, 250_000],
      [8_000_500, 249_875],
      [8_500_000, 125_000],
      [8_999_900, 25],
      [9_000_000, 0],
      [9_000_100, 0],
    ] as const;
    for (const [agiCents, expectedAotcCents] of singleCases) {
      const result = calculateAotcAtMagi('single', agiCents);
      expect(result.blockers).toEqual([]);
      expect(credit(result, 'american-opportunity-credit').amountBeforeLimitationCents)
        .toBe(expectedAotcCents);
    }

    const jointCases = [
      [16_000_000, 250_000],
      [16_001_000, 249_875],
      [17_000_000, 125_000],
      [17_999_900, 13],
      [18_000_000, 0],
      [18_000_100, 0],
    ] as const;
    for (const [agiCents, expectedAotcCents] of jointCases) {
      const result = calculateAotcAtMagi('married_jointly', agiCents);
      expect(result.blockers).toEqual([]);
      expect(credit(result, 'american-opportunity-credit').amountBeforeLimitationCents)
        .toBe(expectedAotcCents);
    }
  });

  it('uses Saver’s Credit filing-status thresholds and per-person contribution caps', () => {
    const singleAtFirstThreshold = calculateFederalCreditAccuracy(baseInput({
      savers: {
        contributors: [{
          personId: 'taxpayer', role: 'taxpayer', qualifiedContributionsAfterDistributionsCents: 400_000,
          contributionAndDistributionFactsVerified: true, age18OrOlderAtYearEnd: true,
          canBeClaimedAsDependent: false, fullTimeStudent: false,
        }],
        adjustedGrossIncomeCents: 2_375_000,
        adjustedGrossIncomeWorksheetVerified: true,
      },
    }));
    expect(credit(singleAtFirstThreshold, 'savers-credit')).toMatchObject({
      maximumCreditCents: 100_000,
      amountBeforeLimitationCents: 100_000,
    });

    const hohAtSameIncome = calculateFederalCreditAccuracy(baseInput({
      filingStatus: 'head_of_household',
      savers: {
        contributors: [{
          personId: 'taxpayer', role: 'taxpayer', qualifiedContributionsAfterDistributionsCents: 200_000,
          contributionAndDistributionFactsVerified: true, age18OrOlderAtYearEnd: true,
          canBeClaimedAsDependent: false, fullTimeStudent: false,
        }],
        adjustedGrossIncomeCents: 2_375_000,
        adjustedGrossIncomeWorksheetVerified: true,
      },
    }));
    expect(credit(hohAtSameIncome, 'savers-credit').amountBeforeLimitationCents).toBe(100_000);

    const atThirtyThousand = (filingStatus: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household') =>
      calculateFederalCreditAccuracy(baseInput({
        filingStatus,
        savers: {
          contributors: [{
            personId: 'taxpayer', role: 'taxpayer', qualifiedContributionsAfterDistributionsCents: 200_000,
            contributionAndDistributionFactsVerified: true, age18OrOlderAtYearEnd: true,
            canBeClaimedAsDependent: false, fullTimeStudent: false,
          }],
          adjustedGrossIncomeCents: 3_000_000,
          adjustedGrossIncomeWorksheetVerified: true,
        },
      }));
    expect(credit(atThirtyThousand('single'), 'savers-credit').amountBeforeLimitationCents).toBe(20_000);
    expect(credit(atThirtyThousand('married_separately'), 'savers-credit').amountBeforeLimitationCents).toBe(20_000);
    expect(credit(atThirtyThousand('married_jointly'), 'savers-credit').amountBeforeLimitationCents).toBe(100_000);
    expect(credit(atThirtyThousand('head_of_household'), 'savers-credit').amountBeforeLimitationCents).toBe(100_000);

    const mfjAtSecondThreshold = calculateFederalCreditAccuracy(baseInput({
      filingStatus: 'married_jointly',
      savers: {
        contributors: [{
          personId: 'taxpayer', role: 'taxpayer', qualifiedContributionsAfterDistributionsCents: 200_000,
          contributionAndDistributionFactsVerified: true, age18OrOlderAtYearEnd: true,
          canBeClaimedAsDependent: false, fullTimeStudent: false,
        }],
        adjustedGrossIncomeCents: 5_000_000,
        adjustedGrossIncomeWorksheetVerified: true,
      },
    }));
    expect(credit(mfjAtSecondThreshold, 'savers-credit').amountBeforeLimitationCents).toBe(20_000);
  });

  it('matches every 2025 Form 8880 filing-status rate boundary', () => {
    const cases = [
      { filingStatus: 'single', agiDollars: 23_750, expectedCreditCents: 100_000 },
      { filingStatus: 'single', agiDollars: 23_751, expectedCreditCents: 40_000 },
      { filingStatus: 'single', agiDollars: 25_500, expectedCreditCents: 40_000 },
      { filingStatus: 'single', agiDollars: 25_501, expectedCreditCents: 20_000 },
      { filingStatus: 'single', agiDollars: 39_500, expectedCreditCents: 20_000 },
      { filingStatus: 'single', agiDollars: 39_501, expectedCreditCents: 0 },
      { filingStatus: 'married_separately', agiDollars: 25_500, expectedCreditCents: 40_000 },
      { filingStatus: 'qualifying_surviving_spouse', agiDollars: 25_501, expectedCreditCents: 20_000 },
      { filingStatus: 'head_of_household', agiDollars: 35_625, expectedCreditCents: 100_000 },
      { filingStatus: 'head_of_household', agiDollars: 35_626, expectedCreditCents: 40_000 },
      { filingStatus: 'head_of_household', agiDollars: 38_250, expectedCreditCents: 40_000 },
      { filingStatus: 'head_of_household', agiDollars: 38_251, expectedCreditCents: 20_000 },
      { filingStatus: 'head_of_household', agiDollars: 59_250, expectedCreditCents: 20_000 },
      { filingStatus: 'head_of_household', agiDollars: 59_251, expectedCreditCents: 0 },
      { filingStatus: 'married_jointly', agiDollars: 47_500, expectedCreditCents: 100_000 },
      { filingStatus: 'married_jointly', agiDollars: 47_501, expectedCreditCents: 20_000 },
      { filingStatus: 'married_jointly', agiDollars: 51_000, expectedCreditCents: 20_000 },
      { filingStatus: 'married_jointly', agiDollars: 51_001, expectedCreditCents: 20_000 },
      { filingStatus: 'married_jointly', agiDollars: 79_000, expectedCreditCents: 20_000 },
      { filingStatus: 'married_jointly', agiDollars: 79_001, expectedCreditCents: 0 },
    ] as const;

    for (const { filingStatus, agiDollars, expectedCreditCents } of cases) {
      const agiCents = agiDollars * 100;
      const result = calculateFederalCreditAccuracy(baseInput({
        filingStatus,
        form1040AgiCents: agiCents,
        savers: {
          contributors: [{
            personId: 'taxpayer', role: 'taxpayer', qualifiedContributionsAfterDistributionsCents: 200_000,
            contributionAndDistributionFactsVerified: true, age18OrOlderAtYearEnd: true,
            canBeClaimedAsDependent: false, fullTimeStudent: false,
          }],
          adjustedGrossIncomeCents: agiCents,
          adjustedGrossIncomeWorksheetVerified: true,
        },
      }));

      expect(credit(result, 'savers-credit').amountBeforeLimitationCents)
        .toBe(expectedCreditCents);
    }
  });

  it('requires the 3-or-more-child alternative ACTC worksheet when it may increase the result', () => {
    const children = [child({ personId: 'child-1' }), child({ personId: 'child-2' }), child({ personId: 'child-3' })];
    const result = calculateFederalCreditAccuracy(baseInput({
      incomeTaxAvailableForPhase6CreditsCents: 0,
      dependents: dependentFacts(children, { actcEarnedIncomeCents: 300_000 }),
    }));
    expect(result.status).toBe('unsupported');
    expect(result.blockers).toContain(
      'Schedule 8812 Part II-B may increase the 3-or-more-child ACTC; its alternative worksheet amount must be verified before refund arithmetic can be finalized.',
    );
    expect(result.outputs.refundCents).toBeNull();
  });

  it('does not block a 3-or-more-child ACTC when the verified earned-income method already reaches its cap', () => {
    const children = [child({ personId: 'child-1' }), child({ personId: 'child-2' }), child({ personId: 'child-3' })];
    const result = calculateFederalCreditAccuracy(baseInput({
      incomeTaxAvailableForPhase6CreditsCents: 0,
      dependents: dependentFacts(children, { actcEarnedIncomeCents: 3_650_000 }),
    }));

    expect(result.blockers).toEqual([]);
    expect(credit(result, 'additional-child-tax-credit')).toMatchObject({
      refundableRequestedCents: 510_000,
      refundableAppliedCents: 510_000,
      status: 'calculated',
    });
    expect(result.outputs.refundCents).toBe(510_000);
  });

  it('does not accept an unstructured PTC/energy-credit claim or 2026 EITC without the final table', () => {
    const premiumTaxCredit = calculateFederalCreditAccuracy(baseInput({
      unsupportedCreditClaims: [{ creditId: 'premium-tax-credit', amountCents: 250_000, factsVerified: true }],
    }));
    expect(premiumTaxCredit.status).toBe('unsupported');
    expect(premiumTaxCredit.outputs.refundCents).toBeNull();
    expect(premiumTaxCredit.outputs.totalRefundableCreditsCents).toBe(0);

    const eitc2026 = calculateFederalCreditAccuracy(baseInput({
      taxYear: 2026,
      eitc: eitcFacts({ qualifyingChildren: [], earnedIncomeCents: 500_000, adjustedGrossIncomeCents: 500_000 }),
    }));
    expect(eitc2026.status).toBe('unsupported');
    expect(eitc2026.blockers.some((blocker) => blocker.includes('2026 Form 1040 EIC table'))).toBe(true);
    expect(eitc2026.outputs.refundCents).toBeNull();
  });

  it('fails closed when shared-policy facts are declared without a reviewed allocation record', () => {
    const ptcGolden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-ABOVE-400-PERCENT-NET-CREDIT-001',
    );
    expect(ptcGolden).toBeDefined();
    const result = calculateFederalCreditAccuracy({
      ...ptcGolden!.input,
      premiumTaxCredit: {
        ...ptcGolden!.input.premiumTaxCredit!,
        sharedPolicyAllocationPresent: true,
      },
    });

    expect(result.status).toBe('unsupported');
    expect(result.premiumTaxCreditReconciliation).toBeNull();
    expect(result.creditLedger.find(({ creditId }) => creditId === 'premium-tax-credit')).toMatchObject({
      status: 'unsupported',
      refundableRequestedCents: 0,
    });
    expect(result.blockers).toContain('Form 8962 shared-policy eligibility and allocation basis facts are not verified.');
    expect(result.blockers).toContain('Form 8962 shared-policy amounts are present but no complete policy allocation records were supplied.');
    expect(result.outputs.refundCents).toBeNull();
  });

  it('fails closed for malformed, over-cap, or unsupported Form 8962 Part IV allocations', () => {
    const sharedPolicyGolden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-SHARED-POLICY-SITUATION-4-001',
    );
    expect(sharedPolicyGolden).toBeDefined();
    const validFacts = sharedPolicyGolden!.input.premiumTaxCredit!;
    const validAllocation = validFacts.sharedPolicyAllocations![0];
    const invalidRecords: readonly unknown[] = [
      { ...validAllocation, allocationSituation: 'divorced_in_tax_year' },
      { ...validAllocation, allocationBasis: 'household_count' },
      { ...validAllocation, allocationBasis: 'equal_split_no_agreement', allocationPercentage: undefined },
      {
        ...validAllocation,
        allocationSituation: 'divorced_or_legally_separated_situation_1',
        allocationBasis: 'proportional_enrolled_individuals',
        allocationPercentage: undefined,
        coveredIndividualsInTaxFamily: 1,
        totalEnrolledIndividuals: 3,
      },
      {
        ...validAllocation,
        allocationBasis: 'proportional_enrolled_individuals',
        coveredIndividualsInTaxFamily: 2,
        totalEnrolledIndividuals: 1,
      },
      { ...validAllocation, policyGroupReference: 'policy group with spaces' },
      { ...validAllocation, firstMonth: 13 },
      { ...validAllocation, allocationPercentage: 80.5 },
      { ...validAllocation, monthlyPolicyAmounts: validAllocation.monthlyPolicyAmounts.slice(0, 11) },
      {
        ...validAllocation,
        monthlyPolicyAmounts: validAllocation.monthlyPolicyAmounts.map((row, index) => ({
          ...row,
          month: index === 5 ? 7 : row.month,
        })),
      },
      { ...validAllocation, firstMonth: 2, monthlyPolicyAmounts: validAllocation.monthlyPolicyAmounts },
      { ...validAllocation, taxpayerSsn: 'not-accepted' },
      { ...validAllocation, monthlyPolicyAmounts: validAllocation.monthlyPolicyAmounts.map((row) => ({ ...row, advancePremiumTaxCreditCents: 0 })) },
    ];

    for (const allocation of invalidRecords) {
      const result = calculateFederalCreditAccuracy({
        ...sharedPolicyGolden!.input,
        premiumTaxCredit: {
          ...validFacts,
          sharedPolicyAllocations: [allocation] as never,
        },
      });
      expect(result.status).toBe('unsupported');
      expect(result.premiumTaxCreditReconciliation).toBeNull();
      expect(result.creditLedger.find(({ creditId }) => creditId === 'premium-tax-credit')?.refundableRequestedCents).toBe(0);
      expect(result.outputs.refundCents).toBeNull();
    }

    const tooMany = calculateFederalCreditAccuracy({
      ...sharedPolicyGolden!.input,
      premiumTaxCredit: {
        ...validFacts,
        sharedPolicyAllocations: Array.from({ length: 5 }, (_, index) => ({
          ...validAllocation,
          allocationReference: `allocation-${index}`,
        })) as never,
      },
    });
    expect(tooMany.status).toBe('unsupported');
    expect(tooMany.blockers).toContain('Form 8962 supports at most four shared-policy allocation rows in this calculation.');
    expect(tooMany.premiumTaxCreditReconciliation).toBeNull();

    const overlappingPeriod = calculateFederalCreditAccuracy({
      ...sharedPolicyGolden!.input,
      premiumTaxCredit: {
        ...validFacts,
        sharedPolicyAllocations: [
          { ...validAllocation, allocationReference: 'allocation-period-first' },
          { ...validAllocation, allocationReference: 'allocation-period-second' },
        ],
      },
    });
    expect(overlappingPeriod.status).toBe('unsupported');
    expect(overlappingPeriod.blockers).toContain('Form 8962 shared-policy allocation 2 overlaps another allocation period for the same shared policy.');
    expect(overlappingPeriod.premiumTaxCreditReconciliation).toBeNull();
  });

  it('applies the 2025 divorce Situation 1 no-agreement split and permits a reviewed agreed percentage', () => {
    const noAgreementLock = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-DIVORCE-SITUATION-1-NO-AGREEMENT-001',
    );
    expect(noAgreementLock).toBeDefined();
    const noAgreement = calculateFederalCreditAccuracy(noAgreementLock!.input);
    expect(noAgreement.blockers).toEqual([]);
    expect(noAgreement.premiumTaxCreditReconciliation?.sharedPolicyAllocations[0]).toMatchObject({
      allocationSituation: 'divorced_or_legally_separated_situation_1',
      allocationBasis: 'equal_split_no_agreement',
      allocationPercentage: 50,
      formColumnEAllocationPercentageDecimal: 0.5,
      formColumnFAllocationPercentageDecimal: 0.5,
      formColumnGAllocationPercentageDecimal: 0.5,
    });

    const facts = noAgreementLock!.input.premiumTaxCredit!;
    const allocation = facts.sharedPolicyAllocations![0];
    if (!allocation || allocation.allocationSituation !== 'divorced_or_legally_separated_situation_1') {
      throw new Error('Expected a Situation 1 shared-policy allocation.');
    }
    const agreed = calculateFederalCreditAccuracy({
      ...noAgreementLock!.input,
      premiumTaxCredit: {
        ...facts,
        sharedPolicyAllocations: [{
          allocationReference: allocation.allocationReference,
          policyGroupReference: allocation.policyGroupReference,
          allocationSituation: 'divorced_or_legally_separated_situation_1',
          allocationBasis: 'agreed',
          allocationPercentage: 67,
          firstMonth: allocation.firstMonth,
          lastMonth: allocation.lastMonth,
          monthlyPolicyAmounts: allocation.monthlyPolicyAmounts,
        }],
      },
    });
    expect(agreed.blockers).toEqual([]);
    expect(agreed.premiumTaxCreditReconciliation?.sharedPolicyAllocations[0]).toMatchObject({
      allocationBasis: 'agreed',
      allocationPercentage: 67,
      formColumnEAllocationPercentageDecimal: 0.67,
      formColumnFAllocationPercentageDecimal: 0.67,
      formColumnGAllocationPercentageDecimal: 0.67,
    });
    expect(agreed.premiumTaxCreditReconciliation?.form8962Line24TotalPremiumTaxCreditCents).toBe(440_400);
    expect(agreed.premiumTaxCreditReconciliation?.form8962Line25TotalAdvancePremiumTaxCreditCents).toBe(361_800);
    expect(agreed.premiumTaxCreditReconciliation?.form8962Line26NetPremiumTaxCreditCents).toBe(78_600);
  });

  it('does not require APTC for the 2025 divorce Situation 1 allocation', () => {
    const noAgreementLock = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-DIVORCE-SITUATION-1-NO-AGREEMENT-001',
    );
    expect(noAgreementLock).toBeDefined();
    const facts = noAgreementLock!.input.premiumTaxCredit!;
    const result = calculateFederalCreditAccuracy({
      ...noAgreementLock!.input,
      premiumTaxCredit: {
        ...facts,
        sharedPolicyAllocations: facts.sharedPolicyAllocations!.map((allocation) => ({
          ...allocation,
          monthlyPolicyAmounts: allocation.monthlyPolicyAmounts.map((month) => ({
            ...month,
            advancePremiumTaxCreditCents: 0,
          })),
        })) as never,
      },
    });

    expect(result.blockers).toEqual([]);
    expect(result.premiumTaxCreditReconciliation).toMatchObject({
      form8962Line24TotalPremiumTaxCreditCents: 318_000,
      form8962Line25TotalAdvancePremiumTaxCreditCents: 0,
      form8962Line26NetPremiumTaxCreditCents: 318_000,
    });
  });

  it('allocates no-APTC Situation 3 enrollment premiums by the reviewed coverage-family SLCSP ratio', () => {
    const golden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-SHARED-POLICY-SITUATION-3-NO-APTC-001',
    );
    expect(golden).toBeDefined();
    const result = calculateFederalCreditAccuracy(golden!.input);

    expect(result.blockers).toEqual([]);
    const reconciliation = result.premiumTaxCreditReconciliation;
    expect(reconciliation).toMatchObject({
      form8962Line24TotalPremiumTaxCreditCents: 960_000,
      form8962Line25TotalAdvancePremiumTaxCreditCents: 0,
      form8962Line26NetPremiumTaxCreditCents: 960_000,
    });
    expect(reconciliation?.sharedPolicyAllocations[0]).toMatchObject({
      allocationSituation: 'two_tax_families_situation_3',
      allocationBasis: 'proportional_coverage_family_slcsp_situation_3',
      allocationPercentage: 67,
      formColumnEAllocationPercentageDecimal: 0.67,
      formColumnFAllocationPercentageDecimal: null,
      formColumnGAllocationPercentageDecimal: null,
    });
    expect(reconciliation?.sharedPolicyAllocations[0]?.monthlyAmounts[0]).toMatchObject({
      month: 1,
      allocatedEnrollmentPremiumCents: 80_000,
      allocatedApplicableSlcspPremiumCents: null,
      allocatedAdvancePremiumTaxCreditCents: null,
    });
    expect(reconciliation?.monthlyAmounts[0]).toMatchObject({
      month: 1,
      enrollmentPremiumCents: 80_000,
      applicableSlcspPremiumCents: 100_000,
      advancePremiumTaxCreditCents: 0,
    });
  });

  it('fails closed when Situation 3 has APTC, more than two tax families, incomplete SLCSP facts, or changing shares', () => {
    const golden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-SHARED-POLICY-SITUATION-3-NO-APTC-001',
    );
    expect(golden).toBeDefined();
    const facts = golden!.input.premiumTaxCredit!;
    const allocation = facts.sharedPolicyAllocations![0]!;
    const invalidFacts = [
      {
        ...facts,
        sharedPolicyAllocations: [{ ...allocation, taxFamilyCountOnPolicy: 3 }] as never,
      },
      {
        ...facts,
        sharedPolicyAllocations: [{
          ...allocation,
          monthlyPolicyAmounts: allocation.monthlyPolicyAmounts.map((month, index) => ({
            ...month,
            advancePremiumTaxCreditCents: index === 0 ? 100 : month.advancePremiumTaxCreditCents,
          })),
        }] as never,
      },
      {
        ...facts,
        sharedPolicyAllocations: [{
          ...allocation,
          monthlyPolicyAmounts: allocation.monthlyPolicyAmounts.map((month, index) => {
            if (index !== 0) return month;
            const withoutOtherFamilySLCSP = { ...month } as Record<string, unknown>;
            delete withoutOtherFamilySLCSP.otherTaxFamilyApplicableSlcspPremiumCents;
            return withoutOtherFamilySLCSP;
          }),
        }] as never,
      },
      {
        ...facts,
        monthlyAmounts: facts.monthlyAmounts.map((month, index) => ({
          ...month,
          applicableSlcspPremiumCents: index === 1 ? 80_000 : month.applicableSlcspPremiumCents,
        })),
      },
      {
        ...facts,
        monthlyAmounts: facts.monthlyAmounts.map((month, index) => ({
          ...month,
          applicableSlcspPremiumCents: index === 1 ? 99_900 : month.applicableSlcspPremiumCents,
        })),
      },
    ];

    for (const premiumTaxCredit of invalidFacts) {
      const result = calculateFederalCreditAccuracy({
        ...golden!.input,
        premiumTaxCredit: premiumTaxCredit as never,
      });
      expect(result.status).toBe('unsupported');
      expect(result.premiumTaxCreditReconciliation).toBeNull();
      expect(result.outputs.refundCents).toBeNull();
    }
  });

  it('applies the 2025 Table 5 all-other-filing-status repayment cap to MFS Exception 2', () => {
    const golden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-MFS-EXCEPTION-2-REPAYMENT-LIMIT-001',
    );
    expect(golden).toBeDefined();
    const result = calculateFederalCreditAccuracy(golden!.input);

    expect(result.blockers).toEqual([]);
    expect(result.premiumTaxCreditReconciliation).toMatchObject({
      form8962Line5HouseholdIncomePercent: 150,
      form8962Line24TotalPremiumTaxCreditCents: 600_000,
      form8962Line25TotalAdvancePremiumTaxCreditCents: 1_200_000,
      form8962Line27ExcessAdvancePremiumTaxCreditCents: 600_000,
      form8962Line28RepaymentLimitCents: 75_000,
      form8962Line29ExcessAdvanceRepaymentCents: 75_000,
    });
    expect(result.outputs).toMatchObject({
      premiumTaxCreditRepaymentCents: 75_000,
      otherFederalTaxesCents: 75_000,
      balanceDueCents: 1_075_000,
    });
  });

  it('requires verified Exception 1/2 findings and the prescribed 50% basis for Situation 2', () => {
    const livingApartGolden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-HOH-LIVING-APART-SITUATION-2-001',
    );
    expect(livingApartGolden).toBeDefined();
    const facts = livingApartGolden!.input.premiumTaxCredit!;
    const unreviewedException1 = calculateFederalCreditAccuracy({
      ...livingApartGolden!.input,
      premiumTaxCredit: {
        ...facts,
        marriedPersonsLivingApartException1ReviewFacts: {
          reviewVerified: false,
          qualifiesForHeadOfHouseholdUnderMarriedPersonsLivingApartRule: true,
        },
      },
    });
    expect(unreviewedException1.status).toBe('unsupported');
    expect(unreviewedException1.blockers).toContain(
      'Form 1040 married-persons-who-live-apart head-of-household result is not verified for Form 8962 Exception 1.',
    );
    expect(unreviewedException1.premiumTaxCreditReconciliation).toBeNull();
    expect(unreviewedException1.outputs.refundCents).toBeNull();

    const allocation = facts.sharedPolicyAllocations![0];
    const wrongSituation2Basis = calculateFederalCreditAccuracy({
      ...livingApartGolden!.input,
      premiumTaxCredit: {
        ...facts,
        sharedPolicyAllocations: [{
          ...allocation,
          allocationBasis: 'agreed',
          allocationPercentage: 50,
        }] as never,
      },
    });
    expect(wrongSituation2Basis.status).toBe('unsupported');
    expect(wrongSituation2Basis.blockers).toContain(
      'Form 8962 shared-policy allocation 1 Situation 2 requires its prescribed 50% allocation; an agreed or other allocation basis is not accepted.',
    );
    expect(wrongSituation2Basis.premiumTaxCreditReconciliation).toBeNull();
    expect(wrongSituation2Basis.outputs.refundCents).toBeNull();
  });

  it('requires Situation 2 allocation rules for a shared policy on a married-filing-separately return', () => {
    const sharedPolicyGolden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-SHARED-POLICY-SITUATION-4-001',
    );
    expect(sharedPolicyGolden).toBeDefined();
    const result = calculateFederalCreditAccuracy({
      ...sharedPolicyGolden!.input,
      filingStatus: 'married_separately',
      premiumTaxCredit: {
        ...sharedPolicyGolden!.input.premiumTaxCredit!,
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
      },
    });

    expect(result.status).toBe('unsupported');
    expect(result.blockers).toContain(
      'Form 8962 shared-policy allocation 1 must use Form 8962 Situation 2 for a shared policy on a married-filing-separately return.',
    );
    expect(result.premiumTaxCreditReconciliation).toBeNull();
    expect(result.outputs.refundCents).toBeNull();
  });

  it('requires a verified MFS Form 8962 Exception 2 finding and prior-use history', () => {
    const ptcGolden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-ABOVE-400-PERCENT-NET-CREDIT-001',
    );
    expect(ptcGolden).toBeDefined();
    const result = calculateFederalCreditAccuracy({
      ...ptcGolden!.input,
      filingStatus: 'married_separately',
      premiumTaxCredit: {
        ...ptcGolden!.input.premiumTaxCredit!,
        applicableTaxpayerEligible: false,
        mfsException2ReviewFacts: {
          reviewVerified: true,
          livingApartWhenReturnFiled: true,
          exceptionBasis: 'domestic_abuse',
          form8962CertificationMade: true,
          priorUseHistoryVerified: false,
          priorUseHistory: [],
        },
      },
    });

    expect(result.status).toBe('unsupported');
    expect(result.blockers).toContain('Form 8962 Exception 2 prior three-year use history is not verified.');
    expect(result.premiumTaxCreditReconciliation).toBeNull();
    expect(result.outputs.refundCents).toBeNull();
  });

  it('enforces the three-consecutive-year MFS Exception 2 limit', () => {
    const ptcGolden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-MFS-EXCEPTION-2-ALLOWED-001',
    );
    expect(ptcGolden).toBeDefined();
    const result = calculateFederalCreditAccuracy({
      ...ptcGolden!.input,
      premiumTaxCredit: {
        ...ptcGolden!.input.premiumTaxCredit!,
        applicableTaxpayerEligible: false,
        mfsException2ReviewFacts: {
          ...ptcGolden!.input.premiumTaxCredit!.mfsException2ReviewFacts!,
          priorUseHistory: [
            { taxYear: 2022, claimedUsingException2: true },
            { taxYear: 2023, claimedUsingException2: true },
            { taxYear: 2024, claimedUsingException2: true },
          ],
        },
      },
    });

    expect(result.blockers).toEqual([]);
    expect(credit(result, 'premium-tax-credit')).toMatchObject({
      status: 'ineligible',
      refundableRequestedCents: 0,
    });
    expect(result.premiumTaxCreditReconciliation?.form8962Line24TotalPremiumTaxCreditCents).toBe(0);
  });

  it('rejects non-boolean runtime eligibility facts before PTC arithmetic', () => {
    const ptcGolden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-ABOVE-400-PERCENT-NET-CREDIT-001',
    );
    expect(ptcGolden).toBeDefined();
    const result = calculateFederalCreditAccuracy({
      ...ptcGolden!.input,
      premiumTaxCredit: {
        ...ptcGolden!.input.premiumTaxCredit!,
        applicableTaxpayerEligible: 'true' as never,
      },
    });

    expect(result.status).toBe('unsupported');
    expect(result.blockers).toContain('Form 8962 applicable-taxpayer eligibility must have an explicit true or false result.');
    expect(result.premiumTaxCreditReconciliation).toBeNull();
    expect(result.outputs.refundCents).toBeNull();
  });

  it('requires the 2025 below-poverty exception and rejects 2026 PTC rules', () => {
    const ptcGolden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-ABOVE-400-PERCENT-NET-CREDIT-001',
    );
    expect(ptcGolden).toBeDefined();
    const underPoverty = calculateFederalCreditAccuracy({
      ...ptcGolden!.input,
      form1040AgiCents: 1_000_000,
      premiumTaxCredit: {
        ...ptcGolden!.input.premiumTaxCredit!,
        householdModifiedAgiCents: 1_000_000,
      },
    });
    expect(underPoverty.status).toBe('unsupported');
    expect(underPoverty.blockers.some((blocker) => blocker.includes('below 100% of the federal poverty line'))).toBe(true);

    const ptc2026 = calculateFederalCreditAccuracy({
      ...ptcGolden!.input,
      taxYear: 2026,
    });
    expect(ptc2026.status).toBe('unsupported');
    expect(ptc2026.blockers).toContain(
      'Premium Tax Credit calculation is implemented only for tax year 2025; 2026 Form 8962 rules are not verified.',
    );
    expect(ptc2026.creditLedger.find(({ creditId }) => creditId === 'premium-tax-credit')?.status).toBe('unsupported');
  });

  it('fails closed before rule lookup for unsupported tax years and runtime filing statuses', () => {
    const unsupportedYear = calculateFederalCreditAccuracy(baseInput({
      taxYear: 2024 as never,
      dependents: dependentFacts([child()]),
    }));
    expect(unsupportedYear.status).toBe('unsupported');
    expect(unsupportedYear.trace).toBeUndefined();
    expect(unsupportedYear.outputs.refundCents).toBeNull();

    const invalidStatus = calculateFederalCreditAccuracy(baseInput({
      filingStatus: 'not-a-filing-status' as never,
      dependents: dependentFacts([child()]),
    }));
    expect(invalidStatus.status).toBe('unsupported');
    expect(invalidStatus.trace).toBeUndefined();
    expect(invalidStatus.outputs.refundCents).toBeNull();

    const incompleteClaimInventory = calculateFederalCreditAccuracy(baseInput({
      federalCreditClaimInventoryVerified: false,
      dependents: dependentFacts([child()]),
    }));
    expect(incompleteClaimInventory.status).toBe('unsupported');
    expect(incompleteClaimInventory.blockers).toContain(
      'The complete federal credit claim inventory, including unsupported credit families, must be verified before Phase 6 can finalize a return.',
    );
    expect(incompleteClaimInventory.outputs.refundCents).toBeNull();

    const nonFiniteNestedFact = calculateFederalCreditAccuracy(baseInput({
      dependents: dependentFacts([child()], { actcEarnedIncomeCents: Number.NaN }),
    }));
    expect(nonFiniteNestedFact.status).toBe('unsupported');
    expect(nonFiniteNestedFact.trace).toBeUndefined();
    expect(nonFiniteNestedFact.outputs.refundCents).toBeNull();
  });

  it('preserves source locator and snapshot evidence while keeping the packages under review', () => {
    expect(FEDERAL_CREDIT_AUTHORITIES).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'irs.schedule-8812.2025',
        canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1040s8--2025.pdf',
        sourceSnapshotSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
        immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040s8--2025.pdf',
      }),
      expect.objectContaining({
        id: 'irs.form-2441.2025',
        canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f2441--2025.pdf',
        sourceSnapshotSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
      expect.objectContaining({
        id: 'irs.form-8863.2025',
        canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8863--2025.pdf',
        sourceSnapshotSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
      expect.objectContaining({
        id: 'irs.form-8880.2025',
        canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8880--2025.pdf',
        sourceSnapshotSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    ]));
    for (const authority of FEDERAL_CREDIT_AUTHORITIES) {
      expect(authority.immutableSnapshotRef, authority.id).toBeDefined();
      const snapshotPath = resolve(process.cwd(), authority.immutableSnapshotRef!);
      expect(existsSync(snapshotPath), authority.id).toBe(true);
      expect(createHash('sha256').update(readFileSync(snapshotPath)).digest('hex'), authority.id)
        .toBe(authority.sourceSnapshotSha256);
    }
    const valid = calculateFederalCreditAccuracy(baseInput({ dependents: dependentFacts([child()]) }));
    expect(valid.trace?.authorityIds).toContain('irs.schedule-8812.2025');
    expect(valid.finalTaxLiabilityReleased).toBe(false);
    expect(valid.releaseBlockers.length).toBeGreaterThan(0);
  });
});
