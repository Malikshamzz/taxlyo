import { getFederalTaxRules } from '@/data/tax';
import { FilingStatus } from '../../constants/federal-brackets';

/**
 * Finds the highest marginal federal tax rate applied to a specific taxable income level.
 */
export function calculateMarginalRate(
  taxableIncome: number,
  filingStatus: FilingStatus,
  taxYear = 2026
): number {
  if (taxableIncome <= 0) return 0;

  const brackets = getFederalTaxRules(taxYear).ordinaryIncomeBrackets[filingStatus];

  for (const bracket of brackets) {
    const limit = bracket.limit;
    if (limit === null || taxableIncome <= limit) {
      return bracket.rate;
    }
  }

  return brackets[brackets.length - 1].rate;
}
