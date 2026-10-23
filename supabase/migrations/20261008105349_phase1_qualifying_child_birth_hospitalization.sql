-- Phase 1: persist the evidence required for an infant's mandatory hospital stay
-- exception. NULL remains unresolved; no default invents a negative finding.

ALTER TABLE public.household_members
  DROP CONSTRAINT IF EXISTS household_members_qualifying_child_residency_exception_check;

ALTER TABLE public.household_members
  ADD CONSTRAINT household_members_qualifying_child_residency_exception_check
    CHECK (qualifying_child_residency_exception IS NULL OR qualifying_child_residency_exception IN (
      'none',
      'adoption_or_foster_placement',
      'required_birth_hospital_stay',
      'temporary_absence',
      'kidnapping',
      'divorced_or_separated_parents'
    )),
  ADD COLUMN IF NOT EXISTS qualifying_child_required_hospital_stay boolean,
  ADD COLUMN IF NOT EXISTS qualifying_child_hospital_first_night date,
  ADD COLUMN IF NOT EXISTS qualifying_child_first_night_home_after_hospital date,
  ADD COLUMN IF NOT EXISTS qualifying_child_hospital_nights_with_taxpayer integer
    CHECK (qualifying_child_hospital_nights_with_taxpayer IS NULL OR qualifying_child_hospital_nights_with_taxpayer BETWEEN 0 AND 366),
  ADD COLUMN IF NOT EXISTS qualifying_child_would_have_resided_but_for_hospitalization boolean;

COMMENT ON COLUMN public.household_members.qualifying_child_required_hospital_stay IS
  'Taxpayer-reported, source-reviewable fact that an infant was required to remain hospitalized after birth; NULL is unresolved.';
COMMENT ON COLUMN public.household_members.qualifying_child_hospital_first_night IS
  'First overnight date of the required hospital stay following birth.';
COMMENT ON COLUMN public.household_members.qualifying_child_first_night_home_after_hospital IS
  'First overnight date the child slept at the taxpayer main home after the required hospital stay.';
COMMENT ON COLUMN public.household_members.qualifying_child_hospital_nights_with_taxpayer IS
  'Hospital-stay nights already included in residency_nights_with_taxpayer because the child slept in the taxpayer company; prevents double counting.';
COMMENT ON COLUMN public.household_members.qualifying_child_would_have_resided_but_for_hospitalization IS
  'Taxpayer-reported fact that the infant would have resided with the taxpayer during the required hospitalization absent the stay.';
