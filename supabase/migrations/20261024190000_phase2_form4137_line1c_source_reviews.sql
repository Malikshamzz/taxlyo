BEGIN;

-- Keep the Form 4137 line 1(c) amount comparison separate from EIN identity
-- checks. Every saved employer row is compared, including an explicit zero.
CREATE TABLE public.tax_phase2_form4137_line1c_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year IN (2024, 2025, 2026)),
  recipient_fact_id uuid NOT NULL REFERENCES public.tax_form_4137_recipient_facts(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE RESTRICT,
  recipient text NOT NULL CHECK (recipient IN ('primary', 'spouse')),
  employer_id text NOT NULL CHECK (char_length(btrim(employer_id)) BETWEEN 1 AND 180),
  reported_value_sha256 text NOT NULL CHECK (reported_value_sha256 ~ '^[0-9a-f]{64}$'),
  observed_value_sha256 text CHECK (observed_value_sha256 IS NULL OR observed_value_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page smallint NOT NULL CHECK (source_page BETWEEN 1 AND 300),
  review_outcome text NOT NULL CHECK (review_outcome IN (
    'reviewer_matches_source', 'reviewer_conflicts_with_source', 'reviewer_unable_to_reconcile'
  )),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase2_form4137_line1c_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_value_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source'
      AND observed_value_sha256 IS NOT NULL
      AND observed_value_sha256 = reported_value_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_value_sha256 IS NOT NULL
      AND observed_value_sha256 <> reported_value_sha256)
  )
);

CREATE INDEX tax_phase2_form4137_line1c_profile_year_idx
  ON public.tax_phase2_form4137_line1c_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase2_form4137_line1c_employer_idx
  ON public.tax_phase2_form4137_line1c_independent_reviews
    (tax_profile_id, tax_year, recipient_fact_id, employer_id, review_sequence DESC);

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_form4137_line1c_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  owner_user_id uuid;
  profile_year integer;
  fact_matches boolean := false;
  source_matches boolean := false;
BEGIN
  SELECT p.user_id, p.tax_year INTO owner_user_id, profile_year
  FROM public.tax_profiles p
  WHERE p.id = NEW.tax_profile_id;
  IF owner_user_id IS NULL OR profile_year <> NEW.tax_year OR owner_user_id = NEW.reviewed_by THEN
    RAISE EXCEPTION 'Form 4137 line 1(c) review requires another reviewer and the exact owner tax-year profile.';
  END IF;
  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Form 4137 line 1(c) review requires the tax-reviewer role.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_form_4137_recipient_facts r
    CROSS JOIN LATERAL jsonb_array_elements(r.employers) AS employer(value)
    WHERE r.id = NEW.recipient_fact_id
      AND r.tax_profile_id = NEW.tax_profile_id
      AND r.tax_year = NEW.tax_year
      AND r.recipient = NEW.recipient
      AND employer.value->>'employerId' = NEW.employer_id
  ) INTO fact_matches;
  IF NOT fact_matches THEN
    RAISE EXCEPTION 'Form 4137 line 1(c) review must bind to the exact saved employer row.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id
      AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'tax_form_4137_recipient_facts'
      AND a.source_record_id = NEW.recipient_fact_id
      AND a.source_kind = 'form_4137_employer_identity'
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = owner_user_id
      AND d.user_id = owner_user_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO source_matches;
  IF NOT source_matches THEN
    RAISE EXCEPTION 'Form 4137 line 1(c) review must use the owner’s current checksum-matched Form 4137 source.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_form4137_line1c_review()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_form4137_line1c_review_validate
  BEFORE INSERT ON public.tax_phase2_form4137_line1c_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_form4137_line1c_review();

CREATE OR REPLACE FUNCTION public.reject_tax_phase2_form4137_line1c_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Form 4137 line 1(c) reviews are append-only.';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_tax_phase2_form4137_line1c_review_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_form4137_line1c_review_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_form4137_line1c_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase2_form4137_line1c_review_mutation();

ALTER TABLE public.tax_phase2_form4137_line1c_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_form4137_line1c_independent_reviews
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_form4137_line1c_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_form4137_line1c_independent_reviews TO service_role;
CREATE POLICY tax_phase2_form4137_line1c_reviews_select
  ON public.tax_phase2_form4137_line1c_independent_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase2_form4137_line1c_independent_reviews IS
  'Append-only digest-only independent comparisons of every saved Form 4137 employer line 1(c) amount, including zero, to the exact checksum-linked source for tax years 2024-2026. Matches establish transcription only.';

COMMIT;
