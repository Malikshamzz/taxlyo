BEGIN;

-- Require a fresh v3 inventory. V1/V2 snapshots remain readable as history but are stale for review.
CREATE OR REPLACE FUNCTION public.validate_phase2_schedule1a_business_tip_inventory()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year smallint;
  source_user_id uuid;
  source_checksum text;
  activity jsonb;
  crosswalk_record jsonb;
  activity_count integer;
  crosswalk_count integer;
  activity_kind text;
  activity_id uuid;
  business_id uuid;
  business_updated_at timestamptz;
  source_id uuid;
  source_updated_at timestamptz;
  persisted_source_updated_at timestamptz;
  source_table text;
  disposition text;
  tip_amount jsonb;
  business_profile_count integer;
  rental_property_count integer;
  information_return_count integer;
  schedule_c_count integer;
BEGIN
  -- Acquire the same per-profile lock as source-write triggers before reading
  -- any profile or source rows, so the full snapshot is serialized.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
    FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR NEW.tax_year NOT IN (2025, 2026)
     OR profile_year <> NEW.tax_year OR NEW.created_by <> profile_owner_id THEN
    RAISE EXCEPTION 'Business-tip activity inventory must be created by the owner for the exact 2025 or 2026 profile.';
  END IF;
  IF NOT NEW.attests_complete_inventory
     OR NEW.activity_inventory->>'schemaVersion' <> 'business-tip-inventory-v3'
     OR jsonb_typeof(NEW.activity_inventory->'activities') <> 'array'
     OR jsonb_typeof(NEW.activity_inventory->'sourceRecordCrosswalk') <> 'array'
     OR NOT (NEW.activity_inventory ?& ARRAY['schemaVersion', 'activities', 'sourceRecordCrosswalk'])
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.activity_inventory)) <> 3 THEN
    RAISE EXCEPTION 'Business-tip activity inventory requires the v3 complete-inventory and current-source crosswalk.';
  END IF;

  activity_count := jsonb_array_length(NEW.activity_inventory->'activities');
  crosswalk_count := jsonb_array_length(NEW.activity_inventory->'sourceRecordCrosswalk');
  IF activity_count > 100 OR crosswalk_count > 500 THEN
    RAISE EXCEPTION 'Business-tip inventory exceeds its bounded activity or source-record limit.';
  END IF;

  FOR activity IN SELECT value FROM jsonb_array_elements(NEW.activity_inventory->'activities') LOOP
    IF jsonb_typeof(activity) <> 'object'
       OR NOT (activity ?& ARRAY['activityId', 'kind', 'businessRecordId', 'businessRecordUpdatedAt', 'activityName', 'recipient', 'reportedTipIncomeCents'])
       OR (SELECT count(*) FROM jsonb_object_keys(activity)) <> 7
       OR jsonb_typeof(activity->'activityId') <> 'string'
       OR jsonb_typeof(activity->'kind') <> 'string'
       OR jsonb_typeof(activity->'activityName') <> 'string'
       OR length(btrim(activity->>'activityName')) NOT BETWEEN 1 AND 255
       OR COALESCE(activity->>'recipient', '') NOT IN ('primary', 'spouse', 'unresolved') THEN
      RAISE EXCEPTION 'Business-tip v2 activities require a unique identity, name, and explicit recipient state.';
    END IF;
    BEGIN
      activity_id := (activity->>'activityId')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Business-tip activity identity must be a UUID.';
    END;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(NEW.activity_inventory->'activities') prior(value)
      WHERE prior.value->>'activityId' = activity->>'activityId'
        AND prior.value <> activity
    ) THEN
      RAISE EXCEPTION 'Business-tip activity identities must be unique.';
    END IF;

    activity_kind := activity->>'kind';
    IF activity_kind NOT IN ('schedule_c', 'schedule_e_rental', 'schedule_e_royalty', 'schedule_e_other', 'schedule_f', 'other_business_activity') THEN
      RAISE EXCEPTION 'Business-tip activity inventory contains an unsupported activity type.';
    END IF;
    tip_amount := activity->'reportedTipIncomeCents';
    IF NOT (activity ? 'reportedTipIncomeCents') OR NOT (activity ? 'businessRecordId') THEN
      RAISE EXCEPTION 'Business-tip inventory must preserve each nullable amount and business-row identity explicitly.';
    END IF;
    IF jsonb_typeof(tip_amount) <> 'null'
       AND (jsonb_typeof(tip_amount) <> 'number'
         OR (tip_amount #>> '{}') !~ '^(0|[1-9][0-9]*)$'
         OR (tip_amount #>> '{}')::numeric > 9007199254740991) THEN
      RAISE EXCEPTION 'Business-tip inventory amounts must be null or safe nonnegative whole cents.';
    END IF;
    IF activity_kind = 'schedule_c' THEN
      IF jsonb_typeof(activity->'businessRecordId') <> 'string'
         OR jsonb_typeof(activity->'businessRecordUpdatedAt') <> 'string' THEN
        RAISE EXCEPTION 'Each Schedule C inventory activity must identify its exact persisted business row revision.';
      END IF;
      BEGIN
        business_id := (activity->>'businessRecordId')::uuid;
        business_updated_at := (activity->>'businessRecordUpdatedAt')::timestamptz;
      EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format THEN
        RAISE EXCEPTION 'Schedule C business identity and revision timestamp must be valid.';
      END;
      IF NOT EXISTS (
        SELECT 1 FROM public.tax_businesses b
        WHERE b.id = business_id AND b.tax_profile_id = NEW.tax_profile_id
          AND b.tax_year = NEW.tax_year
          AND b.business_name = activity->>'activityName'
          AND b.recipient = activity->>'recipient'
          AND b.updated_at = business_updated_at
          AND NOT EXISTS (
            SELECT 1 FROM public.tax_phase3_fact_intake_events e
            WHERE e.tax_profile_id = NEW.tax_profile_id AND e.tax_year = NEW.tax_year
              AND e.supersedes_source_record_table = 'tax_businesses'
              AND e.supersedes_source_record_id = b.id
          )
      ) THEN
        RAISE EXCEPTION 'Schedule C inventory activity must reference the current exact-profile business row revision.';
      END IF;
    ELSIF COALESCE(activity->>'businessRecordId', '') <> ''
       OR jsonb_typeof(activity->'businessRecordUpdatedAt') <> 'null' THEN
      RAISE EXCEPTION 'Only Schedule C activities may reference a persisted Schedule C business row revision.';
    END IF;
  END LOOP;

  IF (SELECT count(DISTINCT value->>'activityId') FROM jsonb_array_elements(NEW.activity_inventory->'activities')) <> activity_count THEN
    RAISE EXCEPTION 'Business-tip activity identities must be unique.';
  END IF;
  SELECT count(*)::integer INTO schedule_c_count
    FROM jsonb_array_elements(NEW.activity_inventory->'activities') item
    WHERE item->>'kind' = 'schedule_c';
  IF schedule_c_count <> (
    SELECT count(*)::integer FROM public.tax_businesses b
    WHERE b.tax_profile_id = NEW.tax_profile_id AND b.tax_year = NEW.tax_year
      AND NOT EXISTS (
        SELECT 1 FROM public.tax_phase3_fact_intake_events e
        WHERE e.tax_profile_id = NEW.tax_profile_id AND e.tax_year = NEW.tax_year
          AND e.supersedes_source_record_table = 'tax_businesses'
          AND e.supersedes_source_record_id = b.id
      )
  ) OR schedule_c_count <> (
    SELECT count(DISTINCT value->>'businessRecordId')::integer
    FROM jsonb_array_elements(NEW.activity_inventory->'activities')
    WHERE value->>'kind' = 'schedule_c'
  ) THEN
    RAISE EXCEPTION 'Business-tip inventory must include every current exact-profile Schedule C business exactly once.';
  END IF;

  FOR crosswalk_record IN SELECT value FROM jsonb_array_elements(NEW.activity_inventory->'sourceRecordCrosswalk') LOOP
    IF jsonb_typeof(crosswalk_record) <> 'object'
       OR NOT (crosswalk_record ?& ARRAY['sourceTable', 'sourceRecordId', 'sourceUpdatedAt', 'disposition', 'activityId', 'reason'])
       OR (SELECT count(*) FROM jsonb_object_keys(crosswalk_record)) <> 6
       OR COALESCE(crosswalk_record->>'sourceTable', '') NOT IN ('business_profiles', 'rental_properties', 'tax_1099_forms')
       OR jsonb_typeof(crosswalk_record->'sourceRecordId') <> 'string'
       OR jsonb_typeof(crosswalk_record->'sourceUpdatedAt') <> 'string'
       OR COALESCE(crosswalk_record->>'disposition', '') NOT IN ('represented', 'not_applicable') THEN
      RAISE EXCEPTION 'Source crosswalk entries require an exact table, row, and explicit disposition.';
    END IF;
    source_table := crosswalk_record->>'sourceTable';
    BEGIN
      source_id := (crosswalk_record->>'sourceRecordId')::uuid;
      source_updated_at := (crosswalk_record->>'sourceUpdatedAt')::timestamptz;
    EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format THEN
      RAISE EXCEPTION 'Source identity and revision timestamp must be valid.';
    END;
    disposition := crosswalk_record->>'disposition';
    IF disposition = 'represented' THEN
      IF jsonb_typeof(crosswalk_record->'activityId') <> 'string'
         OR jsonb_typeof(crosswalk_record->'reason') <> 'null' THEN
        RAISE EXCEPTION 'Represented profile records must link an activity and cannot include an exclusion reason.';
      END IF;
      BEGIN
        activity_id := (crosswalk_record->>'activityId')::uuid;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Crosswalk activity identity must be a UUID.';
      END;
      IF NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(NEW.activity_inventory->'activities') item
        WHERE item->>'activityId' = activity_id::text
      ) THEN
        RAISE EXCEPTION 'A represented profile record must link to an activity in this inventory.';
      END IF;
    ELSE
      IF jsonb_typeof(crosswalk_record->'activityId') <> 'null'
         OR jsonb_typeof(crosswalk_record->'reason') <> 'string'
         OR length(btrim(crosswalk_record->>'reason')) NOT BETWEEN 1 AND 500 THEN
        RAISE EXCEPTION 'A not-applicable profile record requires a reason and cannot link to an activity.';
      END IF;
    END IF;

    IF source_table = 'business_profiles' THEN
      SELECT p.updated_at INTO persisted_source_updated_at FROM public.business_profiles p
        WHERE p.id = source_id AND p.tax_profile_id = NEW.tax_profile_id;
      IF persisted_source_updated_at IS DISTINCT FROM source_updated_at THEN
        RAISE EXCEPTION 'Business-profile crosswalk row must match the current exact-profile record revision.';
      END IF;
    ELSIF source_table = 'rental_properties' THEN
      SELECT p.updated_at INTO persisted_source_updated_at FROM public.rental_properties p
        WHERE p.id = source_id AND p.tax_profile_id = NEW.tax_profile_id;
      IF persisted_source_updated_at IS DISTINCT FROM source_updated_at THEN
        RAISE EXCEPTION 'Rental-property crosswalk row must match the current exact-profile record revision.';
      END IF;
    ELSE
      SELECT f.updated_at INTO persisted_source_updated_at FROM public.tax_1099_forms f
        WHERE f.id = source_id AND f.tax_profile_id = NEW.tax_profile_id
          AND NOT EXISTS (
            SELECT 1 FROM public.tax_phase3_fact_intake_events e
            WHERE e.tax_profile_id = NEW.tax_profile_id AND e.tax_year = NEW.tax_year
              AND e.supersedes_source_record_table = 'tax_1099_forms'
              AND e.supersedes_source_record_id = f.id
          );
      IF persisted_source_updated_at IS DISTINCT FROM source_updated_at THEN
        RAISE EXCEPTION 'Form 1099 crosswalk row must match the current exact-profile record revision.';
      END IF;
    END IF;
  END LOOP;

  IF (SELECT count(DISTINCT (value->>'sourceTable') || ':' || (value->>'sourceRecordId'))
      FROM jsonb_array_elements(NEW.activity_inventory->'sourceRecordCrosswalk')) <> crosswalk_count THEN
    RAISE EXCEPTION 'Each profile-source record may appear in the crosswalk only once.';
  END IF;
  SELECT count(*)::integer INTO business_profile_count
    FROM public.business_profiles WHERE tax_profile_id = NEW.tax_profile_id;
  SELECT count(*)::integer INTO rental_property_count
    FROM public.rental_properties WHERE tax_profile_id = NEW.tax_profile_id;
  SELECT count(*)::integer INTO information_return_count
    FROM public.tax_1099_forms f
    WHERE f.tax_profile_id = NEW.tax_profile_id
      AND NOT EXISTS (
        SELECT 1 FROM public.tax_phase3_fact_intake_events e
        WHERE e.tax_profile_id = NEW.tax_profile_id AND e.tax_year = NEW.tax_year
          AND e.supersedes_source_record_table = 'tax_1099_forms'
          AND e.supersedes_source_record_id = f.id
      );
  IF business_profile_count <> (
    SELECT count(*)::integer FROM jsonb_array_elements(NEW.activity_inventory->'sourceRecordCrosswalk')
    WHERE value->>'sourceTable' = 'business_profiles'
  ) OR rental_property_count <> (
    SELECT count(*)::integer FROM jsonb_array_elements(NEW.activity_inventory->'sourceRecordCrosswalk')
    WHERE value->>'sourceTable' = 'rental_properties'
  ) OR information_return_count <> (
    SELECT count(*)::integer FROM jsonb_array_elements(NEW.activity_inventory->'sourceRecordCrosswalk')
    WHERE value->>'sourceTable' = 'tax_1099_forms'
  ) THEN
    RAISE EXCEPTION 'The crosswalk must account for every current business-profile, rental-property, and Form 1099 record exactly once.';
  END IF;

  SELECT user_id, checksum_sha256 INTO source_user_id, source_checksum
    FROM public.documents WHERE id = NEW.source_document_id;
  IF source_user_id IS DISTINCT FROM profile_owner_id
     OR source_checksum IS DISTINCT FROM NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Business-tip inventory evidence must use the owner’s current source-document checksum.';
  END IF;
  RETURN NEW;
END;
$$;
-- Source writes and attestations serialize on a per-profile transaction lock.
-- The lock trigger is SECURITY INVOKER and does not grant update privileges to
-- service_role or bypass row-level security.
CREATE OR REPLACE FUNCTION public.lock_phase2_schedule1a_inventory_profile_sources()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  profile_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'tax_profiles' THEN
    profile_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  ELSE
    profile_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.tax_profile_id ELSE NEW.tax_profile_id END;
  END IF;

  IF profile_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(profile_id::text, 0));
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.lock_phase2_schedule1a_inventory_profile_sources() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lock_phase2_schedule1a_inventory_profile_sources() TO authenticated, service_role;

DROP TRIGGER IF EXISTS tr_tax_profiles_phase2_inventory_lock ON public.tax_profiles;
CREATE TRIGGER tr_tax_profiles_phase2_inventory_lock
  BEFORE UPDATE OR DELETE ON public.tax_profiles
  FOR EACH ROW EXECUTE FUNCTION public.lock_phase2_schedule1a_inventory_profile_sources();

DROP TRIGGER IF EXISTS tr_tax_businesses_phase2_inventory_lock ON public.tax_businesses;
CREATE TRIGGER tr_tax_businesses_phase2_inventory_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.tax_businesses
  FOR EACH ROW EXECUTE FUNCTION public.lock_phase2_schedule1a_inventory_profile_sources();

DROP TRIGGER IF EXISTS tr_business_profiles_phase2_inventory_lock ON public.business_profiles;
CREATE TRIGGER tr_business_profiles_phase2_inventory_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.business_profiles
  FOR EACH ROW EXECUTE FUNCTION public.lock_phase2_schedule1a_inventory_profile_sources();

DROP TRIGGER IF EXISTS tr_rental_properties_phase2_inventory_lock ON public.rental_properties;
CREATE TRIGGER tr_rental_properties_phase2_inventory_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.rental_properties
  FOR EACH ROW EXECUTE FUNCTION public.lock_phase2_schedule1a_inventory_profile_sources();

DROP TRIGGER IF EXISTS tr_tax_1099_forms_phase2_inventory_lock ON public.tax_1099_forms;
CREATE TRIGGER tr_tax_1099_forms_phase2_inventory_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.tax_1099_forms
  FOR EACH ROW EXECUTE FUNCTION public.lock_phase2_schedule1a_inventory_profile_sources();

DROP TRIGGER IF EXISTS tr_phase3_intake_events_phase2_inventory_lock ON public.tax_phase3_fact_intake_events;
CREATE TRIGGER tr_phase3_intake_events_phase2_inventory_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.tax_phase3_fact_intake_events
  FOR EACH ROW EXECUTE FUNCTION public.lock_phase2_schedule1a_inventory_profile_sources();

REVOKE ALL ON FUNCTION public.validate_phase2_schedule1a_business_tip_inventory() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validate_phase2_schedule1a_business_tip_inventory() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;

