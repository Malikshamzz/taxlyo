import { createHash } from 'node:crypto';
import { PHASE3_COGS_WORKPAPER_FIELDS } from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';

export type Phase3ReviewableTable =
  | 'tax_businesses'
  | 'tax_1099_forms'
  | 'tax_business_receipts'
  | 'tax_business_expenses'
  | 'tax_business_vehicles'
  | 'tax_business_home_offices'
  | 'tax_business_assets';

export type Phase3SourceReviewOutcome =
  | 'taxpayer_matches_source'
  | 'taxpayer_conflicts_with_source'
  | 'taxpayer_unable_to_reconcile';

export const PHASE3_SOURCE_REVIEW_OUTCOMES: readonly Phase3SourceReviewOutcome[] = [
  'taxpayer_matches_source',
  'taxpayer_conflicts_with_source',
  'taxpayer_unable_to_reconcile',
];

export const PHASE3_REVIEWABLE_FIELDS: Readonly<Record<Phase3ReviewableTable, readonly string[]>> = {
  tax_businesses: [
    'business_name', 'recipient', 'entity_type', 'activity_type', 'principal_activity_code', 'accounting_method',
    'is_specified_service_trade_or_business', 'uses_agricultural_or_horticultural_cooperative',
  ],
  tax_1099_forms: [
    'payer_name', 'form_type', 'recipient', 'reporting_status', 'corrects_form_id',
    'nec_box1_nonemployee_compensation_cents', 'nec_box4_federal_income_tax_withheld_cents',
    'k_box1a_gross_amount_cents', 'k_box4_federal_income_tax_withheld_cents',
    'misc_box1_rents_cents', 'misc_box2_royalties_cents', 'misc_box3_other_income_cents',
    'misc_box4_federal_income_tax_withheld_cents', 'payment_processor_fees_cents', 'nominee_amount_cents',
  ],
  tax_business_receipts: [
    'gross_sales_or_receipts_cents', 'returns_and_allowances_cents', 'chargebacks_cents',
    'unreported_cash_receipts_cents', 'payment_platform_gross_cents',
    'payment_platform_fees_deducted_cents', 'nominee_distributions_cents',
    'cost_of_goods_sold_cents', 'other_business_income_cents',
    ...PHASE3_COGS_WORKPAPER_FIELDS.map((field) => field.column),
  ],
  tax_business_expenses: [
    'category', 'description', 'gross_amount_cents', 'business_use_percentage',
    'deductible_amount_cents', 'payment_source', 'documentation_verified',
    'is_personal_disallowed', 'capitalization_required',
  ],
  tax_business_vehicles: [
    'vehicle_description', 'date_placed_in_service', 'calculation_method', 'business_miles',
    'commuting_miles', 'personal_miles', 'documentation_verified',
    'actual_fuel_repairs_insurance_cents', 'actual_depreciation_cents',
    'disposition_date', 'sale_proceeds_cents',
  ],
  tax_business_home_offices: [
    'calculation_method', 'office_square_footage', 'total_home_square_footage',
    'is_exclusive_use', 'is_regular_use', 'is_principal_place_of_business',
    'direct_expenses_cents', 'indirect_utilities_insurance_cents',
    'indirect_rent_mortgage_cents', 'prior_year_carryforward_cents',
  ],
  tax_business_assets: [
    'asset_description', 'asset_type', 'date_placed_in_service', 'cost_basis_cents',
    'business_use_percentage', 'is_de_minimis_safe_harbor', 'section_179_elected_cents',
    'bonus_depreciation_claimed', 'bonus_depreciation_rate_percent', 'recovery_period_years',
    'depreciation_method', 'prior_depreciation_cents', 'disposition_date',
    'sale_proceeds_cents', 'section_1245_recapture_cents',
  ],
};

const NUMERIC_FIELDS = new Set([
  'business_use_percentage', 'bonus_depreciation_rate_percent', 'recovery_period_years',
  'office_square_footage', 'total_home_square_footage', 'business_miles', 'commuting_miles', 'personal_miles',
]);

function canonicalDecimal(value: string | number): string | null {
  if (typeof value === 'number' && (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))) {
    return null;
  }
  const raw = typeof value === 'string' ? value.trim() : String(value);
  const match = /^([+-]?)(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(raw);
  if (!match) return null;

  const exponent = Number(match[4] ?? '0');
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 100) return null;
  const whole = match[2] ?? '0';
  const fraction = match[3] ?? '';
  const digits = `${whole}${fraction}`;
  const decimalPosition = whole.length + exponent;
  let integerPart: string;
  let fractionPart: string;
  if (decimalPosition <= 0) {
    integerPart = '0';
    fractionPart = `${'0'.repeat(-decimalPosition)}${digits}`;
  } else if (decimalPosition >= digits.length) {
    integerPart = `${digits}${'0'.repeat(decimalPosition - digits.length)}`;
    fractionPart = '';
  } else {
    integerPart = digits.slice(0, decimalPosition);
    fractionPart = digits.slice(decimalPosition);
  }

  integerPart = integerPart.replace(/^0+/, '') || '0';
  fractionPart = fractionPart.replace(/0+$/, '');
  const isZero = integerPart === '0' && fractionPart.length === 0;
  const sign = match[1] === '-' && !isZero ? '-' : '';
  return `${sign}${integerPart}${fractionPart.length > 0 ? `.${fractionPart}` : ''}`;
}

function canonicalFactValue(field: string, value: unknown): string | null {
  // A null is missing fact data, not a source-reviewable value.
  if (value === null) return null;
  if (typeof value === 'boolean') return `boolean:${value ? 'true' : 'false'}`;

  if (field.endsWith('_cents')) {
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
    const raw = typeof value === 'string' ? value.trim() : String(value);
    if (!/^\+?\d+$/.test(raw)) return null;
    const cents = BigInt(raw);
    return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? `cents:${cents}` : null;
  }

  if (NUMERIC_FIELDS.has(field)) {
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    const decimal = canonicalDecimal(value);
    return decimal === null ? null : `number:${decimal}`;
  }

  if (typeof value !== 'string') return null;
  if (field === 'date_placed_in_service' || field === 'disposition_date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) return null;
  }
  return `string:${value}`;
}

export function isPhase3ReviewableField(table: Phase3ReviewableTable, field: string): boolean {
  return PHASE3_REVIEWABLE_FIELDS[table]?.includes(field) ?? false;
}

/**
 * Hashes a persisted field together with its table, row, and field identity.
 * The digest detects stale review claims; it does not prove source accuracy.
 */
export function createPhase3FactValueDigest(args: {
  readonly table: Phase3ReviewableTable;
  readonly recordId: string;
  readonly field: string;
  readonly value: unknown;
}): string | null {
  if (!isPhase3ReviewableField(args.table, args.field)) return null;
  if (args.recordId.trim().length === 0) return null;

  const value = canonicalFactValue(args.field, args.value);
  if (value === null) return null;
  const payload = JSON.stringify([
    'phase3-source-field-review-v1', args.table, args.recordId, args.field, value,
  ]);
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}
