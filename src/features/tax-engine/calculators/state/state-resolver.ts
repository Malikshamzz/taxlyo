import {
  ALL_STATE_CODES,
  getStateTaxRuleSet2026,
  type StateCode,
  type StateTaxRuleSet2026,
} from "@/data/tax/2026/states/income-tax";
import { FilingStatus } from "../../constants/federal-brackets";
import { StateTaxResult } from "../../types/tax-result";
import { calculateStateIncomeTax, type StateTaxCalculationOptions } from "./calculate-state-tax";

export interface StateIncomeAllocation {
  stateCode: StateCode;
  income: number;
  allocationPercent?: number;
  locality?: string;
  residencyType?: "resident" | "part_year_resident" | "nonresident";
  longTermCapitalGains?: number;
  credits?: number;
}

export interface MultiStateTaxResult {
  totalStateTax: number;
  totalLocalTax: number;
  totalPayrollTax: number;
  totalCapitalGainsTax: number;
  states: StateTaxResult[];
  warnings: string[];
}

export interface ReciprocityResolution {
  residentState: StateCode;
  workState: StateCode;
  hasReciprocity: boolean;
  taxableState: StateCode;
  explanation: string;
}

const RECIPROCITY_MAP: Partial<Record<StateCode, StateCode[]>> = {
  DC: ["MD", "VA"],
  IL: ["IA", "KY", "MI", "WI"],
  IN: ["KY", "MI", "OH", "PA", "WI"],
  IA: ["IL"],
  KY: ["IL", "IN", "MI", "OH", "VA", "WV", "WI"],
  MD: ["DC", "PA", "VA", "WV"],
  MI: ["IL", "IN", "KY", "MN", "OH", "WI"],
  MN: ["MI", "ND"],
  MT: ["ND"],
  NJ: ["PA"],
  ND: ["MN", "MT"],
  OH: ["IN", "KY", "MI", "PA", "WV"],
  PA: ["IN", "MD", "NJ", "OH", "VA", "WV"],
  VA: ["DC", "KY", "MD", "PA", "WV"],
  WV: ["KY", "MD", "OH", "PA", "VA"],
  WI: ["IL", "IN", "KY", "MI"],
};

function roundCurrency(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

export function resolveStateRuleSet(stateCode: string): StateTaxRuleSet2026 {
  const normalizedState = stateCode.toUpperCase() as StateCode;
  const ruleSet = getStateTaxRuleSet2026(normalizedState);

  if (!ruleSet) {
    throw new Error(`Unsupported state code: ${stateCode}`);
  }

  return ruleSet;
}

export function getSupportedStateCodes(): StateCode[] {
  return [...ALL_STATE_CODES];
}

export function resolveReciprocity(
  residentState: StateCode,
  workState: StateCode,
): ReciprocityResolution {
  const resident = residentState.toUpperCase() as StateCode;
  const work = workState.toUpperCase() as StateCode;
  const hasReciprocity = Boolean(RECIPROCITY_MAP[resident]?.includes(work));

  return {
    residentState: resident,
    workState: work,
    hasReciprocity,
    taxableState: hasReciprocity ? resident : work,
    explanation: hasReciprocity
      ? `${resident} and ${work} have an individual income tax reciprocity agreement; wage income is modeled as taxable to the resident state.`
      : `${resident} and ${work} do not have a modeled reciprocity agreement; wage income is modeled as taxable to the work state with resident-state credit handled as an explicit credit input.`,
  };
}

export function calculateMultiStateIncomeTax(
  allocations: StateIncomeAllocation[],
  filingStatus: FilingStatus,
  options: Omit<StateTaxCalculationOptions, "allocationPercent" | "locality" | "longTermCapitalGains" | "credits"> = {},
): MultiStateTaxResult {
  const warnings: string[] = [];
  const states = allocations.map((allocation) => {
    const result = calculateStateIncomeTax(allocation.income, allocation.stateCode, filingStatus, {
      ...options,
      locality: allocation.locality,
      residencyType: allocation.residencyType,
      allocationPercent: allocation.allocationPercent,
      longTermCapitalGains: allocation.longTermCapitalGains,
      credits: allocation.credits,
    });

    warnings.push(...(result.warnings ?? []));
    return result;
  });

  return {
    totalStateTax: roundCurrency(states.reduce((sum, state) => sum + state.grossTax, 0)),
    totalLocalTax: roundCurrency(states.reduce((sum, state) => sum + (state.localIncomeTax ?? 0), 0)),
    totalPayrollTax: roundCurrency(states.reduce((sum, state) => sum + (state.payrollTax ?? 0), 0)),
    totalCapitalGainsTax: roundCurrency(states.reduce((sum, state) => sum + (state.capitalGainsTax ?? 0), 0)),
    states,
    warnings,
  };
}
