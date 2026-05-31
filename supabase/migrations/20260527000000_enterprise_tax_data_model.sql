-- Phase 3: Enterprise tax data model
-- Additive schema expansion for multi-entity, multi-state, multi-year tax operations.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  slug text UNIQUE,
  account_type text NOT NULL DEFAULT 'individual'
    CHECK (account_type IN ('individual', 'team', 'enterprise')),
  billing_status text NOT NULL DEFAULT 'trialing'
    CHECK (billing_status IN ('trialing', 'active', 'past_due', 'canceled', 'internal')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.organization_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member'
    CHECK (role IN ('owner', 'admin', 'member', 'viewer', 'advisor')),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'invited', 'disabled')),
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.tax_years (
  tax_year integer PRIMARY KEY CHECK (tax_year BETWEEN 2000 AND 2100),
  status text NOT NULL DEFAULT 'planning'
    CHECK (status IN ('planning', 'open', 'locked', 'archived')),
  federal_rule_status text NOT NULL DEFAULT 'not_loaded'
    CHECK (federal_rule_status IN ('not_loaded', 'partial', 'loaded', 'verified')),
  state_rule_status text NOT NULL DEFAULT 'not_loaded'
    CHECK (state_rule_status IN ('not_loaded', 'partial', 'loaded', 'verified')),
  default_currency text NOT NULL DEFAULT 'USD',
  filing_opens_on date,
  filing_closes_on date,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.tax_years (
  tax_year,
  status,
  federal_rule_status,
  state_rule_status,
  metadata
)
VALUES
  (2024, 'planning', 'not_loaded', 'not_loaded', '{"architecture_ready": true}'::jsonb),
  (2025, 'planning', 'not_loaded', 'not_loaded', '{"architecture_ready": true}'::jsonb),
  (2026, 'open', 'partial', 'partial', '{"architecture_ready": true, "current_app_year": true}'::jsonb)
ON CONFLICT (tax_year) DO UPDATE
SET
  status = EXCLUDED.status,
  federal_rule_status = EXCLUDED.federal_rule_status,
  state_rule_status = EXCLUDED.state_rule_status,
  metadata = public.tax_years.metadata || EXCLUDED.metadata,
  updated_at = now();

CREATE TABLE IF NOT EXISTS public.tax_rule_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_year integer NOT NULL REFERENCES public.tax_years(tax_year) ON DELETE RESTRICT,
  jurisdiction_level text NOT NULL
    CHECK (jurisdiction_level IN ('federal', 'state', 'local')),
  state_code char(2),
  locality text,
  rule_domain text NOT NULL
    CHECK (rule_domain IN (
      'income',
      'payroll',
      'self_employment',
      'capital_gains',
      'retirement',
      'deductions',
      'credits',
      'reciprocity',
      'local',
      'business'
    )),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'loaded', 'verified', 'deprecated')),
  source_authority text,
  source_url text,
  effective_from date,
  effective_to date,
  checksum text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jurisdiction_level <> 'federal' OR state_code IS NULL)
);

CREATE TABLE IF NOT EXISTS public.business_entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  legal_name text NOT NULL CHECK (char_length(legal_name) BETWEEN 1 AND 180),
  entity_type text NOT NULL
    CHECK (entity_type IN ('sole_proprietorship', 'llc', 's_corp', 'c_corp', 'partnership', 'other')),
  tax_classification text NOT NULL DEFAULT 'sole_proprietorship'
    CHECK (tax_classification IN ('disregarded_entity', 'partnership', 's_corp', 'c_corp', 'sole_proprietorship', 'other')),
  state_of_formation char(2),
  ein_last4 text CHECK (ein_last4 IS NULL OR ein_last4 ~ '^[0-9]{4}$'),
  start_date date,
  end_date date,
  payroll_enabled boolean NOT NULL DEFAULT false,
  accounting_method text NOT NULL DEFAULT 'cash'
    CHECK (accounting_method IN ('cash', 'accrual', 'other')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.tax_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  tax_year integer NOT NULL REFERENCES public.tax_years(tax_year) ON DELETE RESTRICT,
  filing_status text NOT NULL
    CHECK (filing_status IN ('single', 'married_jointly', 'married_separately', 'head_of_household')),
  primary_state_code char(2) NOT NULL,
  primary_locality text,
  residency_type text NOT NULL DEFAULT 'resident'
    CHECK (residency_type IN ('resident', 'part_year_resident', 'nonresident')),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'archived', 'locked')),
  currency text NOT NULL DEFAULT 'USD',
  household_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.onboarding_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  current_step text NOT NULL DEFAULT 'welcome',
  status text NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'in_progress', 'completed', 'abandoned')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tax_profile_residencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  state_code char(2) NOT NULL,
  locality text,
  residency_type text NOT NULL
    CHECK (residency_type IN ('resident', 'part_year_resident', 'nonresident')),
  start_date date NOT NULL,
  end_date date,
  allocation_percent numeric(5,4) NOT NULL CHECK (allocation_percent >= 0 AND allocation_percent <= 1),
  is_domicile boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.income_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  business_entity_id uuid REFERENCES public.business_entities(id) ON DELETE SET NULL,
  source_type text NOT NULL
    CHECK (source_type IN ('w2', '1099_misc', '1099_nec', 'dividend', 'interest', 'capital_gains', 'rental', 'other')),
  payer_name text,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  currency text NOT NULL DEFAULT 'USD',
  state_code char(2),
  locality text,
  earned_from date,
  earned_to date,
  recurring_frequency text NOT NULL DEFAULT 'once'
    CHECK (recurring_frequency IN ('once', 'weekly', 'monthly', 'quarterly', 'annual', 'variable')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (earned_to IS NULL OR earned_from IS NULL OR earned_to >= earned_from)
);

CREATE TABLE IF NOT EXISTS public.tax_profile_state_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  income_record_id uuid REFERENCES public.income_records(id) ON DELETE CASCADE,
  state_code char(2) NOT NULL,
  locality text,
  allocation_type text NOT NULL
    CHECK (allocation_type IN ('residency', 'work_location', 'source', 'payroll', 'reciprocity', 'manual')),
  allocation_percent numeric(5,4) CHECK (allocation_percent IS NULL OR (allocation_percent >= 0 AND allocation_percent <= 1)),
  allocation_amount_cents bigint CHECK (allocation_amount_cents IS NULL OR allocation_amount_cents >= 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.deduction_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  business_entity_id uuid REFERENCES public.business_entities(id) ON DELETE SET NULL,
  category text NOT NULL
    CHECK (category IN ('business', 'medical', 'education', 'charity', 'home_office', 'travel', 'equipment', 'other')),
  deduction_method text NOT NULL DEFAULT 'actual'
    CHECK (deduction_method IN ('actual', 'simplified', 'standard', 'itemized', 'other')),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  currency text NOT NULL DEFAULT 'USD',
  state_code char(2),
  evidence_document_id uuid REFERENCES public.documents(id) ON DELETE SET NULL,
  description text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.retirement_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  business_entity_id uuid REFERENCES public.business_entities(id) ON DELETE SET NULL,
  account_type text NOT NULL
    CHECK (account_type IN ('traditional_ira', 'roth_ira', 'sep_ira', 'solo_401k', 'employer_401k', 'simple_ira', 'other')),
  contribution_type text NOT NULL DEFAULT 'employee'
    CHECK (contribution_type IN ('employee', 'employer', 'owner', 'other')),
  annual_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (annual_contribution_cents >= 0),
  employer_match_cents bigint NOT NULL DEFAULT 0 CHECK (employer_match_cents >= 0),
  catch_up_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (catch_up_contribution_cents >= 0),
  currency text NOT NULL DEFAULT 'USD',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.quarterly_tax_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  jurisdiction_level text NOT NULL
    CHECK (jurisdiction_level IN ('federal', 'state', 'local')),
  state_code char(2),
  locality text,
  quarter integer NOT NULL CHECK (quarter BETWEEN 1 AND 4),
  due_date date NOT NULL,
  paid_date date,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  currency text NOT NULL DEFAULT 'USD',
  payment_method text,
  confirmation_ref text,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'paid', 'missed', 'canceled')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jurisdiction_level <> 'federal' OR state_code IS NULL)
);

CREATE TABLE IF NOT EXISTS public.simulation_scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 140),
  scenario_type text NOT NULL
    CHECK (scenario_type IN (
      'baseline',
      'forecast',
      'relocation',
      'entity_comparison',
      'deduction_optimization',
      'retirement',
      'quarterly',
      'business_structure',
      'custom'
    )),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'running', 'completed', 'archived')),
  input_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  result_snapshot jsonb,
  is_shareable boolean NOT NULL DEFAULT false,
  share_token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.calculation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  simulation_scenario_id uuid REFERENCES public.simulation_scenarios(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  tax_year integer NOT NULL REFERENCES public.tax_years(tax_year) ON DELETE RESTRICT,
  engine_version text NOT NULL,
  rule_manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
  input_hash text NOT NULL,
  input_snapshot jsonb NOT NULL,
  result_snapshot jsonb NOT NULL,
  trace jsonb NOT NULL DEFAULT '{}'::jsonb,
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  duration_ms integer CHECK (duration_ms IS NULL OR duration_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  simulation_scenario_id uuid REFERENCES public.simulation_scenarios(id) ON DELETE SET NULL,
  calculation_run_id uuid REFERENCES public.calculation_runs(id) ON DELETE SET NULL,
  recommendation_type text NOT NULL
    CHECK (recommendation_type IN ('deduction', 'optimization', 'audit_risk', 'quarterly', 'state', 'business', 'retirement')),
  severity text NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'opportunity', 'warning', 'critical')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'accepted', 'dismissed', 'applied', 'expired')),
  confidence numeric(5,4) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 180),
  rationale text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  action_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.report_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  simulation_scenario_id uuid REFERENCES public.simulation_scenarios(id) ON DELETE SET NULL,
  calculation_run_id uuid REFERENCES public.calculation_runs(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  report_type text NOT NULL
    CHECK (report_type IN ('annual_summary', 'projection', 'comparison', 'audit_risk', 'deduction', 'quarterly', 'business_health')),
  format text NOT NULL DEFAULT 'pdf'
    CHECK (format IN ('pdf', 'json', 'csv', 'html')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'ready', 'failed', 'expired')),
  storage_path text,
  share_token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  expires_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tax_document_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  income_record_id uuid REFERENCES public.income_records(id) ON DELETE SET NULL,
  deduction_record_id uuid REFERENCES public.deduction_records(id) ON DELETE SET NULL,
  business_entity_id uuid REFERENCES public.business_entities(id) ON DELETE SET NULL,
  link_type text NOT NULL
    CHECK (link_type IN ('source_document', 'receipt', 'return', 'transcript', 'statement', 'evidence')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_logs
ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS tax_profile_id uuid REFERENCES public.tax_profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS calculation_run_id uuid REFERENCES public.calculation_runs(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_organization_members_user_id ON public.organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_organization_members_org_id ON public.organization_members(organization_id);
CREATE INDEX IF NOT EXISTS idx_business_entities_owner_user_id ON public.business_entities(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_business_entities_organization_id ON public.business_entities(organization_id);
CREATE INDEX IF NOT EXISTS idx_tax_rule_sets_lookup ON public.tax_rule_sets(tax_year, jurisdiction_level, state_code, rule_domain, status);
CREATE INDEX IF NOT EXISTS idx_tax_profiles_user_year ON public.tax_profiles(user_id, tax_year);
CREATE INDEX IF NOT EXISTS idx_tax_profiles_org_year ON public.tax_profiles(organization_id, tax_year);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tax_profiles_one_active_individual
  ON public.tax_profiles(user_id, tax_year)
  WHERE organization_id IS NULL AND status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS idx_tax_profiles_one_active_org
  ON public.tax_profiles(organization_id, user_id, tax_year)
  WHERE organization_id IS NOT NULL AND status = 'active';
CREATE INDEX IF NOT EXISTS idx_onboarding_sessions_tax_profile_id ON public.onboarding_sessions(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_tax_profile_residencies_profile_state ON public.tax_profile_residencies(tax_profile_id, state_code);
CREATE INDEX IF NOT EXISTS idx_income_records_tax_profile_id ON public.income_records(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_income_records_business_entity_id ON public.income_records(business_entity_id);
CREATE INDEX IF NOT EXISTS idx_state_allocations_profile_state ON public.tax_profile_state_allocations(tax_profile_id, state_code);
CREATE INDEX IF NOT EXISTS idx_state_allocations_income_record_id ON public.tax_profile_state_allocations(income_record_id);
CREATE INDEX IF NOT EXISTS idx_deduction_records_tax_profile_id ON public.deduction_records(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_deduction_records_business_entity_id ON public.deduction_records(business_entity_id);
CREATE INDEX IF NOT EXISTS idx_retirement_accounts_tax_profile_id ON public.retirement_accounts(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_quarterly_tax_payments_profile_due ON public.quarterly_tax_payments(tax_profile_id, due_date);
CREATE INDEX IF NOT EXISTS idx_simulation_scenarios_tax_profile_id ON public.simulation_scenarios(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_calculation_runs_profile_created ON public.calculation_runs(tax_profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_calculation_runs_input_hash ON public.calculation_runs(input_hash);
CREATE INDEX IF NOT EXISTS idx_ai_recommendations_profile_status ON public.ai_recommendations(tax_profile_id, status);
CREATE INDEX IF NOT EXISTS idx_report_exports_profile_status ON public.report_exports(tax_profile_id, status);
CREATE INDEX IF NOT EXISTS idx_tax_document_links_tax_profile_id ON public.tax_document_links(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_tax_document_links_document_id ON public.tax_document_links(document_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_organization_id ON public.audit_logs(organization_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tax_profile_id ON public.audit_logs(tax_profile_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_user_id ON public.audit_logs(actor_user_id);

DROP TRIGGER IF EXISTS tr_organizations_updated_at ON public.organizations;
CREATE TRIGGER tr_organizations_updated_at BEFORE UPDATE ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_organization_members_updated_at ON public.organization_members;
CREATE TRIGGER tr_organization_members_updated_at BEFORE UPDATE ON public.organization_members
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_years_updated_at ON public.tax_years;
CREATE TRIGGER tr_tax_years_updated_at BEFORE UPDATE ON public.tax_years
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_rule_sets_updated_at ON public.tax_rule_sets;
CREATE TRIGGER tr_tax_rule_sets_updated_at BEFORE UPDATE ON public.tax_rule_sets
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_business_entities_updated_at ON public.business_entities;
CREATE TRIGGER tr_business_entities_updated_at BEFORE UPDATE ON public.business_entities
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_profiles_updated_at ON public.tax_profiles;
CREATE TRIGGER tr_tax_profiles_updated_at BEFORE UPDATE ON public.tax_profiles
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_onboarding_sessions_updated_at ON public.onboarding_sessions;
CREATE TRIGGER tr_onboarding_sessions_updated_at BEFORE UPDATE ON public.onboarding_sessions
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_profile_residencies_updated_at ON public.tax_profile_residencies;
CREATE TRIGGER tr_tax_profile_residencies_updated_at BEFORE UPDATE ON public.tax_profile_residencies
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_income_records_updated_at ON public.income_records;
CREATE TRIGGER tr_income_records_updated_at BEFORE UPDATE ON public.income_records
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_deduction_records_updated_at ON public.deduction_records;
CREATE TRIGGER tr_deduction_records_updated_at BEFORE UPDATE ON public.deduction_records
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_retirement_accounts_updated_at ON public.retirement_accounts;
CREATE TRIGGER tr_retirement_accounts_updated_at BEFORE UPDATE ON public.retirement_accounts
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_quarterly_tax_payments_updated_at ON public.quarterly_tax_payments;
CREATE TRIGGER tr_quarterly_tax_payments_updated_at BEFORE UPDATE ON public.quarterly_tax_payments
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_simulation_scenarios_updated_at ON public.simulation_scenarios;
CREATE TRIGGER tr_simulation_scenarios_updated_at BEFORE UPDATE ON public.simulation_scenarios
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_ai_recommendations_updated_at ON public.ai_recommendations;
CREATE TRIGGER tr_ai_recommendations_updated_at BEFORE UPDATE ON public.ai_recommendations
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_report_exports_updated_at ON public.report_exports;
CREATE TRIGGER tr_report_exports_updated_at BEFORE UPDATE ON public.report_exports
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE OR REPLACE FUNCTION public.is_org_member(org_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = org_id
      AND om.user_id = auth.uid()
      AND om.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_admin(org_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = org_id
      AND om.user_id = auth.uid()
      AND om.status = 'active'
      AND om.role IN ('owner', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_owner(org_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = org_id
      AND om.user_id = auth.uid()
      AND om.status = 'active'
      AND om.role = 'owner'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_tax_profile(profile_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tax_profiles tp
    WHERE tp.id = profile_id
      AND (
        tp.user_id = auth.uid()
        OR public.is_org_member(tp.organization_id)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_business_entity(entity_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.business_entities be
    WHERE be.id = entity_id
      AND (
        be.owner_user_id = auth.uid()
        OR public.is_org_member(be.organization_id)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_organization_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.created_by IS NOT NULL THEN
    INSERT INTO public.organization_members (
      organization_id,
      user_id,
      role,
      status
    )
    VALUES (
      NEW.id,
      NEW.created_by,
      'owner',
      'active'
    )
    ON CONFLICT (organization_id, user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_organizations_owner_membership ON public.organizations;
CREATE TRIGGER tr_organizations_owner_membership
AFTER INSERT ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.handle_new_organization_owner();

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_rule_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_profile_residencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.income_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_profile_state_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deduction_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retirement_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quarterly_tax_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calculation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_document_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tax_years_select" ON public.tax_years;
CREATE POLICY "tax_years_select" ON public.tax_years
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "tax_rule_sets_select" ON public.tax_rule_sets;
CREATE POLICY "tax_rule_sets_select" ON public.tax_rule_sets
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "organizations_select" ON public.organizations;
DROP POLICY IF EXISTS "organizations_insert" ON public.organizations;
DROP POLICY IF EXISTS "organizations_update" ON public.organizations;
DROP POLICY IF EXISTS "organizations_delete" ON public.organizations;
CREATE POLICY "organizations_select" ON public.organizations
  FOR SELECT TO authenticated USING (public.is_org_member(id) OR created_by = auth.uid());
CREATE POLICY "organizations_insert" ON public.organizations
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "organizations_update" ON public.organizations
  FOR UPDATE TO authenticated USING (public.is_org_admin(id)) WITH CHECK (public.is_org_admin(id));
CREATE POLICY "organizations_delete" ON public.organizations
  FOR DELETE TO authenticated USING (public.is_org_owner(id));

DROP POLICY IF EXISTS "organization_members_select" ON public.organization_members;
DROP POLICY IF EXISTS "organization_members_insert" ON public.organization_members;
DROP POLICY IF EXISTS "organization_members_update" ON public.organization_members;
DROP POLICY IF EXISTS "organization_members_delete" ON public.organization_members;
CREATE POLICY "organization_members_select" ON public.organization_members
  FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "organization_members_insert" ON public.organization_members
  FOR INSERT TO authenticated WITH CHECK (public.is_org_admin(organization_id));
CREATE POLICY "organization_members_update" ON public.organization_members
  FOR UPDATE TO authenticated USING (public.is_org_admin(organization_id)) WITH CHECK (public.is_org_admin(organization_id));
CREATE POLICY "organization_members_delete" ON public.organization_members
  FOR DELETE TO authenticated USING (public.is_org_admin(organization_id));

DROP POLICY IF EXISTS "business_entities_select" ON public.business_entities;
DROP POLICY IF EXISTS "business_entities_insert" ON public.business_entities;
DROP POLICY IF EXISTS "business_entities_update" ON public.business_entities;
DROP POLICY IF EXISTS "business_entities_delete" ON public.business_entities;
CREATE POLICY "business_entities_select" ON public.business_entities
  FOR SELECT TO authenticated USING (owner_user_id = auth.uid() OR public.is_org_member(organization_id));
CREATE POLICY "business_entities_insert" ON public.business_entities
  FOR INSERT TO authenticated WITH CHECK (owner_user_id = auth.uid() AND (organization_id IS NULL OR public.is_org_member(organization_id)));
CREATE POLICY "business_entities_update" ON public.business_entities
  FOR UPDATE TO authenticated USING (owner_user_id = auth.uid() OR public.is_org_admin(organization_id))
  WITH CHECK (owner_user_id = auth.uid() OR public.is_org_admin(organization_id));
CREATE POLICY "business_entities_delete" ON public.business_entities
  FOR DELETE TO authenticated USING (owner_user_id = auth.uid() OR public.is_org_admin(organization_id));

DROP POLICY IF EXISTS "tax_profiles_select" ON public.tax_profiles;
DROP POLICY IF EXISTS "tax_profiles_insert" ON public.tax_profiles;
DROP POLICY IF EXISTS "tax_profiles_update" ON public.tax_profiles;
DROP POLICY IF EXISTS "tax_profiles_delete" ON public.tax_profiles;
CREATE POLICY "tax_profiles_select" ON public.tax_profiles
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_org_member(organization_id));
CREATE POLICY "tax_profiles_insert" ON public.tax_profiles
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND (organization_id IS NULL OR public.is_org_member(organization_id)));
CREATE POLICY "tax_profiles_update" ON public.tax_profiles
  FOR UPDATE TO authenticated USING (user_id = auth.uid() OR public.is_org_admin(organization_id))
  WITH CHECK (user_id = auth.uid() OR public.is_org_admin(organization_id));
CREATE POLICY "tax_profiles_delete" ON public.tax_profiles
  FOR DELETE TO authenticated USING (user_id = auth.uid() OR public.is_org_admin(organization_id));

DROP POLICY IF EXISTS "onboarding_sessions_select" ON public.onboarding_sessions;
DROP POLICY IF EXISTS "onboarding_sessions_insert" ON public.onboarding_sessions;
DROP POLICY IF EXISTS "onboarding_sessions_update" ON public.onboarding_sessions;
CREATE POLICY "onboarding_sessions_select" ON public.onboarding_sessions
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.can_access_tax_profile(tax_profile_id));
CREATE POLICY "onboarding_sessions_insert" ON public.onboarding_sessions
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND (tax_profile_id IS NULL OR public.can_access_tax_profile(tax_profile_id)));
CREATE POLICY "onboarding_sessions_update" ON public.onboarding_sessions
  FOR UPDATE TO authenticated USING (user_id = auth.uid() OR public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (user_id = auth.uid() OR public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "tax_profile_residencies_owner_access" ON public.tax_profile_residencies;
CREATE POLICY "tax_profile_residencies_owner_access" ON public.tax_profile_residencies
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "income_records_owner_access" ON public.income_records;
CREATE POLICY "income_records_owner_access" ON public.income_records
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "tax_profile_state_allocations_owner_access" ON public.tax_profile_state_allocations;
CREATE POLICY "tax_profile_state_allocations_owner_access" ON public.tax_profile_state_allocations
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "deduction_records_owner_access" ON public.deduction_records;
CREATE POLICY "deduction_records_owner_access" ON public.deduction_records
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "retirement_accounts_owner_access" ON public.retirement_accounts;
CREATE POLICY "retirement_accounts_owner_access" ON public.retirement_accounts
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "quarterly_tax_payments_owner_access" ON public.quarterly_tax_payments;
CREATE POLICY "quarterly_tax_payments_owner_access" ON public.quarterly_tax_payments
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "simulation_scenarios_owner_access" ON public.simulation_scenarios;
CREATE POLICY "simulation_scenarios_owner_access" ON public.simulation_scenarios
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "calculation_runs_select" ON public.calculation_runs;
DROP POLICY IF EXISTS "calculation_runs_insert" ON public.calculation_runs;
CREATE POLICY "calculation_runs_select" ON public.calculation_runs
  FOR SELECT TO authenticated USING (public.can_access_tax_profile(tax_profile_id));
CREATE POLICY "calculation_runs_insert" ON public.calculation_runs
  FOR INSERT TO authenticated WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "ai_recommendations_owner_access" ON public.ai_recommendations;
CREATE POLICY "ai_recommendations_owner_access" ON public.ai_recommendations
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "report_exports_owner_access" ON public.report_exports;
CREATE POLICY "report_exports_owner_access" ON public.report_exports
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "tax_document_links_owner_access" ON public.tax_document_links;
CREATE POLICY "tax_document_links_owner_access" ON public.tax_document_links
  FOR ALL TO authenticated USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

DROP POLICY IF EXISTS "audit_logs_org_select" ON public.audit_logs;
CREATE POLICY "audit_logs_org_select" ON public.audit_logs
  FOR SELECT TO authenticated USING (
    public.is_org_member(organization_id)
    OR public.can_access_tax_profile(tax_profile_id)
    OR actor_user_id = auth.uid()
  );
