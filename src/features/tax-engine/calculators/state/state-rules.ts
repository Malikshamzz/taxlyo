import { STATE_TAX_RULES_2026, type StateCode } from "@/data/tax/2026/states/income-tax";
import { FilingStatus } from "../../constants/federal-brackets";

export interface StateRuleSet {
  stateCode: string;
  hasStateTax: boolean;
  standardDeduction: Record<FilingStatus, number>;
  annualFranchiseFee: number;
  grossReceiptsTaxRate: number;
  specialRulesDescription: string[];
}

const emptyDeduction: Record<FilingStatus, number> = {
  single: 0,
  married_jointly: 0,
  married_separately: 0,
  head_of_household: 0,
};

export const STATE_SPECIFIC_RULES: Record<string, StateRuleSet> = Object.fromEntries(
  Object.entries(STATE_TAX_RULES_2026).map(([stateCode, rules]) => [
    stateCode,
    {
      stateCode,
      hasStateTax: rules.hasStateTax,
      standardDeduction: {
        ...emptyDeduction,
        ...rules.standardDeduction,
      },
      annualFranchiseFee: rules.annualFranchiseFee,
      grossReceiptsTaxRate: rules.grossReceiptsTaxRate,
      specialRulesDescription: [
        ...rules.methodologyNotes,
        `Capital gains treatment: ${rules.capitalGainsTreatment}.`,
        `Retirement income treatment: ${rules.retirementIncomeTreatment}`,
      ],
    },
  ]),
) as Record<StateCode, StateRuleSet>;
