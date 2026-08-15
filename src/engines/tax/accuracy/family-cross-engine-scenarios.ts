import { deepFreeze, createDeterministicFingerprint } from './integrity';
import { FEDERAL_FAMILY_WAGE_FIXTURE_FINGERPRINTS } from './family-fixture-fingerprints';
import {
  calculateFederalFamilyWageTax,
  type FederalFamilyWageTaxCalculation,
} from './family-cross-engine';
import {
  FEDERAL_FAMILY_GOLDEN_SCENARIOS,
  type FederalFamilyGoldenScenario,
} from './family-scenarios';
import { getFederalCoreRuleIds, getFederalFamilyRuleIds, getTaxAccuracyRule } from './rule-registry';
import type { FederalFamilyFacts } from './family-status';

export interface FederalFamilyWageGoldenScenario {
  id: string;
  baseScenarioId: string;
  schemaVersion: '1.0';
  revision: number;
  title: string;
  facts: FederalFamilyFacts;
  w2IncomeCents: number;
  expected: FederalFamilyWageTaxCalculation['outputs'];
  requiredRuleIds: readonly string[];
  authorityIds: readonly string[];
  fixtureFingerprint: string;
}

export interface FederalFamilyWageGoldenResult {
  scenarioId: string;
  passed: boolean;
  differences: readonly string[];
  actual: FederalFamilyWageTaxCalculation;
}

function baseScenario(id: string): FederalFamilyGoldenScenario {
  const scenario = FEDERAL_FAMILY_GOLDEN_SCENARIOS.find((entry) => entry.id === id);
  if (!scenario) throw new Error(`Missing family scenario ${id}.`);
  return scenario;
}

function requiredRules(facts: FederalFamilyFacts): readonly string[] {
  return [...getFederalFamilyRuleIds(facts.taxYear), ...getFederalCoreRuleIds(facts.taxYear)];
}

function authoritiesFor(ruleIds: readonly string[]): readonly string[] {
  return [...new Set(ruleIds.flatMap((id) => getTaxAccuracyRule(id)?.authorityIds ?? []))];
}

type CrossEngineDraft = Omit<FederalFamilyWageGoldenScenario, 'schemaVersion' | 'revision' | 'requiredRuleIds' | 'authorityIds' | 'fixtureFingerprint'>;

function makeScenario(draft: CrossEngineDraft): FederalFamilyWageGoldenScenario {
  const ruleIds = requiredRules(draft.facts);
  const scenario = {
    ...draft,
    schemaVersion: '1.0' as const,
    revision: 1,
    requiredRuleIds: ruleIds,
    authorityIds: authoritiesFor(ruleIds),
  };
  const fixtureFingerprint = (FEDERAL_FAMILY_WAGE_FIXTURE_FINGERPRINTS as Readonly<Record<string, string>>)[draft.id];
  if (!fixtureFingerprint) {
    throw new Error(`No checked-in fixture fingerprint is registered for family cross-engine scenario ${draft.id}.`);
  }
  return deepFreeze({
    ...scenario,
    fixtureFingerprint,
  });
}

const single2026 = baseScenario('FED-FAM-001');
const seniorJoint2026 = baseScenario('FED-FAM-019');
const mfs2026 = baseScenario('FED-FAM-021');
const hoh2026 = baseScenario('FED-FAM-031');
const qss2026 = baseScenario('FED-FAM-041');

/**
 * Independently specified, final regular-income-tax expectations.  These are
 * intentionally static golden values, not derived from the calculator under
 * test.  All cases are W-2-only, standard deduction, no credits, and no AMT.
 */
export const FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS: readonly FederalFamilyWageGoldenScenario[] = deepFreeze([
  makeScenario({
    id: 'FED-FAM-XENG-2024-SINGLE',
    baseScenarioId: 'FED-FAM-001',
    title: '2024 single W-2 cross-engine calculation',
    facts: { ...single2026.facts, taxYear: 2024 },
    w2IncomeCents: 7_500_000,
    expected: {
      adjustedGrossIncomeCents: 7_500_000,
      standardDeductionCents: 1_460_000,
      enhancedSeniorDeductionCents: 0,
      taxableIncomeCents: 6_040_000,
      federalIncomeTaxCents: 834_100,
    },
  }),
  makeScenario({
    id: 'FED-FAM-XENG-2025-MFJ-SENIOR',
    baseScenarioId: 'FED-FAM-019',
    title: '2025 joint W-2 cross-engine calculation with one qualifying senior',
    facts: {
      ...seniorJoint2026.facts,
      taxYear: 2025,
      taxpayer: { ...seniorJoint2026.facts.taxpayer, dateOfBirth: '1960-12-31' },
    },
    w2IncomeCents: 7_500_000,
    expected: {
      adjustedGrossIncomeCents: 7_500_000,
      standardDeductionCents: 3_310_000,
      enhancedSeniorDeductionCents: 600_000,
      taxableIncomeCents: 3_590_000,
      federalIncomeTaxCents: 383_100,
    },
  }),
  makeScenario({
    id: 'FED-FAM-XENG-2026-SINGLE',
    baseScenarioId: 'FED-FAM-001',
    title: '2026 single W-2 cross-engine calculation',
    facts: single2026.facts,
    w2IncomeCents: 7_500_000,
    expected: {
      adjustedGrossIncomeCents: 7_500_000,
      standardDeductionCents: 1_610_000,
      enhancedSeniorDeductionCents: 0,
      taxableIncomeCents: 5_890_000,
      federalIncomeTaxCents: 767_000,
    },
  }),
  makeScenario({
    id: 'FED-FAM-XENG-2026-MFJ-SENIOR',
    baseScenarioId: 'FED-FAM-019',
    title: '2026 joint W-2 cross-engine calculation with one qualifying senior',
    facts: seniorJoint2026.facts,
    w2IncomeCents: 7_500_000,
    expected: {
      adjustedGrossIncomeCents: 7_500_000,
      standardDeductionCents: 3_385_000,
      enhancedSeniorDeductionCents: 600_000,
      taxableIncomeCents: 3_515_000,
      federalIncomeTaxCents: 372_200,
    },
  }),
  makeScenario({
    id: 'FED-FAM-XENG-2026-MFS',
    baseScenarioId: 'FED-FAM-021',
    title: '2026 separate-return W-2 cross-engine calculation',
    facts: mfs2026.facts,
    w2IncomeCents: 7_500_000,
    expected: {
      adjustedGrossIncomeCents: 7_500_000,
      standardDeductionCents: 1_610_000,
      enhancedSeniorDeductionCents: 0,
      taxableIncomeCents: 5_890_000,
      federalIncomeTaxCents: 767_000,
    },
  }),
  makeScenario({
    id: 'FED-FAM-XENG-2026-HOH',
    baseScenarioId: 'FED-FAM-031',
    title: '2026 head-of-household W-2 cross-engine calculation',
    facts: hoh2026.facts,
    w2IncomeCents: 7_500_000,
    expected: {
      adjustedGrossIncomeCents: 7_500_000,
      standardDeductionCents: 2_415_000,
      enhancedSeniorDeductionCents: 0,
      taxableIncomeCents: 5_085_000,
      federalIncomeTaxCents: 574_800,
    },
  }),
  makeScenario({
    id: 'FED-FAM-XENG-2026-QSS',
    baseScenarioId: 'FED-FAM-041',
    title: '2026 qualifying-surviving-spouse W-2 cross-engine calculation',
    facts: qss2026.facts,
    w2IncomeCents: 7_500_000,
    expected: {
      adjustedGrossIncomeCents: 7_500_000,
      standardDeductionCents: 3_220_000,
      enhancedSeniorDeductionCents: 0,
      taxableIncomeCents: 4_280_000,
      federalIncomeTaxCents: 464_000,
    },
  }),
]);

export function validateFederalFamilyWageGoldenScenarios(): readonly string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const scenario of FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS) {
    if (ids.has(scenario.id)) errors.push(`Duplicate family cross-engine scenario ID ${scenario.id}.`);
    ids.add(scenario.id);
    if (!Object.isFrozen(scenario) || !Object.isFrozen(scenario.expected)) {
      errors.push(`Family cross-engine scenario ${scenario.id} is not immutable.`);
    }
    const fixtureBody = Object.fromEntries(
      Object.entries(scenario).filter(([key]) => key !== 'fixtureFingerprint'),
    );
    if (scenario.fixtureFingerprint !== createDeterministicFingerprint(fixtureBody)) {
      errors.push(`Family cross-engine scenario ${scenario.id} fingerprint does not match its immutable contents.`);
    }
    for (const ruleId of scenario.requiredRuleIds) {
      if (!getTaxAccuracyRule(ruleId)) errors.push(`Family cross-engine scenario ${scenario.id} references unregistered rule ${ruleId}.`);
    }
  }
  for (const manifestId of Object.keys(FEDERAL_FAMILY_WAGE_FIXTURE_FINGERPRINTS)) {
    if (!ids.has(manifestId)) errors.push(`Family cross-engine fixture fingerprint manifest has no scenario ${manifestId}.`);
  }
  return errors;
}

export function runFederalFamilyWageGoldenScenario(
  scenario: FederalFamilyWageGoldenScenario,
): FederalFamilyWageGoldenResult {
  const actual = calculateFederalFamilyWageTax({ facts: scenario.facts, w2IncomeCents: scenario.w2IncomeCents });
  const differences: string[] = [];
  if (actual.status !== 'supported') {
    differences.push(`Cross-engine calculation was ${actual.status}: ${actual.blockers.join(' ')}`);
  }
  for (const [key, expected] of Object.entries(scenario.expected)) {
    const actualValue = actual.outputs[key as keyof FederalFamilyWageTaxCalculation['outputs']];
    if (actualValue !== expected) differences.push(`${key}: expected ${expected}, actual ${actualValue}.`);
  }
  if (!actual.trace) {
    differences.push('Cross-engine calculation trace is unavailable.');
  } else {
    const traceRules = new Set(actual.trace.evaluatedRules.map((rule) => rule.ruleId));
    const traceAuthorities = new Set(actual.trace.authorityIds);
    for (const ruleId of scenario.requiredRuleIds) {
      if (!traceRules.has(ruleId)) differences.push(`Trace is missing required rule ${ruleId}.`);
    }
    for (const authorityId of scenario.authorityIds) {
      if (!traceAuthorities.has(authorityId)) differences.push(`Trace is missing required authority ${authorityId}.`);
    }
  }
  return { scenarioId: scenario.id, passed: differences.length === 0, differences, actual };
}

export function runFederalFamilyWageGoldenSuite(): readonly FederalFamilyWageGoldenResult[] {
  return FEDERAL_FAMILY_WAGE_GOLDEN_SCENARIOS.map(runFederalFamilyWageGoldenScenario);
}
