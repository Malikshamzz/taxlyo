BEGIN;

CREATE TABLE public.tax_phase3_schedule_se_optional_method_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  history_tax_year smallint NOT NULL CHECK (history_tax_year BETWEEN 1990 AND 2025),
  recipient text NOT NULL CHECK (recipient IN ('primary','spouse','unresolved')),
  source_document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE RESTRICT,
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page_start smallint NOT NULL CHECK (source_page_start BETWEEN 1 AND 300),
  source_page_end smallint NOT NULL CHECK (source_page_end BETWEEN source_page_start AND 300),
  reported_facts jsonb NOT NULL CHECK (jsonb_typeof(reported_facts) = 'object'),
  reported_facts_sha256 text NOT NULL CHECK (reported_facts_sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tax_phase3_schedule_se_optional_history_profile_year_idx
  ON public.tax_phase3_schedule_se_optional_method_history (tax_profile_id, tax_year, recipient, history_tax_year, statement_sequence DESC);
CREATE INDEX tax_phase3_schedule_se_optional_history_source_idx
  ON public.tax_phase3_schedule_se_optional_method_history (source_document_id);

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule_se_optional_method_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year smallint;
  source_owner_id uuid;
  source_checksum text;
  line_key text;
  line_entry jsonb;
  line_status text;
  line_amount jsonb;
  filed_status text;
  reported_lines jsonb;
  expected_lines text[] := ARRAY['1a','1b','2','4a','4b','4c','15','17'];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR profile_owner_id <> NEW.created_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Schedule SE optional-method history must belong to the exact owner and target tax-year profile.';
  END IF;
  IF NEW.history_tax_year >= NEW.tax_year THEN
    RAISE EXCEPTION 'Schedule SE optional-method history must refer to a year before the target tax year.';
  END IF;
  SELECT user_id, checksum_sha256 INTO source_owner_id, source_checksum
  FROM public.documents WHERE id = NEW.source_document_id;
  IF source_owner_id IS DISTINCT FROM profile_owner_id OR source_checksum IS DISTINCT FROM NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Schedule SE optional-method history must use the exact owner document and checksum.';
  END IF;
  IF NEW.source_page_end < NEW.source_page_start OR NEW.source_page_start NOT BETWEEN 1 AND 300 OR NEW.source_page_end > 300 THEN
    RAISE EXCEPTION 'Schedule SE optional-method history source page range is invalid.';
  END IF;

  IF jsonb_typeof(NEW.reported_facts) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts)) <> 7
     OR NOT (NEW.reported_facts ?& ARRAY[
       'schemaVersion','taxYear','recipient','historyTaxYear','historyCoverageStartTaxYear','scheduleSEFiled','reportedLineAmounts'
     ])
     OR NEW.reported_facts->>'schemaVersion' IS DISTINCT FROM 'schedule-se-optional-method-history-v1'
     OR NEW.reported_facts->>'taxYear' IS DISTINCT FROM NEW.tax_year::text
     OR NEW.reported_facts->>'historyTaxYear' IS DISTINCT FROM NEW.history_tax_year::text
     OR COALESCE(NEW.reported_facts->>'historyCoverageStartTaxYear','') !~ '^[0-9]{4}$'
     OR NEW.reported_facts->>'historyCoverageStartTaxYear' IS DISTINCT FROM '1990'
     OR (NEW.reported_facts->>'historyCoverageStartTaxYear')::integer > NEW.history_tax_year
     OR NEW.reported_facts->>'recipient' IS DISTINCT FROM NEW.recipient
     OR COALESCE(NEW.reported_facts->>'recipient','') NOT IN ('primary','spouse','unresolved')
     OR COALESCE(NEW.reported_facts->>'scheduleSEFiled','') NOT IN ('filed','not_filed','unresolved')
     OR jsonb_typeof(NEW.reported_facts->'reportedLineAmounts') <> 'object' THEN
    RAISE EXCEPTION 'Schedule SE optional-method history must use the strict year-bound v1 contract and 1990 lifetime-history start.';
  END IF;

  reported_lines := NEW.reported_facts->'reportedLineAmounts';
  filed_status := NEW.reported_facts->>'scheduleSEFiled';
  IF (SELECT count(*) FROM jsonb_object_keys(reported_lines)) <> cardinality(expected_lines)
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(reported_lines) k WHERE k <> ALL(expected_lines)) THEN
    RAISE EXCEPTION 'Schedule SE optional-method history must record exactly lines 1a, 1b, 2, 4a, 4b, 4c, 15, and 17.';
  END IF;
  FOREACH line_key IN ARRAY expected_lines LOOP
    line_entry := reported_lines->line_key;
    IF jsonb_typeof(line_entry) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line_entry)) <> 2
       OR NOT (line_entry ?& ARRAY['status','amountDollars']) THEN
      RAISE EXCEPTION 'Historical Schedule SE line % must use the strict status and amount shape.', line_key;
    END IF;
    line_status := line_entry->>'status';
    line_amount := line_entry->'amountDollars';
    IF line_status = 'reported' THEN
      IF jsonb_typeof(line_amount) <> 'number' OR (line_amount #>> '{}') !~ '^-?(0|[1-9][0-9]*)$'
         OR (line_amount #>> '{}')::numeric NOT BETWEEN -9007199254740991 AND 9007199254740991 THEN
        RAISE EXCEPTION 'Historical Schedule SE line % must be a safe whole-dollar integer.', line_key;
      END IF;
    ELSIF line_status IN ('blank','skipped','unresolved') THEN
      IF jsonb_typeof(line_amount) <> 'null' THEN
        RAISE EXCEPTION 'Blank, skipped, or unresolved historical Schedule SE line % must not contain an amount.', line_key;
      END IF;
    ELSE
      RAISE EXCEPTION 'Historical Schedule SE line % has an unsupported status.', line_key;
    END IF;
    IF filed_status = 'filed' AND line_status = 'unresolved' THEN
      RAISE EXCEPTION 'A filed historical Schedule SE must explicitly transcribe every optional-method evidence line.';
    END IF;
    IF filed_status = 'not_filed' AND line_status <> 'blank' THEN
      RAISE EXCEPTION 'An unfiled historical Schedule SE must mark every optional-method evidence line blank.';
    END IF;
  END LOOP;

  IF filed_status = 'filed' THEN
    IF reported_lines->'4a'->>'status' IS DISTINCT FROM 'reported'
       OR reported_lines->'4b'->>'status' IS DISTINCT FROM 'reported'
       OR reported_lines->'4c'->>'status' IS DISTINCT FROM 'reported'
       OR reported_lines->'15'->>'status' IS DISTINCT FROM 'reported'
       OR reported_lines->'17'->>'status' IS DISTINCT FROM 'reported' THEN
      RAISE EXCEPTION 'A filed historical Schedule SE must report lines 4a, 4b, 4c, 15, and 17.';
    END IF;
    IF (reported_lines->'4c'->>'amountDollars')::numeric <> (reported_lines->'4a'->>'amountDollars')::numeric + (reported_lines->'4b'->>'amountDollars')::numeric THEN
      RAISE EXCEPTION 'Historical Schedule SE line 4c must equal line 4a plus line 4b.';
    END IF;
    IF (reported_lines->'4b'->>'amountDollars')::numeric <> (reported_lines->'15'->>'amountDollars')::numeric + (reported_lines->'17'->>'amountDollars')::numeric THEN
      RAISE EXCEPTION 'Historical Schedule SE line 4b must equal the sum of lines 15 and 17.';
    END IF;
    IF reported_lines->'1a'->>'status' = 'skipped' AND reported_lines->'1b'->>'status' = 'skipped'
       AND reported_lines->'15'->>'status' IS DISTINCT FROM 'reported' THEN
      RAISE EXCEPTION 'Skipped historical Schedule SE lines 1a and 1b require line 15 transcription.';
    END IF;
    IF reported_lines->'2'->>'status' = 'skipped' AND reported_lines->'17'->>'status' IS DISTINCT FROM 'reported' THEN
      RAISE EXCEPTION 'A skipped historical Schedule SE line 2 requires line 17 transcription.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase3_schedule_se_optional_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Schedule SE optional-method history statements and reviews are append-only.' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_schedule_se_optional_method_history() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_tax_phase3_schedule_se_optional_history_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_schedule_se_optional_history_validate
  BEFORE INSERT ON public.tax_phase3_schedule_se_optional_method_history
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_schedule_se_optional_method_history();
CREATE TRIGGER tr_tax_phase3_schedule_se_optional_history_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_schedule_se_optional_method_history
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_schedule_se_optional_history_mutation();

ALTER TABLE public.tax_phase3_schedule_se_optional_method_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_schedule_se_optional_method_history FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_schedule_se_optional_method_history TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_schedule_se_optional_method_history TO service_role;
CREATE POLICY tax_phase3_schedule_se_optional_history_owner_select
  ON public.tax_phase3_schedule_se_optional_method_history FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE TABLE public.tax_phase3_schedule_se_optional_method_history_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  history_statement_id uuid NOT NULL REFERENCES public.tax_phase3_schedule_se_optional_method_history(id) ON DELETE RESTRICT,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  history_tax_year smallint NOT NULL CHECK (history_tax_year BETWEEN 1990 AND 2025),
  recipient text NOT NULL CHECK (recipient IN ('primary','spouse','unresolved')),
  reported_facts_sha256 text NOT NULL CHECK (reported_facts_sha256 ~ '^[0-9a-f]{64}$'),
  observed_facts_sha256 text CHECK (observed_facts_sha256 IS NULL OR observed_facts_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  review_outcome text NOT NULL CHECK (review_outcome IN ('reviewer_matches_source','reviewer_conflicts_with_source','reviewer_unable_to_reconcile')),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase3_schedule_se_optional_history_review_observation_ck CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_facts_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_facts_sha256 = reported_facts_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_facts_sha256 IS NOT NULL AND observed_facts_sha256 IS DISTINCT FROM reported_facts_sha256)
  )
);

CREATE INDEX tax_phase3_schedule_se_optional_history_reviews_profile_year_idx
  ON public.tax_phase3_schedule_se_optional_method_history_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase3_schedule_se_optional_history_reviews_statement_idx
  ON public.tax_phase3_schedule_se_optional_method_history_reviews (history_statement_id, review_sequence DESC);
CREATE INDEX tax_phase3_schedule_se_optional_history_reviews_reviewer_idx
  ON public.tax_phase3_schedule_se_optional_method_history_reviews (reviewed_by);

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule_se_optional_method_history_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  statement_profile_id uuid;
  statement_year smallint;
  statement_history_year smallint;
  statement_recipient text;
  statement_owner_id uuid;
  statement_digest text;
  statement_document_sha text;
  latest_statement_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT h.tax_profile_id,h.tax_year,h.history_tax_year,h.recipient,h.created_by,h.reported_facts_sha256,h.source_document_sha256
    INTO statement_profile_id,statement_year,statement_history_year,statement_recipient,statement_owner_id,statement_digest,statement_document_sha
  FROM public.tax_phase3_schedule_se_optional_method_history h WHERE h.id = NEW.history_statement_id;
  IF statement_profile_id IS NULL OR statement_profile_id <> NEW.tax_profile_id OR statement_year <> NEW.tax_year
     OR statement_history_year <> NEW.history_tax_year OR statement_recipient <> NEW.recipient
     OR statement_digest <> NEW.reported_facts_sha256 OR statement_document_sha <> NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Schedule SE optional-method history review must bind to the exact statement, target year, history year, recipient, and source digest.';
  END IF;
  IF NEW.reviewed_by = statement_owner_id THEN
    RAISE EXCEPTION 'A Schedule SE optional-method history owner cannot independently review their own statement.';
  END IF;
  SELECT id INTO latest_statement_id FROM public.tax_phase3_schedule_se_optional_method_history
  WHERE tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year AND history_tax_year = NEW.history_tax_year AND recipient = NEW.recipient
  ORDER BY statement_sequence DESC LIMIT 1;
  IF latest_statement_id IS DISTINCT FROM NEW.history_statement_id THEN
    RAISE EXCEPTION 'Only the latest Schedule SE history revision for this year and recipient can be reviewed.';
  END IF;
  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Schedule SE optional-method history review requires the tax-reviewer role assigned by the authenticated route.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_schedule_se_optional_method_history_review() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_schedule_se_optional_history_review_validate
  BEFORE INSERT ON public.tax_phase3_schedule_se_optional_method_history_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_schedule_se_optional_method_history_review();
CREATE TRIGGER tr_tax_phase3_schedule_se_optional_history_review_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_schedule_se_optional_method_history_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_schedule_se_optional_history_mutation();

ALTER TABLE public.tax_phase3_schedule_se_optional_method_history_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_schedule_se_optional_method_history_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_schedule_se_optional_method_history_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_schedule_se_optional_method_history_reviews TO service_role;
CREATE POLICY tax_phase3_schedule_se_optional_history_reviews_owner_select
  ON public.tax_phase3_schedule_se_optional_method_history_reviews FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMIT;
