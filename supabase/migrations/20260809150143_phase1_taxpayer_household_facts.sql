-- Phase 1: taxpayer identity, household, and filing-status facts.
--
-- These columns extend the existing RLS-protected profile modules rather than
-- creating an unaudited parallel profile store.  All fields are nullable to
-- preserve existing planning-only records; null means “not established”, never
-- a tax-engine default.

ALTER TABLE public.personal_profiles
  ADD COLUMN IF NOT EXISTS can_be_claimed_as_dependent boolean,
  ADD COLUMN IF NOT EXISTS has_valid_taxpayer_identification boolean,
  ADD COLUMN IF NOT EXISTS has_valid_social_security_number boolean;

ALTER TABLE public.filing_profiles
  ADD COLUMN IF NOT EXISTS marital_status_at_year_end text
    CHECK (marital_status_at_year_end IS NULL OR marital_status_at_year_end IN (
      'unmarried', 'married', 'divorced', 'legally_separated', 'widowed', 'unknown'
    )),
  ADD COLUMN IF NOT EXISTS spouse_death_date date,
  ADD COLUMN IF NOT EXISTS remarriage_date date,
  ADD COLUMN IF NOT EXISTS files_joint_return boolean,
  ADD COLUMN IF NOT EXISTS lived_apart_from_spouse_last_six_months boolean,
  ADD COLUMN IF NOT EXISTS spouse_was_nonresident_alien boolean,
  ADD COLUMN IF NOT EXISTS elected_to_treat_nonresident_spouse_as_resident boolean,
  ADD COLUMN IF NOT EXISTS spouse_itemizes_deductions boolean,
  ADD COLUMN IF NOT EXISTS eligible_to_file_joint_in_year_of_spouse_death boolean,
  ADD COLUMN IF NOT EXISTS taxpayer_paid_home_costs_cents bigint
    CHECK (taxpayer_paid_home_costs_cents IS NULL OR taxpayer_paid_home_costs_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN IF NOT EXISTS total_home_costs_cents bigint
    CHECK (total_home_costs_cents IS NULL OR total_home_costs_cents BETWEEN 1 AND 9007199254740991),
  ADD CONSTRAINT filing_profiles_home_cost_share_check
    CHECK (
      taxpayer_paid_home_costs_cents IS NULL
      OR total_home_costs_cents IS NULL
      OR taxpayer_paid_home_costs_cents <= total_home_costs_cents
    );

ALTER TABLE public.household_members
  ADD COLUMN IF NOT EXISTS residency_nights_with_taxpayer integer
    CHECK (residency_nights_with_taxpayer IS NULL OR residency_nights_with_taxpayer BETWEEN 0 AND 366),
  ADD COLUMN IF NOT EXISTS full_time_student_months integer
    CHECK (full_time_student_months IS NULL OR full_time_student_months BETWEEN 0 AND 12),
  ADD COLUMN IF NOT EXISTS is_permanently_and_totally_disabled boolean,
  ADD COLUMN IF NOT EXISTS total_support_cents bigint
    CHECK (total_support_cents IS NULL OR total_support_cents BETWEEN 1 AND 9007199254740991),
  ADD COLUMN IF NOT EXISTS support_provided_by_taxpayer_cents bigint
    CHECK (support_provided_by_taxpayer_cents IS NULL OR support_provided_by_taxpayer_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN IF NOT EXISTS support_provided_by_member_cents bigint
    CHECK (support_provided_by_member_cents IS NULL OR support_provided_by_member_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN IF NOT EXISTS filed_joint_return boolean,
  ADD COLUMN IF NOT EXISTS joint_return_only_for_refund boolean,
  ADD COLUMN IF NOT EXISTS has_valid_taxpayer_identification boolean,
  ADD COLUMN IF NOT EXISTS has_valid_social_security_number boolean,
  ADD COLUMN IF NOT EXISTS relationship_valid_under_local_law boolean,
  ADD COLUMN IF NOT EXISTS is_qualifying_child_of_another_taxpayer boolean,
  ADD COLUMN IF NOT EXISTS is_designated_claimant_under_multiple_support_agreement boolean,
  ADD CONSTRAINT household_members_taxpayer_support_share_check
    CHECK (
      total_support_cents IS NULL
      OR support_provided_by_taxpayer_cents IS NULL
      OR support_provided_by_taxpayer_cents <= total_support_cents
    ),
  ADD CONSTRAINT household_members_member_support_share_check
    CHECK (
      total_support_cents IS NULL
      OR support_provided_by_member_cents IS NULL
      OR support_provided_by_member_cents <= total_support_cents
    );

COMMENT ON COLUMN public.personal_profiles.can_be_claimed_as_dependent IS
  'Tax-year-specific claimability fact. NULL means unresolved and must not be inferred.';
COMMENT ON COLUMN public.personal_profiles.has_valid_social_security_number IS
  'Verified employment-valid SSN status for deductions that cannot use an ITIN. NULL means unresolved.';
COMMENT ON COLUMN public.filing_profiles.marital_status_at_year_end IS
  'Legal marital fact at the close of the tax year, distinct from a requested filing status.';
COMMENT ON COLUMN public.household_members.residency_nights_with_taxpayer IS
  'Exact tax-year nights for dependency and household tests; avoids month-based approximation.';
COMMENT ON COLUMN public.household_members.has_valid_social_security_number IS
  'Verified employment-valid SSN status for spouse-specific deduction eligibility. NULL means unresolved.';
