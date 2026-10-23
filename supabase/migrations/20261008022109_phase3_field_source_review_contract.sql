BEGIN;

CREATE TABLE public.tax_phase3_fact_source_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  source_record_table text NOT NULL CHECK (source_record_table IN (
    'tax_businesses',
    'tax_1099_forms',
    'tax_business_receipts',
    'tax_business_expenses',
    'tax_business_vehicles',
    'tax_business_home_offices',
    'tax_business_assets'
  )),
  source_record_id uuid NOT NULL,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  source_field text NOT NULL CHECK (
    (source_record_table = 'tax_businesses' AND source_field IN (
      'business_name', 'entity_type', 'activity_type', 'principal_activity_code', 'accounting_method',
      'is_specified_service_trade_or_business', 'uses_agricultural_or_horticultural_cooperative'
    )) OR
    (source_record_table = 'tax_1099_forms' AND source_field IN (
      'payer_name', 'form_type', 'recipient', 'reporting_status', 'corrects_form_id',
      'nec_box1_nonemployee_compensation_cents', 'nec_box4_federal_income_tax_withheld_cents',
      'k_box1a_gross_amount_cents', 'k_box4_federal_income_tax_withheld_cents',
      'misc_box1_rents_cents', 'misc_box2_royalties_cents', 'misc_box3_other_income_cents',
      'misc_box4_federal_income_tax_withheld_cents', 'payment_processor_fees_cents', 'nominee_amount_cents'
    )) OR
    (source_record_table = 'tax_business_receipts' AND source_field IN (
      'gross_sales_or_receipts_cents', 'returns_and_allowances_cents', 'chargebacks_cents',
      'unreported_cash_receipts_cents', 'payment_platform_gross_cents',
      'payment_platform_fees_deducted_cents', 'nominee_distributions_cents',
      'cost_of_goods_sold_cents', 'other_business_income_cents'
    )) OR
    (source_record_table = 'tax_business_expenses' AND source_field IN (
      'category', 'description', 'gross_amount_cents', 'business_use_percentage',
      'deductible_amount_cents', 'payment_source', 'documentation_verified',
      'is_personal_disallowed', 'capitalization_required'
    )) OR
    (source_record_table = 'tax_business_vehicles' AND source_field IN (
      'vehicle_description', 'date_placed_in_service', 'calculation_method', 'business_miles',
      'commuting_miles', 'personal_miles', 'documentation_verified',
      'actual_fuel_repairs_insurance_cents', 'actual_depreciation_cents',
      'disposition_date', 'sale_proceeds_cents'
    )) OR
    (source_record_table = 'tax_business_home_offices' AND source_field IN (
      'calculation_method', 'office_square_footage', 'total_home_square_footage',
      'is_exclusive_use', 'is_regular_use', 'is_principal_place_of_business',
      'direct_expenses_cents', 'indirect_utilities_insurance_cents',
      'indirect_rent_mortgage_cents', 'prior_year_carryforward_cents'
    )) OR
    (source_record_table = 'tax_business_assets' AND source_field IN (
      'asset_description', 'asset_type', 'date_placed_in_service', 'cost_basis_cents',
      'business_use_percentage', 'is_de_minimis_safe_harbor', 'section_179_elected_cents',
      'bonus_depreciation_claimed', 'bonus_depreciation_rate_percent', 'recovery_period_years',
      'depreciation_method', 'prior_depreciation_cents', 'disposition_date',
      'sale_proceeds_cents', 'section_1245_recapture_cents'
    ))
  ),
  fact_value_sha256 text NOT NULL CHECK (fact_value_sha256 ~ '^[0-9a-f]{64}$'),
  review_outcome text NOT NULL CHECK (review_outcome IN (
    'taxpayer_matches_source', 'taxpayer_conflicts_with_source', 'taxpayer_unable_to_reconcile'
  )),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tax_phase3_fact_source_reviews_profile_year_idx
  ON public.tax_phase3_fact_source_reviews (tax_profile_id, tax_year, created_at DESC);
CREATE INDEX tax_phase3_fact_source_reviews_fact_digest_idx
  ON public.tax_phase3_fact_source_reviews (
    tax_profile_id, tax_year, source_record_table, source_record_id, source_field, fact_value_sha256
  );
CREATE INDEX tax_phase3_fact_source_reviews_artifact_idx
  ON public.tax_phase3_fact_source_reviews (source_artifact_id);
CREATE INDEX tax_phase3_fact_source_reviews_reviewer_idx
  ON public.tax_phase3_fact_source_reviews (reviewed_by, created_at DESC);

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_fact_source_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year integer;
  artifact_matches boolean := false;
  fact_matches boolean := false;
  artifact_kind text;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles
  WHERE id = NEW.tax_profile_id;

  IF profile_owner_id IS NULL OR profile_owner_id <> NEW.reviewed_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Fact source review must be created by the owner of the selected tax-year profile.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id
      AND a.tax_year = NEW.tax_year
      AND a.source_record_table = NEW.source_record_table
      AND a.source_record_id = NEW.source_record_id
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = NEW.reviewed_by
      AND d.user_id = NEW.reviewed_by
      AND d.checksum_sha256 = a.sha256_at_link
  ) INTO artifact_matches;

  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Fact source review must reference a current source artifact linked to the same owner, year, and fact row.';
  END IF;

  SELECT a.source_kind INTO artifact_kind
  FROM public.tax_return_source_artifacts a
  WHERE a.id = NEW.source_artifact_id;

  IF (NEW.source_record_table = 'tax_1099_forms' AND artifact_kind NOT IN ('1099', 'schedule_c'))
     OR (NEW.source_record_table <> 'tax_1099_forms' AND artifact_kind <> 'schedule_c') THEN
    RAISE EXCEPTION 'Fact source review artifact kind does not match the Phase 3 source table.';
  END IF;

  IF NEW.source_record_table = 'tax_businesses' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.tax_businesses r
      WHERE r.id = NEW.source_record_id
        AND r.tax_profile_id = NEW.tax_profile_id
        AND r.tax_year = NEW.tax_year
        AND to_jsonb(r) ? NEW.source_field
    ) INTO fact_matches;
  ELSE
    EXECUTE format(
      'SELECT EXISTS (
         SELECT 1
         FROM public.%I r
         JOIN public.tax_businesses b ON b.id = r.business_id AND b.tax_profile_id = r.tax_profile_id
         WHERE r.id = $1 AND r.tax_profile_id = $2 AND b.tax_year = $3
           AND to_jsonb(r) ? $4
       )',
      NEW.source_record_table
    ) INTO fact_matches USING NEW.source_record_id, NEW.tax_profile_id, NEW.tax_year, NEW.source_field;
  END IF;

  IF NOT fact_matches THEN
    RAISE EXCEPTION 'Fact source review field must exist on a row in the selected owner-scoped tax-year business.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER tr_tax_phase3_fact_source_reviews_validate
  BEFORE INSERT ON public.tax_phase3_fact_source_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_fact_source_review();

ALTER TABLE public.tax_phase3_fact_source_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tax_phase3_fact_source_reviews FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_phase3_fact_source_reviews FROM anon;
REVOKE ALL ON TABLE public.tax_phase3_fact_source_reviews FROM authenticated;
REVOKE ALL ON TABLE public.tax_phase3_fact_source_reviews FROM service_role;
GRANT SELECT ON TABLE public.tax_phase3_fact_source_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_fact_source_reviews TO service_role;

CREATE POLICY tax_phase3_fact_source_reviews_select
  ON public.tax_phase3_fact_source_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase3_fact_source_reviews IS
  'Append-only taxpayer source matching/conflict claims bound to an exact Phase 3 persisted field value digest and a source artifact. Outcomes are not independent tax review, fact verification, or calculation authorization.';
COMMENT ON COLUMN public.tax_phase3_fact_source_reviews.fact_value_sha256 IS
  'Digest of the canonical current persisted field value plus table, row, and field identity. Read-side comparison marks the claim stale after any field change; it does not prove the source document or tax treatment is correct.';
COMMENT ON COLUMN public.tax_phase3_fact_source_reviews.review_sequence IS
  'Database-generated monotonic sequence used to distinguish the latest append-only review from superseded history.';
COMMENT ON COLUMN public.tax_phase3_fact_source_reviews.review_outcome IS
  'Taxpayer attestation that the selected document matches, conflicts with, or cannot reconcile the selected persisted field. No outcome authorizes tax calculation.';

NOTIFY pgrst, 'reload schema';

COMMIT;
