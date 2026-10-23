-- Phase 1: facts required for the adopted or eligible foster child residency
-- exception. Existing NULL rows stay unresolved; no default invents "none".

ALTER TABLE public.household_members
  ADD COLUMN IF NOT EXISTS qualifying_child_residency_exception text
    CHECK (qualifying_child_residency_exception IS NULL OR qualifying_child_residency_exception IN (
      'none',
      'adoption_or_foster_placement',
      'temporary_absence',
      'kidnapping',
      'divorced_or_separated_parents'
    )),
  ADD COLUMN IF NOT EXISTS qualifying_child_placement_type text
    CHECK (qualifying_child_placement_type IS NULL OR qualifying_child_placement_type IN (
      'lawful_adoption',
      'eligible_foster'
    )),
  ADD COLUMN IF NOT EXISTS qualifying_child_placement_date date,
  ADD COLUMN IF NOT EXISTS residency_nights_since_placement integer
    CHECK (residency_nights_since_placement IS NULL OR residency_nights_since_placement >= 0);

COMMENT ON COLUMN public.household_members.qualifying_child_residency_exception IS
  'Tax-year-specific qualifying-child residency exception review. NULL means unresolved; unimplemented exceptions remain needs_review.';
COMMENT ON COLUMN public.household_members.qualifying_child_placement_type IS
  'Residency exception basis: lawful adoption or eligible foster placement. Must be supported by placement evidence.';
COMMENT ON COLUMN public.household_members.qualifying_child_placement_date IS
  'Date of lawful adoption or eligible foster placement in the tax year being evaluated.';
COMMENT ON COLUMN public.household_members.residency_nights_since_placement IS
  'Exact nights the taxpayer main home was the child main home since qualifying placement.';
