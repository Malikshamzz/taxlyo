export const PHASE2_W2_INDEPENDENT_REVIEW_FIELDS = [
  { field: 'box1_federal_taxable_wages_cents', label: 'Box 1 · federal taxable wages' },
  { field: 'box2_federal_income_tax_withheld_cents', label: 'Box 2 · federal income tax withheld' },
  { field: 'box3_social_security_wages_cents', label: 'Box 3 · Social Security wages' },
  { field: 'box4_social_security_tax_withheld_cents', label: 'Box 4 · Social Security tax withheld' },
  { field: 'box5_medicare_wages_cents', label: 'Box 5 · Medicare wages and tips' },
  { field: 'box6_medicare_tax_withheld_cents', label: 'Box 6 · Medicare tax withheld' },
  { field: 'box7_social_security_tips_cents', label: 'Box 7 · Social Security tips' },
  { field: 'box8_allocated_tips_cents', label: 'Box 8 · allocated tips' },
  { field: 'box14_rrta_compensation_cents', label: 'Box 14 · RRTA compensation and tips' },
  { field: 'box14_additional_medicare_tax_withheld_cents', label: 'Box 14 · RRTA Additional Medicare Tax withheld' },
] as const;

export type Phase2W2IndependentReviewField = (typeof PHASE2_W2_INDEPENDENT_REVIEW_FIELDS)[number]['field'];
export type Phase2W2IndependentReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';
