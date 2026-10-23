import { calculateFederalEnhancedSeniorDeduction } from './family-status';
import { createDeterministicFingerprint, deepFreeze } from './integrity';
import { FEDERAL_SENIOR_DEDUCTION_FIXTURE_FINGERPRINTS } from './family-fixture-fingerprints';
import { FEDERAL_FAMILY_GOLDEN_SCENARIOS } from './family-scenarios';
import { getFederalFamilyRuleIds, getTaxAccuracyRule } from './rule-registry';
import type { FederalFamilyFacts, FederalEnhancedSeniorDeduction } from './family-status';

export interface FederalSeniorDeductionGoldenExpected {
  status: FederalEnhancedSeniorDeduction['status'];
  availableForTaxYear: boolean;
  eligibleIndividualCount?: number;
  maximumDeductionCents?: number;
  phaseoutStartCents?: number;
  phaseoutReductionPerIndividualCents?: number;
  deductionCents?: number;
}

export interface FederalSeniorDeductionGoldenScenario {
  id: string;
  baseScenarioId: string;
  schemaVersion: '1.0';
  revision: number;
  title: string;
  facts: FederalFamilyFacts;
  modifiedAdjustedGrossIncomeCents: number | null;
  expected: FederalSeniorDeductionGoldenExpected;
  classification: 'boundary' | 'invalid_or_ineligible';
  boundary: {
    dimension: 'enhanced senior deduction MAGI';
    relation: 'below' | 'exact' | 'above' | 'zero' | 'maximum' | 'invalid';
    threshold: string;
  };
  requiredRuleIds: readonly string[];
  authorityIds: readonly string[];
  fixtureFingerprint: string;
}

export interface FederalSeniorDeductionGoldenResult {
  scenarioId: string;
  passed: boolean;
  differences: readonly string[];
  actual: FederalEnhancedSeniorDeduction;
}

function baseScenario(id: string) {
  const scenario = FEDERAL_FAMILY_GOLDEN_SCENARIOS.find((entry) => entry.id === id);
  if (!scenario) throw new Error(`Missing family scenario ${id}.`);
  return scenario;
}

function makeScenario(
  draft: Omit<FederalSeniorDeductionGoldenScenario, 'schemaVersion' | 'revision' | 'requiredRuleIds' | 'authorityIds' | 'fixtureFingerprint'>,
): FederalSeniorDeductionGoldenScenario {
  const requiredRuleIds = getFederalFamilyRuleIds(draft.facts.taxYear);
  const authorityIds = [...new Set(requiredRuleIds.flatMap((id) => getTaxAccuracyRule(id)?.authorityIds ?? []))];
  const scenario = {
    ...draft,
    schemaVersion: '1.0' as const,
    revision: draft.facts.taxYear === 2026 ? 2 : 1,
    requiredRuleIds,
    authorityIds,
  };
  const fixtureFingerprint = (FEDERAL_SENIOR_DEDUCTION_FIXTURE_FINGERPRINTS as Readonly<Record<string, string>>)[draft.id];
  if (!fixtureFingerprint) {
    throw new Error(`No checked-in fixture fingerprint is registered for enhanced-senior scenario ${draft.id}.`);
  }
  return deepFreeze({
    ...scenario,
    fixtureFingerprint,
  });
}

const jointOneSenior2026 = baseScenario('FED-FAM-019');
const seniorFacts2026 = jointOneSenior2026.facts;
const seniorFacts2025: FederalFamilyFacts = {
  ...seniorFacts2026,
  taxYear: 2025,
  taxpayer: { ...seniorFacts2026.taxpayer, dateOfBirth: '1960-12-31' },
};
const seniorFacts2024: FederalFamilyFacts = {
  ...seniorFacts2026,
  taxYear: 2024,
  taxpayer: { ...seniorFacts2026.taxpayer, dateOfBirth: '1959-12-31' },
};

/** Schedule 1-A Part V boundary corpus, with no expected amount derived at runtime. */
export const FEDERAL_SENIOR_DEDUCTION_GOLDEN_SCENARIOS: readonly FederalSeniorDeductionGoldenScenario[] = deepFreeze([
  makeScenario({
    id: 'FED-FAM-SENIOR-2026-BELOW', baseScenarioId: 'FED-FAM-019', title: 'Enhanced senior deduction MAGI one dollar below joint phaseout', facts: seniorFacts2026, modifiedAdjustedGrossIncomeCents: 14_999_900,
    expected: { status: 'supported', availableForTaxYear: true, eligibleIndividualCount: 1, maximumDeductionCents: 600_000, phaseoutStartCents: 15_000_000, phaseoutReductionPerIndividualCents: 0, deductionCents: 600_000 },
    classification: 'boundary', boundary: { dimension: 'enhanced senior deduction MAGI', relation: 'below', threshold: '$150,000 MFJ phaseout start' },
  }),
  makeScenario({
    id: 'FED-FAM-SENIOR-2026-EXACT', baseScenarioId: 'FED-FAM-019', title: 'Enhanced senior deduction MAGI at joint phaseout', facts: seniorFacts2026, modifiedAdjustedGrossIncomeCents: 15_000_000,
    expected: { status: 'supported', availableForTaxYear: true, eligibleIndividualCount: 1, maximumDeductionCents: 600_000, phaseoutStartCents: 15_000_000, phaseoutReductionPerIndividualCents: 0, deductionCents: 600_000 },
    classification: 'boundary', boundary: { dimension: 'enhanced senior deduction MAGI', relation: 'exact', threshold: '$150,000 MFJ phaseout start' },
  }),
  makeScenario({
    id: 'FED-FAM-SENIOR-2026-ABOVE', baseScenarioId: 'FED-FAM-019', title: 'Enhanced senior deduction MAGI one dollar above joint phaseout', facts: seniorFacts2026, modifiedAdjustedGrossIncomeCents: 15_000_100,
    expected: { status: 'supported', availableForTaxYear: true, eligibleIndividualCount: 1, maximumDeductionCents: 600_000, phaseoutStartCents: 15_000_000, phaseoutReductionPerIndividualCents: 6, deductionCents: 599_994 },
    classification: 'boundary', boundary: { dimension: 'enhanced senior deduction MAGI', relation: 'above', threshold: '$150,000 MFJ phaseout start' },
  }),
  makeScenario({
    id: 'FED-FAM-SENIOR-2026-ZERO', baseScenarioId: 'FED-FAM-019', title: 'Enhanced senior deduction zero MAGI', facts: seniorFacts2026, modifiedAdjustedGrossIncomeCents: 0,
    expected: { status: 'supported', availableForTaxYear: true, eligibleIndividualCount: 1, maximumDeductionCents: 600_000, phaseoutStartCents: 15_000_000, phaseoutReductionPerIndividualCents: 0, deductionCents: 600_000 },
    classification: 'boundary', boundary: { dimension: 'enhanced senior deduction MAGI', relation: 'zero', threshold: '$150,000 MFJ phaseout start' },
  }),
  makeScenario({
    id: 'FED-FAM-SENIOR-2026-MAXIMUM', baseScenarioId: 'FED-FAM-019', title: 'Enhanced senior deduction fully phased out at maximum relevant MAGI', facts: seniorFacts2026, modifiedAdjustedGrossIncomeCents: 25_000_000,
    expected: { status: 'supported', availableForTaxYear: true, eligibleIndividualCount: 1, maximumDeductionCents: 600_000, phaseoutStartCents: 15_000_000, phaseoutReductionPerIndividualCents: 600_000, deductionCents: 0 },
    classification: 'boundary', boundary: { dimension: 'enhanced senior deduction MAGI', relation: 'maximum', threshold: '$250,000 full phaseout for one eligible individual' },
  }),
  makeScenario({
    id: 'FED-FAM-SENIOR-2026-INVALID', baseScenarioId: 'FED-FAM-019', title: 'Enhanced senior deduction fractional-cent MAGI requires explicit policy', facts: seniorFacts2026, modifiedAdjustedGrossIncomeCents: 15_000_001,
    expected: { status: 'needs_review', availableForTaxYear: true, eligibleIndividualCount: 1 },
    classification: 'invalid_or_ineligible', boundary: { dimension: 'enhanced senior deduction MAGI', relation: 'invalid', threshold: 'IRS whole-dollar Schedule 1-A path' },
  }),
  makeScenario({
    id: 'FED-FAM-SENIOR-2025-EXACT', baseScenarioId: 'FED-FAM-019', title: 'Enhanced senior deduction first effective tax year', facts: seniorFacts2025, modifiedAdjustedGrossIncomeCents: 15_000_000,
    expected: { status: 'supported', availableForTaxYear: true, eligibleIndividualCount: 1, maximumDeductionCents: 600_000, phaseoutStartCents: 15_000_000, phaseoutReductionPerIndividualCents: 0, deductionCents: 600_000 },
    classification: 'boundary', boundary: { dimension: 'enhanced senior deduction MAGI', relation: 'exact', threshold: '2025 first effective tax year' },
  }),
  makeScenario({
    id: 'FED-FAM-SENIOR-2024-INVALID', baseScenarioId: 'FED-FAM-019', title: 'Enhanced senior deduction is unavailable before effective year', facts: seniorFacts2024, modifiedAdjustedGrossIncomeCents: 15_000_000,
    expected: { status: 'supported', availableForTaxYear: false, eligibleIndividualCount: 0, maximumDeductionCents: 0, deductionCents: 0 },
    classification: 'invalid_or_ineligible', boundary: { dimension: 'enhanced senior deduction MAGI', relation: 'invalid', threshold: 'effective tax year 2025' },
  }),
]);

function compareOptional<T>(differences: string[], label: string, expected: T | undefined, actual: T | undefined): void {
  if (expected !== undefined && expected !== actual) differences.push(`${label}: expected ${String(expected)}, actual ${String(actual)}.`);
}

export function validateFederalSeniorDeductionGoldenScenarios(): readonly string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const scenario of FEDERAL_SENIOR_DEDUCTION_GOLDEN_SCENARIOS) {
    if (ids.has(scenario.id)) errors.push(`Duplicate enhanced-senior scenario ID ${scenario.id}.`);
    ids.add(scenario.id);
    if (!Object.isFrozen(scenario) || !Object.isFrozen(scenario.expected)) errors.push(`Enhanced-senior scenario ${scenario.id} is not immutable.`);
    const fixtureBody = Object.fromEntries(
      Object.entries(scenario).filter(([key]) => key !== 'fixtureFingerprint'),
    );
    if (scenario.fixtureFingerprint !== createDeterministicFingerprint(fixtureBody)) {
      errors.push(`Enhanced-senior scenario ${scenario.id} fingerprint does not match its immutable contents.`);
    }
  }
  for (const manifestId of Object.keys(FEDERAL_SENIOR_DEDUCTION_FIXTURE_FINGERPRINTS)) {
    if (!ids.has(manifestId)) errors.push(`Enhanced-senior fingerprint manifest has no scenario ${manifestId}.`);
  }
  return errors;
}

export function runFederalSeniorDeductionGoldenScenario(
  scenario: FederalSeniorDeductionGoldenScenario,
): FederalSeniorDeductionGoldenResult {
  const actual = calculateFederalEnhancedSeniorDeduction(
    scenario.facts,
    { modifiedAdjustedGrossIncomeCents: scenario.modifiedAdjustedGrossIncomeCents },
  );
  const differences: string[] = [];
  compareOptional(differences, 'Status', scenario.expected.status, actual.status);
  compareOptional(differences, 'Available for tax year', scenario.expected.availableForTaxYear, actual.availableForTaxYear);
  compareOptional(differences, 'Eligible individual count', scenario.expected.eligibleIndividualCount, actual.eligibleIndividualCount);
  compareOptional(differences, 'Maximum deduction cents', scenario.expected.maximumDeductionCents, actual.maximumDeductionCents);
  compareOptional(differences, 'Phaseout start cents', scenario.expected.phaseoutStartCents, actual.phaseoutStartCents);
  compareOptional(differences, 'Phaseout reduction cents', scenario.expected.phaseoutReductionPerIndividualCents, actual.phaseoutReductionPerIndividualCents);
  compareOptional(differences, 'Deduction cents', scenario.expected.deductionCents, actual.deductionCents);
  if (!actual.trace) differences.push('Enhanced senior deduction trace is unavailable.');
  return { scenarioId: scenario.id, passed: differences.length === 0, differences, actual };
}

export function runFederalSeniorDeductionGoldenSuite(): readonly FederalSeniorDeductionGoldenResult[] {
  return FEDERAL_SENIOR_DEDUCTION_GOLDEN_SCENARIOS.map(runFederalSeniorDeductionGoldenScenario);
}
