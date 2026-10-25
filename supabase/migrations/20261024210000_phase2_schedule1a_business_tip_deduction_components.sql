BEGIN;

-- Store the three specifically named Schedule 1-A net-income limitation
-- deductions separately from any residual deductions. The older combined
-- field is retained for historical rows, but cannot be written by new intake.
ALTER TABLE public.tax_businesses
  ADD COLUMN phase2_schedule1a_deductible_self_employment_tax_cents bigint,
  ADD COLUMN phase2_schedule1a_self_employed_retirement_plan_deduction_cents bigint,
  ADD COLUMN phase2_schedule1a_self_employed_health_insurance_deduction_cents bigint,
  ADD COLUMN phase2_schedule1a_other_allocable_deductions_excluding_named_cents bigint,
  ADD CONSTRAINT tax_businesses_schedule1a_se_tax_cents_check CHECK (
    phase2_schedule1a_deductible_self_employment_tax_cents IS NULL OR
    phase2_schedule1a_deductible_self_employment_tax_cents BETWEEN 0 AND 9007199254740991
  ),
  ADD CONSTRAINT tax_businesses_schedule1a_retirement_deduction_cents_check CHECK (
    phase2_schedule1a_self_employed_retirement_plan_deduction_cents IS NULL OR
    phase2_schedule1a_self_employed_retirement_plan_deduction_cents BETWEEN 0 AND 9007199254740991
  ),
  ADD CONSTRAINT tax_businesses_schedule1a_health_deduction_cents_check CHECK (
    phase2_schedule1a_self_employed_health_insurance_deduction_cents IS NULL OR
    phase2_schedule1a_self_employed_health_insurance_deduction_cents BETWEEN 0 AND 9007199254740991
  ),
  ADD CONSTRAINT tax_businesses_schedule1a_other_excluding_named_cents_check CHECK (
    phase2_schedule1a_other_allocable_deductions_excluding_named_cents IS NULL OR
    phase2_schedule1a_other_allocable_deductions_excluding_named_cents BETWEEN 0 AND 9007199254740991
  );

CREATE OR REPLACE FUNCTION public.assert_phase2_schedule1a_business_tip_deduction_year_contract()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  has_deduction_component boolean;
BEGIN
  has_deduction_component := NEW.phase2_schedule1a_deductible_self_employment_tax_cents IS NOT NULL
    OR NEW.phase2_schedule1a_self_employed_retirement_plan_deduction_cents IS NOT NULL
    OR NEW.phase2_schedule1a_self_employed_health_insurance_deduction_cents IS NOT NULL
    OR NEW.phase2_schedule1a_other_allocable_deductions_excluding_named_cents IS NOT NULL;

  IF NEW.tax_year = 2024 AND has_deduction_component THEN
    RAISE EXCEPTION 'Schedule 1-A business-tip deduction components are not applicable to tax year 2024.';
  END IF;
  IF has_deduction_component AND NEW.recipient IS NULL THEN
    RAISE EXCEPTION 'Schedule 1-A business-tip deduction components require a taxpayer or spouse recipient.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_phase2_schedule1a_business_tip_deduction_year_contract()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_businesses_schedule1a_tip_deduction_year_contract
  BEFORE INSERT OR UPDATE OF tax_year, recipient,
    phase2_schedule1a_deductible_self_employment_tax_cents,
    phase2_schedule1a_self_employed_retirement_plan_deduction_cents,
    phase2_schedule1a_self_employed_health_insurance_deduction_cents,
    phase2_schedule1a_other_allocable_deductions_excluding_named_cents
  ON public.tax_businesses
  FOR EACH ROW EXECUTE FUNCTION public.assert_phase2_schedule1a_business_tip_deduction_year_contract();

-- Keep the owner/year scoped and allowlisted Phase 3 write RPC intact while
-- exposing only the new decomposed deduction inputs. The ambiguous historical
-- combined field is intentionally excluded from new writes.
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
        'phase2_schedule1a_deductible_self_employment_tax_cents',
        'phase2_schedule1a_self_employed_retirement_plan_deduction_cents',
        'phase2_schedule1a_self_employed_health_insurance_deduction_cents',
        'phase2_schedule1a_other_allocable_deductions_excluding_named_cents'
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
    WHEN NEW.source_field IN (
      'phase2_schedule1a_deductible_self_employment_tax_cents',
      'phase2_schedule1a_self_employed_retirement_plan_deduction_cents',
      'phase2_schedule1a_self_employed_health_insurance_deduction_cents',
      'phase2_schedule1a_other_allocable_deductions_excluding_named_cents',
      'phase2_schedule1a_qualified_tips_cents'
    ) THEN 'schedule1a_business_tips'
    WHEN NEW.source_field IN ('nec_box1b_qualified_tips_cents', 'misc_box13a_qualified_tips_cents', 'k_box1c_qualified_tips_cents') THEN '1099'
    ELSE '1099'
  END;

  IF (NEW.source_record_table = 'tax_businesses' AND NEW.source_field NOT IN (
        'business_name', 'recipient', 'phase2_schedule1a_schedule_c_line31_net_profit_cents',
        'phase2_schedule1a_deductible_self_employment_tax_cents',
        'phase2_schedule1a_self_employed_retirement_plan_deduction_cents',
        'phase2_schedule1a_self_employed_health_insurance_deduction_cents',
        'phase2_schedule1a_other_allocable_deductions_excluding_named_cents'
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

REVOKE ALL ON FUNCTION public.validate_tax_phase2_schedule1a_business_tip_review()
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON COLUMN public.tax_businesses.phase2_schedule1a_deductible_self_employment_tax_cents IS
  'Reported deductible part of self-employment tax allocated to this business for Schedule 1-A source review only. NULL is unresolved; zero is explicit. No deduction eligibility, allocation, or calculation is adjudicated.';
COMMENT ON COLUMN public.tax_businesses.phase2_schedule1a_self_employed_retirement_plan_deduction_cents IS
  'Reported self-employed SEP, SIMPLE, or qualified retirement-plan deduction allocated to this business for Schedule 1-A source review only. NULL is unresolved; zero is explicit. No deduction eligibility, allocation, or calculation is adjudicated.';
COMMENT ON COLUMN public.tax_businesses.phase2_schedule1a_self_employed_health_insurance_deduction_cents IS
  'Reported self-employed health-insurance deduction allocated to this business for Schedule 1-A source review only. NULL is unresolved; zero is explicit. No deduction eligibility, allocation, or calculation is adjudicated.';
COMMENT ON COLUMN public.tax_businesses.phase2_schedule1a_other_allocable_deductions_excluding_named_cents IS
  'Reported other allocable deductions excluding deductible self-employment tax, self-employed retirement-plan deductions, and self-employed health-insurance deductions. Source review only; NULL is unresolved; zero is explicit.';
COMMENT ON COLUMN public.tax_businesses.phase2_schedule1a_other_allocable_deductions_cents IS
  'Deprecated legacy combined Schedule 1-A allocable-deductions amount. Retained for historical records only and excluded from new intake and calculation paths because its component overlap cannot be determined.';

NOTIFY pgrst, 'reload schema';
COMMIT;
