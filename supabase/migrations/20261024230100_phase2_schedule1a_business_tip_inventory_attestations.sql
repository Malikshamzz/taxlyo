BEGIN;

-- The inventory is a review-only taxpayer attestation. It does not certify
-- that the taxpayer has disclosed every activity or authorize a calculation.
CREATE TABLE public.tax_phase2_schedule1a_business_tip_inventory_attestations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year IN (2025, 2026)),
  activity_inventory jsonb NOT NULL CHECK (jsonb_typeof(activity_inventory) = 'object'),
  inventory_sha256 text NOT NULL CHECK (inventory_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE RESTRICT,
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  attests_complete_inventory boolean NOT NULL CHECK (attests_complete_inventory),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tax_phase2_schedule1a_business_tip_inventory_profile_year_idx
  ON public.tax_phase2_schedule1a_business_tip_inventory_attestations
    (tax_profile_id, tax_year, inventory_sequence DESC);

CREATE OR REPLACE FUNCTION public.validate_phase2_schedule1a_business_tip_inventory()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year smallint;
  source_user_id uuid;
  source_checksum text;
  activity jsonb;
  activity_count integer;
  activity_kind text;
  business_id uuid;
  tip_amount jsonb;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
    FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR NEW.tax_year NOT IN (2025, 2026)
     OR profile_year <> NEW.tax_year OR NEW.created_by <> profile_owner_id THEN
    RAISE EXCEPTION 'Business-tip activity inventory must be created by the owner for the exact 2025 or 2026 profile.';
  END IF;
  IF NOT NEW.attests_complete_inventory
     OR NEW.activity_inventory->>'schemaVersion' <> 'business-tip-inventory-v1'
     OR jsonb_typeof(NEW.activity_inventory->'activities') <> 'array'
     OR NOT (NEW.activity_inventory ?& ARRAY['schemaVersion', 'activities'])
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.activity_inventory)) <> 2 THEN
    RAISE EXCEPTION 'Business-tip activity inventory requires the versioned complete-inventory attestation.';
  END IF;

  activity_count := jsonb_array_length(NEW.activity_inventory->'activities');
  IF activity_count > 100 THEN
    RAISE EXCEPTION 'Business-tip activity inventory cannot contain more than 100 activities.';
  END IF;
  FOR activity IN SELECT value FROM jsonb_array_elements(NEW.activity_inventory->'activities') LOOP
    IF jsonb_typeof(activity) <> 'object'
       OR NOT (activity ?& ARRAY['kind', 'businessRecordId', 'activityName', 'recipient', 'reportedTipIncomeCents'])
       OR (SELECT count(*) FROM jsonb_object_keys(activity)) <> 5
       OR jsonb_typeof(activity->'kind') <> 'string'
       OR jsonb_typeof(activity->'activityName') <> 'string'
       OR length(btrim(activity->>'activityName')) NOT BETWEEN 1 AND 255
       OR COALESCE(activity->>'recipient', '') NOT IN ('primary', 'spouse', 'unresolved') THEN
      RAISE EXCEPTION 'Business-tip inventory activities require a name and a resolved or explicitly unresolved recipient.';
    END IF;
    activity_kind := activity->>'kind';
    IF activity_kind NOT IN ('schedule_c', 'schedule_e_rental', 'schedule_e_royalty', 'schedule_e_other', 'schedule_f', 'other_business_activity') THEN
      RAISE EXCEPTION 'Business-tip activity inventory contains an unsupported activity type.';
    END IF;
    tip_amount := activity->'reportedTipIncomeCents';
    IF NOT (activity ? 'reportedTipIncomeCents')
       OR NOT (activity ? 'businessRecordId') THEN
      RAISE EXCEPTION 'Business-tip inventory must preserve each nullable amount and business-row identity explicitly.';
    END IF;
    IF jsonb_typeof(tip_amount) <> 'null'
       AND (jsonb_typeof(tip_amount) <> 'number'
         OR (tip_amount #>> '{}') !~ '^(0|[1-9][0-9]*)$'
         OR (tip_amount #>> '{}')::numeric > 9007199254740991) THEN
      RAISE EXCEPTION 'Business-tip inventory amounts must be null or safe nonnegative whole cents.';
    END IF;
    IF activity_kind = 'schedule_c' THEN
      IF jsonb_typeof(activity->'businessRecordId') <> 'string' THEN
        RAISE EXCEPTION 'Each Schedule C inventory activity must identify its exact persisted business row.';
      END IF;
      BEGIN
        business_id := (activity->>'businessRecordId')::uuid;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Schedule C business identity must be a UUID.';
      END;
      IF NOT EXISTS (
        SELECT 1 FROM public.tax_businesses b
        WHERE b.id = business_id AND b.tax_profile_id = NEW.tax_profile_id
          AND b.tax_year = NEW.tax_year
          AND b.business_name = activity->>'activityName'
          AND b.recipient = activity->>'recipient'
      ) THEN
        RAISE EXCEPTION 'Schedule C inventory activity must reference a business row for this exact profile and tax year.';
      END IF;
    ELSIF COALESCE(activity->>'businessRecordId', '') <> '' THEN
      RAISE EXCEPTION 'Only Schedule C activities may reference a persisted Schedule C business row.';
    END IF;
  END LOOP;

  SELECT user_id, checksum_sha256 INTO source_user_id, source_checksum
    FROM public.documents WHERE id = NEW.source_document_id;
  IF source_user_id IS DISTINCT FROM profile_owner_id
     OR source_checksum IS DISTINCT FROM NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Business-tip inventory evidence must use the owner’s current source-document checksum.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_phase2_schedule1a_business_tip_inventory_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Business-tip activity inventory attestations are append-only.' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_phase2_schedule1a_business_tip_inventory()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_phase2_schedule1a_business_tip_inventory_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_phase2_schedule1a_business_tip_inventory_validate
  BEFORE INSERT ON public.tax_phase2_schedule1a_business_tip_inventory_attestations
  FOR EACH ROW EXECUTE FUNCTION public.validate_phase2_schedule1a_business_tip_inventory();
CREATE TRIGGER tr_phase2_schedule1a_business_tip_inventory_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_schedule1a_business_tip_inventory_attestations
  FOR EACH ROW EXECUTE FUNCTION public.reject_phase2_schedule1a_business_tip_inventory_mutation();

CREATE TABLE public.tax_phase2_schedule1a_business_tip_inventory_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  inventory_attestation_id uuid NOT NULL REFERENCES public.tax_phase2_schedule1a_business_tip_inventory_attestations(id) ON DELETE RESTRICT,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE RESTRICT,
  tax_year smallint NOT NULL CHECK (tax_year IN (2025, 2026)),
  inventory_sha256 text NOT NULL CHECK (inventory_sha256 ~ '^[0-9a-f]{64}$'),
  observed_inventory_sha256 text CHECK (observed_inventory_sha256 IS NULL OR observed_inventory_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page_start smallint NOT NULL CHECK (source_page_start BETWEEN 1 AND 300),
  source_page_end smallint NOT NULL CHECK (source_page_end BETWEEN source_page_start AND 300),
  review_outcome text NOT NULL CHECK (review_outcome IN (
    'reviewer_matches_source', 'reviewer_conflicts_with_source', 'reviewer_unable_to_reconcile'
  )),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_s1a_business_tip_inv_observation_ck CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_inventory_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_inventory_sha256 = inventory_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_inventory_sha256 IS NOT NULL AND observed_inventory_sha256 IS DISTINCT FROM inventory_sha256)
  )
);

CREATE INDEX tax_s1a_btip_inv_reviews_profile_year_idx
  ON public.tax_phase2_schedule1a_business_tip_inventory_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_s1a_btip_inv_review_attestation_idx
  ON public.tax_phase2_schedule1a_business_tip_inventory_reviews (inventory_attestation_id, review_sequence DESC);

CREATE OR REPLACE FUNCTION public.validate_phase2_schedule1a_business_tip_inventory_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  attestation public.tax_phase2_schedule1a_business_tip_inventory_attestations%ROWTYPE;
  profile_owner_id uuid;
  document_user_id uuid;
  current_checksum text;
BEGIN
  SELECT * INTO attestation FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations
    WHERE id = NEW.inventory_attestation_id;
  SELECT user_id INTO profile_owner_id FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  SELECT user_id, checksum_sha256 INTO document_user_id, current_checksum
    FROM public.documents WHERE id = attestation.source_document_id;
  IF attestation.id IS NULL OR attestation.tax_profile_id <> NEW.tax_profile_id
     OR attestation.tax_year <> NEW.tax_year OR attestation.inventory_sha256 <> NEW.inventory_sha256
     OR attestation.source_document_sha256 <> NEW.source_document_sha256
     OR profile_owner_id IS NULL OR NEW.reviewed_by = profile_owner_id
     OR document_user_id IS DISTINCT FROM profile_owner_id
     OR current_checksum IS DISTINCT FROM attestation.source_document_sha256 THEN
    RAISE EXCEPTION 'Independent business-tip inventory review must bind the current exact owner, year, attestation, and source checksum.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_phase2_schedule1a_business_tip_inventory_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Business-tip activity inventory reviews are append-only.' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_phase2_schedule1a_business_tip_inventory_review()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_phase2_schedule1a_business_tip_inventory_review_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_phase2_schedule1a_business_tip_inventory_review_validate
  BEFORE INSERT ON public.tax_phase2_schedule1a_business_tip_inventory_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_phase2_schedule1a_business_tip_inventory_review();
CREATE TRIGGER tr_phase2_schedule1a_business_tip_inventory_reviews_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_schedule1a_business_tip_inventory_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_phase2_schedule1a_business_tip_inventory_review_mutation();

ALTER TABLE public.tax_phase2_schedule1a_business_tip_inventory_attestations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_phase2_schedule1a_business_tip_inventory_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_attestations FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_attestations TO authenticated;
GRANT SELECT ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_attestations TO service_role;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_reviews TO service_role;
CREATE POLICY tax_phase2_schedule1a_business_tip_inventory_owner_select
  ON public.tax_phase2_schedule1a_business_tip_inventory_attestations
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));
CREATE POLICY tax_s1a_btip_inv_reviews_owner_select
  ON public.tax_phase2_schedule1a_business_tip_inventory_reviews
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_attestations IS
  'Append-only 2025 or draft 2026 owner attestation listing Schedule C, E, F, and other business activities and reported business tips. A matching tax-reviewer comparison confirms only the submitted inventory transcription; it does not prove no activity was omitted, determine eligibility, or authorize calculation.';
COMMENT ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_reviews IS
  'Append-only independent comparison of a taxpayer-attested Schedule C/E/F business-tip activity inventory with its owner-uploaded source document. Digest-only; no tax calculation authority.';

NOTIFY pgrst, 'reload schema';
COMMIT;
