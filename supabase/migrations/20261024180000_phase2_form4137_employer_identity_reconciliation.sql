BEGIN;

-- A Form 4137 row is keyed to the employer EIN. Preserve that identity as a
-- separately source-reviewed relationship to each active W-2 employer row.
ALTER TABLE public.tax_return_source_artifacts
  DROP CONSTRAINT tax_return_source_artifacts_source_kind_check,
  ADD CONSTRAINT tax_return_source_artifacts_source_kind_check
    CHECK (source_kind IN (
      'taxpayer_identity', 'w2', 'w2_qualified_tip', '1099', 'schedule_c', 'adjustment',
      'itemized_deduction', 'federal_credit', 'form_8919', 'form_4137_qualified_tip',
      'form_4137_employer_identity', 'schedule1a_magi', 'other'
    ));

CREATE OR REPLACE FUNCTION public.validate_tax_form_4137_qualified_tip_source_artifact()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  actor_user_id uuid;
  source_row_matches boolean := false;
BEGIN
  actor_user_id := CASE
    WHEN current_user = 'service_role' THEN NEW.created_by
    ELSE (SELECT auth.uid())
  END;

  IF NEW.source_record_table = 'tax_form_4137_recipient_facts' THEN
    IF NEW.source_kind = 'form_4137_qualified_tip' AND NEW.tax_year NOT IN (2025, 2026) THEN
      RAISE EXCEPTION 'Form 4137 qualified-tip evidence is limited to the separate 2025 or draft-only 2026 source category.';
    END IF;
    IF NEW.source_kind NOT IN ('form_4137_qualified_tip', 'form_4137_employer_identity') THEN
      RAISE EXCEPTION 'Form 4137 recipient facts require a supported Form 4137 evidence category.';
    END IF;
    SELECT EXISTS (
      SELECT 1
      FROM public.tax_form_4137_recipient_facts r
      JOIN public.tax_profiles p ON p.id = r.tax_profile_id
      WHERE r.id = NEW.source_record_id
        AND r.tax_profile_id = NEW.tax_profile_id
        AND r.tax_year = NEW.tax_year
        AND p.tax_year = NEW.tax_year
        AND p.user_id = actor_user_id
    ) INTO source_row_matches;
    IF NOT source_row_matches THEN
      RAISE EXCEPTION 'Form 4137 evidence must link to the authenticated owner’s exact recipient facts row and year.';
    END IF;
  ELSIF NEW.source_kind IN ('form_4137_qualified_tip', 'form_4137_employer_identity') THEN
    RAISE EXCEPTION 'Form 4137 evidence must link to a recipient facts row.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE UNIQUE INDEX tax_form4137_employer_identity_single_source_per_fact_idx
  ON public.tax_return_source_artifacts (tax_year, source_record_id)
  WHERE source_record_table = 'tax_form_4137_recipient_facts'
    AND source_kind = 'form_4137_employer_identity';

CREATE TABLE public.tax_phase2_form4137_employer_identity_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year IN (2024, 2025, 2026)),
  recipient_fact_id uuid NOT NULL REFERENCES public.tax_form_4137_recipient_facts(id) ON DELETE CASCADE,
  w2_record_id uuid NOT NULL REFERENCES public.tax_w2_records(id) ON DELETE CASCADE,
  form4137_source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE RESTRICT,
  w2_source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE RESTRICT,
  recipient text NOT NULL CHECK (recipient IN ('primary', 'spouse')),
  employer_id text NOT NULL CHECK (char_length(btrim(employer_id)) BETWEEN 1 AND 180),
  reported_w2_ein_sha256 text NOT NULL CHECK (reported_w2_ein_sha256 ~ '^[0-9a-f]{64}$'),
  observed_w2_ein_sha256 text CHECK (observed_w2_ein_sha256 IS NULL OR observed_w2_ein_sha256 ~ '^[0-9a-f]{64}$'),
  observed_form4137_ein_sha256 text CHECK (observed_form4137_ein_sha256 IS NULL OR observed_form4137_ein_sha256 ~ '^[0-9a-f]{64}$'),
  form4137_source_document_sha256 text NOT NULL CHECK (form4137_source_document_sha256 ~ '^[0-9a-f]{64}$'),
  w2_source_document_sha256 text NOT NULL CHECK (w2_source_document_sha256 ~ '^[0-9a-f]{64}$'),
  form4137_source_page smallint NOT NULL CHECK (form4137_source_page BETWEEN 1 AND 300),
  w2_source_page smallint NOT NULL CHECK (w2_source_page BETWEEN 1 AND 300),
  review_outcome text NOT NULL CHECK (review_outcome IN (
    'reviewer_matches_source', 'reviewer_conflicts_with_source', 'reviewer_unable_to_reconcile'
  )),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase2_form4137_employer_identity_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile'
      AND observed_w2_ein_sha256 IS NULL AND observed_form4137_ein_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source'
      AND observed_w2_ein_sha256 = reported_w2_ein_sha256
      AND observed_form4137_ein_sha256 = reported_w2_ein_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND (observed_w2_ein_sha256 IS DISTINCT FROM reported_w2_ein_sha256
        OR observed_form4137_ein_sha256 IS DISTINCT FROM reported_w2_ein_sha256))
  )
);

CREATE INDEX tax_phase2_form4137_employer_identity_profile_year_idx
  ON public.tax_phase2_form4137_employer_identity_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase2_form4137_employer_identity_employer_idx
  ON public.tax_phase2_form4137_employer_identity_reviews (
    tax_profile_id, tax_year, recipient_fact_id, w2_record_id, form4137_source_artifact_id, review_sequence DESC
  );

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_form4137_employer_identity_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  owner_user_id uuid;
  profile_year integer;
  form4137_matches boolean := false;
  w2_matches boolean := false;
  form_source_matches boolean := false;
  w2_source_matches boolean := false;
BEGIN
  SELECT p.user_id, p.tax_year INTO owner_user_id, profile_year
  FROM public.tax_profiles p
  WHERE p.id = NEW.tax_profile_id;
  IF owner_user_id IS NULL OR profile_year <> NEW.tax_year OR owner_user_id = NEW.reviewed_by THEN
    RAISE EXCEPTION 'Independent Form 4137 employer identity review requires another reviewer and the exact owner tax-year profile.';
  END IF;
  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Independent Form 4137 employer identity review requires the tax-reviewer role.';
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
  ) INTO form4137_matches;
  IF NOT form4137_matches THEN
    RAISE EXCEPTION 'Form 4137 employer identity review must bind to a saved employer row.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_w2_records w
    WHERE w.id = NEW.w2_record_id
      AND w.tax_profile_id = NEW.tax_profile_id
      AND w.recipient = NEW.recipient
      AND w.employer_id = NEW.employer_id
      AND w.employer_ein ~ '^[0-9]{9}$'
      AND NOT EXISTS (SELECT 1 FROM public.tax_w2_records replacement WHERE replacement.corrects_w2_id = w.id)
  ) INTO w2_matches;
  IF NOT w2_matches THEN
    RAISE EXCEPTION 'Form 4137 employer identity review must bind to one active W-2 row with a saved nine-digit EIN.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.form4137_source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'tax_form_4137_recipient_facts'
      AND a.source_record_id = NEW.recipient_fact_id
      AND a.source_kind = 'form_4137_employer_identity'
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = owner_user_id AND d.user_id = owner_user_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.form4137_source_document_sha256
  ) INTO form_source_matches;
  IF NOT form_source_matches THEN
    RAISE EXCEPTION 'Form 4137 employer identity review must use the owner’s checksum-matched linked Form 4137 source.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.w2_source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'tax_w2_records'
      AND a.source_record_id = NEW.w2_record_id
      AND a.source_kind = 'w2'
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = owner_user_id AND d.user_id = owner_user_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.w2_source_document_sha256
  ) INTO w2_source_matches;
  IF NOT w2_source_matches THEN
    RAISE EXCEPTION 'Form 4137 employer identity review must use the owner’s checksum-matched linked W-2 source.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_form4137_employer_identity_review()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_form4137_employer_identity_validate
  BEFORE INSERT ON public.tax_phase2_form4137_employer_identity_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_form4137_employer_identity_review();

CREATE OR REPLACE FUNCTION public.reject_tax_phase2_form4137_employer_identity_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Form 4137 employer identity reviews are append-only.';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_tax_phase2_form4137_employer_identity_review_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_form4137_employer_identity_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_form4137_employer_identity_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase2_form4137_employer_identity_review_mutation();

ALTER TABLE public.tax_phase2_form4137_employer_identity_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_form4137_employer_identity_reviews
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_form4137_employer_identity_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_form4137_employer_identity_reviews TO service_role;
CREATE POLICY tax_phase2_form4137_employer_identity_reviews_select
  ON public.tax_phase2_form4137_employer_identity_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase2_form4137_employer_identity_reviews IS
  'Append-only independent comparisons of the employer EIN shown on an active W-2 and the corresponding Form 4137 row for tax years 2024-2026. Digests only; matching does not establish complete form accuracy or authorize filing.';

COMMIT;
