-- Phase 2: retain the 2025 Form 8919 wage and employment-tax source facts.
-- Worker classification and all supporting documents remain taxpayer claims;
-- this migration stores facts and does not certify them for filing.

CREATE OR REPLACE FUNCTION public.tax_is_real_form8919_iso_date(p_value text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_value IS NULL OR p_value !~ '^([0-9]{4})-([0-9]{2})-([0-9]{2})$' THEN
    RETURN false;
  END IF;
  RETURN to_char(p_value::date, 'YYYY-MM-DD') = p_value;
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.tax_is_real_form8919_iso_date(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tax_is_real_form8919_iso_date(text) FROM anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.tax_form_8919_recipient_facts (
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  recipient text NOT NULL CHECK (recipient IN ('primary', 'spouse')),
  filing_status text NOT NULL CHECK (filing_status IN ('filed', 'not_filed')),
  employers jsonb NOT NULL CHECK (jsonb_typeof(employers) = 'array'),
  data_source text NOT NULL CHECK (data_source IN ('user_entered', 'document_extracted', 'estimated', 'imported')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tax_profile_id, recipient)
);

DROP TRIGGER IF EXISTS tr_tax_form_8919_recipient_facts_updated_at
  ON public.tax_form_8919_recipient_facts;
CREATE TRIGGER tr_tax_form_8919_recipient_facts_updated_at
  BEFORE UPDATE ON public.tax_form_8919_recipient_facts
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.tax_form_8919_recipient_facts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_form_8919_recipient_facts FROM PUBLIC, anon, service_role;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_form_8919_recipient_facts FROM authenticated;
GRANT SELECT ON TABLE public.tax_form_8919_recipient_facts TO authenticated;

DROP POLICY IF EXISTS tax_form_8919_recipient_facts_select
  ON public.tax_form_8919_recipient_facts;
CREATE POLICY tax_form_8919_recipient_facts_select
  ON public.tax_form_8919_recipient_facts
  FOR SELECT
  TO authenticated
  USING ((SELECT public.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_form_8919_recipient_facts IS
  'Owner-scoped 2025 Form 8919 filed/not-filed status and firm-level wage claims. Reason codes, amounts, and document references are taxpayer claims and do not establish worker classification, IRS agreement, evidence verification, or calculation release.';
COMMENT ON COLUMN public.tax_form_8919_recipient_facts.employers IS
  'JSON firm rows keyed by attached page and line, retaining the firm name and identification number, reason code, correspondence date when applicable, Form 1099 and Form SS-8 confirmations, wages, and an optional source-document reference.';

CREATE OR REPLACE FUNCTION public.save_tax_form_8919_recipient_facts(
  p_tax_profile_id uuid,
  p_records jsonb
)
RETURNS SETOF public.tax_form_8919_recipient_facts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_tax_year integer;
  v_item jsonb;
  v_employer jsonb;
  v_recipient text;
  v_filing_status text;
  v_data_source text;
  v_page integer;
  v_line integer;
  v_reason_code text;
  v_correspondence_date text;
  v_ss8_filed boolean;
  v_received_1099 boolean;
  v_wages numeric;
  v_employer_key text;
  v_seen_recipients text[] := ARRAY[]::text[];
  v_seen_employer_lines text[];
  v_page_line_counts integer[] := array_fill(0, ARRAY[50]);
  v_max_page integer := 0;
  v_page_cursor integer;
  v_record public.tax_form_8919_recipient_facts;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'You do not have access to this tax profile.' USING ERRCODE = '42501';
  END IF;
  IF p_tax_profile_id IS NULL OR NOT COALESCE(public.can_access_tax_profile(p_tax_profile_id), false) THEN
    RAISE EXCEPTION 'You do not have access to this tax profile.' USING ERRCODE = '42501';
  END IF;

  SELECT tax_year INTO v_tax_year
  FROM public.tax_profiles
  WHERE id = p_tax_profile_id;
  IF v_tax_year IS DISTINCT FROM 2025 THEN
    RAISE EXCEPTION 'This Form 8919 fact contract is limited to tax year 2025.';
  END IF;
  IF p_records IS NULL OR jsonb_typeof(p_records) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_records) < 1 OR jsonb_array_length(p_records) > 2 THEN
    RAISE EXCEPTION 'One or two Form 8919 recipient records are required.';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_records) AS record(value)
  LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object'
       OR (v_item - ARRAY['recipient', 'filingStatus', 'dataSource', 'employers']) <> '{}'::jsonb THEN
      RAISE EXCEPTION 'Form 8919 recipient records contain missing or unknown fields.';
    END IF;
    v_recipient := v_item->>'recipient';
    IF v_recipient IS NULL OR v_recipient NOT IN ('primary', 'spouse')
       OR v_recipient = ANY(v_seen_recipients) THEN
      RAISE EXCEPTION 'Form 8919 recipient is invalid or duplicated.';
    END IF;
    v_seen_recipients := array_append(v_seen_recipients, v_recipient);

    v_filing_status := v_item->>'filingStatus';
    v_data_source := v_item->>'dataSource';
    IF v_filing_status IS NULL OR v_filing_status NOT IN ('filed', 'not_filed')
       OR v_data_source IS NULL OR v_data_source NOT IN ('user_entered', 'document_extracted', 'estimated', 'imported')
       OR jsonb_typeof(v_item->'employers') IS DISTINCT FROM 'array'
       OR jsonb_array_length(v_item->'employers') > 250 THEN
      RAISE EXCEPTION 'Form 8919 filing status, employer facts, or data source is invalid.';
    END IF;
    IF v_filing_status = 'filed' AND jsonb_array_length(v_item->'employers') = 0 THEN
      RAISE EXCEPTION 'A filed Form 8919 requires at least one firm line.';
    END IF;
    IF v_filing_status = 'not_filed' AND jsonb_array_length(v_item->'employers') > 0 THEN
      RAISE EXCEPTION 'Remove Form 8919 firm lines when this recipient did not file Form 8919.';
    END IF;

    v_seen_employer_lines := ARRAY[]::text[];
    v_page_line_counts := array_fill(0, ARRAY[50]);
    v_max_page := 0;
    FOR v_employer IN SELECT value FROM jsonb_array_elements(v_item->'employers') AS employer(value)
    LOOP
      IF jsonb_typeof(v_employer) IS DISTINCT FROM 'object'
         OR (v_employer - ARRAY[
           'formPage', 'lineNumber', 'firmName', 'federalIdentificationNumber', 'reasonCode',
           'irsCorrespondenceDate', 'received1099MiscOrNec', 'formSs8FiledByReturnDate',
           'wagesWithoutFicaWithholdingCents', 'sourceDocumentReference'
         ]) <> '{}'::jsonb THEN
        RAISE EXCEPTION 'Form 8919 firm rows contain missing or unknown fields.';
      END IF;
      IF jsonb_typeof(v_employer->'formPage') IS DISTINCT FROM 'number'
         OR (v_employer->>'formPage') !~ '^[1-9][0-9]*$'
         OR (v_employer->>'formPage')::numeric > 50
         OR jsonb_typeof(v_employer->'lineNumber') IS DISTINCT FROM 'number'
         OR (v_employer->>'lineNumber') !~ '^[1-9][0-9]*$'
         OR (v_employer->>'lineNumber')::numeric > 5 THEN
        RAISE EXCEPTION 'Form 8919 page and firm line must be within the supported form pages and lines.';
      END IF;
      v_page := (v_employer->>'formPage')::integer;
      v_line := (v_employer->>'lineNumber')::integer;
      v_employer_key := v_page::text || ':' || v_line::text;
      IF v_employer_key = ANY(v_seen_employer_lines) THEN
        RAISE EXCEPTION 'Each Form 8919 page line may be used once.';
      END IF;
      v_seen_employer_lines := array_append(v_seen_employer_lines, v_employer_key);
      v_page_line_counts[v_page] := v_page_line_counts[v_page] + 1;
      v_max_page := greatest(v_max_page, v_page);

      IF jsonb_typeof(v_employer->'firmName') IS DISTINCT FROM 'string'
         OR char_length(btrim(v_employer->>'firmName')) NOT BETWEEN 1 AND 180
         OR jsonb_typeof(v_employer->'federalIdentificationNumber') IS DISTINCT FROM 'string'
         OR char_length(btrim(v_employer->>'federalIdentificationNumber')) NOT BETWEEN 1 AND 32 THEN
        RAISE EXCEPTION 'Form 8919 firm name or federal identification number is invalid.';
      END IF;
      v_reason_code := v_employer->>'reasonCode';
      IF v_reason_code IS NULL OR v_reason_code NOT IN ('A', 'C', 'G', 'H') THEN
        RAISE EXCEPTION 'Form 8919 reason code must be A, C, G, or H for tax year 2025.';
      END IF;
      IF jsonb_typeof(v_employer->'received1099MiscOrNec') IS DISTINCT FROM 'boolean' THEN
        RAISE EXCEPTION 'Form 8919 requires an explicit Form 1099-MISC/1099-NEC received answer.';
      END IF;
      v_received_1099 := (v_employer->>'received1099MiscOrNec')::boolean;
      IF v_employer ? 'irsCorrespondenceDate' AND v_employer->'irsCorrespondenceDate' <> 'null'::jsonb THEN
        IF jsonb_typeof(v_employer->'irsCorrespondenceDate') IS DISTINCT FROM 'string'
           OR NOT public.tax_is_real_form8919_iso_date(v_employer->>'irsCorrespondenceDate') THEN
          RAISE EXCEPTION 'Form 8919 IRS correspondence date is invalid.';
        END IF;
        v_correspondence_date := v_employer->>'irsCorrespondenceDate';
      ELSE
        v_correspondence_date := NULL;
      END IF;
      IF v_reason_code IN ('A', 'C') AND v_correspondence_date IS NULL THEN
        RAISE EXCEPTION 'Form 8919 reason code A or C requires an IRS correspondence date.';
      END IF;
      IF v_reason_code NOT IN ('A', 'C') AND v_correspondence_date IS NOT NULL THEN
        RAISE EXCEPTION 'Form 8919 correspondence date is only used with reason code A or C.';
      END IF;
      IF v_employer ? 'formSs8FiledByReturnDate'
         AND v_employer->'formSs8FiledByReturnDate' <> 'null'::jsonb
         AND jsonb_typeof(v_employer->'formSs8FiledByReturnDate') IS DISTINCT FROM 'boolean' THEN
        RAISE EXCEPTION 'Form 8919 Form SS-8 filing-date confirmation must be boolean or null.';
      END IF;
      v_ss8_filed := CASE
        WHEN v_employer->'formSs8FiledByReturnDate' = 'true'::jsonb THEN true
        WHEN v_employer->'formSs8FiledByReturnDate' = 'false'::jsonb THEN false
        ELSE NULL
      END;
      IF v_reason_code = 'G' AND v_ss8_filed IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Form 8919 reason code G requires confirmation that Form SS-8 was filed by the return filing date.';
      END IF;
      IF v_reason_code <> 'G' AND v_ss8_filed IS TRUE THEN
        RAISE EXCEPTION 'The Form 8919 Form SS-8 filing-date confirmation applies only to reason code G.';
      END IF;
      IF v_reason_code = 'H' AND NOT v_received_1099 THEN
        RAISE EXCEPTION 'Form 8919 reason code H requires a Form 1099-MISC or Form 1099-NEC from that firm.';
      END IF;
      IF jsonb_typeof(v_employer->'wagesWithoutFicaWithholdingCents') IS DISTINCT FROM 'number'
         OR (v_employer->>'wagesWithoutFicaWithholdingCents') !~ '^[1-9][0-9]*$'
         OR (v_employer->>'wagesWithoutFicaWithholdingCents')::numeric > 9007199254740991 THEN
        RAISE EXCEPTION 'Form 8919 wages must be positive safe-integer cents.';
      END IF;
      v_wages := (v_employer->>'wagesWithoutFicaWithholdingCents')::numeric;
      IF v_employer ? 'sourceDocumentReference' AND v_employer->'sourceDocumentReference' <> 'null'::jsonb
         AND (jsonb_typeof(v_employer->'sourceDocumentReference') IS DISTINCT FROM 'string'
           OR char_length(btrim(v_employer->>'sourceDocumentReference')) NOT BETWEEN 1 AND 240) THEN
        RAISE EXCEPTION 'Form 8919 source-document reference is invalid.';
      END IF;
    END LOOP;

    FOR v_page_cursor IN 1..v_max_page LOOP
      IF v_page_line_counts[v_page_cursor] = 0 THEN
        RAISE EXCEPTION 'Additional Form 8919 pages must be numbered consecutively starting at page 1.';
      END IF;
      IF v_page_cursor < v_max_page AND v_page_line_counts[v_page_cursor] <> 5 THEN
        RAISE EXCEPTION 'Complete all five firm lines on a Form 8919 page before adding another page.';
      END IF;
    END LOOP;
  END LOOP;

  IF NOT ('primary' = ANY(v_seen_recipients)) THEN
    RAISE EXCEPTION 'Form 8919 facts must include explicit primary taxpayer filed/not-filed status.';
  END IF;

  DELETE FROM public.tax_form_8919_recipient_facts
  WHERE tax_profile_id = p_tax_profile_id
    AND NOT (recipient = ANY(v_seen_recipients));

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_records) AS record(value)
  LOOP
    INSERT INTO public.tax_form_8919_recipient_facts (
      tax_profile_id, recipient, filing_status, employers, data_source
    ) VALUES (
      p_tax_profile_id,
      v_item->>'recipient',
      v_item->>'filingStatus',
      v_item->'employers',
      v_item->>'dataSource'
    )
    ON CONFLICT (tax_profile_id, recipient) DO UPDATE SET
      filing_status = EXCLUDED.filing_status,
      employers = EXCLUDED.employers,
      data_source = EXCLUDED.data_source
    RETURNING * INTO v_record;
    RETURN NEXT v_record;
  END LOOP;

  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.save_tax_form_8919_recipient_facts(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_tax_form_8919_recipient_facts(uuid, jsonb) FROM anon, service_role;
GRANT EXECUTE ON FUNCTION public.save_tax_form_8919_recipient_facts(uuid, jsonb) TO authenticated;
