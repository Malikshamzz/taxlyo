import { createDeterministicFingerprint, deepFreeze } from './integrity';
import { centsToDollars, dollarsToCents } from './money';
import { calculateFederalForm1040Line16Tax } from './federal-ordinary-income-engine';
import {
  calculateFederalEnhancedSeniorDeduction,
  propagateFederalFamilyStatus,
  resolveFederalFamilyStatus,
  type FederalFamilyFacts,
} from './family-status';
import {
  createTaxRuleSetFingerprint,
  getFederalCoreRuleIds,
  getFederalFamilyRuleIds,
  getTaxAccuracyRule,
} from './rule-registry';
import type { TaxCalculationTraceV1, TaxTraceRuleEvaluation, TaxTraceValue } from './types';

/**
 * A deliberately narrow Phase 1 cross-engine scope.  The family resolver owns
 * the legal taxpayer facts; this adapter consumes that resolved status to
 * calculate a W-2-only, standard-deduction, no-credit regular federal income
 * tax result.  It does not claim to calculate payroll tax, credits, AMT, or a
 * full return.
 */
export interface FederalFamilyWageTaxInput {
  facts: FederalFamilyFacts;
  /** W-2 wages in cents. In this scope, MAGI is exactly these wages. */
  w2IncomeCents: number;
}

export interface FederalFamilyWageTaxCalculation {
  status: 'supported' | 'needs_review' | 'unsupported';
  outputs: Readonly<Partial<Record<
    'adjustedGrossIncomeCents'
    | 'standardDeductionCents'
    | 'enhancedSeniorDeductionCents'
    | 'taxableIncomeCents'
    | 'federalIncomeTaxCents',
    number
  >>>;
  blockers: readonly string[];
  trace?: TaxCalculationTraceV1;
}

const EMPTY_OUTPUTS: FederalFamilyWageTaxCalculation['outputs'] = deepFreeze({});

function validCents(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function resolveCrossEngineRules(taxYear: number): readonly TaxTraceRuleEvaluation[] | undefined {
  const ruleIds = [...getFederalFamilyRuleIds(taxYear), ...getFederalCoreRuleIds(taxYear)];
  const rules = ruleIds.map((id) => getTaxAccuracyRule(id));
  if (rules.some((rule) => !rule)) return undefined;
  return rules.map((rule) => ({
    ruleId: rule!.id,
    ruleVersion: rule!.version,
    formulaId: rule!.implementation.formulaId,
    outcome: 'applied',
    authorityIds: rule!.authorityIds,
  }));
}

function crossEngineTrace(
  input: FederalFamilyWageTaxInput,
  values: readonly TaxTraceValue[],
): TaxCalculationTraceV1 | undefined {
  const evaluatedRules = resolveCrossEngineRules(input.facts.taxYear);
  if (!evaluatedRules) return undefined;
  const rules = evaluatedRules.map((evaluation) => getTaxAccuracyRule(evaluation.ruleId)!);
  return {
    schemaVersion: '1.0',
    engineId: 'federal-family-wage-tax-v1',
    engineVersion: '1.1.0',
    taxYear: input.facts.taxYear,
    jurisdiction: { country: 'US' },
    inputFingerprint: createDeterministicFingerprint(input),
    ruleSetFingerprint: createTaxRuleSetFingerprint(rules),
    precisionPolicy: 'integer cents through taxable income; Form 1040 line 16 uses the year-specific IRS Tax Table or Tax Computation Worksheet and whole-dollar output',
    evaluatedRules,
    intermediateValues: values,
    authorityIds: [...new Set(evaluatedRules.flatMap((rule) => rule.authorityIds))],
    warnings: [],
  };
}

function unableToCalculate(
  status: 'needs_review' | 'unsupported',
  blockers: readonly string[],
): FederalFamilyWageTaxCalculation {
  return { status, outputs: EMPTY_OUTPUTS, blockers };
}

/**
 * Cross-engine proof that established family facts control the deduction,
 * taxable income, and Form 1040 line 16 tax computation. The raw profile's selected
 * filing status is never used as a substitute for the legal resolver.
 */
export function calculateFederalFamilyWageTax(
  input: FederalFamilyWageTaxInput,
): FederalFamilyWageTaxCalculation {
  if (!validCents(input.w2IncomeCents)) {
    return unableToCalculate('needs_review', ['W-2 income must be a non-negative safe integer number of cents.']);
  }

  const resolution = resolveFederalFamilyStatus(input.facts);
  if (resolution.status === 'unsupported') {
    return unableToCalculate('unsupported', resolution.blockers);
  }
  if (resolution.status === 'needs_review') {
    return unableToCalculate('needs_review', resolution.blockers);
  }

  const propagation = propagateFederalFamilyStatus(input.facts, resolution);
  if (propagation.status === 'unsupported' || propagation.standardDeductionCents === undefined || !propagation.engineFilingStatus) {
    return unableToCalculate('unsupported', propagation.blockers);
  }

  const enhancedSenior = calculateFederalEnhancedSeniorDeduction(
    input.facts,
    { modifiedAdjustedGrossIncomeCents: input.w2IncomeCents },
    resolution,
  );
  if (enhancedSenior.status === 'unsupported') {
    return unableToCalculate('unsupported', enhancedSenior.reasons);
  }
  if (enhancedSenior.status === 'needs_review' || enhancedSenior.deductionCents === undefined) {
    return unableToCalculate('needs_review', enhancedSenior.reasons);
  }

  const adjustedGrossIncomeCents = input.w2IncomeCents;
  const standardDeductionCents = propagation.standardDeductionCents;
  const enhancedSeniorDeductionCents = enhancedSenior.deductionCents;
  const taxableIncomeCents = Math.max(
    0,
    adjustedGrossIncomeCents - standardDeductionCents - enhancedSeniorDeductionCents,
  );
  const federalIncomeTax = calculateFederalForm1040Line16Tax(
    centsToDollars(taxableIncomeCents),
    propagation.engineFilingStatus,
    input.facts.taxYear,
  );
  if (federalIncomeTax === undefined) {
    return unableToCalculate('needs_review', [
      'The IRS has published only draft 2026 Form 1040 tax-table materials; final 2026 instructions are required before calculating line 16 for positive taxable income.',
    ]);
  }
  const federalIncomeTaxCents = dollarsToCents(federalIncomeTax, 'Federal income tax');
  const outputs = deepFreeze({
    adjustedGrossIncomeCents,
    standardDeductionCents,
    enhancedSeniorDeductionCents,
    taxableIncomeCents,
    federalIncomeTaxCents,
  });
  const trace = crossEngineTrace(input, [
    { key: 'resolvedFilingStatus', label: 'Resolved filing status', displayValue: resolution.filingStatus },
    { key: 'adjustedGrossIncome', label: 'Adjusted gross income', amountCents: adjustedGrossIncomeCents },
    { key: 'standardDeduction', label: 'Standard deduction', amountCents: standardDeductionCents },
    { key: 'enhancedSeniorDeduction', label: 'Enhanced senior deduction', amountCents: enhancedSeniorDeductionCents },
    { key: 'taxableIncome', label: 'Taxable income', amountCents: taxableIncomeCents },
    { key: 'federalIncomeTax', label: 'Regular federal income tax before credits', amountCents: federalIncomeTaxCents },
  ]);
  if (!trace) {
    return unableToCalculate('unsupported', [`Tax year ${input.facts.taxYear} has no complete cross-engine rule registry.`]);
  }

  return deepFreeze({ status: 'supported', outputs, blockers: [], trace });
}
