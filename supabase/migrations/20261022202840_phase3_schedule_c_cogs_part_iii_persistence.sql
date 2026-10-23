-- Persist taxpayer-reported Schedule C Part III lines 33-42 inputs on the
-- receipt record. These are nullable review facts; no missing value defaults
-- to zero and no field is calculation-authorized by this migration.
BEGIN;

ALTER TABLE public.tax_business_receipts
  DROP CONSTRAINT tax_business_receipts_business_id_key,
  ADD COLUMN cogs_workpaper_reported boolean NOT NULL DEFAULT false,
  ADD COLUMN inventory_valuation_method text
    CHECK (inventory_valuation_method IS NULL OR inventory_valuation_method IN ('cost', 'lower_of_cost_or_market', 'other')),
  ADD COLUMN other_inventory_valuation_method_explanation text
    CHECK (other_inventory_valuation_method_explanation IS NULL OR length(other_inventory_valuation_method_explanation) <= 500),
  ADD COLUMN quantities_costs_or_valuations_changed boolean,
  ADD COLUMN quantities_costs_or_valuations_change_explanation text
    CHECK (quantities_costs_or_valuations_change_explanation IS NULL OR length(quantities_costs_or_valuations_change_explanation) <= 500),
  ADD COLUMN inventory_accounting_method_changed boolean,
  ADD COLUMN beginning_inventory_cents bigint
    CHECK (beginning_inventory_cents IS NULL OR beginning_inventory_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN prior_year_ending_inventory_cents bigint
    CHECK (prior_year_ending_inventory_cents IS NULL OR prior_year_ending_inventory_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN prior_year_ending_inventory_not_applicable_reason text
    CHECK (prior_year_ending_inventory_not_applicable_reason IS NULL OR length(prior_year_ending_inventory_not_applicable_reason) <= 500),
  ADD COLUMN beginning_inventory_difference_explanation text
    CHECK (beginning_inventory_difference_explanation IS NULL OR length(beginning_inventory_difference_explanation) <= 500),
  ADD COLUMN purchases_cents bigint
    CHECK (purchases_cents IS NULL OR purchases_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN personal_use_withdrawals_cents bigint
    CHECK (personal_use_withdrawals_cents IS NULL OR personal_use_withdrawals_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN cost_of_labor_cents bigint
    CHECK (cost_of_labor_cents IS NULL OR cost_of_labor_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN labor_includes_taxpayer_services boolean,
  ADD COLUMN materials_and_supplies_cents bigint
    CHECK (materials_and_supplies_cents IS NULL OR materials_and_supplies_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN other_costs_cents bigint
    CHECK (other_costs_cents IS NULL OR other_costs_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN ending_inventory_cents bigint
    CHECK (ending_inventory_cents IS NULL OR ending_inventory_cents BETWEEN 0 AND 9007199254740991);

COMMENT ON COLUMN public.tax_business_receipts.inventory_valuation_method IS
  'Taxpayer-reported Schedule C Part III line 33 method. Nullable means unavailable; it is not an approved inventory method.';
COMMENT ON COLUMN public.tax_business_receipts.beginning_inventory_cents IS
  'Taxpayer-reported Schedule C Part III line 35 cents; nullable means unavailable, never zero.';
COMMENT ON COLUMN public.tax_business_receipts.purchases_cents IS
  'Taxpayer-reported Schedule C Part III line 36 purchases before personal-use withdrawals; nullable means unavailable, never zero.';
COMMENT ON COLUMN public.tax_business_receipts.cost_of_goods_sold_cents IS
  'Taxpayer-reported Schedule C Part I line 4 / Part III line 42 assertion. It is not calculated from the Part III inputs or verified.';
COMMENT ON COLUMN public.tax_business_receipts.cogs_workpaper_reported IS
  'Server-set intake marker distinguishing an explicitly submitted 2025 Part III workpaper, including an all-not-provided submission, from pre-contract receipt rows. Never a tax fact or calculation input.';

-- Part III lines 33-42 in this reviewed input contract are only for 2025.
-- Keep those fields unset on other tax years while allowing the shared
-- receipts reconciliation record to cover 2024 and 2026.
CREATE OR REPLACE FUNCTION public.assert_tax_business_receipt_cogs_year()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  business_tax_year smallint;
  has_part_iii_facts boolean;
BEGIN
  SELECT tax_year
    INTO business_tax_year
    FROM public.tax_businesses
   WHERE id = NEW.business_id
     AND tax_profile_id = NEW.tax_profile_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Schedule C receipt business must belong to the selected profile'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  has_part_iii_facts := NEW.inventory_valuation_method IS NOT NULL
    OR NEW.other_inventory_valuation_method_explanation IS NOT NULL
    OR NEW.quantities_costs_or_valuations_changed IS NOT NULL
    OR NEW.quantities_costs_or_valuations_change_explanation IS NOT NULL
    OR NEW.inventory_accounting_method_changed IS NOT NULL
    OR NEW.beginning_inventory_cents IS NOT NULL
    OR NEW.prior_year_ending_inventory_cents IS NOT NULL
    OR NEW.prior_year_ending_inventory_not_applicable_reason IS NOT NULL
    OR NEW.beginning_inventory_difference_explanation IS NOT NULL
    OR NEW.purchases_cents IS NOT NULL
    OR NEW.personal_use_withdrawals_cents IS NOT NULL
    OR NEW.cost_of_labor_cents IS NOT NULL
    OR NEW.labor_includes_taxpayer_services IS NOT NULL
    OR NEW.materials_and_supplies_cents IS NOT NULL
    OR NEW.other_costs_cents IS NOT NULL
    OR NEW.ending_inventory_cents IS NOT NULL;

  IF has_part_iii_facts AND business_tax_year <> 2025 THEN
    RAISE EXCEPTION 'Schedule C Part III input fields are supported only for tax year 2025'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_tax_business_receipt_cogs_year() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS tr_tax_business_receipts_cogs_year ON public.tax_business_receipts;
CREATE TRIGGER tr_tax_business_receipts_cogs_year
  BEFORE INSERT OR UPDATE OF business_id, tax_profile_id,
    inventory_valuation_method, other_inventory_valuation_method_explanation,
    quantities_costs_or_valuations_changed, quantities_costs_or_valuations_change_explanation,
    inventory_accounting_method_changed, beginning_inventory_cents,
    prior_year_ending_inventory_cents, prior_year_ending_inventory_not_applicable_reason,
    beginning_inventory_difference_explanation, purchases_cents,
    personal_use_withdrawals_cents, cost_of_labor_cents, labor_includes_taxpayer_services,
    materials_and_supplies_cents, other_costs_cents, ending_inventory_cents
  ON public.tax_business_receipts
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_business_receipt_cogs_year();

-- The intake event ledger already supports corrected receipt facts. Removing
-- the earlier one-row-per-business constraint lets its append-only successor
-- chain retain both the original and corrected rows.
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
        'tax_profile_id', 'tax_year', 'business_name', 'entity_type', 'activity_type', 'principal_activity_code',
        'accounting_method', 'is_specified_service_trade_or_business',
        'uses_agricultural_or_horticultural_cooperative'
      ];
      p_fact := p_fact || jsonb_build_object('tax_profile_id', p_tax_profile_id, 'tax_year', p_tax_year);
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

-- Serialize every receipt creation/correction by profile and enforce one
-- current receipt row per business inside the same transaction as the insert.
-- The route also checks before calling this RPC for a clearer user response;
-- this database guard closes the concurrent-request race.
CREATE OR REPLACE FUNCTION public.insert_reported_phase3_receipt_fact(
  p_tax_profile_id uuid,
  p_tax_year smallint,
  p_submitted_by uuid,
  p_supersedes_source_record_id uuid,
  p_fact jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  profile_tax_year smallint;
  requested_business_id uuid;
  current_receipt_count integer;
  current_receipt_id uuid;
BEGIN
  IF jsonb_typeof(p_fact) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Phase 3 receipt fact must be a JSON object'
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

  BEGIN
    requested_business_id := NULLIF(p_fact ->> 'business_id', '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'Phase 3 receipt fact must identify its business'
      USING ERRCODE = 'invalid_parameter_value';
  END;

  IF requested_business_id IS NULL OR NOT EXISTS (
    SELECT 1
      FROM public.tax_businesses AS business
     WHERE business.id = requested_business_id
       AND business.tax_profile_id = p_tax_profile_id
       AND business.tax_year = p_tax_year
  ) THEN
    RAISE EXCEPTION 'Phase 3 receipt business must belong to the submitting owner and tax year'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_tax_profile_id::text, 0));

  SELECT count(*)::integer
    INTO current_receipt_count
    FROM public.tax_business_receipts AS receipt
    JOIN public.tax_businesses AS business
      ON business.id = receipt.business_id
     AND business.tax_profile_id = receipt.tax_profile_id
   WHERE receipt.tax_profile_id = p_tax_profile_id
     AND receipt.business_id = requested_business_id
     AND business.tax_year = p_tax_year
     AND NOT EXISTS (
       SELECT 1
         FROM public.tax_phase3_fact_intake_events AS replacement
        WHERE replacement.tax_profile_id = p_tax_profile_id
          AND replacement.tax_year = p_tax_year
          AND replacement.supersedes_source_record_table = 'tax_business_receipts'
          AND replacement.supersedes_source_record_id = receipt.id
     );

  IF p_supersedes_source_record_id IS NULL THEN
    IF current_receipt_count > 0 THEN
      RAISE EXCEPTION 'A current receipt fact already exists; correct that fact instead of adding a duplicate'
        USING ERRCODE = 'unique_violation';
    END IF;
    RETURN public.insert_reported_phase3_fact(
      'tax_business_receipts', p_tax_profile_id, p_tax_year, p_submitted_by, p_fact
    );
  END IF;

  IF current_receipt_count <> 1 THEN
    RAISE EXCEPTION 'The receipt history does not have exactly one current row to correct'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  SELECT receipt.id
    INTO current_receipt_id
    FROM public.tax_business_receipts AS receipt
    JOIN public.tax_businesses AS business
      ON business.id = receipt.business_id
     AND business.tax_profile_id = receipt.tax_profile_id
   WHERE receipt.tax_profile_id = p_tax_profile_id
     AND receipt.business_id = requested_business_id
     AND business.tax_year = p_tax_year
     AND NOT EXISTS (
       SELECT 1
         FROM public.tax_phase3_fact_intake_events AS replacement
        WHERE replacement.tax_profile_id = p_tax_profile_id
          AND replacement.tax_year = p_tax_year
          AND replacement.supersedes_source_record_table = 'tax_business_receipts'
          AND replacement.supersedes_source_record_id = receipt.id
     )
   LIMIT 1;

  IF current_receipt_id IS DISTINCT FROM p_supersedes_source_record_id THEN
    RAISE EXCEPTION 'Only the current receipt fact can be corrected'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  RETURN public.insert_amended_reported_phase3_fact(
    'tax_business_receipts', p_tax_profile_id, p_tax_year, p_submitted_by,
    p_supersedes_source_record_id, p_fact
  );
END;
$$;

REVOKE ALL ON FUNCTION public.insert_reported_phase3_receipt_fact(uuid, smallint, uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.insert_reported_phase3_receipt_fact(uuid, smallint, uuid, uuid, jsonb)
  TO service_role;

COMMENT ON FUNCTION public.insert_reported_phase3_receipt_fact(uuid, smallint, uuid, uuid, jsonb) IS
  'Service-role-only atomic Schedule C receipt intake and correction. Serializes per-profile receipt changes, preserves one current row per business, and delegates strict owner/year validation to the Phase 3 append-only intake functions.';

ALTER TABLE public.tax_phase3_fact_source_reviews
  DROP CONSTRAINT tax_phase3_fact_source_reviews_check,
  ADD CONSTRAINT tax_phase3_fact_source_reviews_check CHECK (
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

ALTER TABLE public.tax_phase3_receipts_independent_reviews
  DROP CONSTRAINT tax_phase3_receipts_independent_reviews_source_field_check,
  ADD CONSTRAINT tax_phase3_receipts_independent_reviews_source_field_check CHECK (source_field IN (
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
  ));

COMMENT ON TABLE public.tax_phase3_receipts_independent_reviews IS
  'Append-only Phase 3 human source comparisons for Schedule C receipt reconciliation and Part III COGS workpaper fields. The ledger stores value digests and outcomes, not source transcriptions; it does not verify tax classification, treatment, or calculation readiness.';

NOTIFY pgrst, 'reload schema';
COMMIT;
