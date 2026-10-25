export const PHASE2_W2_INDEPENDENT_REVIEW_FIELDS = [
  { field: 'employer_name', label: 'Employer · name in W-2 box c', valueType: 'text', taxYear: undefined },
  { field: 'employer_ein', label: 'Employer · EIN in W-2 box b', valueType: 'text', taxYear: undefined },
  { field: 'box1_federal_taxable_wages_cents', label: 'Box 1 · federal taxable wages', valueType: 'amount', taxYear: undefined },
  { field: 'box2_federal_income_tax_withheld_cents', label: 'Box 2 · federal income tax withheld', valueType: 'amount', taxYear: undefined },
  { field: 'box3_social_security_wages_cents', label: 'Box 3 · Social Security wages', valueType: 'amount', taxYear: undefined },
  { field: 'box4_social_security_tax_withheld_cents', label: 'Box 4 · Social Security tax withheld', valueType: 'amount', taxYear: undefined },
  { field: 'box5_medicare_wages_cents', label: 'Box 5 · Medicare wages and tips', valueType: 'amount', taxYear: undefined },
  { field: 'box6_medicare_tax_withheld_cents', label: 'Box 6 · Medicare tax withheld', valueType: 'amount', taxYear: undefined },
  { field: 'box7_social_security_tips_cents', label: 'Box 7 · Social Security tips', valueType: 'amount', taxYear: undefined },
  { field: 'box8_allocated_tips_cents', label: 'Box 8 · allocated tips', valueType: 'amount', taxYear: undefined },
  { field: 'box14_rrta_compensation_cents', label: 'Box 14 · RRTA compensation and tips', valueType: 'amount', taxYear: undefined },
  { field: 'box14_additional_medicare_tax_withheld_cents', label: 'Box 14 · RRTA Additional Medicare Tax withheld', valueType: 'amount', taxYear: undefined },
  { field: 'box12_code_tp_tips_cents', label: 'Box 12 · code TP total cash tips reported to employer', valueType: 'amount', taxYear: 2026 },
  { field: 'box14b_tipped_occupation_codes', label: 'Box 14b · Treasury tipped-occupation codes', valueType: 'occupation_codes', taxYear: 2026 },
] as const;

export type Phase2W2IndependentReviewField = (typeof PHASE2_W2_INDEPENDENT_REVIEW_FIELDS)[number]['field'];
export type Phase2W2IndependentReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';

export type Phase2W2IndependentReviewValueType = (typeof PHASE2_W2_INDEPENDENT_REVIEW_FIELDS)[number]['valueType'];
