import { SUPPORTED_FEDERAL_TAX_YEARS } from '@/data/tax';
import { createDeterministicFingerprint, deepFreeze } from './integrity';
import type {
  TaxAccuracyAuthority,
  TaxRuleDefinition,
  TaxRuleRegistryQuery,
} from './types';

const FEDERAL_JURISDICTION = { country: 'US' } as const;

const INFLATION_AUTHORITIES: Record<number, Omit<TaxAccuracyAuthority, 'id'>> = {
  2024: {
    kind: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2023-34, 2024 inflation adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/irb/2023-48_IRB',
    locator: 'Section 3, tax rate tables and standard deduction amounts',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Rev. Proc. 2023-34',
    publishedAt: '2023-11-09',
    retrievedAt: '2026-08-08',
  },
  2025: {
    kind: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2024-40, 2025 inflation adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/irb/2024-45_IRB',
    locator: 'Section 3, tax rate tables and standard deduction amounts',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Rev. Proc. 2024-40',
    publishedAt: '2024-10-22',
    retrievedAt: '2026-08-08',
  },
  2026: {
    kind: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2025-32, 2026 inflation adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/irb/2025-45_IRB',
    locator: 'Section 3, tax rate tables and standard deduction amounts',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Rev. Proc. 2025-32',
    publishedAt: '2025-10-09',
    retrievedAt: '2026-08-08',
  },
};

const STATUTORY_AUTHORITIES: readonly TaxAccuracyAuthority[] = [
  {
    id: 'usc.26.61.gross-income',
    kind: 'statute',
    title: '26 U.S.C. § 61, Gross income defined',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section61&num=0&edition=prelim',
    locator: '26 U.S.C. § 61(a)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.62.adjusted-gross-income',
    kind: 'statute',
    title: '26 U.S.C. § 62, Adjusted gross income defined',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section62&num=0&edition=prelim',
    locator: '26 U.S.C. § 62(a)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.63.taxable-income',
    kind: 'statute',
    title: '26 U.S.C. § 63, Taxable income defined',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section63&num=0&edition=prelim',
    locator: '26 U.S.C. § 63(a) and § 63(c)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.7703.marital-status',
    kind: 'statute',
    title: '26 U.S.C. § 7703, Determination of marital status',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section7703&num=0&edition=prelim',
    locator: '26 U.S.C. § 7703(a)–(b)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.2.filing-status-special-rules',
    kind: 'statute',
    title: '26 U.S.C. § 2, Definitions and special rules',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section2&num=0&edition=prelim',
    locator: '26 U.S.C. § 2(a)–(b)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.152.dependents',
    kind: 'statute',
    title: '26 U.S.C. § 152, Dependent defined',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section152&num=0&edition=prelim',
    locator: '26 U.S.C. § 152(a), (c), and (d)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.63.additional-standard-deduction',
    kind: 'statute',
    title: '26 U.S.C. § 63, Taxable income defined',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section63&num=0&edition=prelim',
    locator: '26 U.S.C. § 63(f)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'irs.pub.501.filing-status-dependents',
    kind: 'irs_publication',
    title: 'Publication 501, Dependents, Standard Deduction, and Filing Information',
    canonicalUrl: 'https://www.irs.gov/publications/p501',
    locator: 'Filing Status; Dependents; Higher Standard Deduction for Age 65 or Older',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Publication 501 (2025)',
    publishedAt: '2025-12-31',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'irs.pub.554.enhanced-senior-deduction',
    kind: 'irs_publication',
    title: 'Publication 554, Tax Guide for Seniors',
    canonicalUrl: 'https://www.irs.gov/publications/p554',
    locator: 'Enhanced Deduction for Seniors',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Publication 554 (2025)',
    retrievedAt: '2026-08-09',
  },
  {
    id: 'irs.schedule-1-a.2025.enhanced-senior-deduction',
    kind: 'irs_instruction',
    title: 'Schedule 1-A (Form 1040), Additional Deductions',
    canonicalUrl: 'https://www.irs.gov/pub/irs-pdf/f1040s1a.pdf',
    locator: 'Part V, lines 31 through 37',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Schedule 1-A (Form 1040) 2025',
    retrievedAt: '2026-08-09',
  },
] as const;

function createInflationAuthority(taxYear: number): TaxAccuracyAuthority {
  const authority = INFLATION_AUTHORITIES[taxYear];

  if (!authority) {
    throw new Error(`No primary inflation-adjustment authority is registered for tax year ${taxYear}.`);
  }

  return {
    id: `irs.rev-proc.${taxYear}.inflation-adjustments`,
    ...authority,
  };
}

export const TAX_ACCURACY_AUTHORITIES: readonly TaxAccuracyAuthority[] = deepFreeze([
  ...STATUTORY_AUTHORITIES,
  ...SUPPORTED_FEDERAL_TAX_YEARS.map((taxYear) => createInflationAuthority(taxYear)),
]);

function ruleId(taxYear: number, suffix: string): string {
  return `federal.${taxYear}.${suffix}`;
}

function federalRule(
  taxYear: number,
  suffix: string,
  authorityIds: readonly string[],
  dependencies: readonly string[],
  formulaId: string,
  implementationModule = '@/features/tax-engine/calculators/federal/calculate-comprehensive-federal-tax',
): TaxRuleDefinition {
  return {
    id: ruleId(taxYear, suffix),
    taxYear,
    jurisdiction: FEDERAL_JURISDICTION,
    effectiveStart: `${taxYear}-01-01`,
    expirationDate: `${taxYear}-12-31`,
    version: `${taxYear}.1.0`,
    status: 'active',
    authorityIds,
    dependencies,
    implementation: {
      module: implementationModule,
      formulaId,
      precisionPolicy: 'integer-cents at validation boundary; whole-dollar form rounding only when requested',
    },
  };
}

export function getFederalCoreRuleIds(taxYear: number): readonly string[] {
  return [
    ruleId(taxYear, 'income.wages'),
    ruleId(taxYear, 'income.gross'),
    ruleId(taxYear, 'income.adjusted-gross-income'),
    ruleId(taxYear, 'deductions.standard'),
    ruleId(taxYear, 'deductions.selection'),
    ruleId(taxYear, 'income.taxable'),
    ruleId(taxYear, 'tax.ordinary-income-rate-schedule'),
  ];
}

/**
 * Phase 1 facts are rules in their own right.  Keeping their IDs alongside the
 * money rules makes every downstream filing-status decision replayable by year.
 */
export function getFederalFamilyRuleIds(taxYear: number): readonly string[] {
  const ruleIds = [
    ruleId(taxYear, 'identity.age-65'),
    ruleId(taxYear, 'filing.marital-status'),
    ruleId(taxYear, 'filing.joint-return-election'),
    ruleId(taxYear, 'dependents.qualifying-child'),
    ruleId(taxYear, 'dependents.qualifying-relative'),
    ruleId(taxYear, 'filing.head-of-household'),
    ruleId(taxYear, 'filing.qualifying-surviving-spouse'),
    ruleId(taxYear, 'deductions.additional-age-blind'),
    ruleId(taxYear, 'filing.status-propagation'),
  ];
  return taxYear >= 2025
    ? [...ruleIds, ruleId(taxYear, 'deductions.enhanced-senior')]
    : ruleIds;
}

function createFederalCoreRules(taxYear: number): TaxRuleDefinition[] {
  const [
    wageIncome,
    grossIncome,
    adjustedGrossIncome,
    standardDeduction,
    deductionSelection,
    taxableIncome,
  ] = getFederalCoreRuleIds(taxYear);
  const inflationAuthority = `irs.rev-proc.${taxYear}.inflation-adjustments`;

  return [
    federalRule(taxYear, 'income.wages', ['usc.26.61.gross-income'], [], 'gross-wages-v1'),
    federalRule(
      taxYear,
      'income.gross',
      ['usc.26.61.gross-income'],
      [wageIncome],
      'gross-income-sum-v1',
    ),
    federalRule(
      taxYear,
      'income.adjusted-gross-income',
      ['usc.26.62.adjusted-gross-income'],
      [grossIncome],
      'adjusted-gross-income-v1',
    ),
    federalRule(
      taxYear,
      'deductions.standard',
      ['usc.26.63.taxable-income', inflationAuthority],
      [adjustedGrossIncome],
      'standard-deduction-v1',
    ),
    federalRule(
      taxYear,
      'deductions.selection',
      ['usc.26.63.taxable-income'],
      [standardDeduction],
      'greater-of-standard-or-itemized-v1',
    ),
    federalRule(
      taxYear,
      'income.taxable',
      ['usc.26.63.taxable-income'],
      [adjustedGrossIncome, deductionSelection],
      'taxable-income-v1',
    ),
    federalRule(
      taxYear,
      'tax.ordinary-income-rate-schedule',
      [inflationAuthority],
      [taxableIncome],
      'progressive-rate-schedule-v1',
    ),
  ];
}

function createFederalFamilyRules(taxYear: number): TaxRuleDefinition[] {
  const familyRuleIds = getFederalFamilyRuleIds(taxYear);
  const taxpayerAge = familyRuleIds[0]!;
  const maritalStatus = familyRuleIds[1]!;
  const jointReturnElection = familyRuleIds[2]!;
  const qualifyingChild = familyRuleIds[3]!;
  const qualifyingRelative = familyRuleIds[4]!;
  const headOfHousehold = familyRuleIds[5]!;
  const qualifyingSurvivingSpouse = familyRuleIds[6]!;
  const additionalAgeBlind = familyRuleIds[7]!;
  const enhancedSenior = familyRuleIds[9];
  const inflationAuthority = `irs.rev-proc.${taxYear}.inflation-adjustments`;
  const implementationModule = '@/engines/tax/accuracy/family-status';

  const rules: TaxRuleDefinition[] = [
    federalRule(
      taxYear,
      'identity.age-65',
      ['usc.26.63.additional-standard-deduction', 'irs.pub.501.filing-status-dependents'],
      [],
      'tax-age-65-day-before-birthday-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'filing.marital-status',
      ['usc.26.7703.marital-status', 'irs.pub.501.filing-status-dependents'],
      [],
      'marital-status-at-tax-year-end-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'filing.joint-return-election',
      ['usc.26.7703.marital-status', 'irs.pub.501.filing-status-dependents'],
      [maritalStatus],
      'joint-versus-separate-return-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'dependents.qualifying-child',
      ['usc.26.152.dependents', 'irs.pub.501.filing-status-dependents'],
      [taxpayerAge],
      'qualifying-child-tests-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'dependents.qualifying-relative',
      ['usc.26.152.dependents', 'irs.pub.501.filing-status-dependents', inflationAuthority],
      [qualifyingChild],
      'qualifying-relative-tests-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'filing.head-of-household',
      ['usc.26.2.filing-status-special-rules', 'usc.26.7703.marital-status', 'irs.pub.501.filing-status-dependents'],
      [maritalStatus, qualifyingChild, qualifyingRelative],
      'head-of-household-tests-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'filing.qualifying-surviving-spouse',
      ['usc.26.2.filing-status-special-rules', 'irs.pub.501.filing-status-dependents'],
      [maritalStatus, qualifyingChild],
      'qualifying-surviving-spouse-tests-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'deductions.additional-age-blind',
      ['usc.26.63.additional-standard-deduction', inflationAuthority, 'irs.pub.501.filing-status-dependents'],
      [taxpayerAge, maritalStatus],
      'additional-standard-deduction-age-blind-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'filing.status-propagation',
      ['usc.26.2.filing-status-special-rules', inflationAuthority],
      [jointReturnElection, headOfHousehold, qualifyingSurvivingSpouse, additionalAgeBlind],
      'filing-status-downstream-rule-selection-v1',
      implementationModule,
    ),
  ];

  if (enhancedSenior) {
    rules.push(federalRule(
      taxYear,
      'deductions.enhanced-senior',
      ['irs.pub.554.enhanced-senior-deduction', 'irs.schedule-1-a.2025.enhanced-senior-deduction'],
      [taxpayerAge, maritalStatus, jointReturnElection],
      'schedule-1-a-enhanced-senior-deduction-v1',
      implementationModule,
    ));
  }

  return rules;
}

export const TAX_ACCURACY_RULE_REGISTRY: readonly TaxRuleDefinition[] = deepFreeze(
  SUPPORTED_FEDERAL_TAX_YEARS.flatMap((taxYear) => [
    ...createFederalCoreRules(taxYear),
    ...createFederalFamilyRules(taxYear),
  ]),
);

function sameJurisdiction(left: TaxRuleDefinition['jurisdiction'], right: TaxRuleRegistryQuery['jurisdiction']): boolean {
  return (
    left.country === right.country &&
    left.stateCode?.toUpperCase() === right.stateCode?.toUpperCase() &&
    left.locality === right.locality
  );
}

function isWithinEffectiveDates(rule: TaxRuleDefinition, asOf: string): boolean {
  return asOf >= rule.effectiveStart && (!rule.expirationDate || asOf <= rule.expirationDate);
}

export function getTaxAccuracyAuthority(id: string): TaxAccuracyAuthority | undefined {
  return TAX_ACCURACY_AUTHORITIES.find((authority) => authority.id === id);
}

export function getTaxAccuracyRule(id: string): TaxRuleDefinition | undefined {
  return TAX_ACCURACY_RULE_REGISTRY.find((rule) => rule.id === id);
}

export function resolveTaxAccuracyRules(query: TaxRuleRegistryQuery): readonly TaxRuleDefinition[] {
  const asOf = query.asOf ?? `${query.taxYear}-12-31`;

  return TAX_ACCURACY_RULE_REGISTRY.filter(
    (rule) =>
      rule.taxYear === query.taxYear &&
      rule.status === 'active' &&
      sameJurisdiction(rule.jurisdiction, query.jurisdiction) &&
      isWithinEffectiveDates(rule, asOf),
  );
}

export function createTaxRuleSetFingerprint(rules: readonly TaxRuleDefinition[]): string {
  return createDeterministicFingerprint(
    rules.map((rule) => ({
      id: rule.id,
      version: rule.version,
      effectiveStart: rule.effectiveStart,
      expirationDate: rule.expirationDate,
      authorityIds: rule.authorityIds,
      dependencies: rule.dependencies,
    })),
  );
}

/** Validates registry referential integrity before a scenario suite uses it. */
export function validateTaxAccuracyRuleRegistry(): readonly string[] {
  const errors: string[] = [];
  const ruleIds = new Set<string>();
  const authorityIds = new Set(TAX_ACCURACY_AUTHORITIES.map((authority) => authority.id));

  for (const rule of TAX_ACCURACY_RULE_REGISTRY) {
    if (ruleIds.has(rule.id)) {
      errors.push(`Duplicate tax rule ID: ${rule.id}.`);
    }
    ruleIds.add(rule.id);

    if (rule.expirationDate && rule.expirationDate < rule.effectiveStart) {
      errors.push(`Rule ${rule.id} expires before it takes effect.`);
    }

    for (const authorityId of rule.authorityIds) {
      if (!authorityIds.has(authorityId)) {
        errors.push(`Rule ${rule.id} references missing authority ${authorityId}.`);
      }
    }
  }

  for (const rule of TAX_ACCURACY_RULE_REGISTRY) {
    for (const dependency of rule.dependencies) {
      if (!ruleIds.has(dependency)) {
        errors.push(`Rule ${rule.id} references missing dependency ${dependency}.`);
      }
    }
  }

  return errors;
}
