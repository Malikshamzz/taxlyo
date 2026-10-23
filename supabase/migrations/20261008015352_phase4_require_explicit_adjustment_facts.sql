-- Phase 4 facts affect eligibility, recipient attribution, and adjustment
-- amounts. Database defaults must not invent a primary recipient, coverage or
-- plan type, favorable eligibility answer, or zero amount. Require explicit
-- inputs on new rows; these explicit values still remain review-only until
-- source-form facts and a field-level review workflow are available.

BEGIN;

ALTER TABLE public.tax_ira_contributions
  ALTER COLUMN recipient DROP DEFAULT,
  ALTER COLUMN contribution_amount_cents DROP DEFAULT,
  ALTER COLUMN is_covered_by_employer_plan DROP DEFAULT,
  ALTER COLUMN spouse_is_covered_by_employer_plan DROP DEFAULT,
  ALTER COLUMN is_spousal_ira DROP DEFAULT,
  ALTER COLUMN is_recharacterized DROP DEFAULT,
  ALTER COLUMN nondeductible_basis_cents DROP DEFAULT;

ALTER TABLE public.tax_hsa_contributions
  ALTER COLUMN recipient DROP DEFAULT,
  ALTER COLUMN coverage_type DROP DEFAULT,
  ALTER COLUMN self_funded_contribution_cents DROP DEFAULT,
  ALTER COLUMN employer_contribution_cents DROP DEFAULT,
  ALTER COLUMN eligible_months_count DROP DEFAULT,
  ALTER COLUMN is_enrolled_in_medicare DROP DEFAULT,
  ALTER COLUMN has_disqualifying_non_hdhp_coverage DROP DEFAULT;

ALTER TABLE public.tax_student_loan_interest
  ALTER COLUMN interest_paid_cents DROP DEFAULT,
  ALTER COLUMN is_qualifying_borrower DROP DEFAULT,
  ALTER COLUMN is_qualified_student_loan DROP DEFAULT,
  ALTER COLUMN paid_by_third_party_non_dependent DROP DEFAULT;

ALTER TABLE public.tax_self_employed_insurance
  ALTER COLUMN annual_premium_paid_cents DROP DEFAULT,
  ALTER COLUMN eligible_months_count DROP DEFAULT,
  ALTER COLUMN taxpayer_or_spouse_eligible_for_employer_plan DROP DEFAULT,
  ALTER COLUMN policy_type DROP DEFAULT;

ALTER TABLE public.tax_self_employed_retirement
  ALTER COLUMN plan_type DROP DEFAULT,
  ALTER COLUMN sep_ira_contribution_cents DROP DEFAULT,
  ALTER COLUMN solo_401k_elective_deferral_cents DROP DEFAULT,
  ALTER COLUMN solo_401k_employer_profit_sharing_cents DROP DEFAULT;

ALTER TABLE public.tax_educator_expenses
  ALTER COLUMN recipient DROP DEFAULT,
  ALTER COLUMN qualified_expenses_cents DROP DEFAULT,
  ALTER COLUMN non_qualified_expenses_cents DROP DEFAULT,
  ALTER COLUMN meets_k12_hours_requirement DROP DEFAULT;

ALTER TABLE public.tax_other_adjustments
  ALTER COLUMN early_withdrawal_penalty_cents DROP DEFAULT,
  ALTER COLUMN alimony_paid_cents DROP DEFAULT,
  ALTER COLUMN military_reservist_travel_cents DROP DEFAULT,
  ALTER COLUMN armed_forces_moving_expenses_cents DROP DEFAULT;

NOTIFY pgrst, 'reload schema';

COMMIT;
