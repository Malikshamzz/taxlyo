import { describe, expect, it } from 'vitest';
import {
  KNOWN_TAX_ACCURACY_FAILURES,
  TAX_ACCURACY_GOLDEN_DATASET_CATALOG,
  TAX_ACCURACY_GOLDEN_SCENARIOS,
  applyTaxScenarioRounding,
  assessTaxAccuracyRelease,
  dollarsToCents,
  formatTaxAccuracyScenarioReport,
  getFederalCoreRuleIds,
  getFederalFamilyRuleIds,
  getTaxAccuracyGoldenScenario,
  resolveTaxAccuracyRules,
  roundCentsToWholeDollar,
  runTaxAccuracyScenario,
  runTaxAccuracySuite,
  validateKnownTaxAccuracyFailures,
  validateTaxAccuracyGoldenDataset,
  validateTaxAccuracyRuleRegistry,
  type TaxScenario,
  type TaxScenarioEngine,
} from '../src/engines/tax';

describe('Phase 0 tax accuracy infrastructure', () => {
  it('keeps rule sources, dependency references, and effective tax-year windows valid', () => {
    expect(validateTaxAccuracyRuleRegistry()).toEqual([]);

    const currentRules = resolveTaxAccuracyRules({
      taxYear: 2026,
      jurisdiction: { country: 'US' },
      asOf: '2026-12-31',
    });
    const priorRules = resolveTaxAccuracyRules({
      taxYear: 2025,
      jurisdiction: { country: 'US' },
      asOf: '2025-12-31',
    });

    expect(currentRules).toHaveLength(
      getFederalCoreRuleIds(2026).length + getFederalFamilyRuleIds(2026).length,
    );
    expect(priorRules).toHaveLength(
      getFederalCoreRuleIds(2025).length + getFederalFamilyRuleIds(2025).length,
    );
    expect(currentRules.map((rule) => rule.id)).toEqual(
      expect.arrayContaining([...getFederalCoreRuleIds(2026), ...getFederalFamilyRuleIds(2026)]),
    );
    expect(currentRules.every((rule) => rule.taxYear === 2026)).toBe(true);
    expect(
      resolveTaxAccuracyRules({
        taxYear: 2026,
        jurisdiction: { country: 'US' },
        asOf: '2027-01-01',
      }),
    ).toEqual([]);
  });

  it('retains immutable versioned golden fixtures and explicitly catalogs unbuilt domains', () => {
    expect(validateTaxAccuracyGoldenDataset()).toEqual([]);
    expect(Object.isFrozen(TAX_ACCURACY_GOLDEN_SCENARIOS)).toBe(true);
    expect(Object.isFrozen(TAX_ACCURACY_GOLDEN_SCENARIOS[0])).toBe(true);
    expect(TAX_ACCURACY_GOLDEN_DATASET_CATALOG).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: 'federal', status: 'active' }),
        expect.objectContaining({ category: 'state', status: 'planned' }),
        expect.objectContaining({ category: 'cross_engine', status: 'planned' }),
        expect.objectContaining({ category: 'full_return', status: 'planned' }),
      ]),
    );
  });

  it('runs the requested 2026 baseline with exact values and a complete trace', () => {
    const scenario = getTaxAccuracyGoldenScenario('FED-SC-0001');
    expect(scenario).toBeDefined();

    const result = runTaxAccuracyScenario(scenario!);
    const report = formatTaxAccuracyScenarioReport(result);

    expect(result.status).toBe('passed');
    expect(result.actual?.trace?.taxYear).toBe(2026);
    expect(result.actual?.trace?.evaluatedRules).toHaveLength(7);
    expect(result.actual?.trace?.authorityIds).toHaveLength(4);
    expect(result.actual?.trace?.inputFingerprint).toMatch(/^fnv1a-32:/);
    expect(result.actual?.trace?.ruleSetFingerprint).toMatch(/^fnv1a-32:/);
    expect(report).toContain('PASS');
    expect(report).toContain('AGI................... $75,000.00');
    expect(report).toContain('Deduction............. $16,100.00');
    expect(report).toContain('Taxable income........ $58,900.00');
    expect(report).toContain('Federal tax........... $7,670.00');
    expect(report).toContain('Difference: $0.00');
    expect(report).toContain('Rules evaluated: 7');
    expect(report).toContain('Authorities: 4');
    expect(report).toContain('Calculation trace: available');
  });

  it('runs the same taxpayer against 2024, 2025, and 2026 without year fallback', () => {
    const suite = runTaxAccuracySuite(TAX_ACCURACY_GOLDEN_SCENARIOS);
    const result2024 = suite.results.find((result) => result.scenarioId === 'FED-CY-0001-2024');
    const result2025 = suite.results.find((result) => result.scenarioId === 'FED-CY-0001-2025');
    const result2026 = suite.results.find((result) => result.scenarioId === 'FED-SC-0001');

    expect(suite.status).toBe('passed');
    expect(result2024?.actual?.outputs.federalIncomeTax).toBe(834100);
    expect(result2025?.actual?.outputs.federalIncomeTax).toBe(794900);
    expect(result2026?.actual?.outputs.federalIncomeTax).toBe(767000);
    expect(new Set([
      result2024?.actual?.outputs.deduction,
      result2025?.actual?.outputs.deduction,
      result2026?.actual?.outputs.deduction,
    ]).size)
      .toBe(3);
  });

  it('handles cents, form rounding, threshold halves, negative values, and zero deterministically', () => {
    expect(dollarsToCents(1.005)).toBe(101);
    expect(dollarsToCents(-1.005)).toBe(-101);
    expect(roundCentsToWholeDollar(149)).toBe(100);
    expect(roundCentsToWholeDollar(150)).toBe(200);
    expect(roundCentsToWholeDollar(-149)).toBe(-100);
    expect(roundCentsToWholeDollar(-150)).toBe(-200);
    expect(roundCentsToWholeDollar(0)).toBe(0);
    expect(applyTaxScenarioRounding(10049, 'whole_dollar')).toBe(10000);
    expect(applyTaxScenarioRounding(10050, 'whole_dollar')).toBe(10100);
  });

  it('does not turn unsupported taxpayer facts or tax years into approximated results', () => {
    const baseline = getTaxAccuracyGoldenScenario('FED-SC-0001')!;
    const unsupportedYear: TaxScenario = {
      ...baseline,
      id: 'FED-UNSUPPORTED-2030',
      taxYear: 2030,
      input: { ...baseline.input, taxYear: 2030 },
    };
    const unsupportedAge: TaxScenario = {
      ...baseline,
      id: 'FED-UNSUPPORTED-AGE',
      taxpayer: { ...baseline.taxpayer, age: 65 },
    };

    const yearResult = runTaxAccuracyScenario(unsupportedYear);
    const ageResult = runTaxAccuracyScenario(unsupportedAge);

    expect(yearResult.status).toBe('unsupported');
    expect(yearResult.blockers.join(' ')).toContain('not loaded');
    expect(ageResult.status).toBe('unsupported');
    expect(ageResult.blockers.join(' ')).toContain('Age 65+');
  });

  it('requires exact cents unless a scenario explicitly requests IRS whole-dollar comparison', () => {
    const base = getTaxAccuracyGoldenScenario('FED-SC-0001')!;
    const roundingScenario: TaxScenario = {
      ...base,
      id: 'PRECISION-SC-0001',
      engineId: 'precision-test-engine',
      expected: {
        ...base.expected,
        outputs: {
          federalIncomeTax: { amountCents: 10050, rounding: 'whole_dollar' },
        },
        intermediates: {},
        requiredRuleIds: [],
        requiredAuthorityIds: [],
        minimumRulesEvaluated: 0,
      },
    };
    const precisionEngine: TaxScenarioEngine = {
      id: 'precision-test-engine',
      calculate: () => ({
        status: 'supported',
        outputs: { federalIncomeTax: 10051 },
        intermediates: {},
        warnings: [],
        unsupportedReasons: [],
        trace: {
          schemaVersion: '1.0',
          engineId: 'precision-test-engine',
          engineVersion: '1.0.0',
          taxYear: 2026,
          jurisdiction: { country: 'US' },
          inputFingerprint: 'test-input',
          ruleSetFingerprint: 'test-rules',
          precisionPolicy: 'test',
          evaluatedRules: [],
          intermediateValues: [],
          authorityIds: [],
          warnings: [],
        },
      }),
    };

    expect(runTaxAccuracyScenario(roundingScenario, [precisionEngine]).status).toBe('passed');
    expect(
      runTaxAccuracyScenario(
        {
          ...roundingScenario,
          expected: {
            ...roundingScenario.expected,
            outputs: { federalIncomeTax: { amountCents: 10050, rounding: 'cents' } },
          },
        },
        [precisionEngine],
      ).status,
    ).toBe('failed');
  });

  it('turns relevant known failures into targeted release blockers until executable coverage exists', () => {
    const suite = runTaxAccuracySuite(TAX_ACCURACY_GOLDEN_SCENARIOS);
    const baseline = getTaxAccuracyGoldenScenario('FED-SC-0001')!;
    const baselineGate = assessTaxAccuracyRelease({
      scenarios: TAX_ACCURACY_GOLDEN_SCENARIOS,
      scenarioResults: suite.results,
      changedRuleIds: baseline.expected.requiredRuleIds,
      knownFailures: KNOWN_TAX_ACCURACY_FAILURES,
    });
    const amtGate = assessTaxAccuracyRelease({
      scenarios: TAX_ACCURACY_GOLDEN_SCENARIOS,
      scenarioResults: suite.results,
      changedRuleIds: ['federal.2026.amt.exemption-phaseout'],
      knownFailures: KNOWN_TAX_ACCURACY_FAILURES,
    });

    expect(validateKnownTaxAccuracyFailures()).toEqual([]);
    expect(KNOWN_TAX_ACCURACY_FAILURES).toHaveLength(12);
    expect(KNOWN_TAX_ACCURACY_FAILURES.find((regression) => regression.id === 'REG-004')).toMatchObject({
      status: 'active',
      scenarioIds: expect.arrayContaining(['FED-FAM-SENIOR-2026-EXACT']),
    });
    expect(baselineGate.decision).toBe('eligible');
    expect(amtGate.decision).toBe('blocked');
    expect(amtGate.blockers).toContain(
      'Known-failure regression REG-001 is not yet covered and blocks changes to its affected rule.',
    );
  });
});
