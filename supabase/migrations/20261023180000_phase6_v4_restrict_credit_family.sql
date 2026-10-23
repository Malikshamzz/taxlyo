BEGIN;

DO $phase6_v4_credit_family$
DECLARE
  function_definition text;
  old_guard text;
  new_guard text;
BEGIN
  function_definition := pg_get_functiondef('public.validate_tax_phase6_claim_inventory_v4()'::regprocedure);
  old_guard := 'IF NEW.credit_family <> ' || quote_literal('premium_tax_credit')
    || E'\n     OR NEW.reported_facts->''form1095AReportedFacts''->>''schemaVersion'' IS DISTINCT FROM '
    || quote_literal('phase6-form-1095-a-reported-v4') || E' THEN\n    RETURN NEW;\n  END IF;';
  new_guard := 'IF NEW.reported_facts->''form1095AReportedFacts''->>''schemaVersion'' IS DISTINCT FROM '
    || quote_literal('phase6-form-1095-a-reported-v4') || E' THEN\n    RETURN NEW;\n  END IF;\n  IF NEW.credit_family <> '
    || quote_literal('premium_tax_credit')
    || E' THEN\n    RAISE EXCEPTION ''Form 1095-A V4 can only be attached to a premium-tax-credit claim.'';\n  END IF;';
  IF strpos(function_definition, old_guard) = 0 THEN
    RAISE EXCEPTION 'The Phase 6 V4 claim validator family guard has an unexpected shape.';
  END IF;
  EXECUTE replace(function_definition, old_guard, new_guard);
END;
$phase6_v4_credit_family$;

DROP TRIGGER IF EXISTS tr_tax_phase6_claim_inventory_v4_validate ON public.tax_federal_credit_claim_inventory;
CREATE TRIGGER tr_tax_phase6_claim_inventory_v4_validate
  BEFORE INSERT OR UPDATE ON public.tax_federal_credit_claim_inventory
  FOR EACH ROW
  WHEN (NEW.reported_facts->'form1095AReportedFacts'->>'schemaVersion' = 'phase6-form-1095-a-reported-v4')
  EXECUTE FUNCTION public.validate_tax_phase6_claim_inventory_v4();

COMMIT;
