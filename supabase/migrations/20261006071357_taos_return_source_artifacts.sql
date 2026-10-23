BEGIN;

-- A digest identifies the exact bytes uploaded to the private document bucket.
-- Existing rows stay NULL until an authenticated owner-scoped route hashes the
-- object stored for that document.
ALTER TABLE public.documents
  ADD COLUMN checksum_sha256 text;

ALTER TABLE public.documents
  ADD CONSTRAINT documents_checksum_sha256_shape
  CHECK (checksum_sha256 IS NULL OR checksum_sha256 ~ '^[0-9a-f]{64}$');

-- No current client flow updates document rows. Keeping owner clients from
-- setting an arbitrary first digest makes the upload endpoint the only normal
-- path that can establish a checksum.
REVOKE UPDATE ON TABLE public.documents FROM PUBLIC;
REVOKE UPDATE ON TABLE public.documents FROM anon;
REVOKE UPDATE ON TABLE public.documents FROM authenticated;
GRANT UPDATE (checksum_sha256) ON TABLE public.documents TO service_role;

CREATE OR REPLACE FUNCTION public.prevent_document_checksum_rewrite()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.checksum_sha256 IS NOT NULL
     AND NEW.checksum_sha256 IS DISTINCT FROM OLD.checksum_sha256 THEN
    RAISE EXCEPTION 'A stored document checksum cannot be changed once established.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_documents_checksum_immutable ON public.documents;
CREATE TRIGGER tr_documents_checksum_immutable
  BEFORE UPDATE OF checksum_sha256 ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.prevent_document_checksum_rewrite();

CREATE TABLE public.tax_return_source_artifacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  source_record_table text NOT NULL CHECK (source_record_table IN (
    'personal_profiles',
    'filing_profiles',
    'household_members',
    'income_sources',
    'business_profiles',
    'asset_records',
    'investment_accounts',
    'rental_properties',
    'deduction_preferences',
    'special_tax_situations',
    'tax_w2_records',
    'tax_businesses',
    'tax_1099_forms',
    'tax_business_receipts',
    'tax_business_expenses',
    'tax_business_vehicles',
    'tax_business_home_offices',
    'tax_business_assets',
    'tax_ira_contributions',
    'tax_hsa_contributions',
    'tax_student_loan_interest',
    'tax_self_employed_insurance',
    'tax_self_employed_retirement',
    'tax_educator_expenses',
    'tax_other_adjustments',
    'tax_medical_expenses',
    'tax_salt_facts',
    'tax_mortgage_interest',
    'tax_charitable_contributions',
    'tax_casualty_losses',
    'tax_investment_interest',
    'tax_other_itemized_deductions',
    'tax_itemized_return_facts',
    'tax_federal_credit_claim_inventory'
  )),
  source_record_id uuid NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN (
    'taxpayer_identity',
    'w2',
    '1099',
    'schedule_c',
    'adjustment',
    'itemized_deduction',
    'federal_credit',
    'other'
  )),
  page_locator text CHECK (page_locator IS NULL OR char_length(page_locator) BETWEEN 1 AND 160),
  sha256_at_link text NOT NULL CHECK (sha256_at_link ~ '^[0-9a-f]{64}$'),
  evidence_status text NOT NULL DEFAULT 'uploaded_needs_review'
    CHECK (evidence_status = 'uploaded_needs_review'),
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX tax_return_source_artifacts_unique_locator_idx
  ON public.tax_return_source_artifacts (
    tax_profile_id,
    tax_year,
    document_id,
    source_record_table,
    source_record_id,
    source_kind,
    (COALESCE(page_locator, ''))
  );
CREATE INDEX tax_return_source_artifacts_profile_year_idx
  ON public.tax_return_source_artifacts (tax_profile_id, tax_year, created_at DESC);
CREATE INDEX tax_return_source_artifacts_document_id_idx
  ON public.tax_return_source_artifacts (document_id);

CREATE OR REPLACE FUNCTION public.validate_tax_return_source_artifact()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_user_id uuid;
  profile_owner_id uuid;
  profile_year integer;
  document_owner uuid;
  document_checksum text;
  source_row_matches boolean := false;
BEGIN
  actor_user_id := CASE
    WHEN auth.role() = 'service_role' THEN NEW.created_by
    ELSE auth.uid()
  END;
  IF actor_user_id IS NULL OR NEW.created_by IS DISTINCT FROM actor_user_id THEN
    RAISE EXCEPTION 'Source-artifact creator must match the authenticated user.';
  END IF;

  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles
  WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR profile_owner_id <> actor_user_id
     OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Source-artifact tax year must match its tax profile.';
  END IF;

  SELECT user_id, checksum_sha256 INTO document_owner, document_checksum
  FROM public.documents
  WHERE id = NEW.document_id;
  IF document_owner IS NULL OR document_owner <> actor_user_id THEN
    RAISE EXCEPTION 'Source artifact must reference a document owned by the authenticated user.';
  END IF;
  IF document_checksum IS NULL OR document_checksum <> NEW.sha256_at_link THEN
    RAISE EXCEPTION 'Source-artifact digest must match the immutable document checksum.';
  END IF;

  IF NEW.source_kind = 'taxpayer_identity'
     AND NEW.source_record_table NOT IN ('personal_profiles', 'filing_profiles', 'household_members') THEN
    RAISE EXCEPTION 'Identity evidence must link to a persisted taxpayer or household profile row.';
  ELSIF NEW.source_kind = 'w2'
     AND NEW.source_record_table NOT IN ('income_sources', 'tax_w2_records') THEN
    RAISE EXCEPTION 'W-2 evidence must link to a persisted wage or Form W-2 row.';
  ELSIF NEW.source_kind = '1099' AND NEW.source_record_table <> 'tax_1099_forms' THEN
    RAISE EXCEPTION '1099 evidence must link to a persisted Form 1099 row.';
  ELSIF NEW.source_kind = 'schedule_c'
     AND NEW.source_record_table NOT IN (
       'tax_businesses', 'tax_1099_forms', 'tax_business_receipts',
       'tax_business_expenses', 'tax_business_vehicles',
       'tax_business_home_offices', 'tax_business_assets'
     ) THEN
    RAISE EXCEPTION 'Schedule C evidence must link to a persisted business or Schedule C fact row.';
  ELSIF NEW.source_kind = 'adjustment'
     AND NEW.source_record_table NOT IN (
       'tax_ira_contributions', 'tax_hsa_contributions', 'tax_student_loan_interest',
       'tax_self_employed_insurance', 'tax_self_employed_retirement',
       'tax_educator_expenses', 'tax_other_adjustments'
     ) THEN
    RAISE EXCEPTION 'Adjustment evidence must link to a persisted adjustment fact row.';
  ELSIF NEW.source_kind = 'itemized_deduction'
     AND NEW.source_record_table NOT IN (
       'tax_medical_expenses', 'tax_salt_facts', 'tax_mortgage_interest',
       'tax_charitable_contributions', 'tax_casualty_losses',
       'tax_investment_interest', 'tax_other_itemized_deductions', 'tax_itemized_return_facts'
     ) THEN
    RAISE EXCEPTION 'Itemized-deduction evidence must link to a persisted Schedule A fact row.';
  ELSIF NEW.source_kind = 'federal_credit'
     AND NEW.source_record_table <> 'tax_federal_credit_claim_inventory' THEN
    RAISE EXCEPTION 'Federal-credit evidence must link to a persisted Phase 6 claim row.';
  END IF;

  IF NEW.source_record_table IN (
    'personal_profiles', 'filing_profiles', 'household_members',
    'business_profiles', 'asset_records', 'investment_accounts',
    'rental_properties', 'deduction_preferences', 'special_tax_situations'
  ) THEN
    EXECUTE format(
      'SELECT EXISTS (
         SELECT 1 FROM public.%I r
         JOIN public.tax_profiles p ON p.id = r.tax_profile_id
         WHERE r.id = $1 AND r.tax_profile_id = $2 AND p.user_id = $3 AND p.tax_year = $4
       )', NEW.source_record_table
    ) INTO source_row_matches USING NEW.source_record_id, NEW.tax_profile_id, actor_user_id, NEW.tax_year;
  ELSIF NEW.source_record_table = 'income_sources' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.income_sources r
      JOIN public.tax_profiles p ON p.id = r.tax_profile_id
      WHERE r.id = NEW.source_record_id AND r.tax_profile_id = NEW.tax_profile_id
        AND p.user_id = actor_user_id AND p.tax_year = NEW.tax_year
        AND r.tax_year_earned = NEW.tax_year
    ) INTO source_row_matches;
  ELSIF NEW.source_record_table = 'tax_w2_records' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.tax_w2_records r
      JOIN public.income_sources i ON i.id = r.income_source_id
      JOIN public.tax_profiles p ON p.id = r.tax_profile_id
      WHERE r.id = NEW.source_record_id AND r.tax_profile_id = NEW.tax_profile_id
        AND i.tax_profile_id = NEW.tax_profile_id AND i.tax_year_earned = NEW.tax_year
        AND p.user_id = actor_user_id AND p.tax_year = NEW.tax_year
    ) INTO source_row_matches;
  ELSIF NEW.source_record_table = 'tax_businesses' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.tax_businesses r
      JOIN public.tax_profiles p ON p.id = r.tax_profile_id
      WHERE r.id = NEW.source_record_id AND r.tax_profile_id = NEW.tax_profile_id
        AND r.tax_year = NEW.tax_year AND p.user_id = actor_user_id AND p.tax_year = NEW.tax_year
    ) INTO source_row_matches;
  ELSIF NEW.source_record_table IN (
    'tax_1099_forms', 'tax_business_receipts', 'tax_business_expenses',
    'tax_business_vehicles', 'tax_business_home_offices', 'tax_business_assets'
  ) THEN
    EXECUTE format(
      'SELECT EXISTS (
         SELECT 1 FROM public.%I r
         JOIN public.tax_businesses b ON b.id = r.business_id AND b.tax_profile_id = r.tax_profile_id
         JOIN public.tax_profiles p ON p.id = r.tax_profile_id
         WHERE r.id = $1 AND r.tax_profile_id = $2 AND b.tax_year = $3
           AND p.user_id = $4 AND p.tax_year = $3
       )', NEW.source_record_table
    ) INTO source_row_matches USING NEW.source_record_id, NEW.tax_profile_id, NEW.tax_year, actor_user_id;
  ELSE
    EXECUTE format(
      'SELECT EXISTS (
         SELECT 1 FROM public.%I r
         JOIN public.tax_profiles p ON p.id = r.tax_profile_id
         WHERE r.id = $1 AND r.tax_profile_id = $2 AND r.tax_year = $3
           AND p.user_id = $4 AND p.tax_year = $3
       )', NEW.source_record_table
    ) INTO source_row_matches USING NEW.source_record_id, NEW.tax_profile_id, NEW.tax_year, actor_user_id;
  END IF;

  IF NOT COALESCE(source_row_matches, false) THEN
    RAISE EXCEPTION 'Source artifact must link to a fact row in the same owner-scoped tax profile and tax year.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER tr_tax_return_source_artifacts_validate
  BEFORE INSERT ON public.tax_return_source_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_return_source_artifact();

ALTER TABLE public.tax_return_source_artifacts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tax_return_source_artifacts FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_return_source_artifacts FROM anon;
REVOKE ALL ON TABLE public.tax_return_source_artifacts FROM authenticated;
GRANT SELECT ON TABLE public.tax_return_source_artifacts TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_return_source_artifacts TO service_role;

CREATE POLICY tax_return_source_artifacts_select
  ON public.tax_return_source_artifacts
  FOR SELECT TO authenticated
  USING (
    (SELECT app_private.can_access_tax_profile(tax_profile_id))
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_id AND d.user_id = auth.uid()
    )
  );

COMMENT ON COLUMN public.documents.checksum_sha256 IS
  'SHA-256 of the exact private-storage object bytes; null for existing documents until rehashed; immutable after first set.';
COMMENT ON TABLE public.tax_return_source_artifacts IS
  'Append-only owner-scoped links from exact persisted fact rows to uploaded source documents. Hashes establish byte identity only; uploads remain unreviewed and do not verify any return fact or authorize calculations.';
COMMENT ON COLUMN public.tax_return_source_artifacts.evidence_status IS
  'Database-fixed uploaded_needs_review status; the authenticated Data API is SELECT-only and the server route is the only application writer; no upload or digest verifies a tax fact.';

NOTIFY pgrst, 'reload schema';

COMMIT;
