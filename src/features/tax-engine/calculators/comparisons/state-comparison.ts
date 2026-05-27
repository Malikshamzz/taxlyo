import { STATE_SPECIFIC_RULES } from '../state/state-rules';
import { calculateStateIncomeTax } from '../state/calculate-state-tax';
import { FilingStatus } from '../../constants/federal-brackets';
import { StateComparisonItem } from '../state/state-comparison';
import { ALL_STATE_CODES } from '@/data/tax/2026/states/income-tax';

export type { StateComparisonItem };

/**
 * Executes a comparative state-level tax liability analysis.
 */
export function runStateTaxComparison(
  grossIncome: number,
  taxableIncome: number,
  filingStatus: FilingStatus
): StateComparisonItem[] {
  const states = ALL_STATE_CODES;

  const results: StateComparisonItem[] = states.map(state => {
    const rules = STATE_SPECIFIC_RULES[state];
    const incomeTaxResult = calculateStateIncomeTax(taxableIncome, state, filingStatus);

    const franchiseFee = rules.annualFranchiseFee;
    const grossReceiptsTax = Number((grossIncome * rules.grossReceiptsTaxRate).toFixed(2));
    const totalStateTaxes = Number((incomeTaxResult.grossTax + franchiseFee + grossReceiptsTax).toFixed(2));

    const effectiveRate = grossIncome > 0 ? Number((totalStateTaxes / grossIncome).toFixed(4)) : 0;
    const netAfterTaxIncome = Number((grossIncome - totalStateTaxes).toFixed(2));

    return {
      stateCode: state,
      stateIncomeTax: incomeTaxResult.grossTax,
      franchiseFee,
      grossReceiptsTax,
      totalStateTaxes,
      effectiveRate,
      netAfterTaxIncome
    };
  });

  return results.sort((a, b) => a.totalStateTaxes - b.totalStateTaxes);
}
