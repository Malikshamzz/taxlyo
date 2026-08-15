import { federalOrdinaryIncomeAccuracyEngine } from './federal-ordinary-income-engine';
import { applyTaxScenarioRounding, formatTaxCents } from './money';
import type {
  TaxAccuracySuiteResult,
  TaxScenario,
  TaxScenarioCalculation,
  TaxScenarioEngine,
  TaxScenarioExpectedResults,
  TaxScenarioRunResult,
  TaxScenarioValueComparison,
} from './types';

export const DEFAULT_TAX_SCENARIO_ENGINES: readonly TaxScenarioEngine[] = [
  federalOrdinaryIncomeAccuracyEngine,
];

function compareValues(
  location: TaxScenarioValueComparison['location'],
  expectedValues: TaxScenarioExpectedResults['outputs'],
  actualValues: Readonly<Record<string, number>>,
): TaxScenarioValueComparison[] {
  return Object.entries(expectedValues).map(([key, expected]) => {
    const actualValue = actualValues[key];
    const expectedCents = applyTaxScenarioRounding(expected.amountCents, expected.rounding);

    if (!Number.isSafeInteger(actualValue)) {
      return {
        location,
        key,
        expectedCents,
        rounding: expected.rounding,
        passed: false,
      };
    }

    const actualCents = applyTaxScenarioRounding(actualValue, expected.rounding);
    const differenceCents = actualCents - expectedCents;

    return {
      location,
      key,
      expectedCents,
      actualCents,
      differenceCents,
      rounding: expected.rounding,
      passed: differenceCents === 0,
    };
  });
}

function validateTrace(
  expected: TaxScenarioExpectedResults,
  calculation: TaxScenarioCalculation,
): string[] {
  const blockers: string[] = [];
  const trace = calculation.trace;

  if (!trace) {
    return ['Calculation trace is unavailable.'];
  }

  if (!trace.inputFingerprint || !trace.ruleSetFingerprint) {
    blockers.push('Calculation trace is missing a deterministic input or rule-set fingerprint.');
  }

  if (trace.evaluatedRules.length < expected.minimumRulesEvaluated) {
    blockers.push(
      `Trace evaluated ${trace.evaluatedRules.length} rules; scenario requires at least ${expected.minimumRulesEvaluated}.`,
    );
  }

  const tracedRuleIds = new Set(trace.evaluatedRules.map((rule) => rule.ruleId));
  for (const ruleId of expected.requiredRuleIds) {
    if (!tracedRuleIds.has(ruleId)) {
      blockers.push(`Trace did not evaluate required rule ${ruleId}.`);
    }
  }

  const tracedAuthorityIds = new Set(trace.authorityIds);
  for (const authorityId of expected.requiredAuthorityIds) {
    if (!tracedAuthorityIds.has(authorityId)) {
      blockers.push(`Trace did not include required authority ${authorityId}.`);
    }
  }

  return blockers;
}

function resolveEngine(
  scenario: TaxScenario,
  engines: readonly TaxScenarioEngine[],
): TaxScenarioEngine | undefined {
  return engines.find((engine) => engine.id === scenario.engineId);
}

export function runTaxAccuracyScenario(
  scenario: TaxScenario,
  engines: readonly TaxScenarioEngine[] = DEFAULT_TAX_SCENARIO_ENGINES,
): TaxScenarioRunResult {
  if (scenario.status !== 'required') {
    return {
      scenarioId: scenario.id,
      status: 'unsupported',
      taxYear: scenario.taxYear,
      expected: scenario.expected,
      comparisons: [],
      blockers: [`Scenario status ${scenario.status} is not executable as a required golden scenario.`],
    };
  }

  const engine = resolveEngine(scenario, engines);
  if (!engine) {
    return {
      scenarioId: scenario.id,
      status: 'unsupported',
      taxYear: scenario.taxYear,
      expected: scenario.expected,
      comparisons: [],
      blockers: [`No accuracy engine is registered for ${scenario.engineId}.`],
    };
  }

  let calculation: TaxScenarioCalculation;
  try {
    calculation = engine.calculate(scenario);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      scenarioId: scenario.id,
      status: 'failed',
      taxYear: scenario.taxYear,
      expected: scenario.expected,
      comparisons: [],
      blockers: [`Accuracy engine ${scenario.engineId} threw: ${message}`],
    };
  }

  if (calculation.status === 'unsupported') {
    return {
      scenarioId: scenario.id,
      status: 'unsupported',
      taxYear: scenario.taxYear,
      expected: scenario.expected,
      actual: calculation,
      comparisons: [],
      blockers: calculation.unsupportedReasons,
    };
  }

  const comparisons = [
    ...compareValues('output', scenario.expected.outputs, calculation.outputs),
    ...compareValues('intermediate', scenario.expected.intermediates, calculation.intermediates),
  ];
  const traceBlockers = validateTrace(scenario.expected, calculation);
  const comparisonBlockers = comparisons
    .filter((comparison) => !comparison.passed)
    .map((comparison) => {
      const actual = comparison.actualCents === undefined
        ? 'unavailable'
        : formatTaxCents(comparison.actualCents);
      return `${comparison.location} ${comparison.key} expected ${formatTaxCents(comparison.expectedCents)} but was ${actual}.`;
    });
  const blockers = [...traceBlockers, ...comparisonBlockers];

  return {
    scenarioId: scenario.id,
    status: blockers.length === 0 ? 'passed' : 'failed',
    taxYear: scenario.taxYear,
    expected: scenario.expected,
    actual: calculation,
    comparisons,
    blockers,
  };
}

export function runTaxAccuracySuite(
  scenarios: readonly TaxScenario[],
  engines: readonly TaxScenarioEngine[] = DEFAULT_TAX_SCENARIO_ENGINES,
): TaxAccuracySuiteResult {
  const results = scenarios
    .filter((scenario) => scenario.status === 'required')
    .map((scenario) => runTaxAccuracyScenario(scenario, engines));
  const passed = results.filter((result) => result.status === 'passed').length;
  const failed = results.filter((result) => result.status === 'failed').length;
  const unsupported = results.filter((result) => result.status === 'unsupported').length;

  return {
    status: failed === 0 && unsupported === 0 ? 'passed' : 'failed',
    total: results.length,
    passed,
    failed,
    unsupported,
    results,
  };
}

const OUTPUT_LABELS: Record<string, string> = {
  adjustedGrossIncome: 'AGI',
  deduction: 'Deduction',
  taxableIncome: 'Taxable income',
  federalIncomeTax: 'Federal tax',
  totalFederalTax: 'Total federal tax',
};

function formatExpectedOrActualSection(
  heading: 'Expected' | 'Actual',
  result: TaxScenarioRunResult,
): string[] {
  const outputComparisons = result.comparisons.filter((comparison) => comparison.location === 'output');

  return [
    `${heading}:`,
    ...outputComparisons.map((comparison) => {
      const label = (OUTPUT_LABELS[comparison.key] ?? comparison.key).padEnd(22, '.');
      const value = heading === 'Expected'
        ? formatTaxCents(comparison.expectedCents)
        : comparison.actualCents === undefined
          ? 'unavailable'
          : formatTaxCents(comparison.actualCents);
      return `${label} ${value}`;
    }),
  ];
}

/** A compact, human-readable PASS/FAIL artifact suitable for CI logs and audit handoff. */
export function formatTaxAccuracyScenarioReport(result: TaxScenarioRunResult): string {
  const outputComparisons = result.comparisons.filter((comparison) => comparison.location === 'output');
  const greatestDifference = outputComparisons.reduce<number>((largest, comparison) => {
    return Math.max(largest, Math.abs(comparison.differenceCents ?? 0));
  }, 0);
  const trace = result.actual?.trace;

  return [
    result.status.toUpperCase(),
    `Scenario: ${result.scenarioId}`,
    ...formatExpectedOrActualSection('Expected', result),
    ...formatExpectedOrActualSection('Actual', result),
    `Difference: ${formatTaxCents(greatestDifference)}`,
    `Rules evaluated: ${trace?.evaluatedRules.length ?? 0}`,
    `Authorities: ${trace?.authorityIds.length ?? 0}`,
    `Calculation trace: ${trace ? 'available' : 'unavailable'}`,
    `Tax year: ${result.taxYear}`,
    ...(result.blockers.length > 0 ? [`Blockers: ${result.blockers.join(' | ')}`] : []),
  ].join('\n');
}
