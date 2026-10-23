CREATE OR REPLACE FUNCTION public.validate_tax_form_8919_recipient_tin_shape()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF jsonb_typeof(NEW.employers) IS DISTINCT FROM 'array'
     OR EXISTS (
       SELECT 1
       FROM jsonb_array_elements(NEW.employers) AS employer_fact(value)
       WHERE jsonb_typeof(employer_fact.value->'federalIdentificationNumber') IS DISTINCT FROM 'string'
          OR btrim(employer_fact.value->>'federalIdentificationNumber') !~ '^(?:[0-9]{2}-[0-9]{7}|[0-9]{3}-[0-9]{2}-[0-9]{4}|[0-9]{9})$'
     ) THEN
    RAISE EXCEPTION 'Form 8919 firm federal identification number must be a 9-digit EIN or SSN.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_form_8919_recipient_tin_shape() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tax_form_8919_recipient_facts_tin_shape ON public.tax_form_8919_recipient_facts;
CREATE TRIGGER tax_form_8919_recipient_facts_tin_shape
  BEFORE INSERT OR UPDATE OF employers ON public.tax_form_8919_recipient_facts
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_tax_form_8919_recipient_tin_shape();
