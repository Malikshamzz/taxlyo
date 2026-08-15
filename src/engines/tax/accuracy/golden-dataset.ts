import type { ComprehensiveFederalTaxInput } from '@/features/tax-engine/calculators/federal';
import { createDeterministicFingerprint, deepFreeze } from './integrity';
import { dollarsToCents } from './money';
import { getFederalCoreRuleIds } from './rule-registry';
import { FEDERAL_ORDINARY_INCOME_ACCURACY_ENGINE_ID } from './federal-ordinary-income-engine';
import type {
  TaxScenario,
  TaxScenarioExpectedValue,
} from './types';

export interface GoldenDatasetCatalogEntry {
  id: string;
  category: 'federal' | 'state' | 'cross_engine' | 'full_return';
  status: 'active' | 'planned';
  scenarioIds: readonly string[];
  reason?: string;
}

type FederalGoldenScenario = TaxScenario<ComprehensiveFederalTaxInput>;
type FederalGoldenScenarioDraft = Omit<FederalGoldenScenario, 'fixtureFingerprint'>;

function cents(amount: number): TaxScenarioExpectedValue {
  return {
    amountCents: dollarsToCents(amount),
    rounding: 'cents',
  };
}

function createFederalWageScenario(
  id: string,
  taxYear: 2024 | 2025 | 2026,
  expected: {
    standardDeduction: number;
    taxableIncome: number;
    federalIncomeTax: number;
  },
  classification: FederalGoldenScenario['classification'],
  boundary: FederalGoldenScenario['boundary'],
  fixtureFingerprint: string,
): FederalGoldenScenario {
  const authorityIds = [
    'usc.26.61.gross-income',
    'usc.26.62.adjusted-gross-income',
    'usc.26.63.taxable-income',
    `irs.rev-proc.${taxYear}.inflation-adjustments`,
  ] as const;
  const draft: FederalGoldenScenarioDraft = {
    id,
    schemaVersion: '1.0',
    revision: 1,
    title: `Single W-2 taxpayer, $75,000, standard deduction (${taxYear})`,
    status: 'required',
    taxYear,
    jurisdiction: { country: 'US' },
    taxpayer: {
      filingStatus: 'single',
      age: 35,
      isBlind: false,
      isUSResident: true,
      canBeClaimedAsDependent: false,
    },
    input: {
      taxYear,
      filingStatus: 'single',
      w2Income: 75000,
    },
    expected: {
      outputs: {
        adjustedGrossIncome: cents(75000),
        deduction: cents(expected.standardDeduction),
        taxableIncome: cents(expected.taxableIncome),
        federalIncomeTax: cents(expected.federalIncomeTax),
      },
      intermediates: {
        grossIncome: cents(75000),
        adjustedGrossIncome: cents(75000),
        deduction: cents(expected.standardDeduction),
        taxableIncome: cents(expected.taxableIncome),
        regularIncomeTaxBeforeCredits: cents(expected.federalIncomeTax),
        federalIncomeTax: cents(expected.federalIncomeTax),
      },
      requiredRuleIds: getFederalCoreRuleIds(taxYear),
      requiredAuthorityIds: authorityIds,
      minimumRulesEvaluated: 7,
    },
    authorityIds,
    classification,
    boundary,
    engineId: FEDERAL_ORDINARY_INCOME_ACCURACY_ENGINE_ID,
  };

  return deepFreeze({
    ...draft,
    fixtureFingerprint,
  });
}

function createZeroIncomeScenario(fixtureFingerprint: string): FederalGoldenScenario {
  const taxYear = 2026;
  const authorityIds = [
    'usc.26.61.gross-income',
    'usc.26.62.adjusted-gross-income',
    'usc.26.63.taxable-income',
    'irs.rev-proc.2026.inflation-adjustments',
  ] as const;
  const draft: FederalGoldenScenarioDraft = {
    id: 'FED-SC-0002',
    schemaVersion: '1.0',
    revision: 1,
    title: 'Single W-2 taxpayer with zero income and standard deduction (2026)',
    status: 'required',
    taxYear,
    jurisdiction: { country: 'US' },
    taxpayer: {
      filingStatus: 'single',
      age: 35,
      isBlind: false,
      isUSResident: true,
      canBeClaimedAsDependent: false,
    },
    input: {
      taxYear,
      filingStatus: 'single',
      w2Income: 0,
    },
    expected: {
      outputs: {
        adjustedGrossIncome: cents(0),
        deduction: cents(16100),
        taxableIncome: cents(0),
        federalIncomeTax: cents(0),
      },
      intermediates: {
        grossIncome: cents(0),
        adjustedGrossIncome: cents(0),
        deduction: cents(16100),
        taxableIncome: cents(0),
        regularIncomeTaxBeforeCredits: cents(0),
        federalIncomeTax: cents(0),
      },
      requiredRuleIds: getFederalCoreRuleIds(taxYear),
      requiredAuthorityIds: authorityIds,
      minimumRulesEvaluated: 7,
    },
    authorityIds,
    classification: {
      layer: 'unit',
      scenarioClass: 'boundary',
      domain: 'federal-income-tax',
      tags: ['zero', 'standard-deduction', 'no-negative-taxable-income'],
    },
    boundary: {
      dimension: 'gross income',
      relation: 'exact',
      referenceValue: '$0.00',
    },
    engineId: FEDERAL_ORDINARY_INCOME_ACCURACY_ENGINE_ID,
  };

  return deepFreeze({
    ...draft,
    fixtureFingerprint,
  });
}

export const TAX_ACCURACY_GOLDEN_SCENARIOS: readonly FederalGoldenScenario[] = deepFreeze([
  createFederalWageScenario(
    'FED-SC-0001',
    2026,
    {
      standardDeduction: 16100,
      taxableIncome: 58900,
      federalIncomeTax: 7670,
    },
    {
      layer: 'unit',
      scenarioClass: 'normal',
      domain: 'federal-income-tax',
      tags: ['w2', 'single', 'standard-deduction', 'phase-0-baseline'],
    },
    {
      dimension: 'ordinary income',
      relation: 'normal',
    },
    'fnv1a-32:626390d1',
  ),
  createFederalWageScenario(
    'FED-CY-0001-2025',
    2025,
    {
      standardDeduction: 15750,
      taxableIncome: 59250,
      federalIncomeTax: 7949,
    },
    {
      layer: 'engine',
      scenarioClass: 'normal',
      domain: 'federal-income-tax',
      tags: ['cross-year', 'w2', 'single', 'standard-deduction'],
    },
    {
      dimension: 'tax year',
      relation: 'normal',
      referenceValue: '2025',
    },
    'fnv1a-32:d42cf074',
  ),
  createFederalWageScenario(
    'FED-CY-0001-2024',
    2024,
    {
      standardDeduction: 14600,
      taxableIncome: 60400,
      federalIncomeTax: 8341,
    },
    {
      layer: 'engine',
      scenarioClass: 'normal',
      domain: 'federal-income-tax',
      tags: ['cross-year', 'w2', 'single', 'standard-deduction'],
    },
    {
      dimension: 'tax year',
      relation: 'normal',
      referenceValue: '2024',
    },
    'fnv1a-32:9f99971d',
  ),
  createZeroIncomeScenario('fnv1a-32:800f2575'),
]);

/**
 * Records all four required golden-data domains without claiming a state or
 * full-return result is authoritative before that domain's rules are added.
 */
export const TAX_ACCURACY_GOLDEN_DATASET_CATALOG: readonly GoldenDatasetCatalogEntry[] = deepFreeze([
  {
    id: 'federal-core-phase-0',
    category: 'federal',
    status: 'active',
    scenarioIds: TAX_ACCURACY_GOLDEN_SCENARIOS.map((scenario) => scenario.id),
  },
  {
    id: 'state-phase-0',
    category: 'state',
    status: 'planned',
    scenarioIds: [],
    reason: 'State rules require jurisdiction-specific forms, sourcing, and authority snapshots.',
  },
  {
    id: 'cross-engine-phase-0',
    category: 'cross_engine',
    status: 'planned',
    scenarioIds: [],
    reason: 'Cross-engine fixtures start only after individual engine traces reconcile to their forms.',
  },
  {
    id: 'full-return-phase-0',
    category: 'full_return',
    status: 'planned',
    scenarioIds: [],
    reason: 'Full-return golden outputs require completed form and worksheet adapters.',
  },
]);

export function getTaxAccuracyGoldenScenario(id: string): FederalGoldenScenario | undefined {
  return TAX_ACCURACY_GOLDEN_SCENARIOS.find((scenario) => scenario.id === id);
}

export function validateTaxAccuracyGoldenDataset(): readonly string[] {
  const errors: string[] = [];
  const ids = new Set<string>();

  for (const scenario of TAX_ACCURACY_GOLDEN_SCENARIOS) {
    if (ids.has(scenario.id)) {
      errors.push(`Duplicate golden scenario ID: ${scenario.id}.`);
    }
    ids.add(scenario.id);

    if (scenario.status !== 'required') {
      errors.push(`Phase 0 golden scenario ${scenario.id} must remain required.`);
    }

    const fixtureBody = Object.fromEntries(
      Object.entries(scenario).filter(([key]) => key !== 'fixtureFingerprint'),
    );
    const actualFingerprint = createDeterministicFingerprint(fixtureBody);
    if (scenario.fixtureFingerprint !== actualFingerprint) {
      errors.push(
        `Golden scenario ${scenario.id} fixture fingerprint does not match its immutable contents (expected ${scenario.fixtureFingerprint}; calculated ${actualFingerprint}).`,
      );
    }

    for (const [key, value] of Object.entries(scenario.expected.outputs)) {
      if (!Number.isSafeInteger(value.amountCents)) {
        errors.push(`Golden scenario ${scenario.id} output ${key} must be an integer cent amount.`);
      }
    }
  }

  for (const dataset of TAX_ACCURACY_GOLDEN_DATASET_CATALOG) {
    if (dataset.status === 'active' && dataset.scenarioIds.length === 0) {
      errors.push(`Active golden dataset ${dataset.id} must have at least one scenario.`);
    }
  }

  return errors;
}
