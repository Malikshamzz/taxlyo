-- Business and adjustment ledgers are loaded for an exact requested return
-- year. A default of 2025 can silently place an omitted year into the wrong
-- return and make a fact invisible to another year's owner-scoped query. New
-- records must provide their tax year explicitly. Existing rows are preserved:
-- their intended year cannot be inferred from the stored defaulted value.

BEGIN;

ALTER TABLE public.tax_businesses
  ALTER COLUMN tax_year DROP DEFAULT;

ALTER TABLE public.tax_ira_contributions
  ALTER COLUMN tax_year DROP DEFAULT;

ALTER TABLE public.tax_hsa_contributions
  ALTER COLUMN tax_year DROP DEFAULT;

ALTER TABLE public.tax_student_loan_interest
  ALTER COLUMN tax_year DROP DEFAULT;

ALTER TABLE public.tax_self_employed_insurance
  ALTER COLUMN tax_year DROP DEFAULT;

ALTER TABLE public.tax_self_employed_retirement
  ALTER COLUMN tax_year DROP DEFAULT;

ALTER TABLE public.tax_educator_expenses
  ALTER COLUMN tax_year DROP DEFAULT;

ALTER TABLE public.tax_other_adjustments
  ALTER COLUMN tax_year DROP DEFAULT;

COMMENT ON COLUMN public.tax_businesses.tax_year IS
  'The return year must be supplied explicitly. A year value alone does not establish source-document reconciliation or authorize tax calculation.';

COMMENT ON COLUMN public.tax_ira_contributions.tax_year IS
  'The return year must be supplied explicitly. A year value alone does not establish source-document reconciliation or authorize tax calculation.';

COMMENT ON COLUMN public.tax_hsa_contributions.tax_year IS
  'The return year must be supplied explicitly. A year value alone does not establish source-document reconciliation or authorize tax calculation.';

COMMENT ON COLUMN public.tax_student_loan_interest.tax_year IS
  'The return year must be supplied explicitly. A year value alone does not establish source-document reconciliation or authorize tax calculation.';

COMMENT ON COLUMN public.tax_self_employed_insurance.tax_year IS
  'The return year must be supplied explicitly. A year value alone does not establish source-document reconciliation or authorize tax calculation.';

COMMENT ON COLUMN public.tax_self_employed_retirement.tax_year IS
  'The return year must be supplied explicitly. A year value alone does not establish source-document reconciliation or authorize tax calculation.';

COMMENT ON COLUMN public.tax_educator_expenses.tax_year IS
  'The return year must be supplied explicitly. A year value alone does not establish source-document reconciliation or authorize tax calculation.';

COMMENT ON COLUMN public.tax_other_adjustments.tax_year IS
  'The return year must be supplied explicitly. A year value alone does not establish source-document reconciliation or authorize tax calculation.';

NOTIFY pgrst, 'reload schema';

COMMIT;
