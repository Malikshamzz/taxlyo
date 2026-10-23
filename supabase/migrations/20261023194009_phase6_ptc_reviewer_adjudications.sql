BEGIN;

-- Stores tax-reviewer adjudication facts separately from taxpayer-reported
-- Form 1095-A values and field-by-field source comparisons.
CREATE TABLE public.tax_phase6_ptc_reviewer_adjudications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year = 2025),
  source_review_digest text NOT NULL CHECK (source_review_digest ~ '^[0-9a-f]{64}$'),
  adjudicated_facts jsonb NOT NULL CHECK (jsonb_typeof(adjudicated_facts) = 'object'),
  adjudicated_facts_sha256 text NOT NULL CHECK (adjudicated_facts_sha256 ~ '^[0-9a-f]{64}$'),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase6_ptc_reviewer_adjudications_payload_size_check
    CHECK (octet_length(adjudicated_facts::text) <= 262144)
);

CREATE INDEX tax_phase6_ptc_reviewer_adjudications_profile_year_idx
  ON public.tax_phase6_ptc_reviewer_adjudications (tax_profile_id, tax_year, review_sequence DESC);

CREATE OR REPLACE FUNCTION public.validate_tax_phase6_ptc_reviewer_adjudication()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year integer;
  reviewer_metadata jsonb;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles
  WHERE id = NEW.tax_profile_id;

  IF profile_owner_id IS NULL OR profile_owner_id = NEW.reviewed_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'PTC adjudication requires the exact owner, a different reviewer, and the matching tax year.';
  END IF;

  SELECT raw_app_meta_data INTO reviewer_metadata
  FROM auth.users
  WHERE id = NEW.reviewed_by;

  IF COALESCE(reviewer_metadata->>'role', '') <> 'tax-reviewer'
     OR NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'PTC adjudication requires the separately assigned tax-reviewer role.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER tr_tax_phase6_ptc_reviewer_adjudications_validate
  BEFORE INSERT ON public.tax_phase6_ptc_reviewer_adjudications
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase6_ptc_reviewer_adjudication();

ALTER TABLE public.tax_phase6_ptc_reviewer_adjudications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase6_ptc_reviewer_adjudications FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_phase6_ptc_reviewer_adjudications FROM anon;
REVOKE ALL ON TABLE public.tax_phase6_ptc_reviewer_adjudications FROM authenticated;
REVOKE ALL ON TABLE public.tax_phase6_ptc_reviewer_adjudications FROM service_role;
GRANT SELECT, INSERT ON TABLE public.tax_phase6_ptc_reviewer_adjudications TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.tax_phase6_ptc_reviewer_adjudications_review_sequence_seq TO service_role;

COMMENT ON TABLE public.tax_phase6_ptc_reviewer_adjudications IS
  'Append-only 2025 PTC tax-reviewer adjudications bound by an internal digest to current taxpayer-reported claims and their independent source comparisons. Rows remain review evidence and do not authorize a filing calculation.';
COMMENT ON COLUMN public.tax_phase6_ptc_reviewer_adjudications.source_review_digest IS
  'Internal SHA-256 snapshot digest of the current PTC claim reports, latest valid independent field comparisons, and linked artifact checksum metadata.';
COMMENT ON COLUMN public.tax_phase6_ptc_reviewer_adjudications.adjudicated_facts_sha256 IS
  'SHA-256 digest of canonical adjudicated_facts JSON, verified by the server when the row is loaded.';

NOTIFY pgrst, 'reload schema';

COMMIT;
