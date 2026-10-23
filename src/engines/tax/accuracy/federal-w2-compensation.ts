/**
 * Canonical compensation classifications accepted by the W-2 engine, API,
 * and taxpayer intake. Keep this list aligned across those boundaries by
 * importing it instead of maintaining separate string unions.
 */
export const W2_COMPENSATION_KINDS = [
  'salary',
  'bonus',
  'commission',
  'ordinary_overtime',
  'qualified_overtime_wages',
  'qualified_tip',
  'nonqualified_tip',
  'taxable_fringe_benefit',
  'taxable_group_term_life',
  'w2_reported_stock_compensation',
  'severance',
  'supplemental_compensation',
  'traditional_401k_deferral',
  'eligible_hsa_cafeteria_contribution',
  'employer_retirement_contribution',
  'dependent_care_excluded_benefit',
  'dependent_care_taxable_excess',
  'employer_health_insurance',
] as const;

export type W2CompensationKind = typeof W2_COMPENSATION_KINDS[number];
