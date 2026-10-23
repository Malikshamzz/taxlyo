-- Phase 3 append-only fact corrections.
-- A corrected row is a new taxpayer-reported fact. Its intake event links it
-- to the prior row; neither fact row is updated or deleted.

BEGIN;

ALTER TABLE public.tax_phase3_fact_intake_events
  ADD COLUMN supersedes_source_record_table text,
  ADD COLUMN supersedes_source_record_id uuid,
  ADD CONSTRAINT tax_phase3_fact_intake_events_supersession_pair_check
    CHECK (
      (supersedes_source_record_table IS NULL AND supersedes_source_record_id IS NULL)
      OR (
        supersedes_source_record_table = source_record_table
        AND supersedes_source_record_table IN (
          'tax_businesses',
          'tax_business_receipts',
          'tax_business_expenses',
          'tax_business_vehicles',
          'tax_business_home_offices',
          'tax_business_assets'
        )
        AND supersedes_source_record_id IS NOT NULL
        AND supersedes_source_record_id <> source_record_id
      )
    );

CREATE UNIQUE INDEX tax_phase3_fact_intake_events_one_successor_idx
  ON public.tax_phase3_fact_intake_events (
    supersedes_source_record_table,
    supersedes_source_record_id
  )
  WHERE supersedes_source_record_id IS NOT NULL;

COMMENT ON COLUMN public.tax_phase3_fact_intake_events.supersedes_source_record_id IS
  'Prior fact replaced by this append-only reported fact. This records data-entry history only and does not verify either value or permit calculation.';

-- The function is service-role-only. SECURITY DEFINER is used only to append
-- the supersession link to the event created by insert_reported_phase3_fact;
-- the submitted owner, profile, year, table, and prior business are validated
-- here before the existing strict insert function is called.
CREATE OR REPLACE FUNCTION public.insert_amended_reported_phase3_fact(
  p_source_record_table text,
  p_tax_profile_id uuid,
  p_tax_year smallint,
  p_submitted_by uuid,
  p_supersedes_source_record_id uuid,
  p_fact jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  profile_tax_year smallint;
  prior_business_tax_profile_id uuid;
  prior_business_tax_year smallint;
  prior_business_id uuid;
  replacement_business_id uuid;
  replacement_record_id uuid;
BEGIN
  IF p_source_record_table NOT IN (
    'tax_businesses',
    'tax_business_receipts',
    'tax_business_expenses',
    'tax_business_vehicles',
    'tax_business_home_offices',
    'tax_business_assets'
  ) THEN
    RAISE EXCEPTION 'This Phase 3 record must use its dedicated correction workflow'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_supersedes_source_record_id IS NULL OR jsonb_typeof(p_fact) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'A prior Phase 3 fact and complete replacement object are required'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_tax_profile_id::text, 0));

  SELECT tax_year
    INTO profile_tax_year
    FROM public.tax_profiles
   WHERE id = p_tax_profile_id
     AND user_id = p_submitted_by;

  IF NOT FOUND OR profile_tax_year IS DISTINCT FROM p_tax_year THEN
    RAISE EXCEPTION 'Submitting owner and tax year must match the selected tax profile'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_source_record_table = 'tax_businesses' THEN
    SELECT tax_profile_id, tax_year
      INTO prior_business_tax_profile_id, prior_business_tax_year
      FROM public.tax_businesses
     WHERE id = p_supersedes_source_record_id;

    IF NOT FOUND
       OR prior_business_tax_profile_id IS DISTINCT FROM p_tax_profile_id
       OR prior_business_tax_year IS DISTINCT FROM p_tax_year THEN
      RAISE EXCEPTION 'The prior business must belong to the submitting owner and tax year'
        USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF EXISTS (SELECT 1 FROM public.tax_1099_forms WHERE tax_profile_id = p_tax_profile_id AND business_id = p_supersedes_source_record_id)
       OR EXISTS (SELECT 1 FROM public.tax_business_receipts WHERE tax_profile_id = p_tax_profile_id AND business_id = p_supersedes_source_record_id)
       OR EXISTS (SELECT 1 FROM public.tax_business_expenses WHERE tax_profile_id = p_tax_profile_id AND business_id = p_supersedes_source_record_id)
       OR EXISTS (SELECT 1 FROM public.tax_business_vehicles WHERE tax_profile_id = p_tax_profile_id AND business_id = p_supersedes_source_record_id)
       OR EXISTS (SELECT 1 FROM public.tax_business_home_offices WHERE tax_profile_id = p_tax_profile_id AND business_id = p_supersedes_source_record_id)
       OR EXISTS (SELECT 1 FROM public.tax_business_assets WHERE tax_profile_id = p_tax_profile_id AND business_id = p_supersedes_source_record_id)
       OR EXISTS (SELECT 1 FROM public.tax_self_employed_insurance WHERE tax_profile_id = p_tax_profile_id AND business_id = p_supersedes_source_record_id)
       OR EXISTS (SELECT 1 FROM public.tax_self_employed_retirement WHERE tax_profile_id = p_tax_profile_id AND business_id = p_supersedes_source_record_id) THEN
      RAISE EXCEPTION 'A business with linked Phase 3 facts cannot be replaced as a new business record'
        USING ERRCODE = 'foreign_key_violation';
    END IF;
  ELSE
    replacement_business_id := NULLIF(p_fact ->> 'business_id', '')::uuid;
    IF replacement_business_id IS NULL THEN
      RAISE EXCEPTION 'A replacement fact must identify its original business'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    EXECUTE format(
      'SELECT fact.business_id
         FROM public.%1$I AS fact
         JOIN public.tax_businesses AS business
           ON business.id = fact.business_id
          AND business.tax_profile_id = fact.tax_profile_id
        WHERE fact.id = $1
          AND fact.tax_profile_id = $2
          AND business.tax_year = $3',
      p_source_record_table
    )
      INTO prior_business_id
      USING p_supersedes_source_record_id, p_tax_profile_id, p_tax_year;

    IF NOT FOUND OR prior_business_id IS DISTINCT FROM replacement_business_id THEN
      RAISE EXCEPTION 'The prior fact must belong to the same owner, year, and business as its replacement'
        USING ERRCODE = 'foreign_key_violation';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.tax_phase3_fact_intake_events AS prior_replacement
     WHERE prior_replacement.tax_profile_id = p_tax_profile_id
       AND prior_replacement.tax_year = p_tax_year
       AND prior_replacement.supersedes_source_record_table = p_source_record_table
       AND prior_replacement.supersedes_source_record_id = p_supersedes_source_record_id
  ) THEN
    RAISE EXCEPTION 'The selected Phase 3 fact has already been replaced'
      USING ERRCODE = 'unique_violation';
  END IF;

  replacement_record_id := public.insert_reported_phase3_fact(
    p_source_record_table,
    p_tax_profile_id,
    p_tax_year,
    p_submitted_by,
    p_fact
  );

  UPDATE public.tax_phase3_fact_intake_events
     SET supersedes_source_record_table = p_source_record_table,
         supersedes_source_record_id = p_supersedes_source_record_id
   WHERE tax_profile_id = p_tax_profile_id
     AND tax_year = p_tax_year
     AND source_record_table = p_source_record_table
     AND source_record_id = replacement_record_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Replacement fact audit event could not be linked'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  RETURN replacement_record_id;
END;
$$;

REVOKE ALL ON FUNCTION public.insert_amended_reported_phase3_fact(text, uuid, smallint, uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.insert_amended_reported_phase3_fact(text, uuid, smallint, uuid, uuid, jsonb)
  TO service_role;

COMMENT ON FUNCTION public.insert_amended_reported_phase3_fact(text, uuid, smallint, uuid, uuid, jsonb) IS
  'Service-role-only atomic Phase 3 correction. Inserts a complete reported replacement and links its immutable intake event to one same-owner/year prior unreferenced business or same-business receipt, expense, vehicle, home-office, or asset fact. Never verifies facts or authorizes calculation.';

CREATE OR REPLACE FUNCTION public.assert_phase3_business_is_current()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));

  IF EXISTS (
    SELECT 1
      FROM public.tax_phase3_fact_intake_events AS event
     WHERE event.tax_profile_id = NEW.tax_profile_id
       AND event.supersedes_source_record_table = 'tax_businesses'
       AND event.supersedes_source_record_id = NEW.business_id
  ) THEN
    RAISE EXCEPTION 'Phase 3 facts cannot be added to a superseded business record'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_phase3_business_is_current() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tr_tax_1099_forms_current_business ON public.tax_1099_forms;
CREATE TRIGGER tr_tax_1099_forms_current_business
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id ON public.tax_1099_forms
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase3_business_is_current();

DROP TRIGGER IF EXISTS tr_tax_business_receipts_current_business ON public.tax_business_receipts;
CREATE TRIGGER tr_tax_business_receipts_current_business
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id ON public.tax_business_receipts
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase3_business_is_current();

DROP TRIGGER IF EXISTS tr_tax_business_expenses_current_business ON public.tax_business_expenses;
CREATE TRIGGER tr_tax_business_expenses_current_business
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id ON public.tax_business_expenses
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase3_business_is_current();

DROP TRIGGER IF EXISTS tr_tax_business_vehicles_current_business ON public.tax_business_vehicles;
CREATE TRIGGER tr_tax_business_vehicles_current_business
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id ON public.tax_business_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase3_business_is_current();

DROP TRIGGER IF EXISTS tr_tax_business_home_offices_current_business ON public.tax_business_home_offices;
CREATE TRIGGER tr_tax_business_home_offices_current_business
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id ON public.tax_business_home_offices
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase3_business_is_current();

DROP TRIGGER IF EXISTS tr_tax_business_assets_current_business ON public.tax_business_assets;
CREATE TRIGGER tr_tax_business_assets_current_business
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id ON public.tax_business_assets
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase3_business_is_current();

DROP TRIGGER IF EXISTS tr_tax_self_employed_insurance_current_business ON public.tax_self_employed_insurance;
CREATE TRIGGER tr_tax_self_employed_insurance_current_business
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id ON public.tax_self_employed_insurance
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase3_business_is_current();

DROP TRIGGER IF EXISTS tr_tax_self_employed_retirement_current_business ON public.tax_self_employed_retirement;
CREATE TRIGGER tr_tax_self_employed_retirement_current_business
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id ON public.tax_self_employed_retirement
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase3_business_is_current();

CREATE OR REPLACE FUNCTION public.assert_phase3_source_target_is_current()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));

  IF EXISTS (
    SELECT 1
      FROM public.tax_phase3_fact_intake_events AS event
     WHERE event.tax_profile_id = NEW.tax_profile_id
       AND event.tax_year = NEW.tax_year
       AND event.supersedes_source_record_table = NEW.source_record_table
       AND event.supersedes_source_record_id = NEW.source_record_id
  ) THEN
    RAISE EXCEPTION 'Evidence cannot be linked to a superseded Phase 3 fact'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_phase3_source_target_is_current() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tr_tax_return_source_artifacts_current_fact ON public.tax_return_source_artifacts;
CREATE TRIGGER tr_tax_return_source_artifacts_current_fact
  BEFORE INSERT OR UPDATE OF tax_profile_id, tax_year, source_record_table, source_record_id
  ON public.tax_return_source_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase3_source_target_is_current();

DROP TRIGGER IF EXISTS tr_tax_phase3_fact_source_reviews_current_fact ON public.tax_phase3_fact_source_reviews;
CREATE TRIGGER tr_tax_phase3_fact_source_reviews_current_fact
  BEFORE INSERT OR UPDATE OF tax_profile_id, tax_year, source_record_table, source_record_id
  ON public.tax_phase3_fact_source_reviews
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase3_source_target_is_current();

NOTIFY pgrst, 'reload schema';

COMMIT;
