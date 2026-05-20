/**
 * Calculates the effective tax rate as a decimal percentage.
 * 
 * @param taxLiability The total calculated tax liability.
 * @param income The denominator (usually taxable income or adjusted gross income).
 */
export function calculateEffectiveRate(taxLiability: number, income: number): number {
  if (income <= 0 || taxLiability <= 0) return 0;
  return Number((taxLiability / income).toFixed(4));
}
