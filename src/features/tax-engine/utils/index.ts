/**
 * Utility functions for mathematical operations and rounding in tax engine calculations.
 */

/**
 * Rounds a number to a fixed decimal precision (default 2).
 */
export function roundTo(value: number, decimals: number = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Safely sums an array of numeric values.
 */
export function sum(values: number[]): number {
  return values.reduce((acc, val) => acc + val, 0);
}

/**
 * Calculates a percentage rate.
 */
export function calculateRate(part: number, total: number): number {
  if (total <= 0) return 0;
  return roundTo(part / total, 4);
}

/**
 * Formats a currency number value as standard USD string.
 */
export function formatUSD(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD'
  }).format(value);
}
