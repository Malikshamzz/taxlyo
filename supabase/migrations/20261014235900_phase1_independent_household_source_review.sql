BEGIN;

-- A separate tax-reviewer comparison ledger for Phase 1 household facts.
-- It records observed source values by digest and never promotes a fact.
CREATE TABLE public.tax_phase1_household_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  household_member_id uuid NOT NULL REFERENCES public.household_members(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  source_field text NOT NULL CHECK (source_field IN (
    'relationship', 'date_of_birth', 'tax_citizenship_status', 'tax_is_blind', 'date_of_death',
    'was_alive_at_tax_year_end', 'qualifying_child_residency_exception', 'qualifying_child_placement_type',
    'qualifying_child_placement_date', 'residency_nights_since_placement',
    'qualifying_child_required_hospital_stay', 'qualifying_child_hospital_first_night',
    'qualifying_child_first_night_home_after_hospital', 'qualifying_child_hospital_nights_with_taxpayer',
    'qualifying_child_would_have_resided_but_for_hospitalization',
    'qualifying_child_tiebreaker_nights_with_taxpayer', 'qualifying_child_other_claimants_inventory_complete',
    'is_taxpayer_biological_or_adoptive_parent', 'is_spouse_biological_or_adoptive_parent',
    'residency_nights_with_taxpayer', 'full_time_student_months', 'is_permanently_and_totally_disabled',
    'gross_income_cents', 'total_support_cents', 'support_provided_by_taxpayer_cents',
    'support_provided_by_member_cents', 'filed_joint_return', 'joint_return_only_for_refund',
    'relationship_valid_under_local_law', 'is_qualifying_child_of_another_taxpayer',
    'is_designated_claimant_under_multiple_support_agreement'
  )),
  reported_value_sha256 text NOT NULL CHECK (reported_value_sha256 ~ '^[0-9a-f]{64}$'),
  observed_value_sha256 text CHECK (observed_value_sha256 IS NULL OR observed_value_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page smallint CHECK (source_page IS NULL OR source_page BETWEEN 1 AND 300),
  review_outcome text NOT NULL CHECK (review_outcome IN (
    'reviewer_matches_source',
    'reviewer_conflicts_with_source',
    'reviewer_unable_to_reconcile'
  )),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase1_household_independent_reviews_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_value_sha256 IS NULL)
    OR (review_outcome IN ('reviewer_matches_source', 'reviewer_conflicts_with_source') AND observed_value_sha256 IS NOT NULL)
  )
);

CREATE INDEX tax_phase1_household_independent_reviews_profile_year_idx
  ON public.tax_phase1_household_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase1_household_independent_reviews_member_field_idx
  ON public.tax_phase1_household_independent_reviews (
    tax_profile_id, tax_year, household_member_id, source_field, source_artifact_id, review_sequence DESC
  );
CREATE INDEX tax_phase1_household_independent_reviews_artifact_idx
  ON public.tax_phase1_household_independent_reviews (source_artifact_id);

CREATE OR REPLACE FUNCTION public.validate_tax_phase1_household_independent_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year integer;
  reviewer_metadata jsonb;
  member_profile_id uuid;
  artifact_matches boolean := false;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles
  WHERE id = NEW.tax_profile_id;

  SELECT tax_profile_id INTO member_profile_id
  FROM public.household_members
  WHERE id = NEW.household_member_id;

  IF profile_owner_id IS NULL OR member_profile_id IS DISTINCT FROM NEW.tax_profile_id
     OR profile_owner_id = NEW.reviewed_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Independent Phase 1 review requires a different reviewer and the exact owner tax-year household row.';
  END IF;

  SELECT raw_app_meta_data INTO reviewer_metadata
  FROM auth.users
  WHERE id = NEW.reviewed_by;

  IF COALESCE(reviewer_metadata->>'role', '') <> 'tax-reviewer' OR NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Independent Phase 1 review requires the separately assigned tax-reviewer role.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id
      AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'household_members'
      AND a.source_record_id = NEW.household_member_id
      AND a.source_kind IN ('taxpayer_identity', 'other')
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = profile_owner_id
      AND d.user_id = profile_owner_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;

  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Independent Phase 1 review must use the immutable document linked to this owner, household row, and year.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER tr_tax_phase1_household_independent_reviews_validate
  BEFORE INSERT ON public.tax_phase1_household_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase1_household_independent_review();

ALTER TABLE public.tax_phase1_household_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase1_household_independent_reviews FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_phase1_household_independent_reviews FROM anon;
REVOKE ALL ON TABLE public.tax_phase1_household_independent_reviews FROM authenticated;
REVOKE ALL ON TABLE public.tax_phase1_household_independent_reviews FROM service_role;
GRANT SELECT ON TABLE public.tax_phase1_household_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase1_household_independent_reviews TO service_role;

CREATE POLICY tax_phase1_household_independent_reviews_select
  ON public.tax_phase1_household_independent_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase1_household_independent_reviews IS
  'Append-only Phase 1 source comparisons by a separately assigned tax reviewer. Digests preserve reported and observed scalar values without storing the source transcription; comparisons do not establish eligibility, tax treatment, or calculation permission.';
COMMENT ON COLUMN public.tax_phase1_household_independent_reviews.reported_value_sha256 IS
  'Digest of the exact persisted household field value at review time; a later edit makes the comparison stale.';
COMMENT ON COLUMN public.tax_phase1_household_independent_reviews.observed_value_sha256 IS
  'Digest of the scalar the reviewer transcribed from the linked private source document; the raw observation is not copied into the audit ledger.';

NOTIFY pgrst, 'reload schema';

COMMIT;
