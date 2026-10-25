BEGIN;

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule1_part_i_line8z_reconciliation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  reported_lines jsonb;
  line8z_amount jsonb;
  line8z_descriptions jsonb;
  descriptions_total numeric;
BEGIN
  IF NEW.reported_facts->>'schemaVersion' <> 'schedule1-part-i-reported-facts-v2' THEN
    RETURN NEW;
  END IF;
  reported_lines := NEW.reported_facts->'reportedLineAmounts';
  line8z_amount := reported_lines->'8z';
  line8z_descriptions := NEW.reported_facts->'line8zDescriptions';
  IF line8z_descriptions->>'status' = 'reported' AND line8z_amount->>'status' = 'reported' THEN
    SELECT COALESCE(sum((value->>'amountDollars')::numeric),0) INTO descriptions_total
    FROM jsonb_array_elements(line8z_descriptions->'entries');
    IF descriptions_total <> (line8z_amount->>'amountDollars')::numeric THEN
      RAISE EXCEPTION 'Transcribed Schedule 1 line 8z descriptions must add to the reported amount line.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_schedule1_part_i_line8z_reconciliation() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER tr_tax_phase3_schedule1_part_i_validate_line8z
  BEFORE INSERT ON public.tax_phase3_schedule1_part_i_reported_facts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_schedule1_part_i_line8z_reconciliation();

COMMIT;
