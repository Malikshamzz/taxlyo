export const PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS = [
  { field: 'puerto_rico_excluded_income_cents', label: 'Schedule 1-A line 2a · Puerto Rico excluded income', sourceLabel: 'Puerto Rico exclusion source amount' },
  { field: 'form2555_line45_cents', label: 'Schedule 1-A line 2b · Form 2555 line 45', sourceLabel: 'Form 2555 line 45' },
  { field: 'form2555_line50_cents', label: 'Schedule 1-A line 2c · Form 2555 line 50', sourceLabel: 'Form 2555 line 50' },
  { field: 'form4563_line15_cents', label: 'Schedule 1-A line 2d · Form 4563 line 15', sourceLabel: 'Form 4563 line 15' },
] as const;

export type Phase2Schedule1AMagiIndependentReviewField =
  (typeof PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS)[number]['field'];

export type Phase2Schedule1AMagiIndependentReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';
