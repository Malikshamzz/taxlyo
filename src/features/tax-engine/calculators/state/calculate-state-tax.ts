import { STATE_TAX_STRUCTURES } from '../../constants/state-tax-rates';
import { FilingStatus } from '../../constants/federal-brackets';
import { StateTaxResult } from '../../types/tax-result';

/**
 * Calculates state progressive income tax liability for CA, NY, TX, FL, or WA.
 */
export function calculateStateIncomeTax(
  taxableIncome: number,
  stateCode: string,
  filingStatus: FilingStatus
): StateTaxResult {
  const normalizedState = stateCode.toUpperCase();
  const stateStructure = STATE_TAX_STRUCTURES[normalizedState];

  if (!stateStructure || !stateStructure.hasStateTax || !stateStructure.brackets || taxableIncome <= 0) {
    return {
      stateCode: normalizedState,
      taxableIncome: Math.max(0, taxableIncome),
      grossTax: 0,
      effectiveRate: 0,
      marginalRate: 0,
      bracketsApplied: []
    };
  }

  const brackets = stateStructure.brackets[filingStatus];
  let remainingIncome = taxableIncome;
  let grossTax = 0;
  let marginalRate = 0;
  const bracketsApplied: StateTaxResult['bracketsApplied'] = [];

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
      const taxCharged = Number((taxableInThisBracket * rate).toFixed(2));
      grossTax += taxCharged;
      marginalRate = rate;
      bracketsApplied.push({
        rate,
        taxableAmountInBracket: Number(taxableInThisBracket.toFixed(2)),
        taxCharged
      });
      remainingIncome -= taxableInThisBracket;
    }

    if (limit === null) {
      break;
    }
    previousLimit = limit;
  }

  grossTax = Number(grossTax.toFixed(2));
  const effectiveRate = Number((grossTax / taxableIncome).toFixed(4));

  return {
    stateCode: normalizedState,
    taxableIncome,
    grossTax,
    effectiveRate,
    marginalRate,
    bracketsApplied
  };
}
