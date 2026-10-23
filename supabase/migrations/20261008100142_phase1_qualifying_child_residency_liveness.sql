-- Phase 1: record whether a dependent was alive at the close of this tax year.
-- NULL is unresolved and must not be treated as an affirmative answer.

ALTER TABLE public.household_members
  ADD COLUMN IF NOT EXISTS was_alive_at_tax_year_end boolean;

COMMENT ON COLUMN public.household_members.was_alive_at_tax_year_end IS
  'Tax-year-specific dependent life fact. NULL means unresolved; a child born during the year needs this fact to apply the shortened qualifying-child residency period without assuming survival through year end.';
