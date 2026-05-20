import { STATE_SPECIFIC_RULES } from './state-rules';
import { calculateStateIncomeTax } from './calculate-state-tax';
import { FilingStatus } from '../../constants/federal-brackets';

export interface StateComparisonItem {
  stateCode: string;
  stateIncomeTax: number;
  franchiseFee: number;
  grossReceiptsTax: number;
  totalStateTaxes: number;
  effectiveRate: number;
  netAfterTaxIncome: number;
}

/**
 * Compares the total state-level tax burden (income tax + entity franchise fee + gross receipts tax)
 * across the initial states (CA, NY, TX, FL, WA) for a given scenario.
 */
export function compareStateTaxes(
  grossIncome: number,
  taxableIncome: number,
  filingStatus: FilingStatus
): StateComparisonItem[] {
  const states = ['CA', 'NY', 'TX', 'FL', 'WA'];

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

  // Sort by total state taxes ascending (lowest taxes first)
  return results.sort((a, b) => a.totalStateTaxes - b.totalStateTaxes);
}
