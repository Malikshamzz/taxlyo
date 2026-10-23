-- Phase 3 expense and vehicle documentation flags are user-entered review
-- assertions, not evidence that the row's tax treatment or amounts were
-- independently reconciled to source documents. New rows must start
-- unverified. Existing values are deliberately preserved because this schema
-- cannot distinguish an inherited DEFAULT TRUE from an explicitly supplied
-- value.

BEGIN;

ALTER TABLE public.tax_business_expenses
  ALTER COLUMN documentation_verified SET DEFAULT false;

ALTER TABLE public.tax_business_vehicles
  ALTER COLUMN documentation_verified SET DEFAULT false;

COMMENT ON COLUMN public.tax_business_expenses.documentation_verified IS
  'A true value is a submitted assertion only; it does not establish reviewer identity or field-level source-document reconciliation and cannot authorize tax calculation.';

COMMENT ON COLUMN public.tax_business_vehicles.documentation_verified IS
  'A true value is a submitted assertion only; it does not establish reviewer identity or field-level source-document reconciliation and cannot authorize tax calculation.';

COMMIT;
