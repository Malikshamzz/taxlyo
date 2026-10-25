BEGIN;

CREATE TABLE public.tax_phase3_schedule_f_reported_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  farm_activity_id uuid NOT NULL,
  source_document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE RESTRICT,
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page_start smallint NOT NULL CHECK (source_page_start BETWEEN 1 AND 300),
  source_page_end smallint NOT NULL CHECK (source_page_end BETWEEN source_page_start AND 300),
  inventory_attestation_id uuid REFERENCES public.tax_phase2_schedule1a_business_tip_inventory_attestations(id) ON DELETE RESTRICT,
  inventory_sha256 text CHECK (inventory_sha256 IS NULL OR inventory_sha256 ~ '^[0-9a-f]{64}$'),
  reported_facts jsonb NOT NULL CHECK (jsonb_typeof(reported_facts) = 'object'),
  reported_facts_sha256 text NOT NULL CHECK (reported_facts_sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase3_schedule_f_inventory_binding_ck CHECK (
    (tax_year = 2024 AND inventory_attestation_id IS NULL AND inventory_sha256 IS NULL)
    OR (tax_year IN (2025, 2026) AND inventory_attestation_id IS NOT NULL AND inventory_sha256 IS NOT NULL)
  )
);

CREATE INDEX tax_phase3_schedule_f_facts_profile_year_idx
  ON public.tax_phase3_schedule_f_reported_facts (tax_profile_id, tax_year, statement_sequence DESC);
CREATE INDEX tax_phase3_schedule_f_facts_activity_idx
  ON public.tax_phase3_schedule_f_reported_facts (tax_profile_id, tax_year, farm_activity_id, statement_sequence DESC);
CREATE INDEX tax_phase3_schedule_f_facts_document_idx
  ON public.tax_phase3_schedule_f_reported_facts (source_document_id);

-- Recheck every v3 activity/source revision under the shared per-profile lock.
-- A fresh inventory ID alone is insufficient if an underlying row changed after
-- the inventory was recorded.
CREATE OR REPLACE FUNCTION public.phase3_schedule_f_inventory_sources_are_current(
  target_profile_id uuid,
  target_tax_year smallint,
  target_inventory_id uuid,
  target_inventory_sha256 text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  current_inventory_id uuid;
  current_inventory_sha256 text;
  current_inventory jsonb;
  current_inventory_complete boolean;
  schedule_c_count integer;
  source_crosswalk_count integer;
  business_profile_count integer;
  rental_property_count integer;
  information_return_count integer;
BEGIN
  SELECT id, inventory_sha256, activity_inventory, attests_complete_inventory
    INTO current_inventory_id, current_inventory_sha256, current_inventory, current_inventory_complete
  FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations
  WHERE tax_profile_id = target_profile_id AND tax_year = target_tax_year
  ORDER BY inventory_sequence DESC LIMIT 1;
  IF current_inventory_id IS DISTINCT FROM target_inventory_id
     OR current_inventory_sha256 IS DISTINCT FROM target_inventory_sha256
     OR current_inventory->>'schemaVersion' <> 'business-tip-inventory-v3'
     OR current_inventory_complete IS DISTINCT FROM true
     OR jsonb_typeof(current_inventory->'activities') <> 'array'
     OR jsonb_typeof(current_inventory->'sourceRecordCrosswalk') <> 'array' THEN
    RETURN false;
  END IF;

  schedule_c_count := (
    SELECT count(*)::integer FROM jsonb_array_elements(current_inventory->'activities') activity
    WHERE activity->>'kind' = 'schedule_c'
  );
  IF schedule_c_count <> (
       SELECT count(*)::integer FROM public.tax_businesses b
       WHERE b.tax_profile_id = target_profile_id AND b.tax_year = target_tax_year
         AND NOT EXISTS (
           SELECT 1 FROM public.tax_phase3_fact_intake_events e
           WHERE e.tax_profile_id = target_profile_id AND e.tax_year = target_tax_year
             AND e.supersedes_source_record_table = 'tax_businesses'
             AND e.supersedes_source_record_id = b.id
         )
     ) OR EXISTS (
       SELECT 1 FROM public.tax_businesses b
       WHERE b.tax_profile_id = target_profile_id AND b.tax_year = target_tax_year
         AND NOT EXISTS (
           SELECT 1 FROM public.tax_phase3_fact_intake_events e
           WHERE e.tax_profile_id = target_profile_id AND e.tax_year = target_tax_year
             AND e.supersedes_source_record_table = 'tax_businesses'
             AND e.supersedes_source_record_id = b.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(current_inventory->'activities') activity
           WHERE activity->>'kind' = 'schedule_c'
             AND activity->>'businessRecordId' = b.id::text
             AND (activity->>'businessRecordUpdatedAt')::timestamptz = b.updated_at
             AND activity->>'activityName' = b.business_name
             AND activity->>'recipient' = b.recipient
         )
     ) THEN
    RETURN false;
  END IF;

  source_crosswalk_count := jsonb_array_length(current_inventory->'sourceRecordCrosswalk');
  SELECT count(*)::integer INTO business_profile_count FROM public.business_profiles WHERE tax_profile_id = target_profile_id;
  SELECT count(*)::integer INTO rental_property_count FROM public.rental_properties WHERE tax_profile_id = target_profile_id;
  SELECT count(*)::integer INTO information_return_count FROM public.tax_1099_forms f
  WHERE f.tax_profile_id = target_profile_id
    AND NOT EXISTS (
      SELECT 1 FROM public.tax_phase3_fact_intake_events e
      WHERE e.tax_profile_id = target_profile_id AND e.tax_year = target_tax_year
        AND e.supersedes_source_record_table = 'tax_1099_forms'
        AND e.supersedes_source_record_id = f.id
    );
  IF source_crosswalk_count <> business_profile_count + rental_property_count + information_return_count
     OR (SELECT count(DISTINCT (entry->>'sourceTable') || ':' || (entry->>'sourceRecordId'))::integer
         FROM jsonb_array_elements(current_inventory->'sourceRecordCrosswalk') entry) <> source_crosswalk_count THEN
    RETURN false;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.business_profiles source_row
    WHERE source_row.tax_profile_id = target_profile_id
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(current_inventory->'sourceRecordCrosswalk') entry
        WHERE entry->>'sourceTable' = 'business_profiles'
          AND entry->>'sourceRecordId' = source_row.id::text
          AND (entry->>'sourceUpdatedAt')::timestamptz = source_row.updated_at
      )
  ) OR EXISTS (
    SELECT 1 FROM public.rental_properties source_row
    WHERE source_row.tax_profile_id = target_profile_id
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(current_inventory->'sourceRecordCrosswalk') entry
        WHERE entry->>'sourceTable' = 'rental_properties'
          AND entry->>'sourceRecordId' = source_row.id::text
          AND (entry->>'sourceUpdatedAt')::timestamptz = source_row.updated_at
      )
  ) OR EXISTS (
    SELECT 1 FROM public.tax_1099_forms source_row
    WHERE source_row.tax_profile_id = target_profile_id
      AND NOT EXISTS (
        SELECT 1 FROM public.tax_phase3_fact_intake_events e
        WHERE e.tax_profile_id = target_profile_id AND e.tax_year = target_tax_year
          AND e.supersedes_source_record_table = 'tax_1099_forms'
          AND e.supersedes_source_record_id = source_row.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(current_inventory->'sourceRecordCrosswalk') entry
        WHERE entry->>'sourceTable' = 'tax_1099_forms'
          AND entry->>'sourceRecordId' = source_row.id::text
          AND (entry->>'sourceUpdatedAt')::timestamptz = source_row.updated_at
      )
  ) THEN
    RETURN false;
  END IF;
  RETURN true;
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.phase3_schedule_f_inventory_sources_are_current(uuid, smallint, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.phase3_schedule_f_inventory_sources_are_current(uuid, smallint, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule_f_reported_facts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year smallint;
  document_owner_id uuid;
  document_checksum text;
  current_inventory_id uuid;
  current_inventory_sha256 text;
  current_inventory jsonb;
  farm_activity_matches boolean := false;
  expected_lines text[];
  cash_method_only text[] := ARRAY['1a','1b','1c','2','3a','3b','4a','4b','5a','5b','5c','6a','6b','6d','7','8'];
  accrual_method_only text[] := ARRAY['37','38a','38b','39a','39b','40a','40b','40c','41','42','43','44','45','46','47','48','49','50'];
  line_key text;
  line_value jsonb;
  line_status text;
  line_amount jsonb;
  description_key text;
  description_value jsonb;
  description_status text;
  crop_activity_code jsonb;
  crop_activity_name jsonb;
  recipient text;
  accounting_method text;
  deferral_election text;
BEGIN
  -- Inventory writes take this same lock before their snapshot reads.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));

  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR profile_owner_id <> NEW.created_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Schedule F reported facts must belong to the exact owner and tax-year profile.';
  END IF;

  IF NEW.reported_facts->>'schemaVersion' <> 'schedule-f-reported-facts-v1'
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts)) <> 15
     OR NOT (NEW.reported_facts ?& ARRAY[
       'schemaVersion','taxYear','farmActivityId','farmActivityName','recipient',
       'principalCropOrActivity','principalActivityCode','accountingMethod','materialParticipation',
       'required1099Payments','required1099Filing','cropInsuranceDeferralElection','investmentAtRisk',
       'reportedLineAmounts','line32Descriptions'
     ])
     OR NEW.reported_facts->>'taxYear' <> NEW.tax_year::text
     OR NEW.reported_facts->>'farmActivityId' <> NEW.farm_activity_id::text
     OR length(btrim(COALESCE(NEW.reported_facts->>'farmActivityName', ''))) NOT BETWEEN 1 AND 255
     OR COALESCE(NEW.reported_facts->>'recipient', '') NOT IN ('primary','spouse','unresolved')
     OR COALESCE(NEW.reported_facts->>'accountingMethod', '') NOT IN ('cash','accrual')
     OR COALESCE(NEW.reported_facts->>'materialParticipation', '') NOT IN ('yes','no','unresolved')
     OR COALESCE(NEW.reported_facts->>'required1099Payments', '') NOT IN ('yes','no','unresolved')
     OR COALESCE(NEW.reported_facts->>'required1099Filing', '') NOT IN ('yes','no','not_applicable','unresolved')
     OR COALESCE(NEW.reported_facts->>'investmentAtRisk', '') NOT IN ('all','some','blank','unresolved')
     OR jsonb_typeof(NEW.reported_facts->'reportedLineAmounts') <> 'object'
     OR jsonb_typeof(NEW.reported_facts->'line32Descriptions') <> 'object' THEN
    RAISE EXCEPTION 'Schedule F reported facts do not match the strict year-bound v1 contract.';
  END IF;

  crop_activity_name := NEW.reported_facts->'principalCropOrActivity';
  crop_activity_code := NEW.reported_facts->'principalActivityCode';
  IF (jsonb_typeof(crop_activity_name) NOT IN ('string','null'))
     OR (jsonb_typeof(crop_activity_name) = 'string' AND length(crop_activity_name #>> '{}') > 255)
     OR (jsonb_typeof(crop_activity_code) NOT IN ('string','null'))
     OR (jsonb_typeof(crop_activity_code) = 'string' AND (crop_activity_code #>> '{}') !~ '^\d{6}$') THEN
    RAISE EXCEPTION 'Schedule F principal activity fields have an invalid shape.';
  END IF;

  recipient := NEW.reported_facts->>'recipient';
  accounting_method := NEW.reported_facts->>'accountingMethod';
  deferral_election := NEW.reported_facts->>'cropInsuranceDeferralElection';
  IF (accounting_method = 'cash' AND deferral_election NOT IN ('checked','unchecked','unresolved'))
     OR (accounting_method = 'accrual' AND deferral_election <> 'not_applicable') THEN
    RAISE EXCEPTION 'Schedule F crop-insurance deferral status must match the selected accounting method.';
  END IF;

  IF NEW.tax_year = 2026 THEN
    expected_lines := ARRAY[
      '1a','1b','1c','2','3a','3b','4a','4b','5a','5b','5c','6a','6b','6d','7','8','9',
      '10','11','12','13','14','15','16','17','18','19','20','21a','21b','21c','22','23',
      '24a','24b','25','26','27','28','29','30','31','32a','32b','32c','32d','32e','32f','33','34',
      '37','38a','38b','39a','39b','40a','40b','40c','41','42','43','44','45','46','47','48','49','50'
    ];
  ELSE
    expected_lines := ARRAY[
      '1a','1b','1c','2','3a','3b','4a','4b','5a','5b','5c','6a','6b','6d','7','8','9',
      '10','11','12','13','14','15','16','17','18','19','20','21a','21b','22','23','24a','24b',
      '25','26','27','28','29','30','31','32a','32b','32c','32d','32e','32f','33','34',
      '37','38a','38b','39a','39b','40a','40b','40c','41','42','43','44','45','46','47','48','49','50'
    ];
  END IF;

  IF (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts->'reportedLineAmounts')) <> cardinality(expected_lines)
     OR EXISTS (SELECT 1 FROM unnest(expected_lines) AS expected(line) WHERE NOT (NEW.reported_facts->'reportedLineAmounts' ? expected.line)) THEN
    RAISE EXCEPTION 'Schedule F must explicitly preserve every amount line for this exact annual form.';
  END IF;

  FOR line_key, line_value IN SELECT key, value FROM jsonb_each(NEW.reported_facts->'reportedLineAmounts') LOOP
    IF NOT (line_key = ANY(expected_lines)) OR jsonb_typeof(line_value) <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(line_value)) <> 2 OR NOT (line_value ?& ARRAY['status','amountDollars']) THEN
      RAISE EXCEPTION 'Schedule F amount line has an unknown key or invalid line-entry shape.';
    END IF;
    line_status := line_value->>'status';
    line_amount := line_value->'amountDollars';
    IF line_status = 'reported' THEN
      IF jsonb_typeof(line_amount) <> 'number'
         OR (line_amount #>> '{}') !~ '^-?(0|[1-9][0-9]*)$'
         OR (line_amount #>> '{}')::numeric NOT BETWEEN -9007199254740991 AND 9007199254740991 THEN
        RAISE EXCEPTION 'Schedule F reported amounts must be safe whole-dollar integers.';
      END IF;
    ELSIF line_status IN ('blank','not_applicable','unresolved') THEN
      IF jsonb_typeof(line_amount) <> 'null' THEN
        RAISE EXCEPTION 'Blank, not-applicable, and unresolved Schedule F lines must not contain an amount.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Schedule F line status is not supported.';
    END IF;

    IF accounting_method = 'cash' AND line_key = ANY(accrual_method_only) THEN
      IF line_status <> 'not_applicable' THEN RAISE EXCEPTION 'Accrual-only Schedule F lines must be not applicable for cash method.'; END IF;
    ELSIF accounting_method = 'accrual' AND line_key = ANY(cash_method_only) THEN
      IF line_status <> 'not_applicable' THEN RAISE EXCEPTION 'Cash-only Schedule F lines must be not applicable for accrual method.'; END IF;
    ELSIF line_status = 'not_applicable' THEN
      RAISE EXCEPTION 'A Schedule F line applicable to the selected method cannot be not applicable.';
    END IF;
  END LOOP;

  IF (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts->'line32Descriptions')) <> 6
     OR EXISTS (
       SELECT 1 FROM unnest(ARRAY['32a','32b','32c','32d','32e','32f']) AS expected(line)
       WHERE NOT (NEW.reported_facts->'line32Descriptions' ? expected.line)
     ) THEN
    RAISE EXCEPTION 'Schedule F requires explicit descriptions for each line 32a through 32f.';
  END IF;
  FOR description_key, description_value IN SELECT key, value FROM jsonb_each(NEW.reported_facts->'line32Descriptions') LOOP
    IF description_key NOT IN ('32a','32b','32c','32d','32e','32f')
       OR jsonb_typeof(description_value) <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(description_value)) <> 2
       OR NOT (description_value ?& ARRAY['status','description']) THEN
      RAISE EXCEPTION 'Schedule F other-expense description has an invalid shape.';
    END IF;
    description_status := description_value->>'status';
    IF description_status = 'reported' THEN
      IF jsonb_typeof(description_value->'description') <> 'string'
         OR length(btrim(description_value->>'description')) NOT BETWEEN 1 AND 255 THEN
        RAISE EXCEPTION 'Reported Schedule F other-expense descriptions must contain 1 to 255 characters.';
      END IF;
    ELSIF description_status IN ('blank','unresolved') THEN
      IF jsonb_typeof(description_value->'description') <> 'null' THEN
        RAISE EXCEPTION 'Blank or unresolved Schedule F descriptions must not contain text.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Schedule F other-expense description status is not supported.';
    END IF;
  END LOOP;

  SELECT user_id, checksum_sha256 INTO document_owner_id, document_checksum
  FROM public.documents WHERE id = NEW.source_document_id;
  IF document_owner_id IS DISTINCT FROM profile_owner_id
     OR document_checksum IS DISTINCT FROM NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Schedule F source document must be owner-scoped and use its current immutable checksum.';
  END IF;

  IF NEW.tax_year IN (2025, 2026) THEN
    SELECT id, inventory_sha256, activity_inventory
      INTO current_inventory_id, current_inventory_sha256, current_inventory
    FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations
    WHERE tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year
    ORDER BY inventory_sequence DESC LIMIT 1;
    IF current_inventory_id IS NULL
       OR current_inventory_id IS DISTINCT FROM NEW.inventory_attestation_id
       OR current_inventory_sha256 IS DISTINCT FROM NEW.inventory_sha256
       OR current_inventory->>'schemaVersion' <> 'business-tip-inventory-v3' THEN
      RAISE EXCEPTION 'Schedule F facts must bind to the current v3 activity inventory.';
    END IF;
    IF NOT public.phase3_schedule_f_inventory_sources_are_current(
      NEW.tax_profile_id, NEW.tax_year, NEW.inventory_attestation_id, NEW.inventory_sha256
    ) THEN
      RAISE EXCEPTION 'Schedule F facts require a current v3 inventory whose Schedule C, business-profile, rental, and Form 1099 rows still match their recorded revisions.';
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM jsonb_array_elements(current_inventory->'activities') activity
      WHERE activity->>'activityId' = NEW.farm_activity_id::text
        AND activity->>'kind' = 'schedule_f'
        AND activity->>'activityName' = NEW.reported_facts->>'farmActivityName'
        AND activity->>'recipient' = recipient
    ) INTO farm_activity_matches;
    IF NOT farm_activity_matches THEN
      RAISE EXCEPTION 'Schedule F facts must match a farm activity in the exact current inventory.';
    END IF;
  ELSIF NEW.inventory_attestation_id IS NOT NULL OR NEW.inventory_sha256 IS NOT NULL THEN
    RAISE EXCEPTION '2024 Schedule F facts must not bind to a Schedule 1-A activity inventory.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase3_schedule_f_reported_fact_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Schedule F reported-fact statements are append-only.' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_schedule_f_reported_facts() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_tax_phase3_schedule_f_reported_fact_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_schedule_f_facts_validate
  BEFORE INSERT ON public.tax_phase3_schedule_f_reported_facts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_schedule_f_reported_facts();
CREATE TRIGGER tr_tax_phase3_schedule_f_facts_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_schedule_f_reported_facts
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_schedule_f_reported_fact_mutation();

ALTER TABLE public.tax_phase3_schedule_f_reported_facts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_schedule_f_reported_facts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_schedule_f_reported_facts TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_schedule_f_reported_facts TO service_role;
CREATE POLICY tax_phase3_schedule_f_facts_owner_select
  ON public.tax_phase3_schedule_f_reported_facts FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE TABLE public.tax_phase3_schedule_f_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  schedule_f_statement_id uuid NOT NULL REFERENCES public.tax_phase3_schedule_f_reported_facts(id) ON DELETE RESTRICT,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  farm_activity_id uuid NOT NULL,
  reported_facts_sha256 text NOT NULL CHECK (reported_facts_sha256 ~ '^[0-9a-f]{64}$'),
  observed_facts_sha256 text CHECK (observed_facts_sha256 IS NULL OR observed_facts_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  inventory_attestation_id uuid REFERENCES public.tax_phase2_schedule1a_business_tip_inventory_attestations(id) ON DELETE RESTRICT,
  inventory_sha256 text CHECK (inventory_sha256 IS NULL OR inventory_sha256 ~ '^[0-9a-f]{64}$'),
  source_page_start smallint NOT NULL CHECK (source_page_start BETWEEN 1 AND 300),
  source_page_end smallint NOT NULL CHECK (source_page_end BETWEEN source_page_start AND 300),
  review_outcome text NOT NULL CHECK (review_outcome IN ('reviewer_matches_source','reviewer_conflicts_with_source','reviewer_unable_to_reconcile')),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase3_schedule_f_review_observation_ck CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_facts_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_facts_sha256 = reported_facts_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_facts_sha256 IS NOT NULL AND observed_facts_sha256 IS DISTINCT FROM reported_facts_sha256)
  ),
  CONSTRAINT tax_phase3_schedule_f_review_inventory_ck CHECK (
    (tax_year = 2024 AND inventory_attestation_id IS NULL AND inventory_sha256 IS NULL)
    OR (tax_year IN (2025, 2026) AND inventory_attestation_id IS NOT NULL AND inventory_sha256 IS NOT NULL)
  )
);

CREATE INDEX tax_phase3_schedule_f_reviews_profile_year_idx
  ON public.tax_phase3_schedule_f_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase3_schedule_f_reviews_statement_idx
  ON public.tax_phase3_schedule_f_independent_reviews (schedule_f_statement_id, review_sequence DESC);

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule_f_independent_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  owner_id uuid;
  statement public.tax_phase3_schedule_f_reported_facts%ROWTYPE;
  latest_statement_id uuid;
  profile_year smallint;
  latest_inventory_id uuid;
  latest_inventory_sha256 text;
  latest_inventory jsonb;
  activity_matches boolean := false;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO owner_id, profile_year FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  SELECT * INTO statement FROM public.tax_phase3_schedule_f_reported_facts WHERE id = NEW.schedule_f_statement_id;
  IF owner_id IS NULL OR statement.id IS NULL OR profile_year <> NEW.tax_year
     OR owner_id = NEW.reviewed_by OR statement.created_by <> owner_id
     OR statement.tax_profile_id <> NEW.tax_profile_id OR statement.tax_year <> NEW.tax_year
     OR statement.farm_activity_id <> NEW.farm_activity_id
     OR statement.reported_facts_sha256 <> NEW.reported_facts_sha256
     OR statement.source_document_sha256 <> NEW.source_document_sha256
     OR statement.source_page_start <> NEW.source_page_start
     OR statement.source_page_end <> NEW.source_page_end
     OR statement.inventory_attestation_id IS DISTINCT FROM NEW.inventory_attestation_id
     OR statement.inventory_sha256 IS DISTINCT FROM NEW.inventory_sha256
     OR NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Schedule F independent review must bind to the exact owner statement and a different reviewer.';
  END IF;

  SELECT id INTO latest_statement_id
  FROM public.tax_phase3_schedule_f_reported_facts
  WHERE tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year AND farm_activity_id = NEW.farm_activity_id
  ORDER BY statement_sequence DESC LIMIT 1;
  IF latest_statement_id IS DISTINCT FROM NEW.schedule_f_statement_id THEN
    RAISE EXCEPTION 'Schedule F review must reference the current statement revision.';
  END IF;

  IF NEW.tax_year IN (2025, 2026) THEN
    SELECT id, inventory_sha256, activity_inventory INTO latest_inventory_id, latest_inventory_sha256, latest_inventory
    FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations
    WHERE tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year
    ORDER BY inventory_sequence DESC LIMIT 1;
    IF latest_inventory_id IS DISTINCT FROM NEW.inventory_attestation_id
       OR latest_inventory_sha256 IS DISTINCT FROM NEW.inventory_sha256
       OR latest_inventory->>'schemaVersion' <> 'business-tip-inventory-v3' THEN
      RAISE EXCEPTION 'Schedule F review must bind to the current v3 activity inventory.';
    END IF;
    IF NOT public.phase3_schedule_f_inventory_sources_are_current(
      NEW.tax_profile_id, NEW.tax_year, NEW.inventory_attestation_id, NEW.inventory_sha256
    ) THEN
      RAISE EXCEPTION 'Schedule F review requires a current v3 inventory whose source rows still match their recorded revisions.';
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM jsonb_array_elements(latest_inventory->'activities') activity
      WHERE activity->>'activityId' = NEW.farm_activity_id::text AND activity->>'kind' = 'schedule_f'
        AND activity->>'activityName' = statement.reported_facts->>'farmActivityName'
        AND activity->>'recipient' = statement.reported_facts->>'recipient'
    ) INTO activity_matches;
    IF NOT activity_matches THEN RAISE EXCEPTION 'Schedule F activity is no longer present in the current inventory.'; END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase3_schedule_f_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Schedule F independent reviews are append-only.' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_schedule_f_independent_review() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_tax_phase3_schedule_f_review_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_schedule_f_reviews_validate
  BEFORE INSERT ON public.tax_phase3_schedule_f_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_schedule_f_independent_review();
CREATE TRIGGER tr_tax_phase3_schedule_f_reviews_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_schedule_f_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_schedule_f_review_mutation();

ALTER TABLE public.tax_phase3_schedule_f_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_schedule_f_independent_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_schedule_f_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_schedule_f_independent_reviews TO service_role;
CREATE POLICY tax_phase3_schedule_f_reviews_owner_select
  ON public.tax_phase3_schedule_f_independent_reviews FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase3_schedule_f_reported_facts IS
  'Append-only year-specific Schedule F reported-line transcription bound to an owner document and, for 2025/2026, a current Schedule F activity in the v3 inventory. It is review-only and never authorizes calculation.';
COMMENT ON COLUMN public.tax_phase3_schedule_f_reported_facts.reported_facts_sha256 IS
  'SHA-256 digest of canonical normalized facts, tax profile, document checksum, and page range; it establishes revision identity only, not source truth or tax treatment.';
COMMENT ON TABLE public.tax_phase3_schedule_f_independent_reviews IS
  'Append-only tax-reviewer transcription comparison against an exact current Schedule F statement and private document; outcomes do not establish tax treatment or calculation eligibility.';

NOTIFY pgrst, 'reload schema';
COMMIT;
