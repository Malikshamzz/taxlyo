-- Phase 3 taxpayer-reported fact intake.
--
-- Facts enter through one server-only, owner-checked transaction. Authenticated
-- clients retain SELECT-only access to the fact tables. Every successful
-- insert is paired with an immutable review-state event, and no fact is
-- promoted into a tax calculation by this migration.

BEGIN;

CREATE TABLE public.tax_phase3_fact_intake_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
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
  submitted_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  fact_status text NOT NULL DEFAULT 'reported_needs_review'
    CHECK (fact_status = 'reported_needs_review'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tax_phase3_fact_intake_events_profile_year_created_idx
  ON public.tax_phase3_fact_intake_events (tax_profile_id, tax_year, created_at DESC, id DESC);

ALTER TABLE public.tax_phase3_fact_intake_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tax_phase3_fact_intake_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_fact_intake_events TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_fact_intake_events TO service_role;

CREATE POLICY tax_phase3_fact_intake_events_select
  ON public.tax_phase3_fact_intake_events
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

-- The route uses a service-role PostgREST client, but that role receives only
-- the privileges needed by this SECURITY INVOKER RPC. It cannot update or
-- delete taxpayer facts through these grants.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_businesses FROM service_role;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_1099_forms FROM service_role;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_receipts FROM service_role;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_expenses FROM service_role;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_vehicles FROM service_role;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_home_offices FROM service_role;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_assets FROM service_role;
GRANT SELECT, INSERT ON TABLE public.tax_businesses TO service_role;
GRANT SELECT, INSERT ON TABLE public.tax_1099_forms TO service_role;
GRANT SELECT, INSERT ON TABLE public.tax_business_receipts TO service_role;
GRANT SELECT, INSERT ON TABLE public.tax_business_expenses TO service_role;
GRANT SELECT, INSERT ON TABLE public.tax_business_vehicles TO service_role;
GRANT SELECT, INSERT ON TABLE public.tax_business_home_offices TO service_role;
GRANT SELECT, INSERT ON TABLE public.tax_business_assets TO service_role;
GRANT SELECT ON TABLE public.tax_profiles TO service_role;

CREATE OR REPLACE FUNCTION public.assert_tax_business_profile_year_consistency()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  profile_tax_year smallint;
BEGIN
  SELECT tax_year
    INTO profile_tax_year
    FROM public.tax_profiles
   WHERE id = NEW.tax_profile_id;

  IF NOT FOUND OR NEW.tax_year IS DISTINCT FROM profile_tax_year THEN
    RAISE EXCEPTION 'Business tax year must match its tax profile year'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_tax_business_profile_year_consistency() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tr_tax_businesses_profile_year_consistency ON public.tax_businesses;
CREATE TRIGGER tr_tax_businesses_profile_year_consistency
  BEFORE INSERT OR UPDATE OF tax_profile_id, tax_year
  ON public.tax_businesses
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_business_profile_year_consistency();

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
      p_fact := p_fact || jsonb_build_object(
        'tax_profile_id', p_tax_profile_id,
        'tax_year', p_tax_year
      );
    WHEN 'tax_1099_forms' THEN
      allowed_columns := ARRAY[
        'tax_profile_id', 'business_id', 'form_type', 'payer_name', 'payer_tin', 'recipient',
        'reporting_status', 'corrects_form_id',
        'nec_box1_nonemployee_compensation_cents',
        'nec_box4_federal_income_tax_withheld_cents', 'k_box1a_gross_amount_cents',
        'k_box4_federal_income_tax_withheld_cents', 'misc_box1_rents_cents',
        'misc_box2_royalties_cents', 'misc_box3_other_income_cents',
        'misc_box4_federal_income_tax_withheld_cents', 'payment_processor_fees_cents',
        'nominee_amount_cents'
      ];
    WHEN 'tax_business_receipts' THEN
      allowed_columns := ARRAY[
        'tax_profile_id', 'business_id', 'gross_sales_or_receipts_cents', 'returns_and_allowances_cents',
        'chargebacks_cents', 'unreported_cash_receipts_cents',
        'payment_platform_gross_cents', 'payment_platform_fees_deducted_cents',
        'nominee_distributions_cents', 'cost_of_goods_sold_cents',
        'other_business_income_cents'
      ];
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
        'indirect_utilities_insurance_cents', 'indirect_rent_mortgage_cents',
        'prior_year_carryforward_cents'
      ];
    WHEN 'tax_business_assets' THEN
      allowed_columns := ARRAY[
        'tax_profile_id', 'business_id', 'asset_description', 'asset_type', 'date_placed_in_service',
        'cost_basis_cents', 'business_use_percentage', 'is_de_minimis_safe_harbor',
        'section_179_elected_cents', 'bonus_depreciation_claimed',
        'bonus_depreciation_rate_percent', 'recovery_period_years',
        'depreciation_method', 'prior_depreciation_cents', 'disposition_date',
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
      SELECT 1
        FROM public.tax_businesses AS business
       WHERE business.id = parent_business_id
         AND business.tax_profile_id = p_tax_profile_id
         AND business.tax_year = p_tax_year
    ) THEN
      RAISE EXCEPTION 'Phase 3 fact business must belong to the submitting owner and tax year'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  SELECT array_agg(key ORDER BY key)
    INTO supplied_columns
    FROM jsonb_object_keys(p_fact) AS fact_key(key);

  IF supplied_columns IS NULL
     OR EXISTS (
       SELECT 1
         FROM unnest(supplied_columns) AS supplied(key)
        WHERE NOT supplied.key = ANY(allowed_columns)
     ) THEN
    RAISE EXCEPTION 'Phase 3 fact contains an unsupported field'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT string_agg(format('%I', key), ', ' ORDER BY key)
    INTO insert_columns
    FROM unnest(supplied_columns) AS supplied(key);

  EXECUTE format(
    'INSERT INTO public.%1$I (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::public.%1$I, $1) AS fact_row RETURNING id',
    p_source_record_table,
    insert_columns
  ) INTO record_id USING p_fact;

  INSERT INTO public.tax_phase3_fact_intake_events (
    tax_profile_id,
    tax_year,
    source_record_table,
    source_record_id,
    submitted_by
  ) VALUES (
    p_tax_profile_id,
    p_tax_year,
    p_source_record_table,
    record_id,
    p_submitted_by
  );

  RETURN record_id;
END;
$$;

REVOKE ALL ON FUNCTION public.insert_reported_phase3_fact(text, uuid, smallint, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.insert_reported_phase3_fact(text, uuid, smallint, uuid, jsonb)
  TO service_role;

COMMENT ON TABLE public.tax_phase3_fact_intake_events IS
  'Append-only record of owner-submitted Phase 3 facts. reported_needs_review is a data-entry state, not independent evidence, tax verification, or calculation authorization.';
COMMENT ON FUNCTION public.insert_reported_phase3_fact(text, uuid, smallint, uuid, jsonb) IS
  'Server-role-only, SECURITY INVOKER Phase 3 insert. Verifies profile owner/year, restricts columns by table, and atomically records the fact as reported_needs_review.';
COMMENT ON FUNCTION public.assert_tax_business_profile_year_consistency() IS
  'Requires each Phase 3 business tax year to match its tax profile year.';

NOTIFY pgrst, 'reload schema';

COMMIT;
