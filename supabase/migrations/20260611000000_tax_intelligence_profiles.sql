-- Phase 1: Tax Intelligence Profile Engine
-- Normalized profile module tables for the central source of truth.
-- Every future engine reads from these tables.

-- This policy helper is intentionally security-definer: profile-module RLS
-- needs to resolve the parent tax profile without recursively evaluating the
-- tax_profiles policy. It still authorizes only the profile owner or an active
-- member of the owning organization.
CREATE OR REPLACE FUNCTION public.can_access_tax_profile(profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tax_profiles tp
    WHERE tp.id = profile_id
      AND (
        tp.user_id = auth.uid()
        OR (
          tp.organization_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.organization_members om
            WHERE om.organization_id = tp.organization_id
              AND om.user_id = auth.uid()
              AND om.status = 'active'
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_tax_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_tax_profile(uuid) TO authenticated;

-- ============================================================
-- 1. personal_profiles
-- ============================================================
CREATE TABLE IF NOT EXISTS public.personal_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  first_name text NOT NULL CHECK (char_length(first_name) BETWEEN 1 AND 120),
  middle_name text CHECK (middle_name IS NULL OR char_length(middle_name) <= 120),
  last_name text NOT NULL CHECK (char_length(last_name) BETWEEN 1 AND 120),
  suffix text CHECK (suffix IS NULL OR suffix IN ('Jr', 'Sr', 'II', 'III', 'IV')),
  date_of_birth date,
  ssn_last4 text CHECK (ssn_last4 IS NULL OR ssn_last4 ~ '^[0-9]{4}$'),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 20),
  email text CHECK (email IS NULL OR char_length(email) <= 254),
  is_blind boolean NOT NULL DEFAULT false,
  is_disabled boolean NOT NULL DEFAULT false,
  is_us_citizen boolean NOT NULL DEFAULT true,
  is_resident_alien boolean NOT NULL DEFAULT false,
  has_itin boolean NOT NULL DEFAULT false,
  itin_last4 text CHECK (itin_last4 IS NULL OR itin_last4 ~ '^[0-9]{4}$'),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tax_profile_id)
);

-- ============================================================
-- 2. filing_profiles
-- ============================================================
CREATE TABLE IF NOT EXISTS public.filing_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  filing_status text NOT NULL DEFAULT 'single'
    CHECK (filing_status IN (
      'single', 'married_jointly', 'married_separately',
      'head_of_household', 'qualifying_surviving_spouse'
    )),
  efile_consent boolean NOT NULL DEFAULT true,
  prior_year_agi_cents bigint CHECK (prior_year_agi_cents IS NULL OR prior_year_agi_cents >= 0),
  prior_year_pin text CHECK (prior_year_pin IS NULL OR prior_year_pin ~ '^[0-9]{5}$'),
  identity_protection_pin text CHECK (identity_protection_pin IS NULL OR identity_protection_pin ~ '^[0-9]{6}$'),
  direct_deposit_routing text CHECK (direct_deposit_routing IS NULL OR char_length(direct_deposit_routing) = 9),
  direct_deposit_account text CHECK (direct_deposit_account IS NULL OR char_length(direct_deposit_account) BETWEEN 4 AND 17),
  direct_deposit_type text CHECK (direct_deposit_type IS NULL OR direct_deposit_type IN ('checking', 'savings')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tax_profile_id)
);

-- ============================================================
-- 3. household_members
-- ============================================================
CREATE TABLE IF NOT EXISTS public.household_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  relationship text NOT NULL
    CHECK (relationship IN (
      'spouse', 'son', 'daughter', 'stepson', 'stepdaughter',
      'foster_child', 'sibling', 'parent', 'grandparent',
      'grandchild', 'niece', 'nephew', 'uncle', 'aunt',
      'other_relative', 'none_of_above'
    )),
  first_name text NOT NULL CHECK (char_length(first_name) BETWEEN 1 AND 120),
  middle_name text CHECK (middle_name IS NULL OR char_length(middle_name) <= 120),
  last_name text NOT NULL CHECK (char_length(last_name) BETWEEN 1 AND 120),
  suffix text CHECK (suffix IS NULL OR suffix IN ('Jr', 'Sr', 'II', 'III', 'IV')),
  date_of_birth date,
  ssn_last4 text CHECK (ssn_last4 IS NULL OR ssn_last4 ~ '^[0-9]{4}$'),
  is_dependent boolean NOT NULL DEFAULT false,
  is_qualifying_child boolean NOT NULL DEFAULT false,
  is_qualifying_relative boolean NOT NULL DEFAULT false,
  is_disabled boolean NOT NULL DEFAULT false,
  is_blind boolean NOT NULL DEFAULT false,
  is_student boolean NOT NULL DEFAULT false,
  months_lived_in_home integer CHECK (months_lived_in_home IS NULL OR months_lived_in_home BETWEEN 0 AND 12),
  gross_income_cents bigint CHECK (gross_income_cents IS NULL OR gross_income_cents >= 0),
  lives_with_taxpayer boolean NOT NULL DEFAULT true,
  citizenship text NOT NULL DEFAULT 'us_citizen'
    CHECK (citizenship IN ('us_citizen', 'us_national', 'resident_alien', 'nonresident_alien')),
  sort_order integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- 4. income_sources (replaces simulation-era income; more granular)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.income_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  business_profile_id uuid, -- FK added after business_profiles created
  income_type text NOT NULL
    CHECK (income_type IN (
      'w2', '1099_nec', '1099_k', '1099_misc',
      'self_employment', 'rental', 'royalties',
      'dividends_ordinary', 'dividends_qualified',
      'interest', 'crypto', 'stock_gains', 'stock_losses',
      'foreign_income', 'unemployment', 'retirement_distribution',
      'social_security', 'alimony', 'gambling',
      'partnership_k1', 's_corp_k1', 'trust_k1',
      'other'
    )),
  payer_name text CHECK (payer_name IS NULL OR char_length(payer_name) <= 180),
  amount_cents bigint NOT NULL DEFAULT 0,
  federal_tax_withheld_cents bigint NOT NULL DEFAULT 0,
  state_tax_withheld_cents bigint NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  state_code char(2),
  locality text,
  is_recurring boolean NOT NULL DEFAULT false,
  recurring_frequency text CHECK (
    recurring_frequency IS NULL OR recurring_frequency IN (
      'weekly', 'biweekly', 'monthly', 'quarterly', 'annual'
    )
  ),
  tax_year_earned integer,
  description text,
  data_source text NOT NULL DEFAULT 'user_entered'
    CHECK (data_source IN ('user_entered', 'document_extracted', 'estimated', 'imported')),
  confidence_score numeric(3,2) CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
  sort_order integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- 5. business_profiles
-- ============================================================
CREATE TABLE IF NOT EXISTS public.business_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  business_entity_id uuid REFERENCES public.business_entities(id) ON DELETE SET NULL,
  business_name text CHECK (business_name IS NULL OR char_length(business_name) <= 180),
  entity_type text NOT NULL DEFAULT 'sole_proprietorship'
    CHECK (entity_type IN (
      'sole_proprietorship', 'llc', 's_corp', 'c_corp', 'partnership', 'other'
    )),
  tax_classification text NOT NULL DEFAULT 'sole_proprietorship'
    CHECK (tax_classification IN (
      'disregarded_entity', 'partnership', 's_corp', 'c_corp', 'sole_proprietorship', 'other'
    )),
  industry text,
  occupation text,
  naics_code text CHECK (naics_code IS NULL OR char_length(naics_code) BETWEEN 2 AND 6),
  business_activity text,
  -- Specialized business types
  is_creator boolean NOT NULL DEFAULT false,
  is_agency boolean NOT NULL DEFAULT false,
  is_realtor boolean NOT NULL DEFAULT false,
  is_trucker boolean NOT NULL DEFAULT false,
  is_farmer boolean NOT NULL DEFAULT false,
  is_fisherman boolean NOT NULL DEFAULT false,
  is_airbnb_host boolean NOT NULL DEFAULT false,
  --
  ein_last4 text CHECK (ein_last4 IS NULL OR ein_last4 ~ '^[0-9]{4}$'),
  state_of_formation char(2),
  start_date date,
  end_date date,
  uses_home_office boolean NOT NULL DEFAULT false,
  home_office_sqft integer CHECK (home_office_sqft IS NULL OR home_office_sqft > 0),
  home_total_sqft integer CHECK (home_total_sqft IS NULL OR home_total_sqft > 0),
  accounting_method text NOT NULL DEFAULT 'cash'
    CHECK (accounting_method IN ('cash', 'accrual', 'other')),
  has_employees boolean NOT NULL DEFAULT false,
  has_1099_contractors boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Add FK from income_sources to business_profiles
ALTER TABLE public.income_sources
  ADD CONSTRAINT fk_income_sources_business_profile
  FOREIGN KEY (business_profile_id) REFERENCES public.business_profiles(id) ON DELETE SET NULL;

-- ============================================================
-- 6. asset_records
-- ============================================================
CREATE TABLE IF NOT EXISTS public.asset_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  asset_type text NOT NULL
    CHECK (asset_type IN (
      'primary_home', 'second_home', 'rental_property',
      'vehicle', 'equipment', 'land', 'other'
    )),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 300),
  acquisition_date date,
  acquisition_cost_cents bigint CHECK (acquisition_cost_cents IS NULL OR acquisition_cost_cents >= 0),
  current_value_cents bigint CHECK (current_value_cents IS NULL OR current_value_cents >= 0),
  -- Property address (for homes/rental)
  address_line1 text,
  address_line2 text,
  city text,
  state_code char(2),
  zip_code text CHECK (zip_code IS NULL OR zip_code ~ '^[0-9]{5}(-[0-9]{4})?$'),
  -- Vehicle specifics
  vehicle_year integer CHECK (vehicle_year IS NULL OR vehicle_year BETWEEN 1900 AND 2100),
  vehicle_make text,
  vehicle_model text,
  business_use_percentage numeric(5,2) CHECK (business_use_percentage IS NULL OR (business_use_percentage >= 0 AND business_use_percentage <= 100)),
  total_miles_driven integer CHECK (total_miles_driven IS NULL OR total_miles_driven >= 0),
  business_miles_driven integer CHECK (business_miles_driven IS NULL OR business_miles_driven >= 0),
  -- Depreciation
  is_depreciable boolean NOT NULL DEFAULT false,
  depreciation_method text CHECK (depreciation_method IS NULL OR depreciation_method IN ('straight_line', 'macrs', 'section_179', 'bonus', 'none')),
  useful_life_years integer CHECK (useful_life_years IS NULL OR useful_life_years > 0),
  accumulated_depreciation_cents bigint CHECK (accumulated_depreciation_cents IS NULL OR accumulated_depreciation_cents >= 0),
  sort_order integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- 7. investment_accounts
-- ============================================================
CREATE TABLE IF NOT EXISTS public.investment_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  account_type text NOT NULL
    CHECK (account_type IN (
      'brokerage', 'crypto_wallet', 'crypto_exchange',
      'mutual_fund', 'bond', 'options',
      'traditional_ira', 'roth_ira', 'sep_ira',
      'solo_401k', 'employer_401k', 'simple_ira',
      '403b', '457b', 'hsa', 'esa',
      'other'
    )),
  institution_name text CHECK (institution_name IS NULL OR char_length(institution_name) <= 180),
  account_nickname text CHECK (account_nickname IS NULL OR char_length(account_nickname) <= 120),
  account_last4 text CHECK (account_last4 IS NULL OR account_last4 ~ '^[0-9]{4}$'),
  -- Balances
  balance_cents bigint CHECK (balance_cents IS NULL OR balance_cents >= 0),
  cost_basis_cents bigint CHECK (cost_basis_cents IS NULL OR cost_basis_cents >= 0),
  -- Contributions (for retirement accounts)
  annual_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (annual_contribution_cents >= 0),
  employer_match_cents bigint NOT NULL DEFAULT 0 CHECK (employer_match_cents >= 0),
  catch_up_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (catch_up_contribution_cents >= 0),
  contribution_type text CHECK (
    contribution_type IS NULL OR contribution_type IN ('employee', 'employer', 'owner', 'rollover', 'other')
  ),
  -- Distributions
  distribution_amount_cents bigint NOT NULL DEFAULT 0 CHECK (distribution_amount_cents >= 0),
  is_early_distribution boolean NOT NULL DEFAULT false,
  is_roth_conversion boolean NOT NULL DEFAULT false,
  -- Capital gains/losses
  realized_gains_cents bigint NOT NULL DEFAULT 0,
  realized_losses_cents bigint NOT NULL DEFAULT 0,
  has_wash_sales boolean NOT NULL DEFAULT false,
  --
  currency text NOT NULL DEFAULT 'USD',
  sort_order integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- 8. rental_properties
-- ============================================================
CREATE TABLE IF NOT EXISTS public.rental_properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  asset_record_id uuid REFERENCES public.asset_records(id) ON DELETE SET NULL,
  property_type text NOT NULL DEFAULT 'residential'
    CHECK (property_type IN ('residential', 'commercial', 'vacation', 'airbnb', 'other')),
  -- Address
  address_line1 text,
  address_line2 text,
  city text,
  state_code char(2),
  zip_code text CHECK (zip_code IS NULL OR zip_code ~ '^[0-9]{5}(-[0-9]{4})?$'),
  -- Financials
  gross_rental_income_cents bigint NOT NULL DEFAULT 0 CHECK (gross_rental_income_cents >= 0),
  mortgage_interest_cents bigint NOT NULL DEFAULT 0 CHECK (mortgage_interest_cents >= 0),
  property_tax_cents bigint NOT NULL DEFAULT 0 CHECK (property_tax_cents >= 0),
  insurance_cents bigint NOT NULL DEFAULT 0 CHECK (insurance_cents >= 0),
  repairs_maintenance_cents bigint NOT NULL DEFAULT 0 CHECK (repairs_maintenance_cents >= 0),
  hoa_fees_cents bigint NOT NULL DEFAULT 0 CHECK (hoa_fees_cents >= 0),
  management_fees_cents bigint NOT NULL DEFAULT 0 CHECK (management_fees_cents >= 0),
  utilities_cents bigint NOT NULL DEFAULT 0 CHECK (utilities_cents >= 0),
  other_expenses_cents bigint NOT NULL DEFAULT 0 CHECK (other_expenses_cents >= 0),
  -- Depreciation
  acquisition_date date,
  acquisition_cost_cents bigint CHECK (acquisition_cost_cents IS NULL OR acquisition_cost_cents >= 0),
  land_value_cents bigint CHECK (land_value_cents IS NULL OR land_value_cents >= 0),
  depreciation_start_date date,
  accumulated_depreciation_cents bigint NOT NULL DEFAULT 0 CHECK (accumulated_depreciation_cents >= 0),
  -- Usage
  personal_use_days integer NOT NULL DEFAULT 0 CHECK (personal_use_days >= 0),
  rental_days integer NOT NULL DEFAULT 0 CHECK (rental_days >= 0),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- 9. state_residency_periods (extends existing tax_profile_residencies)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.state_residency_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  state_code char(2) NOT NULL,
  locality text,
  residency_type text NOT NULL
    CHECK (residency_type IN ('resident', 'part_year_resident', 'nonresident')),
  start_date date NOT NULL,
  end_date date,
  is_domicile boolean NOT NULL DEFAULT false,
  is_primary boolean NOT NULL DEFAULT false,
  -- Work in state
  worked_in_state boolean NOT NULL DEFAULT false,
  income_earned_in_state_cents bigint CHECK (income_earned_in_state_cents IS NULL OR income_earned_in_state_cents >= 0),
  -- Local taxes
  has_local_income_tax boolean NOT NULL DEFAULT false,
  local_tax_jurisdiction text,
  -- Reciprocity
  has_reciprocity_agreement boolean NOT NULL DEFAULT false,
  reciprocity_with_state char(2),
  -- Allocation
  allocation_percent numeric(5,4) NOT NULL DEFAULT 1.0000
    CHECK (allocation_percent >= 0 AND allocation_percent <= 1),
  sort_order integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

-- ============================================================
-- 10. deduction_preferences
-- ============================================================
CREATE TABLE IF NOT EXISTS public.deduction_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  deduction_method_preference text NOT NULL DEFAULT 'undecided'
    CHECK (deduction_method_preference IN ('standard', 'itemized', 'undecided')),
  -- Itemized deduction categories
  mortgage_interest_cents bigint NOT NULL DEFAULT 0 CHECK (mortgage_interest_cents >= 0),
  state_local_taxes_cents bigint NOT NULL DEFAULT 0 CHECK (state_local_taxes_cents >= 0),
  property_taxes_cents bigint NOT NULL DEFAULT 0 CHECK (property_taxes_cents >= 0),
  charitable_cash_cents bigint NOT NULL DEFAULT 0 CHECK (charitable_cash_cents >= 0),
  charitable_noncash_cents bigint NOT NULL DEFAULT 0 CHECK (charitable_noncash_cents >= 0),
  medical_expenses_cents bigint NOT NULL DEFAULT 0 CHECK (medical_expenses_cents >= 0),
  student_loan_interest_cents bigint NOT NULL DEFAULT 0 CHECK (student_loan_interest_cents >= 0),
  educator_expenses_cents bigint NOT NULL DEFAULT 0 CHECK (educator_expenses_cents >= 0),
  -- Business deductions (simplified summary)
  home_office_deduction_cents bigint NOT NULL DEFAULT 0 CHECK (home_office_deduction_cents >= 0),
  vehicle_deduction_cents bigint NOT NULL DEFAULT 0 CHECK (vehicle_deduction_cents >= 0),
  travel_deduction_cents bigint NOT NULL DEFAULT 0 CHECK (travel_deduction_cents >= 0),
  equipment_deduction_cents bigint NOT NULL DEFAULT 0 CHECK (equipment_deduction_cents >= 0),
  other_business_deduction_cents bigint NOT NULL DEFAULT 0 CHECK (other_business_deduction_cents >= 0),
  -- Recurring expense categories (stored as array)
  expense_categories text[] NOT NULL DEFAULT '{}',
  -- Health
  has_hsa boolean NOT NULL DEFAULT false,
  hsa_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (hsa_contribution_cents >= 0),
  has_fsa boolean NOT NULL DEFAULT false,
  fsa_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (fsa_contribution_cents >= 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tax_profile_id)
);

-- ============================================================
-- 11. special_tax_situations
-- ============================================================
CREATE TABLE IF NOT EXISTS public.special_tax_situations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  -- FBAR / Foreign
  has_foreign_accounts boolean NOT NULL DEFAULT false,
  foreign_account_max_value_cents bigint CHECK (foreign_account_max_value_cents IS NULL OR foreign_account_max_value_cents >= 0),
  has_fbar_requirement boolean NOT NULL DEFAULT false,
  has_fatca_requirement boolean NOT NULL DEFAULT false,
  foreign_country_codes text[] NOT NULL DEFAULT '{}',
  -- Special occupations
  is_clergy boolean NOT NULL DEFAULT false,
  is_military boolean NOT NULL DEFAULT false,
  is_active_duty boolean NOT NULL DEFAULT false,
  military_combat_zone boolean NOT NULL DEFAULT false,
  is_educator boolean NOT NULL DEFAULT false,
  is_first_responder boolean NOT NULL DEFAULT false,
  -- Life events
  had_health_coverage_gap boolean NOT NULL DEFAULT false,
  received_advance_ptc boolean NOT NULL DEFAULT false,
  had_student_loans boolean NOT NULL DEFAULT false,
  had_education_expenses boolean NOT NULL DEFAULT false,
  adopted_child boolean NOT NULL DEFAULT false,
  received_eip boolean NOT NULL DEFAULT false,
  -- AMT
  is_amt_likely boolean NOT NULL DEFAULT false,
  exercised_iso boolean NOT NULL DEFAULT false,
  -- Other
  has_net_operating_loss boolean NOT NULL DEFAULT false,
  nol_carryforward_cents bigint CHECK (nol_carryforward_cents IS NULL OR nol_carryforward_cents >= 0),
  has_estimated_tax_penalty_risk boolean NOT NULL DEFAULT false,
  has_hobby_income boolean NOT NULL DEFAULT false,
  has_gambling_income boolean NOT NULL DEFAULT false,
  has_alimony boolean NOT NULL DEFAULT false,
  alimony_paid_cents bigint NOT NULL DEFAULT 0 CHECK (alimony_paid_cents >= 0),
  alimony_received_cents bigint NOT NULL DEFAULT 0 CHECK (alimony_received_cents >= 0),
  divorce_date_before_2019 boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tax_profile_id)
);

-- ============================================================
-- 12. profile_versions (full profile snapshots)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.profile_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  version_number integer NOT NULL DEFAULT 1 CHECK (version_number > 0),
  snapshot jsonb NOT NULL,
  change_summary text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tax_profile_id, version_number)
);

-- ============================================================
-- 13. Alter tax_profiles for profile intelligence scores
-- ============================================================
ALTER TABLE public.tax_profiles
  ADD COLUMN IF NOT EXISTS profile_status text NOT NULL DEFAULT 'draft'
    CHECK (profile_status IN ('draft', 'complete', 'needs_review')),
  ADD COLUMN IF NOT EXISTS completeness_score numeric(5,2) NOT NULL DEFAULT 0
    CHECK (completeness_score >= 0 AND completeness_score <= 100),
  ADD COLUMN IF NOT EXISTS confidence_score numeric(5,2) NOT NULL DEFAULT 0
    CHECK (confidence_score >= 0 AND confidence_score <= 100),
  ADD COLUMN IF NOT EXISTS readiness_score numeric(5,2) NOT NULL DEFAULT 0
    CHECK (readiness_score >= 0 AND readiness_score <= 100),
  ADD COLUMN IF NOT EXISTS last_reviewed_at timestamptz;

-- Add filing_status option for qualifying_surviving_spouse
ALTER TABLE public.tax_profiles
  DROP CONSTRAINT IF EXISTS tax_profiles_filing_status_check;
ALTER TABLE public.tax_profiles
  ADD CONSTRAINT tax_profiles_filing_status_check
  CHECK (filing_status IN (
    'single', 'married_jointly', 'married_separately',
    'head_of_household', 'qualifying_surviving_spouse'
  ));

-- ============================================================
-- 14. Alter audit_logs for profile module tracking
-- ============================================================
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS profile_module text
    CHECK (profile_module IS NULL OR profile_module IN (
      'personal', 'filing', 'household', 'income', 'business',
      'assets', 'investments', 'rentals', 'state_residency',
      'deductions', 'special_situations'
    ));

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_personal_profiles_tax_profile_id
  ON public.personal_profiles(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_filing_profiles_tax_profile_id
  ON public.filing_profiles(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_household_members_tax_profile_id
  ON public.household_members(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_income_sources_tax_profile_id
  ON public.income_sources(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_income_sources_income_type
  ON public.income_sources(tax_profile_id, income_type);
CREATE INDEX IF NOT EXISTS idx_business_profiles_tax_profile_id
  ON public.business_profiles(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_asset_records_tax_profile_id
  ON public.asset_records(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_asset_records_asset_type
  ON public.asset_records(tax_profile_id, asset_type);
CREATE INDEX IF NOT EXISTS idx_investment_accounts_tax_profile_id
  ON public.investment_accounts(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_rental_properties_tax_profile_id
  ON public.rental_properties(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_state_residency_periods_tax_profile_id
  ON public.state_residency_periods(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_state_residency_periods_state
  ON public.state_residency_periods(tax_profile_id, state_code);
CREATE INDEX IF NOT EXISTS idx_deduction_preferences_tax_profile_id
  ON public.deduction_preferences(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_special_tax_situations_tax_profile_id
  ON public.special_tax_situations(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_profile_versions_tax_profile_id
  ON public.profile_versions(tax_profile_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_profile_module
  ON public.audit_logs(profile_module) WHERE profile_module IS NOT NULL;

-- ============================================================
-- TRIGGERS (auto-update updated_at)
-- ============================================================
DROP TRIGGER IF EXISTS tr_personal_profiles_updated_at ON public.personal_profiles;
CREATE TRIGGER tr_personal_profiles_updated_at BEFORE UPDATE ON public.personal_profiles
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_filing_profiles_updated_at ON public.filing_profiles;
CREATE TRIGGER tr_filing_profiles_updated_at BEFORE UPDATE ON public.filing_profiles
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_household_members_updated_at ON public.household_members;
CREATE TRIGGER tr_household_members_updated_at BEFORE UPDATE ON public.household_members
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_income_sources_updated_at ON public.income_sources;
CREATE TRIGGER tr_income_sources_updated_at BEFORE UPDATE ON public.income_sources
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_business_profiles_updated_at ON public.business_profiles;
CREATE TRIGGER tr_business_profiles_updated_at BEFORE UPDATE ON public.business_profiles
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_asset_records_updated_at ON public.asset_records;
CREATE TRIGGER tr_asset_records_updated_at BEFORE UPDATE ON public.asset_records
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_investment_accounts_updated_at ON public.investment_accounts;
CREATE TRIGGER tr_investment_accounts_updated_at BEFORE UPDATE ON public.investment_accounts
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_rental_properties_updated_at ON public.rental_properties;
CREATE TRIGGER tr_rental_properties_updated_at BEFORE UPDATE ON public.rental_properties
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_state_residency_periods_updated_at ON public.state_residency_periods;
CREATE TRIGGER tr_state_residency_periods_updated_at BEFORE UPDATE ON public.state_residency_periods
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_deduction_preferences_updated_at ON public.deduction_preferences;
CREATE TRIGGER tr_deduction_preferences_updated_at BEFORE UPDATE ON public.deduction_preferences
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_special_tax_situations_updated_at ON public.special_tax_situations;
CREATE TRIGGER tr_special_tax_situations_updated_at BEFORE UPDATE ON public.special_tax_situations
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
ALTER TABLE public.personal_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.filing_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.income_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rental_properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.state_residency_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deduction_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.special_tax_situations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_versions ENABLE ROW LEVEL SECURITY;

-- All profile module tables: owner or org member can access
CREATE POLICY "personal_profiles_access" ON public.personal_profiles
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "filing_profiles_access" ON public.filing_profiles
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "household_members_access" ON public.household_members
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "income_sources_access" ON public.income_sources
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "business_profiles_access" ON public.business_profiles
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "asset_records_access" ON public.asset_records
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "investment_accounts_access" ON public.investment_accounts
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "rental_properties_access" ON public.rental_properties
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "state_residency_periods_access" ON public.state_residency_periods
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "deduction_preferences_access" ON public.deduction_preferences
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "special_tax_situations_access" ON public.special_tax_situations
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

CREATE POLICY "profile_versions_access" ON public.profile_versions
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));
