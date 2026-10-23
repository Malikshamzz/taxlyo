BEGIN;

-- Persist reviewer-only HOH/QSS findings separately from taxpayer-reported
-- household facts and source-transcription comparisons.
CREATE TABLE public.tax_phase1_kidnapping_status_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  household_member_id uuid NOT NULL REFERENCES public.household_members(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  status_kind text NOT NULL CHECK (status_kind IN ('head_of_household', 'qualifying_surviving_spouse')),
  finding text NOT NULL CHECK (finding IN (
    'would_have_qualified',
    'would_not_have_qualified',
    'unable_to_determine'
  )),
  facts_sha256 text NOT NULL CHECK (facts_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page smallint CHECK (source_page IS NULL OR source_page BETWEEN 1 AND 300),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tax_phase1_kidnapping_status_reviews_profile_year_idx
  ON public.tax_phase1_kidnapping_status_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase1_kidnapping_status_reviews_member_status_idx
  ON public.tax_phase1_kidnapping_status_reviews (
    tax_profile_id, tax_year, household_member_id, status_kind, review_sequence DESC
  );
CREATE INDEX tax_phase1_kidnapping_status_reviews_artifact_idx
  ON public.tax_phase1_kidnapping_status_reviews (source_artifact_id);

CREATE OR REPLACE FUNCTION public.validate_tax_phase1_kidnapping_status_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year integer;
  reviewer_metadata jsonb;
  member_profile_id uuid;
  member_exception text;
  member_kidnapping_facts jsonb;
  artifact_matches boolean := false;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles
  WHERE id = NEW.tax_profile_id;

  SELECT tax_profile_id, qualifying_child_residency_exception, qualifying_child_kidnapping_facts
  INTO member_profile_id, member_exception, member_kidnapping_facts
  FROM public.household_members
  WHERE id = NEW.household_member_id;

  IF profile_owner_id IS NULL OR member_profile_id IS DISTINCT FROM NEW.tax_profile_id
     OR profile_owner_id = NEW.reviewed_by OR profile_year <> NEW.tax_year
     OR member_exception IS DISTINCT FROM 'kidnapping'
     OR jsonb_typeof(member_kidnapping_facts) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Kidnapping status review requires the exact owner, tax year, and a reported kidnapping household row.';
  END IF;

  SELECT raw_app_meta_data INTO reviewer_metadata
  FROM auth.users
  WHERE id = NEW.reviewed_by;

  IF COALESCE(reviewer_metadata->>'role', '') <> 'tax-reviewer' OR NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Kidnapping status review requires the separately assigned tax-reviewer role.';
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
    RAISE EXCEPTION 'Kidnapping status review must identify an immutable source linked to this owner, household row, and year.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER tr_tax_phase1_kidnapping_status_reviews_validate
  BEFORE INSERT ON public.tax_phase1_kidnapping_status_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase1_kidnapping_status_review();

ALTER TABLE public.tax_phase1_kidnapping_status_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase1_kidnapping_status_reviews FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_phase1_kidnapping_status_reviews FROM anon;
REVOKE ALL ON TABLE public.tax_phase1_kidnapping_status_reviews FROM authenticated;
REVOKE ALL ON TABLE public.tax_phase1_kidnapping_status_reviews FROM service_role;
GRANT SELECT ON TABLE public.tax_phase1_kidnapping_status_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase1_kidnapping_status_reviews TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.tax_phase1_kidnapping_status_reviews_review_sequence_seq TO service_role;

CREATE POLICY tax_phase1_kidnapping_status_reviews_select
  ON public.tax_phase1_kidnapping_status_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase1_kidnapping_status_reviews IS
  'Append-only, separate tax-reviewer findings for the kidnapped-child HOH and QSS status-specific child tests. Findings are bound to the complete current family-fact digest and exact linked source bytes.';
COMMENT ON COLUMN public.tax_phase1_kidnapping_status_reviews.facts_sha256 IS
  'Digest of the canonical persisted Phase 1 family facts at adjudication time; any later fact edit makes this status finding stale.';
COMMENT ON COLUMN public.tax_phase1_kidnapping_status_reviews.source_document_sha256 IS
  'Immutable checksum of the private source bytes opened by the separate tax reviewer.';

NOTIFY pgrst, 'reload schema';

COMMIT;
