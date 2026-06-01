import { getFederalTaxRules } from '@/data/tax';
import { normalizeFilingStatus, type FilingStatusInput } from '../../constants/filing-status';
import { FederalTaxResult } from '../../types/tax-result';

/**
 * Calculates federal progressive income tax liability for a given filing status.
 */
export function calculateFederalIncomeTax(
  taxableIncome: number,
  filingStatus: FilingStatusInput,
  taxYear = 2026
): FederalTaxResult {
  if (taxableIncome <= 0) {
    return {
      taxableIncome: 0,
      grossTax: 0,
      effectiveRate: 0,
      marginalRate: 0,
      bracketsApplied: []
    };
  }

  const status = normalizeFilingStatus(filingStatus);

  const brackets = getFederalTaxRules(taxYear).ordinaryIncomeBrackets[status];
  let remainingIncome = taxableIncome;
  let grossTax = 0;
  let marginalRate = 0;
  const bracketsApplied: FederalTaxResult['bracketsApplied'] = [];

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
      marginalRate = rate; // Highest rate applied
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
    taxableIncome,
    grossTax,
    effectiveRate,
    marginalRate,
    bracketsApplied
  };
}
