BEGIN;

CREATE TABLE public.tax_phase3_farm_k1_inventory_statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  inventory_facts jsonb NOT NULL CHECK (jsonb_typeof(inventory_facts) = 'object'),
  inventory_facts_sha256 text NOT NULL CHECK (inventory_facts_sha256 ~ '^[0-9a-f]{64}$'),
  coverage_document_sha256 text NOT NULL CHECK (coverage_document_sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tax_phase3_farm_k1_inventory_profile_year_idx
  ON public.tax_phase3_farm_k1_inventory_statements (tax_profile_id, tax_year, statement_sequence DESC);

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_farm_k1_inventory_statement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  owner_id uuid;
  profile_year smallint;
  source_owner uuid;
  source_checksum text;
  entry jsonb;
  amount_entry jsonb;
  doc_id uuid;
  doc_checksum text;
  source_start integer;
  source_end integer;
  coverage_status text;
  entry_count integer;
  amount_key text;
  amount_status text;
  amount_value jsonb;
  expected_entry_keys text[] := ARRAY[
    'entryId','partnershipName','partnershipEIN','partnershipTaxPeriodStart','partnershipTaxPeriodEnd',
    'recipient','farmTradeStatus','partnerStatus','finalK1','amendedK1','box14CodeA','box14CodeB','box14CodeC','source'
  ];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO owner_id, profile_year
  FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF owner_id IS NULL OR owner_id <> NEW.created_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Farm Schedule K-1 inventory must belong to the exact owner and tax-year profile.';
  END IF;

  IF jsonb_typeof(NEW.inventory_facts) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.inventory_facts)) <> 5
     OR NOT (NEW.inventory_facts ?& ARRAY['schemaVersion','taxYear','coverageStatus','coverageSource','entries'])
     OR NEW.inventory_facts->>'schemaVersion' <> 'phase3-farm-k1-inventory-v1'
     OR NEW.inventory_facts->>'taxYear' <> NEW.tax_year::text
     OR COALESCE(NEW.inventory_facts->>'coverageStatus','') NOT IN ('complete_with_k1s','complete_no_k1s','unresolved')
     OR jsonb_typeof(NEW.inventory_facts->'coverageSource') <> 'object'
     OR jsonb_typeof(NEW.inventory_facts->'entries') <> 'array' THEN
    RAISE EXCEPTION 'Farm Schedule K-1 inventory does not match the strict year-bound v1 contract.';
  END IF;

  coverage_status := NEW.inventory_facts->>'coverageStatus';
  entry_count := jsonb_array_length(NEW.inventory_facts->'entries');
  IF entry_count > 250
     OR (coverage_status = 'complete_no_k1s' AND entry_count <> 0)
     OR (coverage_status = 'complete_with_k1s' AND entry_count = 0) THEN
    RAISE EXCEPTION 'A complete farm Schedule K-1 inventory must explicitly contain one or more K-1s, or explicitly contain none.';
  END IF;

  IF (SELECT count(*) FROM jsonb_object_keys(NEW.inventory_facts->'coverageSource')) <> 4
     OR NOT (NEW.inventory_facts->'coverageSource' ?& ARRAY['documentId','documentSha256','pageStart','pageEnd'])
     OR (NEW.inventory_facts->'coverageSource'->>'documentId') !~* '^[0-9a-f-]{36}$'
     OR (NEW.inventory_facts->'coverageSource'->>'documentSha256') !~ '^[0-9a-f]{64}$'
     OR (NEW.inventory_facts->'coverageSource'->>'pageStart') !~ '^[1-9][0-9]*$'
     OR (NEW.inventory_facts->'coverageSource'->>'pageEnd') !~ '^[1-9][0-9]*$' THEN
    RAISE EXCEPTION 'Farm Schedule K-1 inventory coverage source is malformed.';
  END IF;
  doc_id := (NEW.inventory_facts->'coverageSource'->>'documentId')::uuid;
  doc_checksum := NEW.inventory_facts->'coverageSource'->>'documentSha256';
  source_start := (NEW.inventory_facts->'coverageSource'->>'pageStart')::integer;
  source_end := (NEW.inventory_facts->'coverageSource'->>'pageEnd')::integer;
  IF source_start NOT BETWEEN 1 AND 300 OR source_end NOT BETWEEN source_start AND 300 THEN
    RAISE EXCEPTION 'Farm Schedule K-1 coverage source page range is invalid.';
  END IF;
  SELECT user_id, checksum_sha256 INTO source_owner, source_checksum
  FROM public.documents WHERE id = doc_id;
  IF source_owner IS DISTINCT FROM owner_id OR source_checksum IS DISTINCT FROM doc_checksum
     OR doc_checksum IS DISTINCT FROM NEW.coverage_document_sha256 THEN
    RAISE EXCEPTION 'Farm Schedule K-1 coverage source must be the exact owner document and checksum.';
  END IF;

  FOR entry IN SELECT value FROM jsonb_array_elements(NEW.inventory_facts->'entries') LOOP
    IF jsonb_typeof(entry) <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(entry)) <> cardinality(expected_entry_keys)
       OR NOT (entry ?& expected_entry_keys)
       OR (entry->>'entryId') !~* '^[0-9a-f-]{36}$'
       OR COALESCE(length(btrim(entry->>'partnershipName')),0) NOT BETWEEN 1 AND 255
       OR (entry->>'partnershipEIN') !~ '^\d{9}$'
       OR (entry->>'partnershipTaxPeriodStart') !~ '^\d{4}-\d{2}-\d{2}$'
       OR (entry->>'partnershipTaxPeriodEnd') !~ '^\d{4}-\d{2}-\d{2}$'
       OR (entry->>'partnershipTaxPeriodEnd')::date < (entry->>'partnershipTaxPeriodStart')::date
       OR COALESCE(entry->>'recipient','') NOT IN ('primary','spouse','unresolved')
       OR COALESCE(entry->>'farmTradeStatus','') NOT IN ('farm','nonfarm','unresolved')
       OR COALESCE(entry->>'partnerStatus','') NOT IN ('general_partner','limited_partner','other','unresolved')
       OR jsonb_typeof(entry->'finalK1') <> 'boolean'
       OR jsonb_typeof(entry->'amendedK1') <> 'boolean'
       OR jsonb_typeof(entry->'source') <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(entry->'source')) <> 4
       OR NOT (entry->'source' ?& ARRAY['documentId','documentSha256','pageStart','pageEnd'])
       OR (entry->'source'->>'documentId') !~* '^[0-9a-f-]{36}$'
       OR (entry->'source'->>'documentSha256') !~ '^[0-9a-f]{64}$'
       OR (entry->'source'->>'pageStart') !~ '^[1-9][0-9]*$'
       OR (entry->'source'->>'pageEnd') !~ '^[1-9][0-9]*$' THEN
      RAISE EXCEPTION 'Farm Schedule K-1 entry has an invalid source, identity, or tax-period shape.';
    END IF;
    IF (SELECT count(*) FROM jsonb_array_elements(NEW.inventory_facts->'entries') prior
        WHERE prior->>'entryId' = entry->>'entryId') <> 1 THEN
      RAISE EXCEPTION 'Farm Schedule K-1 inventory contains duplicate entry identifiers.';
    END IF;

    source_start := (entry->'source'->>'pageStart')::integer;
    source_end := (entry->'source'->>'pageEnd')::integer;
    IF source_start NOT BETWEEN 1 AND 300 OR source_end NOT BETWEEN source_start AND 300 THEN
      RAISE EXCEPTION 'Farm Schedule K-1 source page range is invalid.';
    END IF;
    doc_id := (entry->'source'->>'documentId')::uuid;
    doc_checksum := entry->'source'->>'documentSha256';
    SELECT user_id, checksum_sha256 INTO source_owner, source_checksum
    FROM public.documents WHERE id = doc_id;
    IF source_owner IS DISTINCT FROM owner_id OR source_checksum IS DISTINCT FROM doc_checksum THEN
      RAISE EXCEPTION 'Every listed Schedule K-1 must bind to an exact owner document checksum.';
    END IF;

    FOREACH amount_key IN ARRAY ARRAY['box14CodeA','box14CodeB','box14CodeC'] LOOP
      amount_entry := entry->amount_key;
      IF jsonb_typeof(amount_entry) <> 'object'
         OR (SELECT count(*) FROM jsonb_object_keys(amount_entry)) <> 2
         OR NOT (amount_entry ?& ARRAY['status','amountDollars']) THEN
        RAISE EXCEPTION 'Schedule K-1 box 14 code A, B, and C values must be explicitly reported, blank, or unresolved.';
      END IF;
      amount_status := amount_entry->>'status';
      amount_value := amount_entry->'amountDollars';
      IF amount_status = 'reported' THEN
        IF jsonb_typeof(amount_value) <> 'number'
           OR (amount_value #>> '{}') !~ '^-?(0|[1-9][0-9]*)$'
           OR (amount_value #>> '{}')::numeric NOT BETWEEN -9007199254740991 AND 9007199254740991 THEN
          RAISE EXCEPTION 'Reported Schedule K-1 box 14 values must be safe whole-dollar integers.';
        END IF;
      ELSIF amount_status IN ('blank','unresolved') THEN
        IF jsonb_typeof(amount_value) <> 'null' THEN
          RAISE EXCEPTION 'Blank or unresolved Schedule K-1 box 14 values must not contain an amount.';
        END IF;
      ELSE
        RAISE EXCEPTION 'Schedule K-1 box 14 status is unsupported.';
      END IF;
    END LOOP;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase3_farm_k1_inventory_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Farm Schedule K-1 inventory statements and reviews are append-only.' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_farm_k1_inventory_statement() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_tax_phase3_farm_k1_inventory_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_farm_k1_inventory_validate
  BEFORE INSERT ON public.tax_phase3_farm_k1_inventory_statements
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_farm_k1_inventory_statement();
CREATE TRIGGER tr_tax_phase3_farm_k1_inventory_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_farm_k1_inventory_statements
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_farm_k1_inventory_mutation();

ALTER TABLE public.tax_phase3_farm_k1_inventory_statements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_farm_k1_inventory_statements FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_farm_k1_inventory_statements TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_farm_k1_inventory_statements TO service_role;
CREATE POLICY tax_phase3_farm_k1_inventory_owner_select
  ON public.tax_phase3_farm_k1_inventory_statements FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE TABLE public.tax_phase3_farm_k1_inventory_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  inventory_statement_id uuid NOT NULL REFERENCES public.tax_phase3_farm_k1_inventory_statements(id) ON DELETE RESTRICT,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  inventory_facts_sha256 text NOT NULL CHECK (inventory_facts_sha256 ~ '^[0-9a-f]{64}$'),
  observed_inventory_facts_sha256 text CHECK (observed_inventory_facts_sha256 IS NULL OR observed_inventory_facts_sha256 ~ '^[0-9a-f]{64}$'),
  coverage_document_sha256 text NOT NULL CHECK (coverage_document_sha256 ~ '^[0-9a-f]{64}$'),
  review_outcome text NOT NULL CHECK (review_outcome IN ('reviewer_matches_source','reviewer_conflicts_with_source','reviewer_unable_to_reconcile')),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase3_farm_k1_inventory_review_observation_ck CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_inventory_facts_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_inventory_facts_sha256 = inventory_facts_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_inventory_facts_sha256 IS NOT NULL AND observed_inventory_facts_sha256 IS DISTINCT FROM inventory_facts_sha256)
  )
);

CREATE INDEX tax_phase3_farm_k1_inventory_reviews_profile_year_idx
  ON public.tax_phase3_farm_k1_inventory_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase3_farm_k1_inventory_reviews_statement_idx
  ON public.tax_phase3_farm_k1_inventory_reviews (inventory_statement_id, review_sequence DESC);

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_farm_k1_inventory_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  owner_id uuid;
  profile_year smallint;
  latest_statement_id uuid;
  statement public.tax_phase3_farm_k1_inventory_statements%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO owner_id, profile_year FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  SELECT * INTO statement FROM public.tax_phase3_farm_k1_inventory_statements WHERE id = NEW.inventory_statement_id;
  SELECT id INTO latest_statement_id FROM public.tax_phase3_farm_k1_inventory_statements
  WHERE tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year
  ORDER BY statement_sequence DESC LIMIT 1;
  IF owner_id IS NULL OR statement.id IS NULL OR owner_id = NEW.reviewed_by
     OR profile_year <> NEW.tax_year OR statement.created_by <> owner_id
     OR statement.tax_profile_id <> NEW.tax_profile_id OR statement.tax_year <> NEW.tax_year
     OR statement.inventory_facts_sha256 <> NEW.inventory_facts_sha256
     OR statement.coverage_document_sha256 <> NEW.coverage_document_sha256
     OR latest_statement_id IS DISTINCT FROM NEW.inventory_statement_id
     OR NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Farm Schedule K-1 inventory review must bind to the exact current owner statement and a different tax reviewer.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_farm_k1_inventory_review() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_farm_k1_inventory_review_validate
  BEFORE INSERT ON public.tax_phase3_farm_k1_inventory_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_farm_k1_inventory_review();
CREATE TRIGGER tr_tax_phase3_farm_k1_inventory_review_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_farm_k1_inventory_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_farm_k1_inventory_mutation();

ALTER TABLE public.tax_phase3_farm_k1_inventory_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_farm_k1_inventory_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_farm_k1_inventory_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_farm_k1_inventory_reviews TO service_role;
CREATE POLICY tax_phase3_farm_k1_inventory_review_owner_select
  ON public.tax_phase3_farm_k1_inventory_reviews FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase3_farm_k1_inventory_statements IS
  'Append-only owner-attested complete partnership Schedule K-1 inventory for tax years 2024–2026. Box 14 codes A/B/C are reported facts only; inventory completeness does not authorize tax treatment or calculation.';
COMMENT ON TABLE public.tax_phase3_farm_k1_inventory_reviews IS
  'Append-only independent tax-reviewer transcription comparison bound to the latest owner Schedule K-1 inventory and source-document checksum.';

NOTIFY pgrst, 'reload schema';
COMMIT;
