-- Enforce the correction relationships that the Schedule C calculator
-- requires before a Form 1099 can be treated as a replacement. The existing
-- trigger checks profile/business/type consistency; this replaces it with the
-- same checks plus recipient consistency and cycle prevention.

BEGIN;

SET LOCAL lock_timeout = '5s';

LOCK TABLE public.tax_1099_forms IN SHARE ROW EXCLUSIVE MODE;

DO $assert_existing_1099_correction_integrity$
DECLARE
  offending_form_id uuid;
BEGIN
  SELECT replacement.id
    INTO offending_form_id
    FROM public.tax_1099_forms AS replacement
    LEFT JOIN public.tax_1099_forms AS replaced
      ON replaced.id = replacement.corrects_form_id
   WHERE replacement.reporting_status = 'corrected_replacement'
     AND (
       replaced.id IS NULL
       OR replacement.tax_profile_id IS DISTINCT FROM replaced.tax_profile_id
       OR replacement.business_id IS DISTINCT FROM replaced.business_id
       OR replacement.form_type IS DISTINCT FROM replaced.form_type
       OR replacement.recipient IS DISTINCT FROM replaced.recipient
       OR replaced.reporting_status = 'duplicate_disputed'
     )
   LIMIT 1;

  IF offending_form_id IS NOT NULL THEN
    RAISE EXCEPTION 'Form 1099 % has an invalid correction target; reconcile profile, business, type, recipient, and target status before applying this migration', offending_form_id
      USING ERRCODE = 'check_violation';
  END IF;

  WITH RECURSIVE correction_chain(start_id, form_id, corrects_form_id, path, cycle_found) AS (
    SELECT form.id,
           form.id,
           form.corrects_form_id,
           ARRAY[form.id]::uuid[],
           false
      FROM public.tax_1099_forms AS form
     WHERE form.corrects_form_id IS NOT NULL

    UNION ALL

    SELECT chain.start_id,
           replaced.id,
           replaced.corrects_form_id,
           chain.path || replaced.id,
           replaced.id = ANY(chain.path)
      FROM correction_chain AS chain
      JOIN public.tax_1099_forms AS replaced
        ON replaced.id = chain.corrects_form_id
     WHERE chain.corrects_form_id IS NOT NULL
       AND NOT chain.cycle_found
  )
  SELECT start_id
    INTO offending_form_id
    FROM correction_chain
   WHERE cycle_found
   LIMIT 1;

  IF offending_form_id IS NOT NULL THEN
    RAISE EXCEPTION 'Form 1099 correction graph contains a cycle starting at form %; reconcile it before applying this migration', offending_form_id
      USING ERRCODE = 'check_violation';
  END IF;
END;
$assert_existing_1099_correction_integrity$;

CREATE OR REPLACE FUNCTION public.assert_tax_1099_form_consistency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  parent_tax_profile_id uuid;
  corrected_tax_profile_id uuid;
  corrected_business_id uuid;
  corrected_form_type text;
  corrected_reporting_status text;
  corrected_recipient text;
  cycle_detected boolean := false;
BEGIN
  -- Serialize correction-graph edits for one return so concurrent changes
  -- cannot each pass a cycle check against a stale graph.
  IF TG_OP = 'UPDATE' AND OLD.tax_profile_id IS DISTINCT FROM NEW.tax_profile_id THEN
    IF OLD.tax_profile_id < NEW.tax_profile_id THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('tax_1099_correction_graph:' || OLD.tax_profile_id::text, 0)
      );
      PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('tax_1099_correction_graph:' || NEW.tax_profile_id::text, 0)
      );
    ELSE
      PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('tax_1099_correction_graph:' || NEW.tax_profile_id::text, 0)
      );
      PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('tax_1099_correction_graph:' || OLD.tax_profile_id::text, 0)
      );
    END IF;
  ELSE
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('tax_1099_correction_graph:' || NEW.tax_profile_id::text, 0)
    );
  END IF;

  SELECT business.tax_profile_id
    INTO parent_tax_profile_id
    FROM public.tax_businesses AS business
   WHERE business.id = NEW.business_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business % does not exist for Form 1099', NEW.business_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF NEW.tax_profile_id IS DISTINCT FROM parent_tax_profile_id THEN
    RAISE EXCEPTION 'Form 1099 business and tax profile must agree'
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.tax_1099_forms AS replacement
     WHERE replacement.corrects_form_id = NEW.id
       AND (
         NEW.reporting_status = 'duplicate_disputed'
         OR replacement.tax_profile_id IS DISTINCT FROM NEW.tax_profile_id
         OR replacement.business_id IS DISTINCT FROM NEW.business_id
         OR replacement.form_type IS DISTINCT FROM NEW.form_type
         OR replacement.recipient IS DISTINCT FROM NEW.recipient
       )
  ) THEN
    RAISE EXCEPTION 'A Form 1099 referenced by a correction cannot change profile, business, type, recipient, or become duplicate/disputed'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.corrects_form_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.corrects_form_id = NEW.id THEN
    RAISE EXCEPTION 'A Form 1099 cannot correct itself'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT replaced.tax_profile_id,
         replaced.business_id,
         replaced.form_type,
         replaced.reporting_status,
         replaced.recipient
    INTO corrected_tax_profile_id,
         corrected_business_id,
         corrected_form_type,
         corrected_reporting_status,
         corrected_recipient
    FROM public.tax_1099_forms AS replaced
   WHERE replaced.id = NEW.corrects_form_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Corrected Form 1099 % does not exist', NEW.corrects_form_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF corrected_tax_profile_id IS DISTINCT FROM NEW.tax_profile_id
     OR corrected_business_id IS DISTINCT FROM NEW.business_id
     OR corrected_form_type IS DISTINCT FROM NEW.form_type
     OR corrected_recipient IS DISTINCT FROM NEW.recipient
     OR corrected_reporting_status = 'duplicate_disputed' THEN
    RAISE EXCEPTION 'A corrected Form 1099 must replace a non-disputed form of the same business, profile, type, and return recipient'
      USING ERRCODE = 'check_violation';
  END IF;

  WITH RECURSIVE correction_chain(form_id, corrects_form_id, path, cycle_found) AS (
    SELECT replaced.id,
           replaced.corrects_form_id,
           ARRAY[replaced.id]::uuid[],
           replaced.id = NEW.id
      FROM public.tax_1099_forms AS replaced
     WHERE replaced.id = NEW.corrects_form_id

    UNION ALL

    SELECT replaced.id,
           replaced.corrects_form_id,
           chain.path || replaced.id,
           replaced.id = ANY(chain.path)
      FROM correction_chain AS chain
      JOIN public.tax_1099_forms AS replaced
        ON replaced.id = chain.corrects_form_id
     WHERE chain.corrects_form_id IS NOT NULL
       AND NOT chain.cycle_found
  )
  SELECT COALESCE(pg_catalog.bool_or(form_id = NEW.id OR cycle_found), false)
    INTO cycle_detected
    FROM correction_chain;

  IF cycle_detected THEN
    RAISE EXCEPTION 'Form 1099 correction would create or retain a cycle for form %', NEW.id
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_tax_1099_form_consistency() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_tax_1099_forms_business_profile_consistency ON public.tax_1099_forms;
CREATE TRIGGER tr_tax_1099_forms_business_profile_consistency
  BEFORE INSERT OR UPDATE OF id, business_id, tax_profile_id, form_type, recipient, reporting_status, corrects_form_id
  ON public.tax_1099_forms
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_1099_form_consistency();

COMMENT ON FUNCTION public.assert_tax_1099_form_consistency() IS
  'Validates owner/business/type/recipient consistency and rejects cycles in Form 1099 correction chains.';

COMMIT;
