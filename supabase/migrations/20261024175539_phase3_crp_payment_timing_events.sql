BEGIN;

CREATE TABLE public.tax_phase3_crp_payment_timing_statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  payment_facts jsonb NOT NULL CHECK (jsonb_typeof(payment_facts) = 'object'),
  payment_facts_sha256 text NOT NULL CHECK (payment_facts_sha256 ~ '^[0-9a-f]{64}$'),
  coverage_document_sha256 text NOT NULL CHECK (coverage_document_sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tax_phase3_crp_payment_timing_profile_year_idx
  ON public.tax_phase3_crp_payment_timing_statements (tax_profile_id, tax_year, statement_sequence DESC);

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_crp_payment_timing_statement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  owner_id uuid;
  profile_year smallint;
  coverage_status text;
  event_count integer;
  event_item jsonb;
  source_item jsonb;
  source_id uuid;
  source_hash text;
  source_owner uuid;
  current_hash text;
  date_item jsonb;
  amount_item jsonb;
  amount_text text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO owner_id, profile_year
  FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF owner_id IS NULL OR owner_id <> NEW.created_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'CRP payment timing facts must belong to the exact owner and tax-year profile.';
  END IF;

  IF jsonb_typeof(NEW.payment_facts) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.payment_facts)) <> 5
     OR NOT (NEW.payment_facts ?& ARRAY['schemaVersion','taxYear','coverageStatus','coverageSource','events'])
     OR NEW.payment_facts->>'schemaVersion' <> 'phase3-crp-payment-timing-v1'
     OR NEW.payment_facts->>'taxYear' <> NEW.tax_year::text
     OR COALESCE(NEW.payment_facts->>'coverageStatus','') NOT IN ('complete_with_payments','complete_no_payments','unresolved')
     OR jsonb_typeof(NEW.payment_facts->'coverageSource') <> 'object'
     OR jsonb_typeof(NEW.payment_facts->'events') <> 'array' THEN
    RAISE EXCEPTION 'CRP payment timing facts do not match the strict year-bound contract.';
  END IF;

  coverage_status := NEW.payment_facts->>'coverageStatus';
  event_count := jsonb_array_length(NEW.payment_facts->'events');
  IF event_count > 500
     OR (coverage_status = 'complete_no_payments' AND event_count <> 0)
     OR (coverage_status = 'complete_with_payments' AND event_count = 0) THEN
    RAISE EXCEPTION 'CRP payment coverage status must agree with the recorded event inventory.';
  END IF;
  IF (SELECT count(DISTINCT event->>'eventId') FROM jsonb_array_elements(NEW.payment_facts->'events') AS event) <> event_count THEN
    RAISE EXCEPTION 'Each CRP payment event must have a unique UUID.';
  END IF;

  FOR event_item IN SELECT value FROM jsonb_array_elements(NEW.payment_facts->'events') LOOP
    IF jsonb_typeof(event_item) <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(event_item)) <> 9
       OR NOT (event_item ?& ARRAY['eventId','sourceKind','sourceRecordId','recipient','dateReceived','amount','benefitStatusAtReceipt','paymentSource','benefitStatusSource'])
       OR (event_item->>'eventId') !~* '^[0-9a-f-]{36}$'
       OR (event_item->>'sourceRecordId') !~* '^[0-9a-f-]{36}$'
       OR COALESCE(event_item->>'sourceKind','') NOT IN ('schedule_f_line4b','k1_box20_code_aq')
       OR COALESCE(event_item->>'recipient','') NOT IN ('primary','spouse','unresolved')
       OR COALESCE(event_item->>'benefitStatusAtReceipt','') NOT IN ('receiving_retirement','receiving_disability','receiving_both','not_receiving','unresolved')
       OR jsonb_typeof(event_item->'dateReceived') <> 'object'
       OR jsonb_typeof(event_item->'amount') <> 'object'
       OR jsonb_typeof(event_item->'paymentSource') <> 'object'
       OR jsonb_typeof(event_item->'benefitStatusSource') NOT IN ('object','null') THEN
      RAISE EXCEPTION 'CRP payment event has malformed identity, status, or source fields.';
    END IF;

    date_item := event_item->'dateReceived';
    IF (SELECT count(*) FROM jsonb_object_keys(date_item)) <> 2
       OR NOT (date_item ?& ARRAY['status','value'])
       OR COALESCE(date_item->>'status','') NOT IN ('reported','unresolved')
       OR (date_item->>'status' = 'reported' AND (COALESCE(date_item->>'value','') !~ '^\d{4}-\d{2}-\d{2}$' OR (date_item->>'value')::date IS NULL))
       OR (date_item->>'status' = 'unresolved' AND date_item->'value' <> 'null'::jsonb)
       OR (date_item->>'status' = 'reported' AND jsonb_typeof(date_item->'value') <> 'string') THEN
      RAISE EXCEPTION 'CRP payment received date must be a valid ISO date or explicitly unresolved.';
    END IF;

    amount_item := event_item->'amount';
    amount_text := amount_item->>'amountCents';
    IF (SELECT count(*) FROM jsonb_object_keys(amount_item)) <> 2
       OR NOT (amount_item ?& ARRAY['status','amountCents'])
       OR COALESCE(amount_item->>'status','') NOT IN ('reported','unresolved')
       OR (amount_item->>'status' = 'reported' AND (jsonb_typeof(amount_item->'amountCents') <> 'number' OR COALESCE(amount_text,'') !~ '^(0|[1-9][0-9]*)$' OR amount_text::numeric > 9007199254740991))
       OR (amount_item->>'status' = 'unresolved' AND amount_item->'amountCents' <> 'null'::jsonb) THEN
      RAISE EXCEPTION 'CRP payment amount must be nonnegative integer cents or explicitly unresolved.';
    END IF;

    IF event_item->>'benefitStatusAtReceipt' <> 'unresolved'
       AND jsonb_typeof(event_item->'benefitStatusSource') <> 'object' THEN
      RAISE EXCEPTION 'A reported Social Security benefit status requires a linked source document.';
    END IF;
  END LOOP;

  FOR source_item IN
    SELECT NEW.payment_facts->'coverageSource'
    UNION ALL SELECT event->'paymentSource' FROM jsonb_array_elements(NEW.payment_facts->'events') AS event
    UNION ALL SELECT event->'benefitStatusSource' FROM jsonb_array_elements(NEW.payment_facts->'events') AS event
      WHERE jsonb_typeof(event->'benefitStatusSource') = 'object'
  LOOP
    IF jsonb_typeof(source_item) <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(source_item)) <> 4
       OR NOT (source_item ?& ARRAY['documentId','documentSha256','pageStart','pageEnd'])
       OR (source_item->>'documentId') !~* '^[0-9a-f-]{36}$'
       OR (source_item->>'documentSha256') !~ '^[0-9a-f]{64}$'
       OR (source_item->>'pageStart') !~ '^[1-9][0-9]*$'
       OR (source_item->>'pageEnd') !~ '^[1-9][0-9]*$' THEN
      RAISE EXCEPTION 'CRP payment evidence source reference is malformed.';
    END IF;
    source_id := (source_item->>'documentId')::uuid;
    source_hash := source_item->>'documentSha256';
    IF (source_item->>'pageStart')::integer NOT BETWEEN 1 AND 300
       OR (source_item->>'pageEnd')::integer NOT BETWEEN (source_item->>'pageStart')::integer AND 300 THEN
      RAISE EXCEPTION 'CRP payment evidence source page range is invalid.';
    END IF;
    SELECT user_id, checksum_sha256 INTO source_owner, current_hash
    FROM public.documents WHERE id = source_id;
    IF source_owner IS DISTINCT FROM owner_id OR current_hash IS DISTINCT FROM source_hash THEN
      RAISE EXCEPTION 'CRP payment source document must be owned by the taxpayer and match its stored checksum.';
    END IF;
  END LOOP;

  SELECT checksum_sha256 INTO current_hash FROM public.documents
  WHERE id = (NEW.payment_facts->'coverageSource'->>'documentId')::uuid;
  IF NEW.coverage_document_sha256 IS DISTINCT FROM NEW.payment_facts->'coverageSource'->>'documentSha256'
     OR NEW.coverage_document_sha256 IS DISTINCT FROM current_hash THEN
    RAISE EXCEPTION 'CRP payment coverage checksum must match the current uploaded coverage document.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_crp_payment_timing_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  owner_id uuid;
  profile_year smallint;
  latest_statement_id uuid;
  statement public.tax_phase3_crp_payment_timing_statements%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO owner_id, profile_year
  FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  SELECT * INTO statement FROM public.tax_phase3_crp_payment_timing_statements WHERE id = NEW.payment_timing_statement_id;
  SELECT id INTO latest_statement_id FROM public.tax_phase3_crp_payment_timing_statements
  WHERE tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year
  ORDER BY statement_sequence DESC LIMIT 1;
  IF owner_id IS NULL OR statement.id IS NULL OR owner_id = NEW.reviewed_by
     OR profile_year <> NEW.tax_year OR statement.created_by <> owner_id
     OR statement.tax_profile_id <> NEW.tax_profile_id OR statement.tax_year <> NEW.tax_year
     OR statement.payment_facts_sha256 <> NEW.payment_facts_sha256
     OR statement.coverage_document_sha256 <> NEW.coverage_document_sha256
     OR latest_statement_id IS DISTINCT FROM NEW.payment_timing_statement_id THEN
    RAISE EXCEPTION 'CRP payment timing review must match the latest owner statement and cannot be self-reviewed.';
  END IF;
  IF NEW.reviewer_role <> 'tax-reviewer'
     OR (NEW.review_outcome = 'reviewer_unable_to_reconcile' AND NEW.observed_payment_facts_sha256 IS NOT NULL)
     OR (NEW.review_outcome = 'reviewer_matches_source' AND NEW.observed_payment_facts_sha256 IS DISTINCT FROM NEW.payment_facts_sha256)
     OR (NEW.review_outcome = 'reviewer_conflicts_with_source'
       AND (NEW.observed_payment_facts_sha256 IS NULL OR NEW.observed_payment_facts_sha256 = NEW.payment_facts_sha256)) THEN
    RAISE EXCEPTION 'CRP payment timing reviewer outcome does not match its independent observation.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase3_crp_payment_timing_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Phase 3 CRP payment timing evidence is append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_crp_payment_timing_statement() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.validate_tax_phase3_crp_payment_timing_review() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_tax_phase3_crp_payment_timing_mutation() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER tr_tax_phase3_crp_payment_timing_validate
  BEFORE INSERT ON public.tax_phase3_crp_payment_timing_statements
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_crp_payment_timing_statement();
CREATE TRIGGER tr_tax_phase3_crp_payment_timing_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_crp_payment_timing_statements
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_crp_payment_timing_mutation();

ALTER TABLE public.tax_phase3_crp_payment_timing_statements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_crp_payment_timing_statements FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_crp_payment_timing_statements TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_crp_payment_timing_statements TO service_role;
CREATE POLICY tax_phase3_crp_payment_timing_owner_select
  ON public.tax_phase3_crp_payment_timing_statements FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE TABLE public.tax_phase3_crp_payment_timing_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  payment_timing_statement_id uuid NOT NULL REFERENCES public.tax_phase3_crp_payment_timing_statements(id) ON DELETE RESTRICT,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  payment_facts_sha256 text NOT NULL CHECK (payment_facts_sha256 ~ '^[0-9a-f]{64}$'),
  observed_payment_facts_sha256 text CHECK (observed_payment_facts_sha256 IS NULL OR observed_payment_facts_sha256 ~ '^[0-9a-f]{64}$'),
  coverage_document_sha256 text NOT NULL CHECK (coverage_document_sha256 ~ '^[0-9a-f]{64}$'),
  review_outcome text NOT NULL CHECK (review_outcome IN ('reviewer_matches_source','reviewer_conflicts_with_source','reviewer_unable_to_reconcile')),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase3_crp_payment_timing_review_observation_ck CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_payment_facts_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_payment_facts_sha256 = payment_facts_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_payment_facts_sha256 IS NOT NULL AND observed_payment_facts_sha256 IS DISTINCT FROM payment_facts_sha256)
  )
);

CREATE INDEX tax_phase3_crp_payment_timing_reviews_profile_year_idx
  ON public.tax_phase3_crp_payment_timing_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase3_crp_payment_timing_reviews_statement_idx
  ON public.tax_phase3_crp_payment_timing_reviews (payment_timing_statement_id, review_sequence DESC);

CREATE OR REPLACE FUNCTION public.reject_tax_phase3_crp_payment_timing_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Phase 3 CRP payment timing reviews are append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_tax_phase3_crp_payment_timing_review_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_crp_payment_timing_review_validate
  BEFORE INSERT ON public.tax_phase3_crp_payment_timing_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_crp_payment_timing_review();
CREATE TRIGGER tr_tax_phase3_crp_payment_timing_review_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_crp_payment_timing_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_crp_payment_timing_review_mutation();

ALTER TABLE public.tax_phase3_crp_payment_timing_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_crp_payment_timing_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_crp_payment_timing_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_crp_payment_timing_reviews TO service_role;
CREATE POLICY tax_phase3_crp_payment_timing_review_owner_select
  ON public.tax_phase3_crp_payment_timing_reviews FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMIT;
