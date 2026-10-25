BEGIN;

CREATE TABLE public.tax_phase3_schedule1_part_i_reported_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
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

CREATE INDEX tax_phase3_schedule1_part_i_facts_profile_year_idx
  ON public.tax_phase3_schedule1_part_i_reported_facts (tax_profile_id, tax_year, statement_sequence DESC);
CREATE INDEX tax_phase3_schedule1_part_i_facts_recipient_idx
  ON public.tax_phase3_schedule1_part_i_reported_facts (tax_profile_id, tax_year, recipient, statement_sequence DESC);
CREATE INDEX tax_phase3_schedule1_part_i_facts_source_document_idx
  ON public.tax_phase3_schedule1_part_i_reported_facts (source_document_id);
CREATE INDEX tax_phase3_schedule1_part_i_facts_created_by_idx
  ON public.tax_phase3_schedule1_part_i_reported_facts (created_by);

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule1_part_i_reported_facts()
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
  expected_lines text[] := ARRAY[
    '1','2a','3','4','5','6','7',
    '8a','8b','8c','8d','8e','8f','8g','8h','8i','8j','8k','8l','8m','8n','8o','8p','8q','8r','8s','8t','8u','8v','8z',
    '9','10'
  ];
  reported_lines jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR profile_owner_id <> NEW.created_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Schedule 1 Part I reported facts must belong to the exact owner and tax-year profile.';
  END IF;

  SELECT user_id, checksum_sha256 INTO source_owner_id, source_checksum
  FROM public.documents WHERE id = NEW.source_document_id;
  IF source_owner_id IS DISTINCT FROM profile_owner_id OR source_checksum IS DISTINCT FROM NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Schedule 1 Part I source must be the exact owner document and checksum.';
  END IF;
  IF NEW.source_page_end < NEW.source_page_start OR NEW.source_page_start NOT BETWEEN 1 AND 300 OR NEW.source_page_end > 300 THEN
    RAISE EXCEPTION 'Schedule 1 Part I source page range is invalid.';
  END IF;

  IF jsonb_typeof(NEW.reported_facts) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts)) <> 4
     OR NOT (NEW.reported_facts ?& ARRAY['schemaVersion','taxYear','recipient','reportedLineAmounts'])
     OR NEW.reported_facts->>'schemaVersion' <> 'schedule1-part-i-reported-facts-v1'
     OR NEW.reported_facts->>'taxYear' <> NEW.tax_year::text
     OR NEW.reported_facts->>'recipient' <> NEW.recipient
     OR COALESCE(NEW.reported_facts->>'recipient','') NOT IN ('primary','spouse','unresolved')
     OR jsonb_typeof(NEW.reported_facts->'reportedLineAmounts') <> 'object' THEN
    RAISE EXCEPTION 'Schedule 1 Part I reported facts do not match the strict year-bound v1 contract.';
  END IF;

  reported_lines := NEW.reported_facts->'reportedLineAmounts';
  IF (SELECT count(*) FROM jsonb_object_keys(reported_lines)) <> cardinality(expected_lines)
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(reported_lines) k WHERE k <> ALL(expected_lines)) THEN
    RAISE EXCEPTION 'Schedule 1 Part I must record exactly the supported taxpayer-entered amount lines.';
  END IF;
  FOREACH line_key IN ARRAY expected_lines LOOP
    line_entry := reported_lines->line_key;
    IF jsonb_typeof(line_entry) <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(line_entry)) <> 2
       OR NOT (line_entry ?& ARRAY['status','amountDollars']) THEN
      RAISE EXCEPTION 'Schedule 1 Part I line % must use the strict status and amount shape.', line_key;
    END IF;
    line_status := line_entry->>'status';
    line_amount := line_entry->'amountDollars';
    IF line_status = 'reported' THEN
      IF jsonb_typeof(line_amount) <> 'number'
         OR (line_amount #>> '{}') !~ '^-?(0|[1-9][0-9]*)$'
         OR (line_amount #>> '{}')::numeric NOT BETWEEN -9007199254740991 AND 9007199254740991 THEN
        RAISE EXCEPTION 'Reported Schedule 1 Part I line % must be a safe whole-dollar integer.', line_key;
      END IF;
    ELSIF line_status IN ('blank','unresolved') THEN
      IF jsonb_typeof(line_amount) <> 'null' THEN
        RAISE EXCEPTION 'Blank or unresolved Schedule 1 Part I line % must not contain an amount.', line_key;
      END IF;
    ELSE
      RAISE EXCEPTION 'Schedule 1 Part I line % has an unsupported status.', line_key;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase3_schedule1_part_i_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Schedule 1 Part I statements and reviews are append-only.' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_schedule1_part_i_reported_facts() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_tax_phase3_schedule1_part_i_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_schedule1_part_i_validate
  BEFORE INSERT ON public.tax_phase3_schedule1_part_i_reported_facts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_schedule1_part_i_reported_facts();
CREATE TRIGGER tr_tax_phase3_schedule1_part_i_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_schedule1_part_i_reported_facts
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_schedule1_part_i_mutation();

ALTER TABLE public.tax_phase3_schedule1_part_i_reported_facts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_schedule1_part_i_reported_facts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_schedule1_part_i_reported_facts TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_schedule1_part_i_reported_facts TO service_role;
CREATE POLICY tax_phase3_schedule1_part_i_owner_select
  ON public.tax_phase3_schedule1_part_i_reported_facts FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE TABLE public.tax_phase3_schedule1_part_i_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  schedule1_statement_id uuid NOT NULL REFERENCES public.tax_phase3_schedule1_part_i_reported_facts(id) ON DELETE RESTRICT,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  recipient text NOT NULL CHECK (recipient IN ('primary','spouse','unresolved')),
  reported_facts_sha256 text NOT NULL CHECK (reported_facts_sha256 ~ '^[0-9a-f]{64}$'),
  observed_facts_sha256 text CHECK (observed_facts_sha256 IS NULL OR observed_facts_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  review_outcome text NOT NULL CHECK (review_outcome IN ('reviewer_matches_source','reviewer_conflicts_with_source','reviewer_unable_to_reconcile')),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase3_schedule1_part_i_review_observation_ck CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_facts_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_facts_sha256 = reported_facts_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_facts_sha256 IS NOT NULL AND observed_facts_sha256 IS DISTINCT FROM reported_facts_sha256)
  )
);

CREATE INDEX tax_phase3_schedule1_part_i_reviews_profile_year_idx
  ON public.tax_phase3_schedule1_part_i_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase3_schedule1_part_i_reviews_statement_idx
  ON public.tax_phase3_schedule1_part_i_independent_reviews (schedule1_statement_id, review_sequence DESC);
CREATE INDEX tax_phase3_schedule1_part_i_reviews_reviewed_by_idx
  ON public.tax_phase3_schedule1_part_i_independent_reviews (reviewed_by);

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule1_part_i_independent_review()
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
  FROM public.tax_phase3_schedule1_part_i_reported_facts f WHERE f.id = NEW.schedule1_statement_id;
  IF statement_profile_id IS NULL OR statement_profile_id <> NEW.tax_profile_id OR statement_year <> NEW.tax_year
     OR statement_recipient <> NEW.recipient OR statement_digest <> NEW.reported_facts_sha256
     OR statement_document_sha <> NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Schedule 1 Part I review must bind to the exact statement, tax year, recipient, and source digest.';
  END IF;
  IF NEW.reviewed_by = statement_owner_id THEN
    RAISE EXCEPTION 'A Schedule 1 Part I owner cannot independently review their own statement.';
  END IF;
  SELECT id INTO latest_statement_id FROM public.tax_phase3_schedule1_part_i_reported_facts
  WHERE tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year AND recipient = NEW.recipient
  ORDER BY statement_sequence DESC LIMIT 1;
  IF latest_statement_id IS DISTINCT FROM NEW.schedule1_statement_id THEN
    RAISE EXCEPTION 'Only the latest Schedule 1 Part I statement revision can be independently reviewed.';
  END IF;
  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Schedule 1 Part I review requires the tax-reviewer role assigned by the authenticated review route.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_schedule1_part_i_independent_review() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_schedule1_part_i_review_validate
  BEFORE INSERT ON public.tax_phase3_schedule1_part_i_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_schedule1_part_i_independent_review();
CREATE TRIGGER tr_tax_phase3_schedule1_part_i_review_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_schedule1_part_i_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_schedule1_part_i_mutation();

ALTER TABLE public.tax_phase3_schedule1_part_i_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_schedule1_part_i_independent_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_schedule1_part_i_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_schedule1_part_i_independent_reviews TO service_role;
CREATE POLICY tax_phase3_schedule1_part_i_review_owner_select
  ON public.tax_phase3_schedule1_part_i_independent_reviews FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMIT;
