BEGIN;

-- No backfill is safe: existing rows do not establish which spouse reports
-- the activity. Keep them null and block them in the persisted readiness check.
ALTER TABLE public.tax_businesses
  ADD COLUMN recipient text,
  ADD CONSTRAINT tax_businesses_recipient_check
    CHECK (recipient IS NULL OR recipient IN ('primary', 'spouse'));

COMMENT ON COLUMN public.tax_businesses.recipient IS
  'Taxpayer-reported recipient for this Schedule C fact set. Null legacy rows remain unresolved; this does not establish legal ownership or jointly owned allocations.';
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
        'uses_agricultural_or_horticultural_cooperative'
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
        'misc_box4_federal_income_tax_withheld_cents', 'payment_processor_fees_cents', 'nominee_amount_cents'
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
ALTER TABLE public.tax_phase3_fact_source_reviews
  DROP CONSTRAINT tax_phase3_fact_source_reviews_check,
  ADD CONSTRAINT tax_phase3_fact_source_reviews_check CHECK (
    (source_record_table = 'tax_businesses' AND source_field IN (
      'business_name', 'recipient', 'entity_type', 'activity_type', 'principal_activity_code', 'accounting_method',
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
      'cost_of_goods_sold_cents', 'other_business_income_cents',
      'inventory_valuation_method', 'other_inventory_valuation_method_explanation',
      'quantities_costs_or_valuations_changed', 'quantities_costs_or_valuations_change_explanation',
      'inventory_accounting_method_changed', 'beginning_inventory_cents',
      'prior_year_ending_inventory_cents', 'prior_year_ending_inventory_not_applicable_reason',
      'beginning_inventory_difference_explanation', 'purchases_cents',
      'personal_use_withdrawals_cents', 'cost_of_labor_cents', 'labor_includes_taxpayer_services',
      'materials_and_supplies_cents', 'other_costs_cents', 'ending_inventory_cents'
    )) OR
    (source_record_table = 'tax_business_expenses' AND source_field IN (
      'category', 'description', 'gross_amount_cents', 'business_use_percentage',
      'deductible_amount_cents', 'payment_source', 'documentation_verified',
      'is_personal_disallowed', 'capitalization_required'
    )) OR
    (source_record_table = 'tax_business_vehicles' AND source_field IN (
      'vehicle_description', 'date_placed_in_service', 'calculation_method', 'business_miles',
      'commuting_miles', 'personal_miles', 'documentation_verified',
      'actual_fuel_repairs_insurance_cents', 'actual_depreciation_cents', 'disposition_date', 'sale_proceeds_cents'
    )) OR
    (source_record_table = 'tax_business_home_offices' AND source_field IN (
      'calculation_method', 'office_square_footage', 'total_home_square_footage',
      'is_exclusive_use', 'is_regular_use', 'is_principal_place_of_business',
      'direct_expenses_cents', 'indirect_utilities_insurance_cents', 'indirect_rent_mortgage_cents',
      'prior_year_carryforward_cents'
    )) OR
    (source_record_table = 'tax_business_assets' AND source_field IN (
      'asset_description', 'asset_type', 'date_placed_in_service', 'cost_basis_cents',
      'business_use_percentage', 'is_de_minimis_safe_harbor', 'section_179_elected_cents',
      'bonus_depreciation_claimed', 'bonus_depreciation_rate_percent', 'recovery_period_years',
      'depreciation_method', 'prior_depreciation_cents', 'disposition_date',
      'sale_proceeds_cents', 'section_1245_recapture_cents'
    ))
  );

COMMENT ON FUNCTION public.insert_reported_phase3_fact(text, uuid, smallint, uuid, jsonb) IS
  'Service-role-only Phase 3 reported-fact intake. New business records require an explicit primary/spouse recipient; all submissions remain reported_needs_review and are not calculation inputs.';

COMMIT;
