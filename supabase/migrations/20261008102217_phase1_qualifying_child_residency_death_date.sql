-- Phase 1: retain a deceased dependent's exact date of death for the
-- Publication 501 shortened residency period. NULL is unresolved.

ALTER TABLE public.household_members
  ADD COLUMN IF NOT EXISTS date_of_death date;

COMMENT ON COLUMN public.household_members.date_of_death IS
  'Tax-year-specific date of death. NULL means no death date is recorded; when was_alive_at_tax_year_end is false, the qualifying-child residency period cannot be calculated without this date.';
