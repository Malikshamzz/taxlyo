BEGIN;

-- Schedule 1-A business-tip inputs are retained as reported workpaper facts.
-- They remain outside every released calculation path. 2024 has no section
-- 224 tip deduction; 2025 uses the final Schedule 1-A instructions; 2026 is a
-- draft-form review boundary only.

ALTER TABLE public.tax_businesses
  ADD COLUMN phase2_schedule1a_schedule_c_line31_net_profit_cents bigint,
  ADD COLUMN phase2_schedule1a_other_allocable_deductions_cents bigint,
  ADD CONSTRAINT tax_businesses_schedule1a_line31_cents_check CHECK (
    phase2_schedule1a_schedule_c_line31_net_profit_cents IS NULL OR
    phase2_schedule1a_schedule_c_line31_net_profit_cents BETWEEN -9007199254740991 AND 9007199254740991
  ),
  ADD CONSTRAINT tax_businesses_schedule1a_other_deductions_cents_check CHECK (
    phase2_schedule1a_other_allocable_deductions_cents IS NULL OR
    phase2_schedule1a_other_allocable_deductions_cents BETWEEN 0 AND 9007199254740991
  );

ALTER TABLE public.tax_1099_forms
  ADD COLUMN phase2_schedule1a_qualified_tips_cents bigint,
  ADD COLUMN nec_box1b_qualified_tips_cents bigint,
  ADD COLUMN misc_box13a_qualified_tips_cents bigint,
  ADD COLUMN k_box1c_qualified_tips_cents bigint,
  ADD CONSTRAINT tax_1099_schedule1a_qualified_tips_cents_check CHECK (
    phase2_schedule1a_qualified_tips_cents IS NULL OR
    phase2_schedule1a_qualified_tips_cents BETWEEN 0 AND 9007199254740991
  ),
  ADD CONSTRAINT tax_1099_nec_box1b_tips_cents_check CHECK (
    nec_box1b_qualified_tips_cents IS NULL OR nec_box1b_qualified_tips_cents BETWEEN 0 AND 9007199254740991
  ),
  ADD CONSTRAINT tax_1099_misc_box13a_tips_cents_check CHECK (
    misc_box13a_qualified_tips_cents IS NULL OR misc_box13a_qualified_tips_cents BETWEEN 0 AND 9007199254740991
  ),
  ADD CONSTRAINT tax_1099_k_box1c_tips_cents_check CHECK (
    k_box1c_qualified_tips_cents IS NULL OR k_box1c_qualified_tips_cents BETWEEN 0 AND 9007199254740991
  );

CREATE OR REPLACE FUNCTION public.assert_phase2_schedule1a_business_tip_year_contract()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  business_year smallint;
  business_recipient text;
  gross_amount_cents bigint;
BEGIN
  IF TG_TABLE_NAME = 'tax_businesses' THEN
    IF NEW.tax_year = 2024 AND (
      NEW.phase2_schedule1a_schedule_c_line31_net_profit_cents IS NOT NULL OR
      NEW.phase2_schedule1a_other_allocable_deductions_cents IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Schedule 1-A business-tip facts are not applicable to tax year 2024.';
    END IF;
    IF (NEW.phase2_schedule1a_schedule_c_line31_net_profit_cents IS NOT NULL OR
        NEW.phase2_schedule1a_other_allocable_deductions_cents IS NOT NULL)
       AND NEW.recipient IS NULL THEN
      RAISE EXCEPTION 'Schedule 1-A business-tip facts require a taxpayer or spouse recipient.';
    END IF;
    RETURN NEW;
  END IF;

  SELECT b.tax_year, b.recipient INTO business_year, business_recipient
    FROM public.tax_businesses b
   WHERE b.id = NEW.business_id AND b.tax_profile_id = NEW.tax_profile_id;
  IF business_year IS NULL THEN
    RAISE EXCEPTION 'Schedule 1-A Form 1099 facts require an owner-scoped business.';
  END IF;
  IF (NEW.phase2_schedule1a_qualified_tips_cents IS NOT NULL OR
      NEW.nec_box1b_qualified_tips_cents IS NOT NULL OR
      NEW.misc_box13a_qualified_tips_cents IS NOT NULL OR
      NEW.k_box1c_qualified_tips_cents IS NOT NULL)
     AND NEW.recipient IS DISTINCT FROM business_recipient THEN
    RAISE EXCEPTION 'Schedule 1-A Form 1099 tip facts must use the linked business recipient.';
  END IF;

  IF business_year = 2024 AND (
    NEW.phase2_schedule1a_qualified_tips_cents IS NOT NULL OR
    NEW.nec_box1b_qualified_tips_cents IS NOT NULL OR
    NEW.misc_box13a_qualified_tips_cents IS NOT NULL OR
    NEW.k_box1c_qualified_tips_cents IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Schedule 1-A qualified-tip amounts are not applicable to tax year 2024.';
  ELSIF business_year = 2025 THEN
    IF NEW.nec_box1b_qualified_tips_cents IS NOT NULL OR
       NEW.misc_box13a_qualified_tips_cents IS NOT NULL OR
       NEW.k_box1c_qualified_tips_cents IS NOT NULL THEN
      RAISE EXCEPTION 'The new separate Form 1099 qualified-tip boxes are reserved for draft tax year 2026.';
    END IF;
    IF NEW.phase2_schedule1a_qualified_tips_cents IS NOT NULL THEN
      gross_amount_cents := CASE NEW.form_type
        WHEN '1099_nec' THEN NEW.nec_box1_nonemployee_compensation_cents
        WHEN '1099_misc' THEN NEW.misc_box3_other_income_cents
        WHEN '1099_k' THEN NEW.k_box1a_gross_amount_cents
      END;
      IF gross_amount_cents IS NULL OR NEW.phase2_schedule1a_qualified_tips_cents > gross_amount_cents THEN
        RAISE EXCEPTION 'Reported 2025 qualified business tips cannot exceed the corresponding Form 1099 reported amount.';
      END IF;
    END IF;
  ELSIF business_year = 2026 THEN
    IF NEW.phase2_schedule1a_qualified_tips_cents IS NOT NULL THEN
      RAISE EXCEPTION 'Use the exact separate qualified-tip box for draft tax year 2026.';
    END IF;
    IF (NEW.form_type <> '1099_nec' AND NEW.nec_box1b_qualified_tips_cents IS NOT NULL)
       OR (NEW.form_type <> '1099_misc' AND NEW.misc_box13a_qualified_tips_cents IS NOT NULL)
       OR (NEW.form_type <> '1099_k' AND NEW.k_box1c_qualified_tips_cents IS NOT NULL) THEN
      RAISE EXCEPTION 'A qualified-tip amount may be recorded only in the matching 2026 Form 1099 box.';
    END IF;
    IF NEW.nec_box1b_qualified_tips_cents IS NOT NULL
       AND (NEW.nec_box1_nonemployee_compensation_cents IS NULL OR NEW.nec_box1b_qualified_tips_cents > NEW.nec_box1_nonemployee_compensation_cents) THEN
      RAISE EXCEPTION 'Form 1099-NEC box 1(b) qualified tips cannot exceed box 1 nonemployee compensation.';
    END IF;
    IF NEW.misc_box13a_qualified_tips_cents IS NOT NULL
       AND (NEW.misc_box3_other_income_cents IS NULL OR NEW.misc_box13a_qualified_tips_cents > NEW.misc_box3_other_income_cents) THEN
      RAISE EXCEPTION 'Form 1099-MISC box 13(a) qualified tips cannot exceed box 3 other income.';
    END IF;
    IF NEW.k_box1c_qualified_tips_cents IS NOT NULL
       AND (NEW.k_box1a_gross_amount_cents IS NULL OR NEW.k_box1c_qualified_tips_cents > NEW.k_box1a_gross_amount_cents) THEN
      RAISE EXCEPTION 'Form 1099-K box 1(c) qualified tips cannot exceed box 1(a) gross amount.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_phase2_schedule1a_business_tip_year_contract()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_businesses_schedule1a_tip_year_contract
  BEFORE INSERT OR UPDATE OF tax_year, recipient,
    phase2_schedule1a_schedule_c_line31_net_profit_cents,
    phase2_schedule1a_other_allocable_deductions_cents
  ON public.tax_businesses
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase2_schedule1a_business_tip_year_contract();
CREATE TRIGGER tr_tax_1099_forms_schedule1a_tip_year_contract
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id, form_type, recipient,
    nec_box1_nonemployee_compensation_cents, misc_box3_other_income_cents, k_box1a_gross_amount_cents,
    phase2_schedule1a_qualified_tips_cents, nec_box1b_qualified_tips_cents,
    misc_box13a_qualified_tips_cents, k_box1c_qualified_tips_cents
  ON public.tax_1099_forms
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase2_schedule1a_business_tip_year_contract();

CREATE OR REPLACE FUNCTION public.insert_reported_phase3_fact(
  p_source_record_table text,
  p_tax_profile_id uuid,
  p_tax_year smallint,
  p_submitted_by uuid,
  p_fact jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  allowed_columns text[];
  supplied_columns text[];
  insert_columns text;
  record_id uuid;
  profile_tax_year smallint;
  parent_business_id uuid;
BEGIN
  IF jsonb_typeof(p_fact) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Phase 3 fact must be a JSON object'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT tax_year
    INTO profile_tax_year
    FROM public.tax_profiles
   WHERE id = p_tax_profile_id
     AND user_id = p_submitted_by;

  IF NOT FOUND OR profile_tax_year IS DISTINCT FROM p_tax_year THEN
    RAISE EXCEPTION 'Submitting owner and tax year must match the selected tax profile'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  CASE p_source_record_table
    WHEN 'tax_businesses' THEN
      allowed_columns := ARRAY[
        'tax_profile_id', 'tax_year', 'business_name', 'recipient', 'entity_type', 'activity_type', 'principal_activity_code',
        'accounting_method', 'is_specified_service_trade_or_business',
        'uses_agricultural_or_horticultural_cooperative',
        'phase2_schedule1a_schedule_c_line31_net_profit_cents',
        'phase2_schedule1a_other_allocable_deductions_cents'
      ];
      p_fact := p_fact || jsonb_build_object('tax_profile_id', p_tax_profile_id, 'tax_year', p_tax_year);
      IF jsonb_typeof(p_fact -> 'recipient') IS DISTINCT FROM 'string'
         OR p_fact ->> 'recipient' NOT IN ('primary', 'spouse') THEN
        RAISE EXCEPTION 'A Phase 3 business fact must identify the primary taxpayer or spouse recipient'
          USING ERRCODE = 'invalid_parameter_value';
      END IF;
    WHEN 'tax_1099_forms' THEN
      allowed_columns := ARRAY[
        'tax_profile_id', 'business_id', 'form_type', 'payer_name', 'payer_tin', 'recipient',
        'reporting_status', 'corrects_form_id', 'nec_box1_nonemployee_compensation_cents',
        'nec_box4_federal_income_tax_withheld_cents', 'k_box1a_gross_amount_cents',
        'k_box4_federal_income_tax_withheld_cents', 'misc_box1_rents_cents',
        'misc_box2_royalties_cents', 'misc_box3_other_income_cents',
        'misc_box4_federal_income_tax_withheld_cents', 'payment_processor_fees_cents', 'nominee_amount_cents',
        'phase2_schedule1a_qualified_tips_cents', 'nec_box1b_qualified_tips_cents',
        'misc_box13a_qualified_tips_cents', 'k_box1c_qualified_tips_cents'
      ];
    WHEN 'tax_business_receipts' THEN
      allowed_columns := ARRAY[
        'tax_profile_id', 'business_id', 'gross_sales_or_receipts_cents', 'returns_and_allowances_cents',
        'chargebacks_cents', 'unreported_cash_receipts_cents', 'payment_platform_gross_cents',
        'payment_platform_fees_deducted_cents', 'nominee_distributions_cents',
        'cost_of_goods_sold_cents', 'other_business_income_cents',
        'inventory_valuation_method', 'other_inventory_valuation_method_explanation',
        'quantities_costs_or_valuations_changed', 'quantities_costs_or_valuations_change_explanation',
        'inventory_accounting_method_changed', 'beginning_inventory_cents',
        'prior_year_ending_inventory_cents', 'prior_year_ending_inventory_not_applicable_reason',
        'beginning_inventory_difference_explanation', 'purchases_cents',
        'personal_use_withdrawals_cents', 'cost_of_labor_cents', 'labor_includes_taxpayer_services',
        'materials_and_supplies_cents', 'other_costs_cents', 'ending_inventory_cents',
        'cogs_workpaper_reported'
      ];
      -- This is server metadata, never a taxpayer-supplied value. Existing
      -- 2025 rows remain unmarked; every new receipt submission has passed the
      -- API's complete Part III field-presence contract.
      p_fact := (p_fact - 'cogs_workpaper_reported')
        || jsonb_build_object('cogs_workpaper_reported', p_tax_year = 2025);
    WHEN 'tax_business_expenses' THEN
      allowed_columns := ARRAY[
        'tax_profile_id', 'business_id', 'category', 'description', 'gross_amount_cents',
        'business_use_percentage', 'deductible_amount_cents', 'payment_source',
        'is_personal_disallowed', 'capitalization_required', 'documentation_verified'
      ];
      p_fact := p_fact || jsonb_build_object('documentation_verified', false);
    WHEN 'tax_business_vehicles' THEN
      allowed_columns := ARRAY[
        'tax_profile_id', 'business_id', 'vehicle_description', 'date_placed_in_service',
        'calculation_method', 'business_miles', 'commuting_miles', 'personal_miles',
        'actual_fuel_repairs_insurance_cents', 'actual_depreciation_cents',
        'disposition_date', 'sale_proceeds_cents', 'documentation_verified'
      ];
      p_fact := p_fact || jsonb_build_object('documentation_verified', false);
    WHEN 'tax_business_home_offices' THEN
      allowed_columns := ARRAY[
        'tax_profile_id', 'business_id', 'calculation_method', 'office_square_footage',
        'total_home_square_footage', 'is_exclusive_use', 'is_regular_use',
        'is_principal_place_of_business', 'direct_expenses_cents',
        'indirect_utilities_insurance_cents', 'indirect_rent_mortgage_cents', 'prior_year_carryforward_cents'
      ];
    WHEN 'tax_business_assets' THEN
      allowed_columns := ARRAY[
        'tax_profile_id', 'business_id', 'asset_description', 'asset_type', 'date_placed_in_service',
        'cost_basis_cents', 'business_use_percentage', 'is_de_minimis_safe_harbor',
        'section_179_elected_cents', 'bonus_depreciation_claimed', 'bonus_depreciation_rate_percent',
        'recovery_period_years', 'depreciation_method', 'prior_depreciation_cents', 'disposition_date',
        'sale_proceeds_cents', 'section_1245_recapture_cents'
      ];
    ELSE
      RAISE EXCEPTION 'Unsupported Phase 3 fact table'
        USING ERRCODE = 'invalid_parameter_value';
  END CASE;

  IF p_source_record_table <> 'tax_businesses' THEN
    p_fact := p_fact || jsonb_build_object('tax_profile_id', p_tax_profile_id);
    parent_business_id := NULLIF(p_fact ->> 'business_id', '')::uuid;
    IF parent_business_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.tax_businesses AS business
       WHERE business.id = parent_business_id
         AND business.tax_profile_id = p_tax_profile_id
         AND business.tax_year = p_tax_year
    ) THEN
      RAISE EXCEPTION 'Phase 3 fact business must belong to the submitting owner and tax year'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  SELECT array_agg(key ORDER BY key) INTO supplied_columns
    FROM jsonb_object_keys(p_fact) AS fact_key(key);
  IF supplied_columns IS NULL OR EXISTS (
    SELECT 1 FROM unnest(supplied_columns) AS supplied(key)
     WHERE NOT supplied.key = ANY(allowed_columns)
  ) THEN
    RAISE EXCEPTION 'Phase 3 fact contains an unsupported field'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT string_agg(format('%I', key), ', ' ORDER BY key) INTO insert_columns
    FROM unnest(supplied_columns) AS supplied(key);
  EXECUTE format(
    'INSERT INTO public.%1$I (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::public.%1$I, $1) AS fact_row RETURNING id',
    p_source_record_table, insert_columns
  ) INTO record_id USING p_fact;

  INSERT INTO public.tax_phase3_fact_intake_events (
    tax_profile_id, tax_year, source_record_table, source_record_id, submitted_by
  ) VALUES (
    p_tax_profile_id, p_tax_year, p_source_record_table, record_id, p_submitted_by
  );
  RETURN record_id;
END;
$$;

REVOKE ALL ON FUNCTION public.insert_reported_phase3_fact(text, uuid, smallint, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.insert_reported_phase3_fact(text, uuid, smallint, uuid, jsonb)
  TO service_role;

ALTER TABLE public.tax_return_source_artifacts
  DROP CONSTRAINT tax_return_source_artifacts_source_kind_check,
  ADD CONSTRAINT tax_return_source_artifacts_source_kind_check
    CHECK (source_kind IN (
      'taxpayer_identity', 'w2', 'w2_qualified_tip', '1099', 'schedule_c', 'adjustment',
      'itemized_deduction', 'federal_credit', 'form_8919', 'form_4137_qualified_tip',
      'form_4137_employer_identity', 'schedule1a_magi', 'schedule1a_business_tips', 'other'
    ));

CREATE OR REPLACE FUNCTION public.validate_tax_return_schedule1a_business_tip_source_artifact()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_user_id uuid;
  source_row_matches boolean := false;
BEGIN
  IF NEW.source_kind <> 'schedule1a_business_tips' THEN
    RETURN NEW;
  END IF;
  actor_user_id := CASE
    WHEN current_user = 'service_role' THEN NEW.created_by
    ELSE (SELECT auth.uid())
  END;
  IF NEW.tax_year NOT IN (2025, 2026)
     OR NEW.source_record_table NOT IN ('tax_businesses', 'tax_1099_forms') THEN
    RAISE EXCEPTION 'Schedule 1-A business-tip evidence supports 2025 or draft-only 2026 business and Form 1099 rows.';
  END IF;
  IF NEW.source_record_table = 'tax_businesses' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.tax_businesses b
      JOIN public.tax_profiles p ON p.id = b.tax_profile_id
      WHERE b.id = NEW.source_record_id AND b.tax_profile_id = NEW.tax_profile_id
        AND b.tax_year = NEW.tax_year AND p.tax_year = NEW.tax_year AND p.user_id = actor_user_id
    ) INTO source_row_matches;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.tax_1099_forms f
      JOIN public.tax_businesses b ON b.id = f.business_id AND b.tax_profile_id = f.tax_profile_id
      JOIN public.tax_profiles p ON p.id = f.tax_profile_id
      WHERE f.id = NEW.source_record_id AND f.tax_profile_id = NEW.tax_profile_id
        AND b.tax_year = NEW.tax_year AND p.tax_year = NEW.tax_year AND p.user_id = actor_user_id
        AND f.recipient = b.recipient
    ) INTO source_row_matches;
  END IF;
  IF NOT COALESCE(source_row_matches, false) THEN
    RAISE EXCEPTION 'Schedule 1-A business-tip evidence must link to an exact owner- and year-scoped business or 1099 row.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_return_schedule1a_business_tip_source_artifact()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_return_source_artifacts_schedule1a_business_tip_validate
  BEFORE INSERT ON public.tax_return_source_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_return_schedule1a_business_tip_source_artifact();

CREATE UNIQUE INDEX tax_schedule1a_business_tips_single_support_source_idx
  ON public.tax_return_source_artifacts (tax_profile_id, tax_year, source_record_table, source_record_id)
  WHERE source_kind = 'schedule1a_business_tips';

CREATE TABLE public.tax_phase2_schedule1a_business_tip_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year IN (2025, 2026)),
  source_record_table text NOT NULL CHECK (source_record_table IN ('tax_businesses', 'tax_1099_forms')),
  source_record_id uuid NOT NULL,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE RESTRICT,
  recipient text NOT NULL CHECK (recipient IN ('primary', 'spouse')),
  source_field text NOT NULL CHECK (source_field IN (
    'business_name', 'recipient', 'phase2_schedule1a_schedule_c_line31_net_profit_cents',
    'phase2_schedule1a_other_allocable_deductions_cents', 'payer_name', 'form_type',
    'reporting_status', 'corrects_form_id', 'nec_box1_nonemployee_compensation_cents',
    'misc_box3_other_income_cents', 'k_box1a_gross_amount_cents',
    'phase2_schedule1a_qualified_tips_cents', 'nec_box1b_qualified_tips_cents',
    'misc_box13a_qualified_tips_cents', 'k_box1c_qualified_tips_cents'
  )),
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
  CONSTRAINT tax_phase2_schedule1a_business_tip_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_value_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_value_sha256 = reported_value_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_value_sha256 IS NOT NULL AND observed_value_sha256 IS DISTINCT FROM reported_value_sha256)
  )
);

CREATE INDEX tax_phase2_schedule1a_business_tip_reviews_profile_year_idx
  ON public.tax_phase2_schedule1a_business_tip_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase2_schedule1a_business_tip_reviews_fact_idx
  ON public.tax_phase2_schedule1a_business_tip_independent_reviews (
    tax_profile_id, tax_year, source_record_table, source_record_id, source_field, review_sequence DESC
  );

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_schedule1a_business_tip_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year smallint;
  artifact_matches boolean := false;
  field_exists boolean := false;
  expected_source_kind text;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
    FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR NEW.tax_year NOT IN (2025, 2026)
     OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Business-tip review must target an existing 2025 or 2026 tax-year profile.';
  END IF;
  IF NEW.reviewed_by = profile_owner_id THEN
    RAISE EXCEPTION 'Business-tip source review must be recorded by a reviewer other than the taxpayer.';
  END IF;

  expected_source_kind := CASE
    WHEN NEW.source_field IN ('business_name', 'recipient', 'phase2_schedule1a_schedule_c_line31_net_profit_cents') THEN 'schedule_c'
    WHEN NEW.source_field IN ('phase2_schedule1a_other_allocable_deductions_cents', 'phase2_schedule1a_qualified_tips_cents') THEN 'schedule1a_business_tips'
    WHEN NEW.source_field IN ('nec_box1b_qualified_tips_cents', 'misc_box13a_qualified_tips_cents', 'k_box1c_qualified_tips_cents') THEN '1099'
    ELSE '1099'
  END;

  IF (NEW.source_record_table = 'tax_businesses' AND NEW.source_field NOT IN (
        'business_name', 'recipient', 'phase2_schedule1a_schedule_c_line31_net_profit_cents',
        'phase2_schedule1a_other_allocable_deductions_cents'
      )) OR
     (NEW.source_record_table = 'tax_1099_forms' AND NEW.source_field NOT IN (
        'payer_name', 'form_type', 'recipient', 'reporting_status', 'corrects_form_id',
        'nec_box1_nonemployee_compensation_cents', 'misc_box3_other_income_cents', 'k_box1a_gross_amount_cents',
        'phase2_schedule1a_qualified_tips_cents', 'nec_box1b_qualified_tips_cents',
        'misc_box13a_qualified_tips_cents', 'k_box1c_qualified_tips_cents'
      )) THEN
    RAISE EXCEPTION 'Business-tip comparison field does not match its source row type.';
  END IF;

  IF NEW.source_record_table = 'tax_businesses' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.tax_businesses b
      WHERE b.id = NEW.source_record_id AND b.tax_profile_id = NEW.tax_profile_id
        AND b.tax_year = NEW.tax_year AND b.recipient = NEW.recipient
        AND to_jsonb(b) ? NEW.source_field
        AND to_jsonb(b)->>NEW.source_field IS NOT NULL
    ) INTO field_exists;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.tax_1099_forms f
      JOIN public.tax_businesses b ON b.id = f.business_id AND b.tax_profile_id = f.tax_profile_id
      WHERE f.id = NEW.source_record_id AND f.tax_profile_id = NEW.tax_profile_id
        AND b.tax_year = NEW.tax_year AND f.recipient = NEW.recipient AND b.recipient = NEW.recipient
        AND to_jsonb(f) ? NEW.source_field
        AND to_jsonb(f)->>NEW.source_field IS NOT NULL
    ) INTO field_exists;
  END IF;
  IF NOT field_exists THEN
    RAISE EXCEPTION 'Business-tip source review requires an explicitly reported, non-null field on the exact owner-year row; zero is valid.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id AND a.tax_profile_id = NEW.tax_profile_id
      AND a.tax_year = NEW.tax_year AND a.source_record_table = NEW.source_record_table
      AND a.source_record_id = NEW.source_record_id AND a.source_kind = expected_source_kind
      AND a.evidence_status = 'uploaded_needs_review' AND a.created_by = profile_owner_id
      AND d.user_id = profile_owner_id AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;
  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Business-tip review must bind the exact owner-uploaded, current-checksum source category for this fact.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase2_schedule1a_business_tip_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Independent Schedule 1-A business-tip source reviews are append-only.'
    USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_schedule1a_business_tip_review()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_tax_phase2_schedule1a_business_tip_review_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_schedule1a_business_tip_review_validate
  BEFORE INSERT ON public.tax_phase2_schedule1a_business_tip_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_schedule1a_business_tip_review();
CREATE TRIGGER tr_tax_phase2_schedule1a_business_tip_reviews_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_schedule1a_business_tip_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase2_schedule1a_business_tip_review_mutation();

ALTER TABLE public.tax_phase2_schedule1a_business_tip_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_schedule1a_business_tip_independent_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_schedule1a_business_tip_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_schedule1a_business_tip_independent_reviews TO service_role;
CREATE POLICY tax_phase2_schedule1a_business_tip_reviews_select
  ON public.tax_phase2_schedule1a_business_tip_independent_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON COLUMN public.tax_businesses.phase2_schedule1a_schedule_c_line31_net_profit_cents IS
  'Reported Schedule C line 31 amount used only for a Phase 2 Schedule 1-A business-tip source review. NULL is unresolved; zero is an explicit amount. It never authorizes a calculation.';
COMMENT ON COLUMN public.tax_businesses.phase2_schedule1a_other_allocable_deductions_cents IS
  'Reported other deductions allocable to the business for the Schedule 1-A tip net-income workpaper. NULL is unresolved; zero is explicit. Tax treatment remains unadjudicated.';
COMMENT ON COLUMN public.tax_1099_forms.phase2_schedule1a_qualified_tips_cents IS
  'Reported 2025 qualified tips included within this information return, transcribed from separately retained tip records because the 2025 form does not carry the 2026 qualified-tip box.';
COMMENT ON COLUMN public.tax_1099_forms.nec_box1b_qualified_tips_cents IS
  'Reported Form 1099-NEC 2026 draft box 1(b) qualified-tip amount; draft review only.';
COMMENT ON COLUMN public.tax_1099_forms.misc_box13a_qualified_tips_cents IS
  'Reported Form 1099-MISC 2026 draft box 13(a) qualified-tip amount; draft review only.';
COMMENT ON COLUMN public.tax_1099_forms.k_box1c_qualified_tips_cents IS
  'Reported Form 1099-K 2026 draft box 1(c) qualified-tip amount; draft review only.';
COMMENT ON TABLE public.tax_phase2_schedule1a_business_tip_independent_reviews IS
  'Append-only tax-reviewer source comparisons for Schedule 1-A Schedule C and Form 1099 business-tip facts. Stores digests, not observed amounts. A current match verifies transcription only and never establishes tip eligibility, source completeness, tax treatment, or calculation authority.';

NOTIFY pgrst, 'reload schema';
COMMIT;
