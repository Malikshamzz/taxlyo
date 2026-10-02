-- Phase 3: persistent, source-reconciled Schedule C, Form 1099, freelance, and gig economy facts.
--
-- Freelancers, contractors, creators, consultants, and sole proprietors require
-- separate, owner-scoped tracking of business entities, 1099 forms (NEC, K, MISC),
-- receipts reconciliation, categorized expenses, vehicles, home office, and depreciable assets.
-- All operations are protected by RLS and owner authorization.

-- Keep the owner resolver out of the public RPC schema.  Earlier project
-- baselines provide only public.can_access_tax_profile(uuid); create the
-- private, policy-only wrapper when it is absent, but never replace a newer
-- project's existing private implementation.
CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC;
REVOKE ALL ON SCHEMA app_private FROM anon;
REVOKE ALL ON SCHEMA app_private FROM authenticated;
GRANT USAGE ON SCHEMA app_private TO authenticated;

DO $create_private_profile_access_helper$
BEGIN
  IF to_regprocedure('app_private.can_access_tax_profile(uuid)') IS NULL THEN
    IF to_regprocedure('public.can_access_tax_profile(uuid)') IS NULL THEN
      RAISE EXCEPTION
        'Phase 3 requires app_private.can_access_tax_profile(uuid) or public.can_access_tax_profile(uuid).';
    END IF;

    EXECUTE $create_function$
      CREATE FUNCTION app_private.can_access_tax_profile(profile_id uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public, auth, pg_temp
      AS $function_body$
        SELECT public.can_access_tax_profile(profile_id);
      $function_body$
    $create_function$;
  END IF;
END;
$create_private_profile_access_helper$;

REVOKE ALL ON FUNCTION app_private.can_access_tax_profile(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.can_access_tax_profile(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION app_private.can_access_tax_profile(uuid) TO authenticated;

-- 1. Business Entities Table
CREATE TABLE IF NOT EXISTS public.tax_businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  business_name text NOT NULL CHECK (char_length(business_name) BETWEEN 1 AND 255),
  entity_type text NOT NULL DEFAULT 'sole_proprietorship' CHECK (entity_type IN ('sole_proprietorship', 'single_member_llc', 'partnership_activity', 'statutory_employee')),
  activity_type text NOT NULL DEFAULT 'freelance' CHECK (activity_type IN ('freelance', 'creator', 'gig_economy', 'contractor', 'consulting', 'retail', 'service', 'other')),
  principal_activity_code text CHECK (principal_activity_code IS NULL OR char_length(principal_activity_code) <= 10),
  accounting_method text NOT NULL DEFAULT 'cash' CHECK (accounting_method IN ('cash', 'accrual', 'other')),
  tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year BETWEEN 2024 AND 2026),
  is_specified_service_trade_or_business boolean NOT NULL DEFAULT false,
  uses_agricultural_or_horticultural_cooperative boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_businesses_profile_year_idx
  ON public.tax_businesses (tax_profile_id, tax_year, updated_at DESC);

-- 2. Form 1099 Records Table
CREATE TABLE IF NOT EXISTS public.tax_1099_forms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.tax_businesses(id) ON DELETE CASCADE,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  form_type text NOT NULL CHECK (form_type IN ('1099_nec', '1099_k', '1099_misc')),
  payer_name text NOT NULL CHECK (char_length(payer_name) BETWEEN 1 AND 255),
  payer_tin text CHECK (payer_tin IS NULL OR char_length(payer_tin) <= 30),
  recipient text NOT NULL DEFAULT 'primary' CHECK (recipient IN ('primary', 'spouse')),
  reporting_status text NOT NULL DEFAULT 'original' CHECK (reporting_status IN ('original', 'corrected_replacement', 'duplicate_disputed')),
  corrects_form_id uuid REFERENCES public.tax_1099_forms(id) ON DELETE RESTRICT,
  nec_box1_nonemployee_compensation_cents bigint NOT NULL DEFAULT 0 CHECK (nec_box1_nonemployee_compensation_cents BETWEEN 0 AND 9007199254740991),
  nec_box4_federal_income_tax_withheld_cents bigint NOT NULL DEFAULT 0 CHECK (nec_box4_federal_income_tax_withheld_cents BETWEEN 0 AND 9007199254740991),
  k_box1a_gross_amount_cents bigint NOT NULL DEFAULT 0 CHECK (k_box1a_gross_amount_cents BETWEEN 0 AND 9007199254740991),
  k_box4_federal_income_tax_withheld_cents bigint NOT NULL DEFAULT 0 CHECK (k_box4_federal_income_tax_withheld_cents BETWEEN 0 AND 9007199254740991),
  misc_box1_rents_cents bigint NOT NULL DEFAULT 0 CHECK (misc_box1_rents_cents BETWEEN 0 AND 9007199254740991),
  misc_box2_royalties_cents bigint NOT NULL DEFAULT 0 CHECK (misc_box2_royalties_cents BETWEEN 0 AND 9007199254740991),
  misc_box3_other_income_cents bigint NOT NULL DEFAULT 0 CHECK (misc_box3_other_income_cents BETWEEN 0 AND 9007199254740991),
  misc_box4_federal_income_tax_withheld_cents bigint NOT NULL DEFAULT 0 CHECK (misc_box4_federal_income_tax_withheld_cents BETWEEN 0 AND 9007199254740991),
  payment_processor_fees_cents bigint NOT NULL DEFAULT 0 CHECK (payment_processor_fees_cents BETWEEN 0 AND 9007199254740991),
  nominee_amount_cents bigint NOT NULL DEFAULT 0 CHECK (nominee_amount_cents BETWEEN 0 AND 9007199254740991),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_1099_forms_correction_shape_check CHECK (
    (reporting_status IN ('original', 'duplicate_disputed') AND corrects_form_id IS NULL)
    OR (reporting_status = 'corrected_replacement' AND corrects_form_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS tax_1099_forms_biz_profile_idx
  ON public.tax_1099_forms (business_id, tax_profile_id);

-- 3. Business Receipts Reconciliation Table
CREATE TABLE IF NOT EXISTS public.tax_business_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.tax_businesses(id) ON DELETE CASCADE,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  gross_sales_or_receipts_cents bigint NOT NULL DEFAULT 0 CHECK (gross_sales_or_receipts_cents BETWEEN 0 AND 9007199254740991),
  returns_and_allowances_cents bigint NOT NULL DEFAULT 0 CHECK (returns_and_allowances_cents BETWEEN 0 AND 9007199254740991),
  chargebacks_cents bigint NOT NULL DEFAULT 0 CHECK (chargebacks_cents BETWEEN 0 AND 9007199254740991),
  unreported_cash_receipts_cents bigint NOT NULL DEFAULT 0 CHECK (unreported_cash_receipts_cents BETWEEN 0 AND 9007199254740991),
  payment_platform_gross_cents bigint NOT NULL DEFAULT 0 CHECK (payment_platform_gross_cents BETWEEN 0 AND 9007199254740991),
  payment_platform_fees_deducted_cents bigint NOT NULL DEFAULT 0 CHECK (payment_platform_fees_deducted_cents BETWEEN 0 AND 9007199254740991),
  nominee_distributions_cents bigint NOT NULL DEFAULT 0 CHECK (nominee_distributions_cents BETWEEN 0 AND 9007199254740991),
  cost_of_goods_sold_cents bigint NOT NULL DEFAULT 0 CHECK (cost_of_goods_sold_cents BETWEEN 0 AND 9007199254740991),
  other_business_income_cents bigint NOT NULL DEFAULT 0 CHECK (other_business_income_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Categorized Business Expenses Table
CREATE TABLE IF NOT EXISTS public.tax_business_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.tax_businesses(id) ON DELETE CASCADE,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN (
    'advertising', 'car_and_truck', 'commissions_and_fees', 'contract_labor', 'depletion',
    'employee_benefits', 'insurance', 'legal_and_professional', 'office_expense',
    'pension_profit_sharing', 'rent_lease_vehicles_machinery_equipment', 'rent_lease_other_business_property',
    'repairs_and_maintenance', 'supplies', 'taxes_and_licenses', 'travel', 'deductible_meals',
    'utilities', 'software_subscriptions', 'internet_and_phone', 'bank_and_processing_fees', 'other_expenses'
  )),
  description text,
  gross_amount_cents bigint NOT NULL CHECK (gross_amount_cents BETWEEN 0 AND 9007199254740991),
  business_use_percentage numeric(5,2) NOT NULL DEFAULT 100.00 CHECK (business_use_percentage BETWEEN 0.00 AND 100.00),
  deductible_amount_cents bigint NOT NULL CHECK (deductible_amount_cents BETWEEN 0 AND 9007199254740991),
  payment_source text NOT NULL DEFAULT 'business_account' CHECK (payment_source IN ('business_account', 'personal_account', 'credit_card', 'cash', 'other')),
  documentation_verified boolean NOT NULL DEFAULT true,
  is_personal_disallowed boolean NOT NULL DEFAULT false,
  capitalization_required boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_business_expenses_biz_idx
  ON public.tax_business_expenses (business_id, tax_profile_id, category);

-- 5. Business Vehicles Table
CREATE TABLE IF NOT EXISTS public.tax_business_vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.tax_businesses(id) ON DELETE CASCADE,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  vehicle_description text NOT NULL CHECK (char_length(vehicle_description) BETWEEN 1 AND 255),
  date_placed_in_service date,
  calculation_method text NOT NULL DEFAULT 'standard_mileage' CHECK (calculation_method IN ('standard_mileage', 'actual_expenses')),
  business_miles integer NOT NULL DEFAULT 0 CHECK (business_miles >= 0),
  commuting_miles integer NOT NULL DEFAULT 0 CHECK (commuting_miles >= 0),
  personal_miles integer NOT NULL DEFAULT 0 CHECK (personal_miles >= 0),
  documentation_verified boolean NOT NULL DEFAULT true,
  actual_fuel_repairs_insurance_cents bigint NOT NULL DEFAULT 0 CHECK (actual_fuel_repairs_insurance_cents BETWEEN 0 AND 9007199254740991),
  actual_depreciation_cents bigint NOT NULL DEFAULT 0 CHECK (actual_depreciation_cents BETWEEN 0 AND 9007199254740991),
  disposition_date date,
  sale_proceeds_cents bigint NOT NULL DEFAULT 0 CHECK (sale_proceeds_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Business Home Offices Table
CREATE TABLE IF NOT EXISTS public.tax_business_home_offices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.tax_businesses(id) ON DELETE CASCADE,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  calculation_method text NOT NULL DEFAULT 'simplified' CHECK (calculation_method IN ('simplified', 'actual_expenses')),
  office_square_footage integer NOT NULL CHECK (office_square_footage > 0 AND office_square_footage <= 10000),
  total_home_square_footage integer CHECK (total_home_square_footage IS NULL OR total_home_square_footage >= office_square_footage),
  is_exclusive_use boolean NOT NULL DEFAULT true,
  is_regular_use boolean NOT NULL DEFAULT true,
  is_principal_place_of_business boolean NOT NULL DEFAULT true,
  direct_expenses_cents bigint NOT NULL DEFAULT 0 CHECK (direct_expenses_cents BETWEEN 0 AND 9007199254740991),
  indirect_utilities_insurance_cents bigint NOT NULL DEFAULT 0 CHECK (indirect_utilities_insurance_cents BETWEEN 0 AND 9007199254740991),
  indirect_rent_mortgage_cents bigint NOT NULL DEFAULT 0 CHECK (indirect_rent_mortgage_cents BETWEEN 0 AND 9007199254740991),
  prior_year_carryforward_cents bigint NOT NULL DEFAULT 0 CHECK (prior_year_carryforward_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Depreciable Assets Table
CREATE TABLE IF NOT EXISTS public.tax_business_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.tax_businesses(id) ON DELETE CASCADE,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  asset_description text NOT NULL CHECK (char_length(asset_description) BETWEEN 1 AND 255),
  asset_type text NOT NULL CHECK (asset_type IN ('computer', 'camera_equipment', 'furniture', 'machinery', 'software', 'vehicle', 'other')),
  date_placed_in_service date NOT NULL,
  cost_basis_cents bigint NOT NULL CHECK (cost_basis_cents BETWEEN 0 AND 9007199254740991),
  business_use_percentage numeric(5,2) NOT NULL DEFAULT 100.00 CHECK (business_use_percentage BETWEEN 0.00 AND 100.00),
  is_de_minimis_safe_harbor boolean NOT NULL DEFAULT false,
  section_179_elected_cents bigint NOT NULL DEFAULT 0 CHECK (section_179_elected_cents BETWEEN 0 AND 9007199254740991),
  bonus_depreciation_claimed boolean NOT NULL DEFAULT false,
  bonus_depreciation_rate_percent integer NOT NULL DEFAULT 0 CHECK (bonus_depreciation_rate_percent BETWEEN 0 AND 100),
  recovery_period_years numeric(4,1) NOT NULL DEFAULT 5.0 CHECK (recovery_period_years > 0),
  depreciation_method text NOT NULL DEFAULT 'macrs_200_db' CHECK (depreciation_method IN ('macrs_200_db', 'straight_line', 'section_179_only', 'de_minimis_safe_harbor')),
  prior_depreciation_cents bigint NOT NULL DEFAULT 0 CHECK (prior_depreciation_cents BETWEEN 0 AND 9007199254740991),
  disposition_date date,
  sale_proceeds_cents bigint NOT NULL DEFAULT 0 CHECK (sale_proceeds_cents BETWEEN 0 AND 9007199254740991),
  section_1245_recapture_cents bigint NOT NULL DEFAULT 0 CHECK (section_1245_recapture_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_business_assets_biz_idx
  ON public.tax_business_assets (business_id, tax_profile_id);

-- Enable RLS across all Phase 3 tables
ALTER TABLE public.tax_businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_1099_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_business_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_business_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_business_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_business_home_offices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_business_assets ENABLE ROW LEVEL SECURITY;

-- Default privileges vary across existing projects.  Close every browser
-- role explicitly before allowing owner-scoped reads so a deployment cannot
-- inherit a direct DML grant from an older baseline.
REVOKE ALL ON TABLE public.tax_businesses FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_1099_forms FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_business_receipts FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_business_expenses FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_business_vehicles FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_business_home_offices FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_business_assets FROM PUBLIC;

REVOKE ALL ON TABLE public.tax_businesses FROM anon;
REVOKE ALL ON TABLE public.tax_1099_forms FROM anon;
REVOKE ALL ON TABLE public.tax_business_receipts FROM anon;
REVOKE ALL ON TABLE public.tax_business_expenses FROM anon;
REVOKE ALL ON TABLE public.tax_business_vehicles FROM anon;
REVOKE ALL ON TABLE public.tax_business_home_offices FROM anon;
REVOKE ALL ON TABLE public.tax_business_assets FROM anon;

REVOKE ALL ON TABLE public.tax_businesses FROM authenticated;
REVOKE ALL ON TABLE public.tax_1099_forms FROM authenticated;
REVOKE ALL ON TABLE public.tax_business_receipts FROM authenticated;
REVOKE ALL ON TABLE public.tax_business_expenses FROM authenticated;
REVOKE ALL ON TABLE public.tax_business_vehicles FROM authenticated;
REVOKE ALL ON TABLE public.tax_business_home_offices FROM authenticated;
REVOKE ALL ON TABLE public.tax_business_assets FROM authenticated;

GRANT SELECT ON TABLE public.tax_businesses TO authenticated;
GRANT SELECT ON TABLE public.tax_1099_forms TO authenticated;
GRANT SELECT ON TABLE public.tax_business_receipts TO authenticated;
GRANT SELECT ON TABLE public.tax_business_expenses TO authenticated;
GRANT SELECT ON TABLE public.tax_business_vehicles TO authenticated;
GRANT SELECT ON TABLE public.tax_business_home_offices TO authenticated;
GRANT SELECT ON TABLE public.tax_business_assets TO authenticated;

-- RLS SELECT Policies use the private, authenticated owner resolver.  The
-- SELECT wrapper makes the stable helper an initPlan rather than a per-row
-- function call.
DROP POLICY IF EXISTS tax_businesses_select ON public.tax_businesses;
CREATE POLICY tax_businesses_select ON public.tax_businesses
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_1099_forms_select ON public.tax_1099_forms;
CREATE POLICY tax_1099_forms_select ON public.tax_1099_forms
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_business_receipts_select ON public.tax_business_receipts;
CREATE POLICY tax_business_receipts_select ON public.tax_business_receipts
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_business_expenses_select ON public.tax_business_expenses;
CREATE POLICY tax_business_expenses_select ON public.tax_business_expenses
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_business_vehicles_select ON public.tax_business_vehicles;
CREATE POLICY tax_business_vehicles_select ON public.tax_business_vehicles
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_business_home_offices_select ON public.tax_business_home_offices;
CREATE POLICY tax_business_home_offices_select ON public.tax_business_home_offices
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_business_assets_select ON public.tax_business_assets;
CREATE POLICY tax_business_assets_select ON public.tax_business_assets
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

-- Triggers for automatic updated_at timestamp management
DROP TRIGGER IF EXISTS tr_tax_businesses_updated_at ON public.tax_businesses;
CREATE TRIGGER tr_tax_businesses_updated_at BEFORE UPDATE ON public.tax_businesses
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_1099_forms_updated_at ON public.tax_1099_forms;
CREATE TRIGGER tr_tax_1099_forms_updated_at BEFORE UPDATE ON public.tax_1099_forms
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_business_receipts_updated_at ON public.tax_business_receipts;
CREATE TRIGGER tr_tax_business_receipts_updated_at BEFORE UPDATE ON public.tax_business_receipts
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_business_expenses_updated_at ON public.tax_business_expenses;
CREATE TRIGGER tr_tax_business_expenses_updated_at BEFORE UPDATE ON public.tax_business_expenses
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_business_vehicles_updated_at ON public.tax_business_vehicles;
CREATE TRIGGER tr_tax_business_vehicles_updated_at BEFORE UPDATE ON public.tax_business_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_business_home_offices_updated_at ON public.tax_business_home_offices;
CREATE TRIGGER tr_tax_business_home_offices_updated_at BEFORE UPDATE ON public.tax_business_home_offices
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_business_assets_updated_at ON public.tax_business_assets;
CREATE TRIGGER tr_tax_business_assets_updated_at BEFORE UPDATE ON public.tax_business_assets
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

COMMENT ON TABLE public.tax_businesses IS
  'Phase 3 Schedule C business entities scoped by tax profile and tax year.';
COMMENT ON TABLE public.tax_1099_forms IS
  'Phase 3 Forms 1099-NEC, 1099-K, and 1099-MISC with duplicate/replacement resolution.';
COMMENT ON TABLE public.tax_business_expenses IS
  'Phase 3 Schedule C categorized expenses with mixed-use percentages and personal disallowances.';
