BEGIN;

ALTER TABLE public.tax_phase2_schedule1a_business_tip_inventory_attestations
  DROP CONSTRAINT tax_phase2_schedule1a_business_tip_inventory_att_tax_year_check,
  ADD CONSTRAINT tax_phase2_business_tip_inventory_attestation_year_ck
    CHECK (tax_year IN (2024, 2025, 2026));

ALTER TABLE public.tax_phase2_schedule1a_business_tip_inventory_reviews
  DROP CONSTRAINT tax_phase2_schedule1a_business_tip_inventory_rev_tax_year_check,
  ADD CONSTRAINT tax_phase2_business_tip_inventory_review_year_ck
    CHECK (tax_year IN (2024, 2025, 2026));

-- Keep the existing validator and its security mode while making the 2024
-- activity-only use explicit. Its activity list and current source crosswalk
-- are identical to v3; every 2024 tip amount must remain JSON null.
DO $migration$
DECLARE
  inventory_validator text := pg_get_functiondef('public.validate_phase2_schedule1a_business_tip_inventory()'::regprocedure);
  schedule_f_validator text := pg_get_functiondef('public.validate_tax_phase3_schedule_f_reported_facts()'::regprocedure);
  schedule_f_review_validator text := pg_get_functiondef('public.validate_tax_phase3_schedule_f_independent_review()'::regprocedure);
  old_tip_guard text := $old$    IF jsonb_typeof(tip_amount) <> 'null'$old$;
  new_tip_guard text := $new$    IF NEW.tax_year = 2024 AND jsonb_typeof(tip_amount) <> 'null' THEN
      RAISE EXCEPTION '2024 activity coverage must not record tip amounts.';
    END IF;
    IF jsonb_typeof(tip_amount) <> 'null'$new$;
BEGIN
  IF position('NEW.tax_year NOT IN (2025, 2026)' IN inventory_validator) = 0
     OR position(old_tip_guard IN inventory_validator) = 0
     OR position('IF NEW.tax_year IN (2025, 2026) THEN' IN schedule_f_validator) = 0
     OR position('IF NEW.tax_year IN (2025, 2026) THEN' IN schedule_f_review_validator) = 0 THEN
    RAISE EXCEPTION 'The expected Phase 2/3 validators changed; review this migration against the installed function definitions.';
  END IF;

  inventory_validator := replace(inventory_validator,
    'NEW.tax_year NOT IN (2025, 2026)', 'NEW.tax_year NOT IN (2024, 2025, 2026)');
  inventory_validator := replace(inventory_validator,
    'Business-tip activity inventory must be created by the owner for the exact 2025 or 2026 profile.',
    'Business activity inventory must be created by the owner for the exact 2024, 2025, or 2026 profile.');
  inventory_validator := replace(inventory_validator,
    old_tip_guard, new_tip_guard);
  schedule_f_validator := replace(schedule_f_validator,
    'IF NEW.tax_year IN (2025, 2026) THEN', 'IF NEW.tax_year IN (2024, 2025, 2026) THEN');
  schedule_f_review_validator := replace(schedule_f_review_validator,
    'IF NEW.tax_year IN (2025, 2026) THEN', 'IF NEW.tax_year IN (2024, 2025, 2026) THEN');

  EXECUTE inventory_validator;
  EXECUTE schedule_f_validator;
  EXECUTE schedule_f_review_validator;
END;
$migration$;

COMMENT ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_attestations IS
  'Append-only owner activity inventory for tax years 2024–2026. Tax year 2024 is activity coverage only and requires null tip amounts because section 224 does not apply. 2025 is final-year review evidence; 2026 remains draft-only. A matching tax-reviewer comparison checks submitted transcription and saved source crosswalk only; it does not prove completeness, determine eligibility, or authorize calculation.';

COMMENT ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_reviews IS
  'Append-only independent comparison of an owner activity inventory with its source document. For 2024 this is activity coverage only; tax-year 2026 is draft-only. Digest-only review does not authorize calculation.';

NOTIFY pgrst, 'reload schema';
COMMIT;
