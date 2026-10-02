-- Phase 5: persistent, source-reconciled below-the-line federal itemized deductions facts.
--
-- Tracks Medical & Dental Expenses (IRC §213), State and Local Taxes (IRC §164),
-- Home Mortgage Interest (IRC §163(h)), Charitable Contributions (IRC §170),
-- Casualty & Disaster Losses (IRC §165), Investment Interest (IRC §163(d)),
-- and a non-deductible/excluded other-itemized ledger pending its own rule package.
-- All operations are protected by RLS and owner authorization.

BEGIN;

-- 1. Medical and Dental Expenses Table (IRC §213)
CREATE TABLE public.tax_medical_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  recipient text NOT NULL CHECK (recipient IN ('primary', 'spouse', 'dependent')),
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  qualified_expenses_cents bigint NOT NULL CHECK (qualified_expenses_cents BETWEEN 0 AND 9007199254740991),
  reimbursements_cents bigint NOT NULL CHECK (reimbursements_cents BETWEEN 0 AND 9007199254740991),
  amount_already_deducted_or_excluded_cents bigint NOT NULL CHECK (amount_already_deducted_or_excluded_cents BETWEEN 0 AND 9007199254740991),
  is_qualified_expense boolean NOT NULL,
  recipient_eligibility_verified boolean NOT NULL,
  payment_and_reimbursement_timing_verified boolean NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_medical_expenses_no_double_counted_amount CHECK (
    amount_already_deducted_or_excluded_cents <= qualified_expenses_cents
    AND reimbursements_cents <= qualified_expenses_cents - amount_already_deducted_or_excluded_cents
  )
);

CREATE INDEX tax_medical_expenses_profile_idx
  ON public.tax_medical_expenses (tax_profile_id, tax_year);

-- 2. State and Local Taxes (SALT) Table (IRC §164)
CREATE TABLE public.tax_salt_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  state_income_tax_cents bigint NOT NULL CHECK (state_income_tax_cents BETWEEN 0 AND 9007199254740991),
  local_income_tax_cents bigint NOT NULL CHECK (local_income_tax_cents BETWEEN 0 AND 9007199254740991),
  real_property_tax_cents bigint NOT NULL CHECK (real_property_tax_cents BETWEEN 0 AND 9007199254740991),
  personal_property_tax_cents bigint NOT NULL CHECK (personal_property_tax_cents BETWEEN 0 AND 9007199254740991),
  itemized_eligibility_verified boolean NOT NULL,
  using_sales_tax_election boolean NOT NULL,
  state_and_local_sales_tax_cents bigint NOT NULL CHECK (state_and_local_sales_tax_cents BETWEEN 0 AND 9007199254740991),
  modified_adjusted_gross_income_cents bigint CHECK (modified_adjusted_gross_income_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_salt_facts_unique_profile_year UNIQUE (tax_profile_id, tax_year)
);

CREATE INDEX tax_salt_facts_profile_idx
  ON public.tax_salt_facts (tax_profile_id, tax_year);

-- 3. Home Mortgage Interest Table (IRC §163(h))
CREATE TABLE public.tax_mortgage_interest (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  debt_outstanding_average_cents bigint NOT NULL CHECK (debt_outstanding_average_cents BETWEEN 0 AND 9007199254740991),
  annual_interest_paid_cents bigint NOT NULL CHECK (annual_interest_paid_cents BETWEEN 0 AND 9007199254740991),
  debt_classification text NOT NULL
    CHECK (debt_classification IN ('acquisition_post_tcja', 'acquisition_pre_tcja', 'grandfathered_requires_worksheet', 'refinance_requires_worksheet', 'home_equity_non_qualifying')),
  is_qualified_home boolean NOT NULL,
  lender_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tax_mortgage_interest_profile_idx
  ON public.tax_mortgage_interest (tax_profile_id, tax_year);

-- 4. Charitable Contributions Table (IRC §170)
CREATE TABLE public.tax_charitable_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 0 AND 9007199254740991),
  contribution_type text NOT NULL
    CHECK (contribution_type IN ('cash', 'ordinary_income_property', 'capital_gain_property', 'non_cash_other')),
  recipient_type text NOT NULL
    CHECK (recipient_type IN ('qualified_50pct_org', 'qualified_30pct_org', 'non_qualifying')),
  recipient_name text,
  has_written_acknowledgment boolean NOT NULL,
  has_required_substantiation boolean NOT NULL,
  non_cash_valuation_and_condition_verified boolean NOT NULL,
  recipient_eligibility_verified boolean NOT NULL,
  contribution_timing_verified boolean NOT NULL,
  reported_prior_year_carryover_cents bigint NOT NULL CHECK (reported_prior_year_carryover_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tax_charitable_contributions_profile_idx
  ON public.tax_charitable_contributions (tax_profile_id, tax_year);

-- 5. Casualty and Disaster Losses Table (IRC §165)
CREATE TABLE public.tax_casualty_losses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  gross_loss_cents bigint NOT NULL CHECK (gross_loss_cents BETWEEN 0 AND 9007199254740991),
  insurance_reimbursement_cents bigint NOT NULL CHECK (insurance_reimbursement_cents BETWEEN 0 AND 9007199254740991),
  loss_computation_verified boolean NOT NULL,
  reimbursement_recovery_facts_verified boolean NOT NULL,
  is_federally_declared_disaster_area boolean NOT NULL,
  is_state_declared_disaster_area boolean NOT NULL,
  is_qualified_disaster boolean NOT NULL,
  disaster_declaration_number text,
  event_description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_casualty_losses_declared_disaster_reference CHECK (
    NOT (is_federally_declared_disaster_area OR is_state_declared_disaster_area)
    OR NULLIF(btrim(disaster_declaration_number), '') IS NOT NULL
  ),
  CONSTRAINT tax_casualty_losses_state_declaration_tax_year CHECK (
    tax_year >= 2026 OR NOT is_state_declared_disaster_area
  ),
  CONSTRAINT tax_casualty_losses_qualified_disaster_requires_federal_declaration CHECK (
    NOT is_qualified_disaster OR is_federally_declared_disaster_area
  )
);

CREATE INDEX tax_casualty_losses_profile_idx
  ON public.tax_casualty_losses (tax_profile_id, tax_year);

-- 6. Investment Interest Table (IRC §163(d))
CREATE TABLE public.tax_investment_interest (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  interest_paid_cents bigint NOT NULL CHECK (interest_paid_cents BETWEEN 0 AND 9007199254740991),
  net_investment_income_cents bigint NOT NULL CHECK (net_investment_income_cents BETWEEN 0 AND 9007199254740991),
  form_4952_computation_verified boolean NOT NULL,
  prior_year_carryforward_cents bigint NOT NULL CHECK (prior_year_carryforward_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_investment_interest_unique_profile_year UNIQUE (tax_profile_id, tax_year)
);

CREATE INDEX tax_investment_interest_profile_idx
  ON public.tax_investment_interest (tax_profile_id, tax_year);

-- 7. Other Itemized Deductions Ledger
--
-- This records reported amounts that do not yet have a released, line-specific
-- Schedule A calculation package. Rows are intentionally not an authorization
-- to deduct the amount: they preserve the taxpayer fact and audit trail while
-- the engine returns an explicit excluded/needs-review result.
CREATE TABLE public.tax_other_itemized_deductions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 0 AND 9007199254740991),
  category text NOT NULL CHECK (category IN (
    'unreimbursed_employee_expense',
    'tax_preparation_fee',
    'miscellaneous_2_percent',
    'gambling_loss_requires_winnings_worksheet',
    'net_qualified_disaster_loss_requires_form_4684',
    'income_producing_property_casualty_or_theft_loss_requires_form_4684_or_4797',
    'federal_estate_tax_on_income_in_respect_of_decedent',
    'amortizable_bond_premium',
    'ordinary_loss_contingent_or_inflation_indexed_debt',
    'claim_of_right_repayment_over_3000',
    'unrecovered_investment_in_pension',
    'impairment_related_work_expense_disabled_person',
    'other_unclassified'
  )),
  documentation_verified boolean NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tax_other_itemized_deductions_profile_idx
  ON public.tax_other_itemized_deductions (tax_profile_id, tax_year);

-- Enable RLS across all Phase 5 tables
ALTER TABLE public.tax_medical_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_salt_facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_mortgage_interest ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_charitable_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_casualty_losses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_investment_interest ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_other_itemized_deductions ENABLE ROW LEVEL SECURITY;

-- Revoke all permissions from anon role
REVOKE ALL ON TABLE public.tax_medical_expenses FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_salt_facts FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_mortgage_interest FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_charitable_contributions FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_casualty_losses FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_investment_interest FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_other_itemized_deductions FROM PUBLIC;

REVOKE ALL ON TABLE public.tax_medical_expenses FROM anon;
REVOKE ALL ON TABLE public.tax_salt_facts FROM anon;
REVOKE ALL ON TABLE public.tax_mortgage_interest FROM anon;
REVOKE ALL ON TABLE public.tax_charitable_contributions FROM anon;
REVOKE ALL ON TABLE public.tax_casualty_losses FROM anon;
REVOKE ALL ON TABLE public.tax_investment_interest FROM anon;
REVOKE ALL ON TABLE public.tax_other_itemized_deductions FROM anon;

-- Direct client mutations are explicitly closed until validated owner-scoped write RPCs are deployed
REVOKE ALL ON TABLE public.tax_medical_expenses FROM authenticated;
REVOKE ALL ON TABLE public.tax_salt_facts FROM authenticated;
REVOKE ALL ON TABLE public.tax_mortgage_interest FROM authenticated;
REVOKE ALL ON TABLE public.tax_charitable_contributions FROM authenticated;
REVOKE ALL ON TABLE public.tax_casualty_losses FROM authenticated;
REVOKE ALL ON TABLE public.tax_investment_interest FROM authenticated;
REVOKE ALL ON TABLE public.tax_other_itemized_deductions FROM authenticated;

-- Grant SELECT only to authenticated users subject to owner check
GRANT SELECT ON TABLE public.tax_medical_expenses TO authenticated;
GRANT SELECT ON TABLE public.tax_salt_facts TO authenticated;
GRANT SELECT ON TABLE public.tax_mortgage_interest TO authenticated;
GRANT SELECT ON TABLE public.tax_charitable_contributions TO authenticated;
GRANT SELECT ON TABLE public.tax_casualty_losses TO authenticated;
GRANT SELECT ON TABLE public.tax_investment_interest TO authenticated;
GRANT SELECT ON TABLE public.tax_other_itemized_deductions TO authenticated;

-- RLS SELECT Policies. These names are intentionally not replaced: a database
-- with pre-existing Phase 5 policy objects is schema drift and must fail the
-- migration instead of silently accepting an unknown authorization state.
CREATE POLICY tax_medical_expenses_select ON public.tax_medical_expenses
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE POLICY tax_salt_facts_select ON public.tax_salt_facts
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE POLICY tax_mortgage_interest_select ON public.tax_mortgage_interest
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE POLICY tax_charitable_contributions_select ON public.tax_charitable_contributions
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE POLICY tax_casualty_losses_select ON public.tax_casualty_losses
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE POLICY tax_investment_interest_select ON public.tax_investment_interest
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE POLICY tax_other_itemized_deductions_select ON public.tax_other_itemized_deductions
  FOR SELECT TO authenticated USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

-- Triggers for updated_at. A pre-existing trigger is likewise a migration
-- drift condition, not something this migration silently replaces.
CREATE TRIGGER tr_tax_medical_expenses_updated_at BEFORE UPDATE ON public.tax_medical_expenses
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER tr_tax_salt_facts_updated_at BEFORE UPDATE ON public.tax_salt_facts
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER tr_tax_mortgage_interest_updated_at BEFORE UPDATE ON public.tax_mortgage_interest
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER tr_tax_charitable_contributions_updated_at BEFORE UPDATE ON public.tax_charitable_contributions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER tr_tax_casualty_losses_updated_at BEFORE UPDATE ON public.tax_casualty_losses
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER tr_tax_investment_interest_updated_at BEFORE UPDATE ON public.tax_investment_interest
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER tr_tax_other_itemized_deductions_updated_at BEFORE UPDATE ON public.tax_other_itemized_deductions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

COMMENT ON TABLE public.tax_medical_expenses IS
  'Phase 5 medical and dental itemized-deduction facts under IRC §213. Recipient eligibility and payment/reimbursement timing are explicit rather than inferred from a record label or an amount alone.';
COMMENT ON TABLE public.tax_salt_facts IS
  'Phase 5 State and Local Tax (SALT) deduction facts under IRC §164 with an explicit income-versus-sales-tax election, Schedule A modified AGI, an itemized-eligibility verification, and filing-status-aware annual limits.';
COMMENT ON TABLE public.tax_mortgage_interest IS
  'Phase 5 home mortgage-interest facts under IRC §163(h): post-10/13/1987 pre- and post-2017 acquisition debt, possible pre-1987 grandfathered debt, non-qualifying home-equity debt, and refinancing records. Grandfathered and refinancing records remain blocked until the complete Pub. 936 worksheet facts are persisted.';
COMMENT ON TABLE public.tax_charitable_contributions IS
  'Phase 5 charitable contribution facts under IRC §170 with recipient qualification, payment-year timing, cash/non-cash substantiation, property valuation/condition, and written acknowledgment. A taxpayer-reported historical carryover is retained as an unresolved fact, not a determined usable carryover, until character, origin year, expiration, and Pub. 526 ordering are reconciled.';
COMMENT ON COLUMN public.tax_charitable_contributions.reported_prior_year_carryover_cents IS
  'Taxpayer-reported historical carryover amount only. It is not eligible for deduction or a determinable carryforward output until a future owner-scoped carryover worksheet captures its character, origin year, expiration, and ordering.';
COMMENT ON TABLE public.tax_casualty_losses IS
  'Phase 5 casualty and disaster loss facts under IRC §165. Loss-computation and reimbursement/recovery facts, disaster status, and declaration reference are explicit; qualified-disaster worksheet treatment remains a calculation release gate.';
COMMENT ON TABLE public.tax_investment_interest IS
  'Phase 5 investment-interest facts under IRC §163(d), including an explicit Form 4952 reconciliation fact, net-investment-income amount, and carryforward. The current calculation package remains release-blocked pending full worksheet evidence.';
COMMENT ON TABLE public.tax_other_itemized_deductions IS
  'Reported Phase 5 other itemized-deduction facts. This is an exclusion ledger, not a deduction table: no row becomes deductible until a released, line-specific Schedule A/form worksheet engine exists.';

NOTIFY pgrst, 'reload schema';

COMMIT;
