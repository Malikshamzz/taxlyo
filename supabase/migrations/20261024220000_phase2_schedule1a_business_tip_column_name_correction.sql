BEGIN;

-- PostgreSQL identifiers are limited to 63 bytes. Rename the two names that
-- were silently truncated during creation, then update the dependent function
-- bodies from their stored source so all contract names match the real columns.
ALTER TABLE public.tax_businesses
  RENAME COLUMN phase2_schedule1a_self_employed_health_insurance_deduction_cent
  TO phase2_schedule1a_se_health_insurance_deduction_cents;
ALTER TABLE public.tax_businesses
  RENAME COLUMN phase2_schedule1a_other_allocable_deductions_excluding_named_ce
  TO phase2_schedule1a_other_allocable_excluding_named_cents;

DO $$
DECLARE
  function_definition text;
BEGIN
  SELECT pg_get_functiondef(
    'public.assert_phase2_schedule1a_business_tip_deduction_year_contract()'::regprocedure
  ) INTO function_definition;
  function_definition := replace(function_definition,
    'phase2_schedule1a_self_employed_health_insurance_deduction_cents',
    'phase2_schedule1a_se_health_insurance_deduction_cents');
  function_definition := replace(function_definition,
    'phase2_schedule1a_other_allocable_deductions_excluding_named_cents',
    'phase2_schedule1a_other_allocable_excluding_named_cents');
  EXECUTE function_definition;

  SELECT pg_get_functiondef(
    'public.insert_reported_phase3_fact(text,uuid,smallint,uuid,jsonb)'::regprocedure
  ) INTO function_definition;
  function_definition := replace(function_definition,
    'phase2_schedule1a_self_employed_health_insurance_deduction_cents',
    'phase2_schedule1a_se_health_insurance_deduction_cents');
  function_definition := replace(function_definition,
    'phase2_schedule1a_other_allocable_deductions_excluding_named_cents',
    'phase2_schedule1a_other_allocable_excluding_named_cents');
  EXECUTE function_definition;

  SELECT pg_get_functiondef(
    'public.validate_tax_phase2_schedule1a_business_tip_review()'::regprocedure
  ) INTO function_definition;
  function_definition := replace(function_definition,
    'phase2_schedule1a_self_employed_health_insurance_deduction_cents',
    'phase2_schedule1a_se_health_insurance_deduction_cents');
  function_definition := replace(function_definition,
    'phase2_schedule1a_other_allocable_deductions_excluding_named_cents',
    'phase2_schedule1a_other_allocable_excluding_named_cents');
  EXECUTE function_definition;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
