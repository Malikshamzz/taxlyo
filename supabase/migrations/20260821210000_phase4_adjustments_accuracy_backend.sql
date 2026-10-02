-- Phase 4: persistent, source-reconciled above-the-line federal deductions and adjustments facts.
--
-- Tracks Traditional IRA contributions, HSA contributions, Student Loan Interest,
-- Self-Employed Health Insurance, SEP / Solo 401(k) retirement plans, Educator Expenses,
-- and other Schedule 1 Part II adjustments. All operations are protected by RLS and owner authorization.

-- 1. Traditional IRA Contributions Table
CREATE TABLE IF NOT EXISTS public.tax_ira_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  recipient text NOT NULL DEFAULT 'primary' CHECK (recipient IN ('primary', 'spouse')),
  tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year BETWEEN 2024 AND 2026),
  contribution_amount_cents bigint NOT NULL DEFAULT 0 CHECK (contribution_amount_cents BETWEEN 0 AND 9007199254740991),
  is_covered_by_employer_plan boolean NOT NULL DEFAULT false,
  spouse_is_covered_by_employer_plan boolean NOT NULL DEFAULT false,
  is_spousal_ira boolean NOT NULL DEFAULT false,
  is_recharacterized boolean NOT NULL DEFAULT false,
  nondeductible_basis_cents bigint NOT NULL DEFAULT 0 CHECK (nondeductible_basis_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_ira_contributions_profile_idx
  ON public.tax_ira_contributions (tax_profile_id, tax_year);

-- 2. HSA Contributions Table
CREATE TABLE IF NOT EXISTS public.tax_hsa_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  recipient text NOT NULL DEFAULT 'primary' CHECK (recipient IN ('primary', 'spouse')),
  tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year BETWEEN 2024 AND 2026),
  coverage_type text NOT NULL DEFAULT 'individual' CHECK (coverage_type IN ('individual', 'family')),
  self_funded_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (self_funded_contribution_cents BETWEEN 0 AND 9007199254740991),
  employer_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (employer_contribution_cents BETWEEN 0 AND 9007199254740991),
  eligible_months_count smallint NOT NULL DEFAULT 12 CHECK (eligible_months_count BETWEEN 1 AND 12),
  is_enrolled_in_medicare boolean NOT NULL DEFAULT false,
  has_disqualifying_non_hdhp_coverage boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_hsa_contributions_profile_idx
  ON public.tax_hsa_contributions (tax_profile_id, tax_year);

-- 3. Student Loan Interest Table
CREATE TABLE IF NOT EXISTS public.tax_student_loan_interest (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year BETWEEN 2024 AND 2026),
  interest_paid_cents bigint NOT NULL DEFAULT 0 CHECK (interest_paid_cents BETWEEN 0 AND 9007199254740991),
  is_qualifying_borrower boolean NOT NULL DEFAULT true,
  is_qualified_student_loan boolean NOT NULL DEFAULT true,
  paid_by_third_party_non_dependent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_student_loan_interest_profile_idx
  ON public.tax_student_loan_interest (tax_profile_id, tax_year);

-- 4. Self-Employed Health Insurance Table
CREATE TABLE IF NOT EXISTS public.tax_self_employed_insurance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  business_id uuid REFERENCES public.tax_businesses(id) ON DELETE SET NULL,
  tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year BETWEEN 2024 AND 2026),
  annual_premium_paid_cents bigint NOT NULL DEFAULT 0 CHECK (annual_premium_paid_cents BETWEEN 0 AND 9007199254740991),
  eligible_months_count smallint NOT NULL DEFAULT 12 CHECK (eligible_months_count BETWEEN 1 AND 12),
  taxpayer_or_spouse_eligible_for_employer_plan boolean NOT NULL DEFAULT false,
  policy_type text NOT NULL DEFAULT 'medical' CHECK (policy_type IN ('medical', 'dental', 'long_term_care', 'vision', 'other')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_self_employed_insurance_profile_idx
  ON public.tax_self_employed_insurance (tax_profile_id, tax_year);

-- 5. Self-Employed Retirement Table (SEP / Solo 401(k))
CREATE TABLE IF NOT EXISTS public.tax_self_employed_retirement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  business_id uuid REFERENCES public.tax_businesses(id) ON DELETE SET NULL,
  tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year BETWEEN 2024 AND 2026),
  plan_type text NOT NULL DEFAULT 'sep_ira' CHECK (plan_type IN ('sep_ira', 'solo_401k', 'simple_ira')),
  sep_ira_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (sep_ira_contribution_cents BETWEEN 0 AND 9007199254740991),
  solo_401k_elective_deferral_cents bigint NOT NULL DEFAULT 0 CHECK (solo_401k_elective_deferral_cents BETWEEN 0 AND 9007199254740991),
  solo_401k_employer_profit_sharing_cents bigint NOT NULL DEFAULT 0 CHECK (solo_401k_employer_profit_sharing_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_self_employed_retirement_profile_idx
  ON public.tax_self_employed_retirement (tax_profile_id, tax_year);

-- 6. Educator Expenses Table
CREATE TABLE IF NOT EXISTS public.tax_educator_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  recipient text NOT NULL DEFAULT 'primary' CHECK (recipient IN ('primary', 'spouse')),
  tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year BETWEEN 2024 AND 2026),
  qualified_expenses_cents bigint NOT NULL DEFAULT 0 CHECK (qualified_expenses_cents BETWEEN 0 AND 9007199254740991),
  non_qualified_expenses_cents bigint NOT NULL DEFAULT 0 CHECK (non_qualified_expenses_cents BETWEEN 0 AND 9007199254740991),
  meets_k12_hours_requirement boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_educator_expenses_profile_idx
  ON public.tax_educator_expenses (tax_profile_id, tax_year);

-- 7. Other Adjustments Table
CREATE TABLE IF NOT EXISTS public.tax_other_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year BETWEEN 2024 AND 2026),
  early_withdrawal_penalty_cents bigint NOT NULL DEFAULT 0 CHECK (early_withdrawal_penalty_cents BETWEEN 0 AND 9007199254740991),
  alimony_paid_cents bigint NOT NULL DEFAULT 0 CHECK (alimony_paid_cents BETWEEN 0 AND 9007199254740991),
  alimony_agreement_date date,
  military_reservist_travel_cents bigint NOT NULL DEFAULT 0 CHECK (military_reservist_travel_cents BETWEEN 0 AND 9007199254740991),
  armed_forces_moving_expenses_cents bigint NOT NULL DEFAULT 0 CHECK (armed_forces_moving_expenses_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_other_adjustments_profile_idx
  ON public.tax_other_adjustments (tax_profile_id, tax_year);

-- Enable RLS across all Phase 4 tables
ALTER TABLE public.tax_ira_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_hsa_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_student_loan_interest ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_self_employed_insurance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_self_employed_retirement ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_educator_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_other_adjustments ENABLE ROW LEVEL SECURITY;

-- Default privileges vary across existing projects.  Close every browser
-- role explicitly before allowing owner-scoped reads so a deployment cannot
-- inherit a direct DML grant from an older baseline.
REVOKE ALL ON TABLE public.tax_ira_contributions FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_hsa_contributions FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_student_loan_interest FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_self_employed_insurance FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_self_employed_retirement FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_educator_expenses FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_other_adjustments FROM PUBLIC;

REVOKE ALL ON TABLE public.tax_ira_contributions FROM anon;
REVOKE ALL ON TABLE public.tax_hsa_contributions FROM anon;
REVOKE ALL ON TABLE public.tax_student_loan_interest FROM anon;
REVOKE ALL ON TABLE public.tax_self_employed_insurance FROM anon;
REVOKE ALL ON TABLE public.tax_self_employed_retirement FROM anon;
REVOKE ALL ON TABLE public.tax_educator_expenses FROM anon;
REVOKE ALL ON TABLE public.tax_other_adjustments FROM anon;

REVOKE ALL ON TABLE public.tax_ira_contributions FROM authenticated;
REVOKE ALL ON TABLE public.tax_hsa_contributions FROM authenticated;
REVOKE ALL ON TABLE public.tax_student_loan_interest FROM authenticated;
REVOKE ALL ON TABLE public.tax_self_employed_insurance FROM authenticated;
REVOKE ALL ON TABLE public.tax_self_employed_retirement FROM authenticated;
REVOKE ALL ON TABLE public.tax_educator_expenses FROM authenticated;
REVOKE ALL ON TABLE public.tax_other_adjustments FROM authenticated;

GRANT SELECT ON TABLE public.tax_ira_contributions TO authenticated;
GRANT SELECT ON TABLE public.tax_hsa_contributions TO authenticated;
GRANT SELECT ON TABLE public.tax_student_loan_interest TO authenticated;
GRANT SELECT ON TABLE public.tax_self_employed_insurance TO authenticated;
GRANT SELECT ON TABLE public.tax_self_employed_retirement TO authenticated;
GRANT SELECT ON TABLE public.tax_educator_expenses TO authenticated;
GRANT SELECT ON TABLE public.tax_other_adjustments TO authenticated;

-- RLS SELECT Policies
DROP POLICY IF EXISTS tax_ira_contributions_select ON public.tax_ira_contributions;
CREATE POLICY tax_ira_contributions_select ON public.tax_ira_contributions
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_hsa_contributions_select ON public.tax_hsa_contributions;
CREATE POLICY tax_hsa_contributions_select ON public.tax_hsa_contributions
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_student_loan_interest_select ON public.tax_student_loan_interest;
CREATE POLICY tax_student_loan_interest_select ON public.tax_student_loan_interest
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_self_employed_insurance_select ON public.tax_self_employed_insurance;
CREATE POLICY tax_self_employed_insurance_select ON public.tax_self_employed_insurance
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_self_employed_retirement_select ON public.tax_self_employed_retirement;
CREATE POLICY tax_self_employed_retirement_select ON public.tax_self_employed_retirement
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_educator_expenses_select ON public.tax_educator_expenses;
CREATE POLICY tax_educator_expenses_select ON public.tax_educator_expenses
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

DROP POLICY IF EXISTS tax_other_adjustments_select ON public.tax_other_adjustments;
CREATE POLICY tax_other_adjustments_select ON public.tax_other_adjustments
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

-- Triggers for updated_at
DROP TRIGGER IF EXISTS tr_tax_ira_contributions_updated_at ON public.tax_ira_contributions;
CREATE TRIGGER tr_tax_ira_contributions_updated_at BEFORE UPDATE ON public.tax_ira_contributions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_hsa_contributions_updated_at ON public.tax_hsa_contributions;
CREATE TRIGGER tr_tax_hsa_contributions_updated_at BEFORE UPDATE ON public.tax_hsa_contributions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_student_loan_interest_updated_at ON public.tax_student_loan_interest;
CREATE TRIGGER tr_tax_student_loan_interest_updated_at BEFORE UPDATE ON public.tax_student_loan_interest
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_self_employed_insurance_updated_at ON public.tax_self_employed_insurance;
CREATE TRIGGER tr_tax_self_employed_insurance_updated_at BEFORE UPDATE ON public.tax_self_employed_insurance
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_self_employed_retirement_updated_at ON public.tax_self_employed_retirement;
CREATE TRIGGER tr_tax_self_employed_retirement_updated_at BEFORE UPDATE ON public.tax_self_employed_retirement
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_educator_expenses_updated_at ON public.tax_educator_expenses;
CREATE TRIGGER tr_tax_educator_expenses_updated_at BEFORE UPDATE ON public.tax_educator_expenses
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_tax_other_adjustments_updated_at ON public.tax_other_adjustments;
CREATE TRIGGER tr_tax_other_adjustments_updated_at BEFORE UPDATE ON public.tax_other_adjustments
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

COMMENT ON TABLE public.tax_ira_contributions IS
  'Phase 4 Traditional IRA contributions, employer plan coverage, and spousal eligibility facts.';
COMMENT ON TABLE public.tax_hsa_contributions IS
  'Phase 4 HSA contributions, plan type (individual vs family), employer vs self-funded, and months eligible.';
COMMENT ON TABLE public.tax_self_employed_retirement IS
  'Phase 4 SEP IRA and Solo 401(k) contributions with statutory calculation base.';
