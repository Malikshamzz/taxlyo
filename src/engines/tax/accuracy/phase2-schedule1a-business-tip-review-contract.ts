import { createHash } from 'node:crypto';

export type Phase2Schedule1ABusinessTipYear = 2025 | 2026;
export type Phase2Schedule1ABusinessTipSourceTable = 'tax_businesses' | 'tax_1099_forms';
export type Phase2Schedule1ABusinessTipReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';

export const PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS = [
  'phase2_schedule1a_deductible_self_employment_tax_cents',
  'phase2_schedule1a_self_employed_retirement_plan_deduction_cents',
  'phase2_schedule1a_se_health_insurance_deduction_cents',
  'phase2_schedule1a_other_allocable_excluding_named_cents',
] as const;

export const PHASE2_SCHEDULE1A_BUSINESS_FIELDS = [
  'business_name',
  'recipient',
  'phase2_schedule1a_schedule_c_line31_net_profit_cents',
  ...PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS,
] as const;

const BUSINESS_ONLY_FIELDS = [
  'business_name',
  'phase2_schedule1a_schedule_c_line31_net_profit_cents',
  ...PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS,
] as const;

export const PHASE2_SCHEDULE1A_1099_COMMON_FIELDS = [
  'payer_name',
  'form_type',
  'recipient',
  'reporting_status',
] as const;

export const PHASE2_SCHEDULE1A_1099_GROSS_FIELDS = {
  '1099_nec': 'nec_box1_nonemployee_compensation_cents',
  '1099_misc': 'misc_box3_other_income_cents',
  '1099_k': 'k_box1a_gross_amount_cents',
} as const;

export const PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS = {
  '1099_nec': 'nec_box1b_qualified_tips_cents',
  '1099_misc': 'misc_box13a_qualified_tips_cents',
  '1099_k': 'k_box1c_qualified_tips_cents',
} as const;

export type Phase2Schedule1ABusinessTipSourceField =
  | (typeof PHASE2_SCHEDULE1A_BUSINESS_FIELDS)[number]
  | (typeof PHASE2_SCHEDULE1A_1099_COMMON_FIELDS)[number]
  | (typeof PHASE2_SCHEDULE1A_1099_GROSS_FIELDS)[keyof typeof PHASE2_SCHEDULE1A_1099_GROSS_FIELDS]
  | 'phase2_schedule1a_qualified_tips_cents'
  | (typeof PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS)[keyof typeof PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS];

export interface Phase2Schedule1ABusinessTipReviewSummary {
  readonly taxYear: number;
  readonly status: 'not_applicable' | 'unavailable' | 'not_reported' | 'unresolved' | 'reported_needs_review';
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly requiredBusinessCount: number | null;
  readonly required1099Count: number | null;
  readonly requiredComparisonCount: number | null;
  readonly currentComparisonCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnreconciledCount: number | null;
  readonly staleComparisonCount: number | null;
  readonly completeCurrentMatchSet: boolean;
  readonly allReportedTipAmountsAreZero: boolean | null;
  readonly hasPositiveTipClaim: boolean | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

function canonicalAmount(value: unknown, allowNegative: boolean): string | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^-?\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  if (!Number.isSafeInteger(parsed) || (!allowNegative && parsed < 0)) return null;
  return `cents:${parsed}`;
}

function canonicalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? `string:${value.trim()}`
    : null;
}

/**
 * Fingerprints an explicitly reported business-tip source value. A literal
 * zero is reviewable; null, omitted, unsafe, and malformed values are not.
 */
export function phase2Schedule1ABusinessTipValueDigest(input: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly sourceRecordTable: Phase2Schedule1ABusinessTipSourceTable;
  readonly sourceRecordId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly sourceField: Phase2Schedule1ABusinessTipSourceField;
  readonly value: unknown;
}): string | null {
  if (!input.taxProfileId.trim() || !input.sourceRecordId.trim()
    || (input.taxYear !== 2025 && input.taxYear !== 2026)
    || (input.recipient !== 'primary' && input.recipient !== 'spouse')) return null;

  if (input.sourceRecordTable === 'tax_businesses'
    && !(PHASE2_SCHEDULE1A_BUSINESS_FIELDS as readonly string[]).includes(input.sourceField)) return null;
  if (input.sourceRecordTable === 'tax_1099_forms'
    && (BUSINESS_ONLY_FIELDS as readonly string[]).includes(input.sourceField)) return null;

  const amountFields: readonly string[] = [
    'phase2_schedule1a_schedule_c_line31_net_profit_cents',
    'phase2_schedule1a_deductible_self_employment_tax_cents',
    'phase2_schedule1a_self_employed_retirement_plan_deduction_cents',
    'phase2_schedule1a_se_health_insurance_deduction_cents',
    'phase2_schedule1a_other_allocable_excluding_named_cents',
    'nec_box1_nonemployee_compensation_cents',
    'misc_box3_other_income_cents',
    'k_box1a_gross_amount_cents',
    'phase2_schedule1a_qualified_tips_cents',
    'nec_box1b_qualified_tips_cents',
    'misc_box13a_qualified_tips_cents',
    'k_box1c_qualified_tips_cents',
  ];
  const canonicalValue = amountFields.includes(input.sourceField)
    ? canonicalAmount(input.value, input.sourceField === 'phase2_schedule1a_schedule_c_line31_net_profit_cents')
    : canonicalString(input.value);
  if (canonicalValue === null) return null;

  return createHash('sha256').update(JSON.stringify([
    'phase2-schedule1a-business-tip-source-v1',
    input.taxProfileId,
    input.taxYear,
    input.sourceRecordTable,
    input.sourceRecordId,
    input.recipient,
    input.sourceField,
    canonicalValue,
  ]), 'utf8').digest('hex');
}

export function emptyPhase2Schedule1ABusinessTipReviewSummary(
  taxYear: number,
  status: 'not_applicable' | 'unavailable' | 'not_reported' | 'unresolved',
  blockers: readonly string[],
): Phase2Schedule1ABusinessTipReviewSummary {
  const notApplicable = status === 'not_applicable';
  const unavailable = status === 'unavailable';
  return {
    taxYear,
    status,
    loadStatus: unavailable ? 'unavailable' : 'loaded',
    requiredBusinessCount: notApplicable || unavailable ? null : 0,
    required1099Count: notApplicable || unavailable ? null : 0,
    requiredComparisonCount: notApplicable || unavailable ? null : 0,
    currentComparisonCount: notApplicable || unavailable ? null : 0,
    currentMatchCount: notApplicable || unavailable ? null : 0,
    currentConflictCount: notApplicable || unavailable ? null : 0,
    currentUnreconciledCount: notApplicable || unavailable ? null : 0,
    staleComparisonCount: notApplicable || unavailable ? null : 0,
    completeCurrentMatchSet: notApplicable,
    allReportedTipAmountsAreZero: notApplicable ? true : null,
    hasPositiveTipClaim: notApplicable ? false : null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [...blockers],
  };
}
