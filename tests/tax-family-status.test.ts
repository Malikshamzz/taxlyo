import { describe, expect, it } from 'vitest';
import { getFederalTaxRules } from '../src/data/tax';
import {
  FEDERAL_FAMILY_GOLDEN_SCENARIOS,
  calculateFederalEnhancedSeniorDeduction,
  determineAgeForTaxYear,
  runFederalFamilyGoldenScenario,
  runFederalFamilyGoldenSuite,
  getFederalFamilyRuleIds,
  validateFederalFamilyGoldenScenarios,
} from '../src/engines/tax';

function scenario(id: string) {
  const value = FEDERAL_FAMILY_GOLDEN_SCENARIOS.find((entry) => entry.id === id);
  if (!value) throw new Error(`Missing scenario ${id}`);
  return value;
}

describe('Phase 1 taxpayer identity, filing status, and household accuracy', () => {
  it('provides all 60 immutable base scenarios plus boundary and cross-year expansions', () => {
    expect(validateFederalFamilyGoldenScenarios()).toEqual([]);
    const baseScenarios = FEDERAL_FAMILY_GOLDEN_SCENARIOS.filter((entry) => /^FED-FAM-\d{3}$/.test(entry.id));
    const expandedScenarios = FEDERAL_FAMILY_GOLDEN_SCENARIOS.filter((entry) => !/^FED-FAM-\d{3}$/.test(entry.id));

    expect(baseScenarios).toHaveLength(60);
    expect(expandedScenarios.length).toBeGreaterThanOrEqual(60);
    expect(Object.isFrozen(FEDERAL_FAMILY_GOLDEN_SCENARIOS)).toBe(true);
    expect(Object.isFrozen(baseScenarios[0])).toBe(true);
    expect(Object.isFrozen(baseScenarios[0].facts)).toBe(true);
    expect(new Set(FEDERAL_FAMILY_GOLDEN_SCENARIOS.map((entry) => entry.taxYear))).toEqual(
      new Set([2024, 2025, 2026]),
    );
  });

  it('executes the entire authoritative family golden suite with traces and no unresolved differences', () => {
    const results = runFederalFamilyGoldenSuite();
    const failed = results.filter((result) => !result.passed);

    expect(failed.map((result) => ({ id: result.scenarioId, differences: result.differences }))).toEqual([]);
    expect(results).toHaveLength(FEDERAL_FAMILY_GOLDEN_SCENARIOS.length);
    expect(results.every((result) => {
      const trace = result.resolution.trace;
      if (!trace) return false;
      return trace.evaluatedRules.length === getFederalFamilyRuleIds(trace.taxYear).length;
    })).toBe(true);
  });

  it('implements the statutory day-before-birthday age rule instead of inferring age from income', () => {
    const below = determineAgeForTaxYear('1962-01-02', 2026);
    const exact = determineAgeForTaxYear('1962-01-01', 2026);
    const above = determineAgeForTaxYear('1961-12-31', 2026);

    expect(below.isAge65OrOlderForTaxYear).toBe(false);
    expect(exact.age65Date).toBe('2026-12-31');
    expect(exact.isAge65OrOlderForTaxYear).toBe(true);
    expect(above.isAge65OrOlderForTaxYear).toBe(true);
    expect(determineAgeForTaxYear('2027-01-01', 2026).status).toBe('needs_review');
    expect(determineAgeForTaxYear('1960-02-29', 2026).status).toBe('needs_review');
  });

  it('rejects invalid status combinations instead of falling back to single or joint', () => {
    const invalidSurvivingSpouse = runFederalFamilyGoldenScenario(scenario('FED-FAM-047'));
    const invalidAge = runFederalFamilyGoldenScenario(scenario('FED-FAM-AGE-2026-INVALID'));
    const invalidResidency = runFederalFamilyGoldenScenario(scenario('FED-FAM-RESIDENCY-2026-INVALID'));

    expect(invalidSurvivingSpouse.resolution.status).toBe('needs_review');
    expect(invalidSurvivingSpouse.resolution.filingStatus).toBeUndefined();
    expect(invalidAge.resolution.status).toBe('needs_review');
    expect(invalidResidency.resolution.status).toBe('needs_review');
    expect(invalidAge.propagation.status).toBe('unsupported');
  });

  it('propagates resolved filing status to federal brackets, deductions, credits, AMT, gains, and Medicare thresholds', () => {
    const cases = [
      scenario('FED-FAM-001'),
      scenario('FED-FAM-007'),
      scenario('FED-FAM-021'),
      scenario('FED-FAM-031'),
      scenario('FED-FAM-041'),
    ];

    for (const familyScenario of cases) {
      const result = runFederalFamilyGoldenScenario(familyScenario);
      const propagation = result.propagation;
      expect(propagation.status).toBe('supported');
      const rules = getFederalTaxRules(familyScenario.taxYear);
      const status = propagation.engineFilingStatus!;

      expect(propagation.ordinaryIncomeFirstBracketLimitCents).toBe(
        (rules.ordinaryIncomeBrackets[status][0]?.limit ?? 0) * 100,
      );
      expect(propagation.capitalGainsZeroRateLimitCents).toBe(rules.capitalGains[status].zeroRateLimit * 100);
      expect(propagation.additionalMedicareThresholdCents).toBe(
        rules.payrollTax.additionalMedicareThresholds[status] * 100,
      );
      expect(propagation.childTaxCreditPhaseoutStartCents).toBe(rules.childTaxCredit.phaseoutStart[status] * 100);
      expect(propagation.amtExemptionCents).toBe(rules.amt.exemption[status] * 100);
      expect(propagation.saversCreditTopTierMaxAgiCents).toBe(rules.saversCredit.tiers[0].maxAgi[status] * 100);
    }

    const qualifyingSurvivingSpouse = runFederalFamilyGoldenScenario(scenario('FED-FAM-041')).propagation;
    expect(qualifyingSurvivingSpouse.engineFilingStatus).toBe('married_jointly');
    expect(qualifyingSurvivingSpouse.filingStatusMapping).toContain('maps explicitly');
  });

  it('classifies children and relatives from source facts rather than the legacy user-entered outcome flags', () => {
    const qualifyingChild = runFederalFamilyGoldenScenario(scenario('FED-FAM-031'));
    const qualifyingRelative = runFederalFamilyGoldenScenario(scenario('FED-FAM-032'));
    const grossIncomeFailure = runFederalFamilyGoldenScenario(scenario('FED-FAM-039'));

    expect(qualifyingChild.resolution.dependents[0]?.classification).toBe('qualifying_child');
    expect(qualifyingRelative.resolution.dependents[0]?.classification).toBe('qualifying_relative');
    expect(grossIncomeFailure.resolution.dependents[0]?.classification).toBe('not_qualified');
  });

  it('applies the Schedule 1-A enhanced senior deduction only from age, SSN, filing-status, and MAGI facts', () => {
    const oneSeniorJoint = scenario('FED-FAM-019');
    const exactThreshold = calculateFederalEnhancedSeniorDeduction(oneSeniorJoint.facts, {
      modifiedAdjustedGrossIncomeCents: 15_000_000,
    });
    const oneDollarAbove = calculateFederalEnhancedSeniorDeduction(oneSeniorJoint.facts, {
      modifiedAdjustedGrossIncomeCents: 15_000_100,
    });
    const fullyPhasedOut = calculateFederalEnhancedSeniorDeduction(oneSeniorJoint.facts, {
      modifiedAdjustedGrossIncomeCents: 25_000_000,
    });
    const bothSeniorJoint = calculateFederalEnhancedSeniorDeduction(scenario('FED-FAM-020').facts, {
      modifiedAdjustedGrossIncomeCents: 15_000_000,
    });
    const marriedSeparate = calculateFederalEnhancedSeniorDeduction(scenario('FED-FAM-029').facts, {
      modifiedAdjustedGrossIncomeCents: 7_500_000,
    });
    const unresolvedSsn = calculateFederalEnhancedSeniorDeduction({
      ...oneSeniorJoint.facts,
      taxpayer: { ...oneSeniorJoint.facts.taxpayer, hasValidSocialSecurityNumber: null },
    }, { modifiedAdjustedGrossIncomeCents: 15_000_000 });
    const unsupportedCentsPolicy = calculateFederalEnhancedSeniorDeduction(oneSeniorJoint.facts, {
      modifiedAdjustedGrossIncomeCents: 15_000_001,
    });
    const preEffectiveYear = calculateFederalEnhancedSeniorDeduction({
      ...oneSeniorJoint.facts,
      taxYear: 2024,
    }, { modifiedAdjustedGrossIncomeCents: 15_000_000 });

    expect(exactThreshold).toMatchObject({
      status: 'supported',
      eligibleIndividualCount: 1,
      maximumDeductionCents: 600_000,
      deductionCents: 600_000,
      phaseoutStartCents: 15_000_000,
    });
    expect(oneDollarAbove.deductionCents).toBe(599_994);
    expect(fullyPhasedOut.deductionCents).toBe(0);
    expect(bothSeniorJoint).toMatchObject({ eligibleIndividualCount: 2, deductionCents: 1_200_000 });
    expect(marriedSeparate).toMatchObject({ status: 'supported', deductionCents: 0 });
    expect(unresolvedSsn.status).toBe('needs_review');
    expect(unsupportedCentsPolicy.status).toBe('needs_review');
    expect(preEffectiveYear).toMatchObject({ availableForTaxYear: false, deductionCents: 0 });
    expect(exactThreshold.trace?.evaluatedRules.map((rule) => rule.ruleId)).toContain(
      'federal.2026.deductions.enhanced-senior',
    );
  });
});
