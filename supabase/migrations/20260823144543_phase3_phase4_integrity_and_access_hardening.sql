-- Forward-only hardening for the Phase 3 / Phase 4 tax-fact tables.
--
-- The earlier migrations enabled RLS and supplied read policies, but an
-- existing project can retain inherited authenticated DML grants.  Direct
-- client mutations are intentionally closed until each fact family has a
-- transactionally validated, owner-scoped write RPC and canonical adapter.
-- This migration also prevents a child tax fact from naming a business owned
-- by a different tax profile or tax year.

BEGIN;

-- Keep the public API read-only for these unreleased fact families.  RLS and
-- SQL grants are separate controls, so explicitly revoke every direct write
-- privilege instead of assuming GRANT SELECT removed inherited DML access.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_businesses FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_1099_forms FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_receipts FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_expenses FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_vehicles FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_home_offices FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_assets FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_ira_contributions FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_hsa_contributions FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_student_loan_interest FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_self_employed_insurance FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_self_employed_retirement FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_educator_expenses FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_other_adjustments FROM authenticated;

-- A child fact repeats tax_profile_id for RLS filtering.  The relationship
-- must be enforced at the database boundary rather than trusted from a client
-- payload; otherwise a row can join a business from one profile to a fact in
-- another profile.
CREATE OR REPLACE FUNCTION public.assert_tax_business_child_profile_consistency()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  parent_tax_profile_id uuid;
BEGIN
  SELECT tax_profile_id
    INTO parent_tax_profile_id
    FROM public.tax_businesses
   WHERE id = NEW.business_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business % does not exist for tax fact', NEW.business_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF NEW.tax_profile_id IS DISTINCT FROM parent_tax_profile_id THEN
    RAISE EXCEPTION 'Business % belongs to tax profile %, not %',
      NEW.business_id, parent_tax_profile_id, NEW.tax_profile_id
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_tax_business_child_profile_consistency() FROM PUBLIC;

-- Keep the 1099-specific replacement-chain fields in a dedicated trigger
-- function.  Other business-child tables do not have corrects_form_id.
CREATE OR REPLACE FUNCTION public.assert_tax_1099_form_consistency()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  parent_tax_profile_id uuid;
  corrected_tax_profile_id uuid;
  corrected_business_id uuid;
  corrected_form_type text;
  corrected_reporting_status text;
BEGIN
  SELECT tax_profile_id
    INTO parent_tax_profile_id
    FROM public.tax_businesses
   WHERE id = NEW.business_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business % does not exist for Form 1099', NEW.business_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF NEW.tax_profile_id IS DISTINCT FROM parent_tax_profile_id THEN
    RAISE EXCEPTION 'Form 1099 business and tax profile must agree'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.corrects_form_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.corrects_form_id = NEW.id THEN
    RAISE EXCEPTION 'A Form 1099 cannot correct itself'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT tax_profile_id, business_id, form_type, reporting_status
    INTO corrected_tax_profile_id, corrected_business_id, corrected_form_type, corrected_reporting_status
    FROM public.tax_1099_forms
   WHERE id = NEW.corrects_form_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Corrected Form 1099 % does not exist', NEW.corrects_form_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF corrected_tax_profile_id IS DISTINCT FROM NEW.tax_profile_id
     OR corrected_business_id IS DISTINCT FROM NEW.business_id
     OR corrected_form_type IS DISTINCT FROM NEW.form_type
     OR corrected_reporting_status = 'duplicate_disputed' THEN
    RAISE EXCEPTION 'A corrected Form 1099 must replace a non-disputed form of the same business, profile, and type'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_tax_1099_form_consistency() FROM PUBLIC;

DROP TRIGGER IF EXISTS tr_tax_1099_forms_business_profile_consistency ON public.tax_1099_forms;
CREATE TRIGGER tr_tax_1099_forms_business_profile_consistency
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id, corrects_form_id
  ON public.tax_1099_forms
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_1099_form_consistency();

DROP TRIGGER IF EXISTS tr_tax_business_receipts_business_profile_consistency ON public.tax_business_receipts;
CREATE TRIGGER tr_tax_business_receipts_business_profile_consistency
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id
  ON public.tax_business_receipts
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_business_child_profile_consistency();

DROP TRIGGER IF EXISTS tr_tax_business_expenses_business_profile_consistency ON public.tax_business_expenses;
CREATE TRIGGER tr_tax_business_expenses_business_profile_consistency
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id
  ON public.tax_business_expenses
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_business_child_profile_consistency();

DROP TRIGGER IF EXISTS tr_tax_business_vehicles_business_profile_consistency ON public.tax_business_vehicles;
CREATE TRIGGER tr_tax_business_vehicles_business_profile_consistency
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id
  ON public.tax_business_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_business_child_profile_consistency();

DROP TRIGGER IF EXISTS tr_tax_business_home_offices_business_profile_consistency ON public.tax_business_home_offices;
CREATE TRIGGER tr_tax_business_home_offices_business_profile_consistency
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id
  ON public.tax_business_home_offices
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_business_child_profile_consistency();

DROP TRIGGER IF EXISTS tr_tax_business_assets_business_profile_consistency ON public.tax_business_assets;
CREATE TRIGGER tr_tax_business_assets_business_profile_consistency
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id
  ON public.tax_business_assets
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_business_child_profile_consistency();

CREATE UNIQUE INDEX IF NOT EXISTS tax_1099_forms_one_corrected_replacement_per_original_idx
  ON public.tax_1099_forms (corrects_form_id)
  WHERE reporting_status = 'corrected_replacement';

-- Phase 4 facts referring to a business must have the same profile and tax
-- year as that business.  A nullable business_id is allowed for facts that are
-- genuinely household-level, but a supplied ID must be internally coherent.
CREATE OR REPLACE FUNCTION public.assert_tax_adjustment_business_consistency()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  parent_tax_profile_id uuid;
  parent_tax_year smallint;
BEGIN
  IF NEW.business_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT tax_profile_id, tax_year
    INTO parent_tax_profile_id, parent_tax_year
    FROM public.tax_businesses
   WHERE id = NEW.business_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business % does not exist for adjustment fact', NEW.business_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF NEW.tax_profile_id IS DISTINCT FROM parent_tax_profile_id
     OR NEW.tax_year IS DISTINCT FROM parent_tax_year THEN
    RAISE EXCEPTION 'Adjustment fact business, profile, and tax year must agree'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_tax_adjustment_business_consistency() FROM PUBLIC;

DROP TRIGGER IF EXISTS tr_tax_self_employed_insurance_business_consistency ON public.tax_self_employed_insurance;
CREATE TRIGGER tr_tax_self_employed_insurance_business_consistency
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id, tax_year
  ON public.tax_self_employed_insurance
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_adjustment_business_consistency();

DROP TRIGGER IF EXISTS tr_tax_self_employed_retirement_business_consistency ON public.tax_self_employed_retirement;
CREATE TRIGGER tr_tax_self_employed_retirement_business_consistency
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id, tax_year
  ON public.tax_self_employed_retirement
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_adjustment_business_consistency();

COMMENT ON FUNCTION public.assert_tax_business_child_profile_consistency() IS
  'Enforces tax-profile ownership for Phase 3 business-child facts.';
COMMENT ON FUNCTION public.assert_tax_1099_form_consistency() IS
  'Enforces tax-profile ownership and valid non-disputed Form 1099 replacement chains for Phase 3.';
COMMENT ON FUNCTION public.assert_tax_adjustment_business_consistency() IS
  'Enforces tax-profile and tax-year agreement for Phase 4 business-linked adjustments.';

NOTIFY pgrst, 'reload schema';

COMMIT;
