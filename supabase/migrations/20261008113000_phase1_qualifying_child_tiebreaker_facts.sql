-- Phase 1: persist the facts needed for the ordinary IRC §152(c)(4)
-- multiple-claimant tiebreaker. These fields do not implement IRC §152(e).

ALTER TABLE public.household_members
  ADD COLUMN IF NOT EXISTS qualifying_child_tiebreaker_nights_with_taxpayer integer
    CHECK (qualifying_child_tiebreaker_nights_with_taxpayer IS NULL OR qualifying_child_tiebreaker_nights_with_taxpayer BETWEEN 0 AND 366),
  ADD COLUMN IF NOT EXISTS qualifying_child_other_claimants_inventory_complete boolean,
  ADD COLUMN IF NOT EXISTS qualifying_child_other_claimants jsonb,
  ADD COLUMN IF NOT EXISTS is_taxpayer_biological_or_adoptive_parent boolean,
  ADD COLUMN IF NOT EXISTS is_spouse_biological_or_adoptive_parent boolean;

ALTER TABLE public.household_members
  ADD CONSTRAINT household_members_qc_other_claimants_shape_check
    CHECK (
      qualifying_child_other_claimants IS NULL
      OR CASE
        WHEN jsonb_typeof(qualifying_child_other_claimants) = 'array'
          THEN jsonb_array_length(qualifying_child_other_claimants) <= 16
        ELSE false
      END
    );

COMMENT ON COLUMN public.household_members.qualifying_child_tiebreaker_nights_with_taxpayer IS
  'Exact nights the child lived with the current return unit for IRC §152(c)(4), including any separately reviewed residency-period treatment; NULL is unresolved.';
COMMENT ON COLUMN public.household_members.qualifying_child_other_claimants_inventory_complete IS
  'Whether every other person who may meet the qualifying-child tests has been reviewed; NULL/false blocks tiebreaker resolution.';
COMMENT ON COLUMN public.household_members.qualifying_child_other_claimants IS
  'Bounded JSON array of opaque other-return claimant facts for IRC §152(c)(4); AGI values are Form 1040 line 11 whole dollars, and names or taxpayer-identification numbers must not be stored here.';
COMMENT ON COLUMN public.household_members.is_taxpayer_biological_or_adoptive_parent IS
  'Whether the current taxpayer is the child biological or adoptive parent for IRC §152(c)(4); NULL is unresolved.';
COMMENT ON COLUMN public.household_members.is_spouse_biological_or_adoptive_parent IS
  'Whether the current joint-return spouse is the child biological or adoptive parent for IRC §152(c)(4); NULL is unresolved.';
