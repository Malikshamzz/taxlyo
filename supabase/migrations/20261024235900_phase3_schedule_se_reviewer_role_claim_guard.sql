BEGIN;

-- Reviewer identity is authorized from the verified auth.users app_metadata
-- claim in the route. The table intentionally stores only comparison digests.
CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule_se_independent_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  statement_profile_id uuid;
  statement_year smallint;
  statement_recipient text;
  statement_owner_id uuid;
  statement_digest text;
  statement_document_sha text;
  latest_statement_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT f.tax_profile_id, f.tax_year, f.recipient, f.created_by, f.reported_facts_sha256, f.source_document_sha256
    INTO statement_profile_id, statement_year, statement_recipient, statement_owner_id, statement_digest, statement_document_sha
  FROM public.tax_phase3_schedule_se_reported_facts f WHERE f.id = NEW.schedule_se_statement_id;
  IF statement_profile_id IS NULL OR statement_profile_id <> NEW.tax_profile_id OR statement_year <> NEW.tax_year
     OR statement_recipient <> NEW.recipient OR statement_digest <> NEW.reported_facts_sha256
     OR statement_document_sha <> NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Schedule SE review must bind to the exact statement, tax year, recipient, and source digest.';
  END IF;
  IF NEW.reviewed_by = statement_owner_id THEN
    RAISE EXCEPTION 'A Schedule SE owner cannot independently review their own statement.';
  END IF;
  SELECT id INTO latest_statement_id FROM public.tax_phase3_schedule_se_reported_facts
  WHERE tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year AND recipient = NEW.recipient
  ORDER BY statement_sequence DESC LIMIT 1;
  IF latest_statement_id IS DISTINCT FROM NEW.schedule_se_statement_id THEN
    RAISE EXCEPTION 'Only the latest Schedule SE statement revision can be independently reviewed.';
  END IF;
  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Schedule SE review requires the tax-reviewer role assigned by the authenticated review route.';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
