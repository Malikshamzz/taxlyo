export const PHASE2_FORM8919_INDEPENDENT_REVIEW_FIELDS = [
  { field: 'firm_name', label: 'Firm name', valueKind: 'text' },
  { field: 'federal_identification_number', label: 'Firm EIN or SSN', valueKind: 'tin' },
  { field: 'reason_code', label: 'Form 8919 reason code', valueKind: 'reason' },
  { field: 'irs_correspondence_date', label: 'IRS correspondence date', valueKind: 'date' },
  { field: 'received_1099_misc_or_nec', label: 'Form 1099-MISC or 1099-NEC received', valueKind: 'boolean' },
  { field: 'form_ss8_filed_by_return_date', label: 'Form SS-8 filed by return date', valueKind: 'nullable_boolean' },
  { field: 'wages_without_fica_withholding_cents', label: 'Wages without FICA withholding', valueKind: 'cents' },
] as const;

export type Phase2Form8919IndependentReviewField = (typeof PHASE2_FORM8919_INDEPENDENT_REVIEW_FIELDS)[number]['field'];
export type Phase2Form8919IndependentReviewValue = string | number | boolean | null;
export type Phase2Form8919IndependentReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';

export function isPhase2Form8919IndependentReviewField(value: unknown): value is Phase2Form8919IndependentReviewField {
  return typeof value === 'string'
    && PHASE2_FORM8919_INDEPENDENT_REVIEW_FIELDS.some((definition) => definition.field === value);
}
