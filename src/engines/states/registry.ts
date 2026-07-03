import {
  ALL_STATE_CODES,
  getStateTaxRuleSet2026,
  type StateCode,
  type StateTaxRuleSet2026,
} from '@/data/tax/2026/states/income-tax';
import type { TaxRuleReference } from '@/data/tax';
import type { StateRuleRegistryEntry } from './types';

export const STATE_INTELLIGENCE_REGISTRY_VERSION = '2026.phase5.1';
export const STATE_INTELLIGENCE_TAX_YEAR = 2026;

const FTA_STATE_AGENCY_DIRECTORY: TaxRuleReference = {
  authority: 'STATE',
  title: 'Federation of Tax Administrators state tax agency directory',
  url: 'https://taxadmin.org/tax-agencies/',
  effectiveTaxYear: 2026,
  retrievedAt: '2026-07-03',
};

const STATE_FORM_MAP: Partial<Record<StateCode, string[]>> = {
  AL: ['Form 40'],
  AK: ['No broad individual income tax return'],
  AZ: ['Form 140'],
  AR: ['Form AR1000F'],
  CA: ['Form 540', 'Form 540NR'],
  CO: ['Form 104'],
  CT: ['Form CT-1040'],
  DE: ['Form PIT-RES', 'Form PIT-NON'],
  DC: ['Form D-40', 'Form D-40B'],
  FL: ['No broad individual income tax return'],
  GA: ['Form 500'],
  HI: ['Form N-11', 'Form N-15'],
  ID: ['Form 40', 'Form 43'],
  IL: ['Form IL-1040'],
  IN: ['Form IT-40', 'county income tax schedule review'],
  IA: ['IA 1040'],
  KS: ['Form K-40'],
  KY: ['Form 740', 'Form 740-NP'],
  LA: ['Form IT-540'],
  ME: ['Form 1040ME'],
  MD: ['Form 502', 'Form 505', 'county tax review'],
  MA: ['Form 1', 'Form 1-NR/PY'],
  MI: ['MI-1040', 'city income tax review'],
  MN: ['Form M1'],
  MS: ['Form 80-105'],
  MO: ['Form MO-1040'],
  MT: ['Form 2'],
  NE: ['Form 1040N'],
  NV: ['No broad individual income tax return'],
  NH: ['No broad individual income tax return'],
  NJ: ['Form NJ-1040', 'Form NJ-1040NR'],
  NM: ['Form PIT-1'],
  NY: ['Form IT-201', 'Form IT-203', 'NYC/Yonkers local tax review'],
  NC: ['Form D-400'],
  ND: ['Form ND-1'],
  OH: ['Form IT 1040', 'municipal income tax review'],
  OK: ['Form 511'],
  OR: ['Form OR-40', 'Form OR-40-N/P'],
  PA: ['PA-40', 'local earned income tax review'],
  RI: ['Form RI-1040'],
  SC: ['Form SC1040'],
  SD: ['No broad individual income tax return'],
  TN: ['No broad individual income tax return'],
  TX: ['No broad individual income tax return'],
  UT: ['Form TC-40'],
  VT: ['Form IN-111'],
  VA: ['Form 760', 'Form 763'],
  WA: ['Washington capital gains tax return review'],
  WV: ['Form IT-140'],
  WI: ['Form 1', 'Form 1NPR'],
  WY: ['No broad individual income tax return'],
};

function deductionRules(ruleSet: StateTaxRuleSet2026): string[] {
  const rules: string[] = [];

  if (!ruleSet.hasStateTax) {
    rules.push('No broad state individual income tax deduction regime.');
  }

  if (Object.keys(ruleSet.standardDeduction).length > 0) {
    rules.push('Apply state standard deduction where taxpayer has not supplied state taxable income.');
  }

  if (Object.keys(ruleSet.personalExemption).length > 0) {
    rules.push('Apply state personal exemption where supported by filing status.');
  }

  if (ruleSet.retirementIncomeTreatment) {
    rules.push(ruleSet.retirementIncomeTreatment);
  }

  if (ruleSet.capitalGainsTreatment === 'deduction') {
    rules.push('Review state-specific capital gains subtraction before final filing.');
  }

  return rules.length > 0 ? rules : ['State deductions require state return instruction review.'];
}

function creditRules(ruleSet: StateTaxRuleSet2026): string[] {
  return ruleSet.credits.length > 0
    ? ruleSet.credits
    : ['Credits must be explicitly supplied or resolved by a later state credit module before filing.'];
}

function filingRequirementRules(ruleSet: StateTaxRuleSet2026): string[] {
  const requirements = ruleSet.hasStateTax
    ? [
        'Resident filing obligation is triggered by state residency and income above state thresholds.',
        'Nonresident filing obligation is triggered by state-source income.',
        'Part-year filing obligation requires date-based income allocation.',
      ]
    : ['No broad individual income tax filing requirement for ordinary wage income.'];

  if (ruleSet.localIncomeTaxes.length > 0) {
    requirements.push('Local income tax jurisdiction must be reviewed.');
  }

  if (ruleSet.capitalGainsTreatment === 'surcharge') {
    requirements.push('High-income capital gains can trigger a separate state return or excise filing.');
  }

  return requirements;
}

function formRules(stateCode: StateCode, ruleSet: StateTaxRuleSet2026): string[] {
  const forms = STATE_FORM_MAP[stateCode] ?? [`${stateCode} individual income tax return review`];

  if (ruleSet.localIncomeTaxes.length > 0) {
    return [...forms, `${stateCode} local income tax form review`];
  }

  return forms;
}

function buildEntry(stateCode: StateCode): StateRuleRegistryEntry {
  const ruleSet = getStateTaxRuleSet2026(stateCode);

  if (!ruleSet) {
    throw new Error(`Missing state rule set for ${stateCode}`);
  }

  return {
    stateCode,
    stateName: ruleSet.stateName,
    taxYear: STATE_INTELLIGENCE_TAX_YEAR,
    version: STATE_INTELLIGENCE_REGISTRY_VERSION,
    ruleSet,
    residencyRules: [
      'Resident status follows domicile and full-year presence facts.',
      'Part-year resident status requires move dates and income allocation.',
      'Nonresident status requires source-income and reciprocity review.',
      'Military and spouse residency facts are preserved for later SCRA-specific rules.',
    ],
    filingRequirementRules: filingRequirementRules(ruleSet),
    deductionRules: deductionRules(ruleSet),
    creditRules: creditRules(ruleSet),
    formRules: formRules(stateCode, ruleSet),
    sourceReferences: [...ruleSet.sources, FTA_STATE_AGENCY_DIRECTORY],
  };
}

export const STATE_INTELLIGENCE_REGISTRY: Record<StateCode, StateRuleRegistryEntry> =
  Object.fromEntries(ALL_STATE_CODES.map((stateCode) => [stateCode, buildEntry(stateCode)])) as Record<
    StateCode,
    StateRuleRegistryEntry
  >;

export function getStateIntelligenceRule(stateCode: string): StateRuleRegistryEntry | undefined {
  return STATE_INTELLIGENCE_REGISTRY[stateCode.toUpperCase() as StateCode];
}

export function getStateIntelligenceRules(): StateRuleRegistryEntry[] {
  return ALL_STATE_CODES.map((stateCode) => STATE_INTELLIGENCE_REGISTRY[stateCode]);
}

