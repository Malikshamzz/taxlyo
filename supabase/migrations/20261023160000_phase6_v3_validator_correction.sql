BEGIN;

-- Keep the V3 statement guard in the immutable SQL validator. The original
-- compound PL/pgSQL IF evaluated incorrectly in the live trigger probe even
-- though each logged predicate was false; this helper makes the row contract
-- independently queryable and deterministic.
CREATE OR REPLACE FUNCTION public.phase6_is_valid_form1095a_month(month_value jsonb, expected_month integer)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    jsonb_typeof(month_value) = 'object'
    AND public.phase6_json_object_key_count(month_value) = 4
    AND (month_value ?& ARRAY[
      'month', 'columnAEnrollmentPremiumDollars', 'columnBSLCSPremiumDollars', 'columnCAdvancePremiumTaxCreditDollars'
    ])
    AND CASE
      WHEN jsonb_typeof(month_value->'month') = 'number'
        THEN (month_value->>'month')::numeric = expected_month
      ELSE false
    END,
    false
  );
$$;

REVOKE ALL ON FUNCTION public.phase6_is_valid_form1095a_month(jsonb, integer)
  FROM PUBLIC, anon, authenticated;

-- Replace only the exact monthly-shape condition installed by the preceding
-- V3 migration. Fail closed if the expected function or guard has drifted.
DO $phase6_v3_month_guard$
DECLARE
  validator_definition text;
  condition_start integer;
  then_position integer;
  old_condition text;
  new_condition text;
BEGIN
  validator_definition := pg_get_functiondef(
    'public.validate_tax_phase6_claim_inventory_part_i_continuations()'::regprocedure
  );
  condition_start := position(
    'IF jsonb_typeof(month_record.value) IS DISTINCT FROM' IN validator_definition
  );
  IF condition_start = 0 THEN
    RAISE EXCEPTION 'The Phase 6 V3 monthly-row guard was not found.';
  END IF;

  then_position := position(' THEN' IN substring(validator_definition FROM condition_start));
  IF then_position = 0 THEN
    RAISE EXCEPTION 'The Phase 6 V3 monthly-row guard has an unexpected shape.';
  END IF;

  old_condition := substring(validator_definition FROM condition_start FOR then_position + 4);
  new_condition :=
    'IF NOT public.phase6_is_valid_form1095a_month(month_record.value, month_record.ordinal) THEN';
  validator_definition := replace(validator_definition, old_condition, new_condition);
  EXECUTE validator_definition;
END;
$phase6_v3_month_guard$;

NOTIFY pgrst, 'reload schema';

COMMIT;
