import type { TaxScenarioRounding } from './types';

/**
 * Tax calculations are compared as integer cents.  Floating-point values may
 * still be emitted by a legacy calculator, but they are normalized exactly
 * once at the engine boundary before scenario comparison.
 */
export type TaxCents = number;

function assertFiniteMoney(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
}

export function dollarsToCents(value: number, label = 'Money value'): TaxCents {
  assertFiniteMoney(value, label);

  // The directional epsilon protects common binary representations such as
  // 1.005 without changing the IRS-style half-away-from-zero decision.
  const epsilon = value >= 0 ? Number.EPSILON : -Number.EPSILON;
  const cents = Math.round((value + epsilon) * 100);

  if (!Number.isSafeInteger(cents)) {
    throw new Error(`${label} is outside the safe integer-cent range.`);
  }

  return cents;
}

export function centsToDollars(value: TaxCents): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error('Cent value must be a safe integer.');
  }

  return value / 100;
}

/**
 * IRS forms that request whole dollars round 50 cents or more up.  For signed
 * values, "up" is implemented away from zero so a negative half-dollar does
 * not silently move toward zero.
 */
export function roundCentsToWholeDollar(value: TaxCents): TaxCents {
  if (!Number.isSafeInteger(value)) {
    throw new Error('Cent value must be a safe integer.');
  }

  const sign = value < 0 ? -1 : 1;
  const roundedDollars = Math.floor((Math.abs(value) + 50) / 100);

  return sign * roundedDollars * 100;
}

export function applyTaxScenarioRounding(
  value: TaxCents,
  rounding: TaxScenarioRounding,
): TaxCents {
  return rounding === 'whole_dollar' ? roundCentsToWholeDollar(value) : value;
}

export function formatTaxCents(value: TaxCents): string {
  if (!Number.isSafeInteger(value)) {
    return 'unavailable';
  }

  const absolute = Math.abs(value);
  const dollars = Math.floor(absolute / 100).toLocaleString('en-US');
  const cents = String(absolute % 100).padStart(2, '0');

  return `${value < 0 ? '-' : ''}$${dollars}.${cents}`;
}
