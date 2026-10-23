import { getFederalTaxRules, SUPPORTED_FEDERAL_TAX_YEARS, type FilingStatus } from '@/data/tax';
import {
  calculateFederalIncomeTax,
  type ComprehensiveFederalTaxInput,
} from '@/features/tax-engine/calculators/federal';
import { createDeterministicFingerprint, deepFreeze } from './integrity';
import { centsToDollars, dollarsToCents } from './money';
import taxTable2024 from './data/form-1040-tax-table-2024.json';
import taxTable2025 from './data/form-1040-tax-table-2025.json';
import {
  createTaxRuleSetFingerprint,
  getTaxAccuracyAuthority,
  getFederalCoreRuleIds,
  getTaxAccuracyRule,
} from './rule-registry';
import type {
  TaxAuthorityCitation,
  TaxCalculationTraceV1,
  TaxScenario,
  TaxScenarioCalculation,
  TaxScenarioEngine,
  TaxRuleDefinition,
  TaxTraceRuleEvaluation,
  TaxTraceValue,
} from './types';

/**
 * Phase 0's executable federal scope is intentionally narrow: a nondependent,
 * non-blind, under-65 U.S. resident with W-2 wages and the standard deduction.
 * It calls only the formulas that the trace can enumerate completely.  Adding a
 * field to this adapter requires its rule, authority, and golden scenarios.
 */
export const FEDERAL_ORDINARY_INCOME_ACCURACY_ENGINE_ID = 'federal-ordinary-income-v1';
export const FEDERAL_ORDINARY_INCOME_ACCURACY_ENGINE_VERSION = '1.2.0';

/**
 * Reuses the central, source-backed Form 1040 line 16 rule metadata in the
 * Phase 3–5 draft packages that call this shared calculation. Each caller
 * supplies its own phase rule ID and taxable-income dependency so the trace
 * remains connected to that phase's calculation graph.
 */
export function createFederalForm1040Line16TaxRuleEvidence(
  taxYear: number,
  ruleId: string,
  dependencies: readonly string[],
): { readonly rule: TaxRuleDefinition; readonly authority: TaxAuthorityCitation } | undefined {
  if (taxYear !== 2024 && taxYear !== 2025) return undefined;

  const authorityId = `irs.form-1040-instructions.${taxYear}`;
  const registeredRule = getTaxAccuracyRule(`federal.${taxYear}.tax.form-1040-tax-computation`);
  const registeredAuthority = getTaxAccuracyAuthority(authorityId);
  if (!registeredRule || !registeredAuthority) return undefined;

  return deepFreeze({
    rule: {
      ...registeredRule,
      id: ruleId,
      status: 'under_review',
      authorityIds: [authorityId],
      dependencies: [...dependencies],
    },
    authority: {
      id: registeredAuthority.id,
      authorityType: 'irs_form_instruction',
      title: registeredAuthority.title,
      canonicalUrl: registeredAuthority.canonicalUrl,
      locator: registeredAuthority.locator,
      jurisdiction: registeredAuthority.jurisdiction,
      ...(registeredAuthority.publishedAt ? { publishedAt: registeredAuthority.publishedAt } : {}),
      retrievedAt: registeredAuthority.retrievedAt,
      ...(registeredAuthority.sourceSnapshotSha256 ? { contentSha256: registeredAuthority.sourceSnapshotSha256 } : {}),
      ...(registeredAuthority.sourceSnapshotSha256 && registeredAuthority.immutableSnapshotRef
        ? { sourceEvidenceStatus: 'verified_snapshot' as const }
        : { sourceEvidenceStatus: 'retrieved_unarchived' as const }),
      ...(registeredAuthority.immutableSnapshotRef ? { immutableSnapshotRef: registeredAuthority.immutableSnapshotRef } : {}),
    },
  });
}

const FORM_1040_TAX_TABLES = {
  2024: taxTable2024,
  2025: taxTable2025,
} as const;

const BASIC_FILING_STATUSES: readonly FilingStatus[] = [
  'single',
  'married_jointly',
  'married_separately',
  'head_of_household',
];

const COMPREHENSIVE_INPUT_KEYS: ReadonlySet<keyof ComprehensiveFederalTaxInput> = new Set([
  'taxYear',
  'filingStatus',
  'w2Income',
  'overtimeIncome',
  'bonusIncome',
  'rsuOrdinaryIncome',
  'form1099Income',
  'selfEmploymentIncome',
  'businessProfit',
  'passthroughBusinessIncome',
  'shortTermCapitalGains',
  'longTermCapitalGains',
  'qualifiedDividends',
  'ordinaryDividends',
  'interestIncome',
  'rentalIncome',
  'otherIncome',
  'itemizedDeductions',
  'traditional401kContribution',
  'traditionalIraContribution',
  'sepIraContribution',
  'solo401kEmployerContribution',
  'qualifyingChildrenUnder17',
  'otherDependents',
  'eitcQualifyingChildren',
  'investmentIncomeForEitc',
  'otherNonRefundableCredits',
  'amtPreferenceAdjustments',
  'netInvestmentIncome',
  'qualifiedBusinessIncome',
  'qbiW2Wages',
  'qbiUnadjustedBasisImmediatelyAfterAcquisition',
  'isSpecifiedServiceTradeOrBusiness',
  'allowMarriedSeparateEitc',
]);

const NON_CORE_NUMERIC_INPUT_KEYS: readonly (keyof ComprehensiveFederalTaxInput)[] = [
  'overtimeIncome',
  'bonusIncome',
  'rsuOrdinaryIncome',
  'form1099Income',
  'selfEmploymentIncome',
  'businessProfit',
  'passthroughBusinessIncome',
  'shortTermCapitalGains',
  'longTermCapitalGains',
  'qualifiedDividends',
  'ordinaryDividends',
  'interestIncome',
  'rentalIncome',
  'otherIncome',
  'itemizedDeductions',
  'traditional401kContribution',
  'traditionalIraContribution',
  'sepIraContribution',
  'solo401kEmployerContribution',
  'qualifyingChildrenUnder17',
  'otherDependents',
  'eitcQualifyingChildren',
  'investmentIncomeForEitc',
  'otherNonRefundableCredits',
  'amtPreferenceAdjustments',
  'netInvestmentIncome',
  'qualifiedBusinessIncome',
  'qbiW2Wages',
  'qbiUnadjustedBasisImmediatelyAfterAcquisition',
];

function isComprehensiveFederalTaxInput(value: unknown): value is ComprehensiveFederalTaxInput {
  return Boolean(
    value &&
      typeof value === 'object' &&
      typeof (value as Record<string, unknown>).filingStatus === 'string',
  );
}

function isSupportedFederalTaxYear(taxYear: number): boolean {
  return SUPPORTED_FEDERAL_TAX_YEARS.some((supportedTaxYear) => supportedTaxYear === taxYear);
}

function isBasicFilingStatus(value: string): value is FilingStatus {
  return BASIC_FILING_STATUSES.includes(value as FilingStatus);
}

function hasMoreThanTwoDecimalPlaces(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) > 0.0000001;
}

function unsupportedCalculation(reasons: readonly string[]): TaxScenarioCalculation {
  return {
    status: 'unsupported',
    outputs: {},
    intermediates: {},
    warnings: [],
    unsupportedReasons: reasons,
  };
}

/**
 * Computes Form 1040 line 16 for years with final instructions loaded here.
 * Below $100,000 it looks up the exact IRS Tax Table row. At $100,000 and
 * above it uses the Form 1040 Tax Computation Worksheet rate formula.
 */
export function calculateFederalForm1040Line16Tax(
  taxableIncome: number,
  filingStatus: FilingStatus,
  taxYear: number,
): number | undefined {
  const taxableIncomeCents = dollarsToCents(taxableIncome, 'Taxable income');
  const taxCents = calculateFederalForm1040Line16TaxCents(taxableIncomeCents, filingStatus, taxYear);
  return taxCents === undefined ? undefined : taxCents / 100;
}

/** Integer-cent entry point used by engines whose canonical inputs are cents. */
export function calculateFederalForm1040Line16TaxCents(
  taxableIncomeCents: number,
  filingStatus: FilingStatus,
  taxYear: number,
): number | undefined {
  if (!Number.isSafeInteger(taxableIncomeCents)) {
    throw new Error('Taxable income must be a safe integer-cent amount.');
  }
  if (taxableIncomeCents <= 0) return 0;

  if (taxYear !== 2024 && taxYear !== 2025) {
    return undefined;
  }

  if (taxableIncomeCents < 10_000_000) {
    const table = FORM_1040_TAX_TABLES[taxYear];
    const columnIndex = table.columns.indexOf(filingStatus);
    if (columnIndex < 0) return undefined;

    let low = 0;
    let high = table.rows.length - 1;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const [atLeastDollars, lessThanDollars, ...taxByFilingStatus] = table.rows[middle]!;
      if (taxableIncomeCents < atLeastDollars * 100) {
        high = middle - 1;
      } else if (taxableIncomeCents >= lessThanDollars * 100) {
        low = middle + 1;
      } else {
        const taxDollars = taxByFilingStatus[columnIndex];
        return taxDollars === undefined ? undefined : taxDollars * 100;
      }
    }
    return undefined;
  }

  const worksheetTax = calculateFederalIncomeTax(centsToDollars(taxableIncomeCents), filingStatus, taxYear).grossTax;
  return Math.round(worksheetTax * 100);
}

function getCoverageBlockers(scenario: TaxScenario): readonly string[] {
  const blockers: string[] = [];

  if (scenario.jurisdiction.country !== 'US' || scenario.jurisdiction.stateCode) {
    blockers.push('The federal ordinary-income accuracy adapter only supports federal U.S. scenarios.');
  }

  if (!scenario.taxpayer.isUSResident) {
    blockers.push('Non-U.S.-resident federal returns require a dedicated supported adapter.');
  }

  if (scenario.taxpayer.age < 0 || !Number.isInteger(scenario.taxpayer.age)) {
    blockers.push('Taxpayer age must be a non-negative integer.');
  }

  if (scenario.taxpayer.age >= 65 || scenario.taxpayer.isBlind || scenario.taxpayer.canBeClaimedAsDependent) {
    blockers.push(
      'Age 65+, blindness, and dependent standard-deduction rules are not yet covered by this adapter.',
    );
  }

  if (!isComprehensiveFederalTaxInput(scenario.input)) {
    blockers.push('Scenario input is not a federal income-tax input object.');
    return blockers;
  }

  const input = scenario.input;
  if (input.taxYear !== undefined && input.taxYear !== scenario.taxYear) {
    blockers.push('Scenario input tax year does not match the scenario tax year.');
  }

  if (!isSupportedFederalTaxYear(scenario.taxYear)) {
    blockers.push(`Tax year ${scenario.taxYear} is not loaded by the federal ordinary-income rule set.`);
  }

  if (!isBasicFilingStatus(input.filingStatus)) {
    blockers.push(`Filing status ${input.filingStatus} requires a dedicated supported adapter.`);
  } else if (input.filingStatus !== scenario.taxpayer.filingStatus) {
    blockers.push('Scenario taxpayer filing status does not match the calculation input.');
  }

  for (const key of Object.keys(input)) {
    if (!COMPREHENSIVE_INPUT_KEYS.has(key as keyof ComprehensiveFederalTaxInput)) {
      blockers.push(`The federal ordinary-income adapter does not recognize input field ${key}.`);
    }
  }

  const wageAmount = input.w2Income ?? 0;
  if (
    typeof wageAmount !== 'number' ||
    !Number.isFinite(wageAmount) ||
    wageAmount < 0 ||
    hasMoreThanTwoDecimalPlaces(wageAmount)
  ) {
    blockers.push('Input w2Income must be a finite, non-negative USD amount with no fractions of a cent.');
  }

  for (const key of NON_CORE_NUMERIC_INPUT_KEYS) {
    const value = input[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value !== 0)) {
      blockers.push(`Input ${key} is outside the verified Phase 0 W-2 standard-deduction scope.`);
    }
  }

  if (input.isSpecifiedServiceTradeOrBusiness || input.allowMarriedSeparateEitc) {
    blockers.push('Business and EITC election inputs are outside the verified Phase 0 W-2 scope.');
  }

  return blockers;
}

function createRuleEvaluations(taxYear: number, taxableIncomeCents: number): readonly TaxTraceRuleEvaluation[] | undefined {
  const rules = getFederalCoreRuleIds(taxYear)
    .map((id) => getTaxAccuracyRule(id));

  if (rules.some((rule) => !rule)) {
    return undefined;
  }

  return rules.map((rule) => {
    const resolvedRule = rule!;
    const outcome =
      resolvedRule.id.endsWith('tax.form-1040-tax-computation') && taxableIncomeCents === 0
        ? 'not_applicable'
        : 'applied';

    return {
      ruleId: resolvedRule.id,
      ruleVersion: resolvedRule.version,
      formulaId: resolvedRule.implementation.formulaId,
      outcome,
      authorityIds: resolvedRule.authorityIds,
    };
  });
}

function createTrace(
  scenario: TaxScenario,
  input: ComprehensiveFederalTaxInput,
  values: {
    grossIncome: number;
    adjustedGrossIncome: number;
    standardDeduction: number;
    taxableIncome: number;
    federalIncomeTax: number;
  },
): TaxCalculationTraceV1 | undefined {
  const taxableIncomeCents = dollarsToCents(values.taxableIncome, 'Taxable income');
  const evaluatedRules = createRuleEvaluations(scenario.taxYear, taxableIncomeCents);

  if (!evaluatedRules) {
    return undefined;
  }

  const rules = evaluatedRules.map((evaluation) => getTaxAccuracyRule(evaluation.ruleId)!);
  const intermediateValues: readonly TaxTraceValue[] = [
    {
      key: 'grossIncome',
      label: 'Gross income',
      amountCents: dollarsToCents(values.grossIncome, 'Gross income'),
    },
    {
      key: 'adjustedGrossIncome',
      label: 'Adjusted gross income',
      amountCents: dollarsToCents(values.adjustedGrossIncome, 'Adjusted gross income'),
    },
    {
      key: 'deduction',
      label: 'Standard deduction',
      amountCents: dollarsToCents(values.standardDeduction, 'Standard deduction'),
    },
    {
      key: 'taxableIncome',
      label: 'Taxable income',
      amountCents: taxableIncomeCents,
    },
    {
      key: 'regularIncomeTaxBeforeCredits',
      label: 'Regular income tax before credits',
      amountCents: dollarsToCents(values.federalIncomeTax, 'Regular income tax before credits'),
    },
    {
      key: 'federalIncomeTax',
      label: 'Federal income tax after credits',
      amountCents: dollarsToCents(values.federalIncomeTax, 'Federal income tax'),
    },
  ];
  const authorityIds = [...new Set(evaluatedRules.flatMap((rule) => rule.authorityIds))];

  return {
    schemaVersion: '1.0',
    engineId: FEDERAL_ORDINARY_INCOME_ACCURACY_ENGINE_ID,
    engineVersion: FEDERAL_ORDINARY_INCOME_ACCURACY_ENGINE_VERSION,
    taxYear: scenario.taxYear,
    jurisdiction: scenario.jurisdiction,
    inputFingerprint: createDeterministicFingerprint({
      taxYear: scenario.taxYear,
      jurisdiction: scenario.jurisdiction,
      taxpayer: scenario.taxpayer,
      input,
    }),
    ruleSetFingerprint: createTaxRuleSetFingerprint(rules),
    precisionPolicy: 'taxable income is formed in integer cents; the final Form 1040 line 16 amount is rounded to whole dollars using the year-specific IRS table or worksheet',
    evaluatedRules,
    intermediateValues,
    authorityIds,
    warnings: [],
  };
}

export const federalOrdinaryIncomeAccuracyEngine: TaxScenarioEngine = {
  id: FEDERAL_ORDINARY_INCOME_ACCURACY_ENGINE_ID,
  calculate(scenario): TaxScenarioCalculation {
    const blockers = getCoverageBlockers(scenario);
    if (blockers.length > 0) {
      return unsupportedCalculation(blockers);
    }

    const input = scenario.input as ComprehensiveFederalTaxInput;
    const filingStatus = input.filingStatus as FilingStatus;
    const grossIncome = centsToDollars(dollarsToCents(input.w2Income ?? 0, 'W-2 income'));
    const standardDeduction = getFederalTaxRules(scenario.taxYear).standardDeductions[filingStatus];
    const adjustedGrossIncome = grossIncome;
    const taxableIncome = Math.max(0, adjustedGrossIncome - standardDeduction);
    const federalIncomeTax = calculateFederalForm1040Line16Tax(
      taxableIncome,
      filingStatus,
      scenario.taxYear,
    );

    if (federalIncomeTax === undefined) {
      return unsupportedCalculation([
        'The IRS has published only draft 2026 Form 1040 tax-table materials; final 2026 instructions are required before calculating line 16 for positive taxable income.',
      ]);
    }
    const trace = createTrace(scenario, input, {
      grossIncome,
      adjustedGrossIncome,
      standardDeduction,
      taxableIncome,
      federalIncomeTax,
    });

    if (!trace) {
      return unsupportedCalculation([
        `No complete rule registry is available for tax year ${scenario.taxYear}.`,
      ]);
    }

    return deepFreeze({
      status: 'supported',
      outputs: {
        adjustedGrossIncome: dollarsToCents(adjustedGrossIncome, 'Adjusted gross income'),
        deduction: dollarsToCents(standardDeduction, 'Standard deduction'),
        taxableIncome: dollarsToCents(taxableIncome, 'Taxable income'),
        federalIncomeTax: dollarsToCents(federalIncomeTax, 'Federal income tax'),
      },
      intermediates: Object.fromEntries(
        trace.intermediateValues
          .filter((value): value is TaxTraceValue & { amountCents: number } => value.amountCents !== undefined)
          .map((value) => [value.key, value.amountCents]),
      ),
      trace,
      warnings: [],
      unsupportedReasons: [],
    });
  },
};
