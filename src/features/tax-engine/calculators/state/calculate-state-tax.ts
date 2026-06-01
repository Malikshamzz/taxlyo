import { getStateTaxRuleSet2026, STATE_TAX_STRUCTURES } from "@/data/tax/2026/states/income-tax";
import { normalizeFilingStatus, type FilingStatusInput } from "../../constants/filing-status";
import { StateTaxResult } from "../../types/tax-result";

export interface StateTaxCalculationOptions {
  taxYear?: number;
  inputIsPreDeductionIncome?: boolean;
  locality?: string;
  residencyType?: "resident" | "part_year_resident" | "nonresident";
  allocationPercent?: number;
  longTermCapitalGains?: number;
  localRateOverride?: number;
  credits?: number;
  payrollWages?: number;
}

function roundCurrency(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

/**
 * Calculates state progressive income tax liability for every US state and DC.
 */
export function calculateStateIncomeTax(
  taxableIncome: number,
  stateCode: string,
  filingStatus: FilingStatusInput,
  options: StateTaxCalculationOptions = {},
): StateTaxResult {
  const status = normalizeFilingStatus(filingStatus);

  const normalizedState = stateCode.toUpperCase();
  const stateStructure = STATE_TAX_STRUCTURES[normalizedState];
  const ruleSet = getStateTaxRuleSet2026(normalizedState);
  const allocationPercent = Math.min(1, Math.max(0, options.allocationPercent ?? 1));
  const allocatedIncome = Math.max(0, taxableIncome * allocationPercent);
  const standardDeduction = options.inputIsPreDeductionIncome
    ? (ruleSet?.standardDeduction[status] ?? 0)
    : 0;
  const personalExemption = options.inputIsPreDeductionIncome
    ? (ruleSet?.personalExemption[status] ?? 0)
    : 0;
  const stateTaxableIncome = Math.max(0, allocatedIncome - standardDeduction - personalExemption);
  const warnings: string[] = [];

  if (!stateStructure || !ruleSet || taxableIncome < 0) {
    return emptyStateResult(normalizedState, Math.max(0, taxableIncome), allocationPercent, [
      `Missing state tax data for ${normalizedState}.`,
    ]);
  }

  let capitalGainsTax = 0;
  if (normalizedState === "WA" && (options.longTermCapitalGains ?? 0) > 0) {
    const gains = Math.max(0, (options.longTermCapitalGains ?? 0) * allocationPercent);
    const taxableCapitalGains = Math.max(0, gains - 270000);
    const firstTier = Math.min(taxableCapitalGains, 730000);
    const secondTier = Math.max(0, taxableCapitalGains - 730000);
    capitalGainsTax = roundCurrency(firstTier * 0.07 + secondTier * 0.09);
  }

  if (normalizedState === "MO" && (options.longTermCapitalGains ?? 0) > 0) {
    warnings.push(
      "Missouri capital gains deductions should be removed from state taxable income before calling calculateStateIncomeTax.",
    );
  }

  let localIncomeTax = 0;
  let payrollTax = 0;

  if (!stateStructure.hasStateTax || !stateStructure.brackets || taxableIncome <= 0) {
    localIncomeTax = calculateLocalIncomeTax(normalizedState, stateTaxableIncome, 0, options);
    payrollTax = calculateStatePayrollTax(ruleSet, options);
    const grossTax = roundCurrency(capitalGainsTax + localIncomeTax + payrollTax);

    return {
      stateCode: normalizedState,
      taxableIncome: stateTaxableIncome,
      grossTax,
      effectiveRate: allocatedIncome > 0 ? Number((grossTax / allocatedIncome).toFixed(4)) : 0,
      marginalRate: 0,
      bracketsApplied: [],
      stateIncomeTax: 0,
      localIncomeTax,
      payrollTax,
      capitalGainsTax,
      creditsApplied: 0,
      allocationPercent,
      warnings,
    };
  }

  const brackets = stateStructure.brackets[status];
  let remainingIncome = stateTaxableIncome;
  let stateIncomeTax = 0;
  let marginalRate = 0;
  const bracketsApplied: StateTaxResult["bracketsApplied"] = [];
  let previousLimit = 0;

  for (const bracket of brackets) {
    const limit = bracket.limit;
    const rate = bracket.rate;

    if (remainingIncome <= 0) {
      break;
    }

    const bracketWidth = limit === null ? remainingIncome : limit - previousLimit;
    const taxableInThisBracket = Math.min(remainingIncome, bracketWidth);

    if (taxableInThisBracket > 0) {
      const taxCharged = roundCurrency(taxableInThisBracket * rate);
      stateIncomeTax += taxCharged;
      marginalRate = rate;
      bracketsApplied.push({
        rate,
        taxableAmountInBracket: roundCurrency(taxableInThisBracket),
        taxCharged,
      });
      remainingIncome -= taxableInThisBracket;
    }

    if (limit === null) {
      break;
    }
    previousLimit = limit;
  }

  stateIncomeTax = roundCurrency(stateIncomeTax);

  if (normalizedState === "CA" && stateTaxableIncome > 1000000) {
    const mentalHealthServicesTax = roundCurrency((stateTaxableIncome - 1000000) * 0.01);
    stateIncomeTax = roundCurrency(stateIncomeTax + mentalHealthServicesTax);
    warnings.push("California mental health services tax adds 1% on taxable income above $1,000,000.");
  }

  localIncomeTax = calculateLocalIncomeTax(normalizedState, stateTaxableIncome, stateIncomeTax, options);
  payrollTax = calculateStatePayrollTax(ruleSet, options);
  const creditsApplied = Math.min(
    stateIncomeTax + localIncomeTax + payrollTax + capitalGainsTax,
    Math.max(0, options.credits ?? 0),
  );
  const grossTax = roundCurrency(stateIncomeTax + localIncomeTax + payrollTax + capitalGainsTax - creditsApplied);
  const effectiveRate = allocatedIncome > 0 ? Number((grossTax / allocatedIncome).toFixed(4)) : 0;

  return {
    stateCode: normalizedState,
    taxableIncome: stateTaxableIncome,
    grossTax,
    effectiveRate,
    marginalRate,
    bracketsApplied,
    stateIncomeTax,
    localIncomeTax,
    payrollTax,
    capitalGainsTax,
    creditsApplied,
    allocationPercent,
    warnings,
  };
}

function emptyStateResult(
  stateCode: string,
  taxableIncome: number,
  allocationPercent: number,
  warnings: string[],
): StateTaxResult {
  return {
    stateCode,
    taxableIncome,
    grossTax: 0,
    effectiveRate: 0,
    marginalRate: 0,
    bracketsApplied: [],
    stateIncomeTax: 0,
    localIncomeTax: 0,
    payrollTax: 0,
    capitalGainsTax: 0,
    creditsApplied: 0,
    allocationPercent,
    warnings,
  };
}

function calculateLocalIncomeTax(
  stateCode: string,
  taxableIncome: number,
  stateIncomeTax: number,
  options: StateTaxCalculationOptions,
): number {
  const ruleSet = getStateTaxRuleSet2026(stateCode);
  if (!ruleSet) return 0;

  if (options.localRateOverride !== undefined) {
    return roundCurrency(taxableIncome * Math.max(0, options.localRateOverride));
  }

  const locality = options.locality?.toLowerCase();
  if (!locality) return 0;

  const localRule = ruleSet.localIncomeTaxes.find((rule) =>
    locality.includes(rule.locality.toLowerCase()),
  );

  if (!localRule) return 0;

  if (stateCode === "NY" && localRule.locality === "Yonkers") {
    return roundCurrency(stateIncomeTax * localRule.rate);
  }

  return roundCurrency(taxableIncome * localRule.rate);
}

function calculateStatePayrollTax(
  ruleSet: NonNullable<ReturnType<typeof getStateTaxRuleSet2026>>,
  options: StateTaxCalculationOptions,
): number {
  const wages = Math.max(0, options.payrollWages ?? 0);
  if (wages <= 0) return 0;

  return roundCurrency(
    ruleSet.payrollTaxes.reduce((total, rule) => {
      const wageBase = rule.wageBase ?? wages;
      return total + Math.min(wages, wageBase) * rule.rate;
    }, 0),
  );
}
