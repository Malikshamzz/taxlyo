BEGIN;

-- Phase 1's independent household reviewer may compare the nested source
-- packages as bounded, schema-validated JSON. The review API still stores
-- only digests and redacts local claimant row IDs.
ALTER TABLE public.tax_phase1_household_independent_reviews
  DROP CONSTRAINT IF EXISTS tax_phase1_household_independent_reviews_source_field_check;

ALTER TABLE public.tax_phase1_household_independent_reviews
  ADD CONSTRAINT tax_phase1_household_independent_reviews_source_field_check
  CHECK (source_field IN (
    'relationship', 'date_of_birth', 'tax_citizenship_status', 'tax_is_blind', 'date_of_death',
    'was_alive_at_tax_year_end', 'qualifying_child_residency_exception', 'qualifying_child_placement_type',
    'qualifying_child_placement_date', 'residency_nights_since_placement',
    'qualifying_child_required_hospital_stay', 'qualifying_child_hospital_first_night',
    'qualifying_child_first_night_home_after_hospital', 'qualifying_child_hospital_nights_with_taxpayer',
    'qualifying_child_would_have_resided_but_for_hospitalization',
    'qualifying_child_temporary_absence_periods', 'qualifying_child_kidnapping_facts',
    'qualifying_child_tiebreaker_nights_with_taxpayer', 'qualifying_child_other_claimants_inventory_complete',
    'qualifying_child_other_claimants',
    'is_taxpayer_biological_or_adoptive_parent', 'is_spouse_biological_or_adoptive_parent',
    'residency_nights_with_taxpayer', 'full_time_student_months', 'is_permanently_and_totally_disabled',
    'gross_income_cents', 'total_support_cents', 'support_provided_by_taxpayer_cents',
    'support_provided_by_member_cents', 'filed_joint_return', 'joint_return_only_for_refund',
    'relationship_valid_under_local_law', 'is_qualifying_child_of_another_taxpayer',
    'is_designated_claimant_under_multiple_support_agreement',
    'qualifying_child_section152e_facts'
  ));

COMMENT ON COLUMN public.tax_phase1_household_independent_reviews.source_field IS
  'Allowlisted scalar or bounded structured household source fact; observed values are retained only as digests.';

NOTIFY pgrst, 'reload schema';

COMMIT;
