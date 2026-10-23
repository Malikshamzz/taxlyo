
-- Make ISO date checks independent of session DateStyle and fix SQL issues found by local schema lint.
-- The date checks retain their exact YYYY-MM-DD input contract and use PostgreSQL's immutable make_date.

CREATE OR REPLACE FUNCTION public.validate_household_member_temp_absence_periods(value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
  period jsonb;
  first_night_text text;
  last_night_text text;
  absent_person_text text;
  reason_text text;
  first_night date;
  last_night date;
  previous_last_night date := NULL;
  period_count integer;
BEGIN
  IF value IS NULL THEN
    RETURN true;
  END IF;
  IF jsonb_typeof(value) <> 'array' OR pg_column_size(value) > 16384 THEN
    RETURN false;
  END IF;

  period_count := jsonb_array_length(value);
  IF period_count > 32 THEN
    RETURN false;
  END IF;

  FOR period IN SELECT entry.value FROM jsonb_array_elements(value) AS entry(value)
  LOOP
    IF jsonb_typeof(period) <> 'object' THEN
      RETURN false;
    END IF;
    IF (period - ARRAY[
        'firstNight', 'lastNight', 'absentPerson', 'reason', 'returnExpected', 'homeMaintained'
      ]::text[]) <> '{}'::jsonb
      OR NOT (period ? 'firstNight')
      OR NOT (period ? 'lastNight')
      OR NOT (period ? 'absentPerson')
      OR NOT (period ? 'reason') THEN
      RETURN false;
    END IF;

    IF (period ? 'returnExpected' AND jsonb_typeof(period->'returnExpected') NOT IN ('boolean', 'null'))
      OR (period ? 'homeMaintained' AND jsonb_typeof(period->'homeMaintained') NOT IN ('boolean', 'null')) THEN
      RETURN false;
    END IF;

    first_night_text := period->>'firstNight';
    last_night_text := period->>'lastNight';
    absent_person_text := period->>'absentPerson';
    reason_text := period->>'reason';
    IF jsonb_typeof(period->'firstNight') <> 'string'
      OR jsonb_typeof(period->'lastNight') <> 'string'
      OR jsonb_typeof(period->'absentPerson') <> 'string'
      OR jsonb_typeof(period->'reason') <> 'string'
      OR absent_person_text NOT IN ('taxpayer', 'dependent', 'both')
      OR first_night_text !~ '^\d{4}-\d{2}-\d{2}$'
      OR last_night_text !~ '^\d{4}-\d{2}-\d{2}$'
      OR reason_text NOT IN ('illness', 'education', 'business', 'vacation', 'military_service', 'juvenile_facility') THEN
      RETURN false;
    END IF;

    first_night := make_date(substring(first_night_text FROM 1 FOR 4)::integer, substring(first_night_text FROM 6 FOR 2)::integer, substring(first_night_text FROM 9 FOR 2)::integer);
    last_night := make_date(substring(last_night_text FROM 1 FOR 4)::integer, substring(last_night_text FROM 6 FOR 2)::integer, substring(last_night_text FROM 9 FOR 2)::integer);
    IF last_night < first_night
      OR (previous_last_night IS NOT NULL AND first_night <= previous_last_night) THEN
      RETURN false;
    END IF;
    previous_last_night := last_night;
  END LOOP;

  RETURN true;
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_household_member_kidnapping_facts(value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
  kidnapping_date_text text;
  return_date_text text;
  kidnapping_date date;
  return_date date;
  nights_value numeric;
BEGIN
  IF value IS NULL THEN
    RETURN true;
  END IF;
  IF jsonb_typeof(value) <> 'object' OR pg_column_size(value) > 8192 THEN
    RETURN false;
  END IF;
  IF (value - ARRAY[
      'kidnappingDate', 'returnDate', 'lawEnforcementPresumesNonFamilyKidnapping',
      'nightsWithTaxpayerBeforeKidnapping', 'nightsWithTaxpayerAfterReturn'
    ]::text[]) <> '{}'::jsonb THEN
    RETURN false;
  END IF;

  IF (value ? 'kidnappingDate' AND jsonb_typeof(value->'kidnappingDate') NOT IN ('string', 'null'))
    OR (value ? 'returnDate' AND jsonb_typeof(value->'returnDate') NOT IN ('string', 'null'))
    OR (value ? 'lawEnforcementPresumesNonFamilyKidnapping'
      AND jsonb_typeof(value->'lawEnforcementPresumesNonFamilyKidnapping') NOT IN ('boolean', 'null')) THEN
    RETURN false;
  END IF;

  kidnapping_date_text := value->>'kidnappingDate';
  return_date_text := value->>'returnDate';
  IF kidnapping_date_text IS NOT NULL THEN
    IF kidnapping_date_text !~ '^\d{4}-\d{2}-\d{2}$' THEN
      RETURN false;
    END IF;
    kidnapping_date := make_date(substring(kidnapping_date_text FROM 1 FOR 4)::integer, substring(kidnapping_date_text FROM 6 FOR 2)::integer, substring(kidnapping_date_text FROM 9 FOR 2)::integer);

  END IF;
  IF return_date_text IS NOT NULL THEN
    IF return_date_text !~ '^\d{4}-\d{2}-\d{2}$' THEN
      RETURN false;
    END IF;
    return_date := make_date(substring(return_date_text FROM 1 FOR 4)::integer, substring(return_date_text FROM 6 FOR 2)::integer, substring(return_date_text FROM 9 FOR 2)::integer);

  END IF;
  IF kidnapping_date IS NOT NULL AND return_date IS NOT NULL AND return_date < kidnapping_date THEN
    RETURN false;
  END IF;

  -- Validate each present period count separately. PostgreSQL numeric avoids
  -- accepting overflow or fractional night counts through an integer cast.
  IF value ? 'nightsWithTaxpayerBeforeKidnapping'
    AND jsonb_typeof(value->'nightsWithTaxpayerBeforeKidnapping') <> 'null' THEN
    IF jsonb_typeof(value->'nightsWithTaxpayerBeforeKidnapping') <> 'number' THEN
      RETURN false;
    END IF;
    nights_value := (value->>'nightsWithTaxpayerBeforeKidnapping')::numeric;
    IF nights_value <> trunc(nights_value) OR nights_value < 0 OR nights_value > 366 THEN
      RETURN false;
    END IF;
  END IF;
  IF value ? 'nightsWithTaxpayerAfterReturn'
    AND jsonb_typeof(value->'nightsWithTaxpayerAfterReturn') <> 'null' THEN
    IF jsonb_typeof(value->'nightsWithTaxpayerAfterReturn') <> 'number' THEN
      RETURN false;
    END IF;
    nights_value := (value->>'nightsWithTaxpayerAfterReturn')::numeric;
    IF nights_value <> trunc(nights_value) OR nights_value < 0 OR nights_value > 366 THEN
      RETURN false;
    END IF;
  END IF;

  RETURN true;
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;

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
  PERFORM make_date(substring(p_value FROM 1 FOR 4)::integer, substring(p_value FROM 6 FOR 2)::integer, substring(p_value FROM 9 FOR 2)::integer);
  RETURN true;
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END;
$$;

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
  v_employer_key text;
  v_seen_recipients text[] := ARRAY[]::text[];
  v_seen_employer_lines text[];
  v_page_line_counts integer[] := array_fill(0, ARRAY[50]);
  v_max_page integer := 0;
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

CREATE OR REPLACE FUNCTION public.save_tax_form_4137_recipient_facts(
  p_tax_profile_id uuid,
  p_records jsonb
)
RETURNS SETOF public.tax_form_4137_recipient_facts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_tax_year integer;
  v_item jsonb;
  v_employer jsonb;
  v_recipient text;
  v_employer_id text;
  v_data_source text;
  v_received numeric;
  v_reported numeric;
  v_next_year_timely numeric;
  v_line2 numeric;
  v_line4 numeric;
  v_under_twenty numeric;
  v_line6 numeric;
  v_month_received numeric;
  v_month_reported numeric;
  v_qualified numeric;
  v_medicare_only numeric;
  v_allocated numeric;
  v_rrta numeric;
  v_seen_recipients text[] := ARRAY[]::text[];
  v_seen_employers text[];
  v_record public.tax_form_4137_recipient_facts;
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
    RAISE EXCEPTION 'This Form 4137 fact contract is limited to tax year 2025.';
  END IF;
  IF p_records IS NULL OR jsonb_typeof(p_records) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'One or two Form 4137 recipient records are required.';
  END IF;
  IF jsonb_array_length(p_records) < 1 OR jsonb_array_length(p_records) > 2 THEN
    RAISE EXCEPTION 'One or two Form 4137 recipient records are required.';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_records) AS record(value)
  LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Form 4137 recipient records must be JSON objects.';
    END IF;
    v_recipient := v_item->>'recipient';
    IF v_recipient IS NULL OR v_recipient NOT IN ('primary', 'spouse')
       OR v_recipient = ANY(v_seen_recipients) THEN
      RAISE EXCEPTION 'Form 4137 recipient is invalid or duplicated.';
    END IF;
    v_seen_recipients := array_append(v_seen_recipients, v_recipient);

    IF jsonb_typeof(v_item->'rrtaCompensationCents') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Form 4137 RRTA compensation must be non-negative safe integer cents.';
    END IF;
    IF (v_item->>'rrtaCompensationCents') !~ '^(0|[1-9][0-9]*)$'
       OR (v_item->>'rrtaCompensationCents')::numeric > 9007199254740991 THEN
      RAISE EXCEPTION 'Form 4137 RRTA compensation must be non-negative safe integer cents.';
    END IF;
    v_rrta := (v_item->>'rrtaCompensationCents')::numeric;

    IF jsonb_typeof(v_item->'employers') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Form 4137 employer facts or data source are invalid.';
    END IF;
    IF jsonb_array_length(v_item->'employers') > 100 THEN
      RAISE EXCEPTION 'Form 4137 employer facts or data source are invalid.';
    END IF;
    v_data_source := v_item->>'dataSource';
    IF v_data_source IS NULL OR v_data_source NOT IN ('user_entered', 'document_extracted', 'estimated', 'imported') THEN
      RAISE EXCEPTION 'Form 4137 employer facts or data source are invalid.';
    END IF;

    v_seen_employers := ARRAY[]::text[];
    FOR v_employer IN SELECT value FROM jsonb_array_elements(v_item->'employers') AS employer(value)
    LOOP
      IF jsonb_typeof(v_employer) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Form 4137 employer records must be JSON objects.';
      END IF;
      IF jsonb_typeof(v_employer->'employerId') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'Form 4137 employer key is missing or duplicated.';
      END IF;
      v_employer_id := v_employer->>'employerId';
      IF v_employer_id IS NULL OR char_length(btrim(v_employer_id)) NOT BETWEEN 1 AND 180
         OR v_employer_id = ANY(v_seen_employers) THEN
        RAISE EXCEPTION 'Form 4137 employer key is missing or duplicated.';
      END IF;
      v_seen_employers := array_append(v_seen_employers, v_employer_id);

      IF NOT public.tax_is_safe_form4137_month_array(v_employer->'tipsReceivedByMonthCents')
         OR NOT public.tax_is_safe_form4137_month_array(v_employer->'tipsReportedByMonthCents') THEN
        RAISE EXCEPTION 'Form 4137 requires twelve non-negative safe-cent amounts for both monthly tip arrays.';
      END IF;
      IF jsonb_typeof(v_employer->'tipsReportedTimelyByFollowingTaxYearDeadlineCents') IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'Form 4137 following-year timely-reported tips must be explicit safe integer cents.';
      END IF;
      IF (v_employer->>'tipsReportedTimelyByFollowingTaxYearDeadlineCents') !~ '^(0|[1-9][0-9]*)$'
         OR (v_employer->>'tipsReportedTimelyByFollowingTaxYearDeadlineCents')::numeric > 9007199254740991 THEN
        RAISE EXCEPTION 'Form 4137 following-year timely-reported tips must be explicit safe integer cents.';
      END IF;
      v_next_year_timely := (v_employer->>'tipsReportedTimelyByFollowingTaxYearDeadlineCents')::numeric;
      IF jsonb_typeof(v_employer->'qualifiedUnreportedTipsCents') IS DISTINCT FROM 'number'
         OR jsonb_typeof(v_employer->'medicareOnlyGovernmentTipsCents') IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'Form 4137 qualified-tip or Medicare-only amount is invalid.';
      END IF;
      IF (v_employer->>'qualifiedUnreportedTipsCents') !~ '^(0|[1-9][0-9]*)$'
         OR (v_employer->>'qualifiedUnreportedTipsCents')::numeric > 9007199254740991
         OR (v_employer->>'medicareOnlyGovernmentTipsCents') !~ '^(0|[1-9][0-9]*)$'
         OR (v_employer->>'medicareOnlyGovernmentTipsCents')::numeric > 9007199254740991 THEN
        RAISE EXCEPTION 'Form 4137 qualified-tip or Medicare-only amount is invalid.';
      END IF;
      IF jsonb_typeof(v_employer->'tippedOccupationIsListed') IS DISTINCT FROM 'boolean'
         OR jsonb_typeof(v_employer->'tradeOrBusinessIsNotSpecifiedServiceBusiness') IS DISTINCT FROM 'boolean'
         OR jsonb_typeof(v_employer->'supportingStatementAvailable') IS DISTINCT FROM 'boolean'
         OR jsonb_typeof(v_employer->'adequateRecordsSupportAllocatedTipsBelowBox8') IS DISTINCT FROM 'boolean' THEN
        RAISE EXCEPTION 'Form 4137 occupation, evidence, and allocated-tip findings must be explicit booleans.';
      END IF;
      IF v_employer ? 'sourceDocumentReference' AND v_employer->'sourceDocumentReference' <> 'null'::jsonb THEN
        IF jsonb_typeof(v_employer->'sourceDocumentReference') IS DISTINCT FROM 'string'
           OR char_length(btrim(v_employer->>'sourceDocumentReference')) NOT BETWEEN 1 AND 240 THEN
          RAISE EXCEPTION 'Form 4137 source-document reference is invalid.';
        END IF;
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.tax_w2_records w
        WHERE w.tax_profile_id = p_tax_profile_id
          AND w.recipient = v_recipient
          AND w.employer_id = v_employer_id
      ) THEN
        RAISE EXCEPTION 'Form 4137 employer must match a Form W-2 in the same tax profile and recipient.';
      END IF;

      v_under_twenty := 0;
      FOR v_month IN 0..11 LOOP
        v_month_received := (v_employer->'tipsReceivedByMonthCents'->>v_month)::numeric;
        v_month_reported := (v_employer->'tipsReportedByMonthCents'->>v_month)::numeric;
        IF v_month_reported > v_month_received
           OR (v_month = 11 AND v_month_reported + v_next_year_timely > v_month_received) THEN
          RAISE EXCEPTION 'Monthly reported tips and following-year timely reports cannot exceed monthly tips received.';
        END IF;
        IF v_month_received < 2000 THEN
          v_under_twenty := v_under_twenty + v_month_received - v_month_reported
            - CASE WHEN v_month = 11 THEN v_next_year_timely ELSE 0 END;
        END IF;
      END LOOP;

      SELECT COALESCE(SUM(value::numeric), 0) INTO v_received
      FROM jsonb_array_elements_text(v_employer->'tipsReceivedByMonthCents') AS amount(value);
      SELECT COALESCE(SUM(value::numeric), 0) INTO v_reported
      FROM jsonb_array_elements_text(v_employer->'tipsReportedByMonthCents') AS amount(value);
      IF v_received > 9007199254740991 OR v_reported > 9007199254740991 THEN
        RAISE EXCEPTION 'Form 4137 monthly totals exceed safe integer cents.';
      END IF;
      IF v_reported > v_received THEN
        RAISE EXCEPTION 'Form 4137 reported tips cannot exceed tips received.';
      END IF;
      v_line2 := v_received - v_next_year_timely;
      IF v_reported > v_line2 THEN
        RAISE EXCEPTION 'Form 4137 2025 reported tips cannot exceed 2025 tips after timely following-year reports.';
      END IF;
      v_line4 := v_line2 - v_reported;
      IF v_under_twenty > 9007199254740991 THEN
        RAISE EXCEPTION 'Form 4137 under-$20 monthly tips exceed safe integer cents.';
      END IF;
      v_line6 := v_line4 - v_under_twenty;
      v_qualified := (v_employer->>'qualifiedUnreportedTipsCents')::numeric;
      v_medicare_only := (v_employer->>'medicareOnlyGovernmentTipsCents')::numeric;
      IF v_qualified > v_line4 THEN
        RAISE EXCEPTION 'Qualified Form 4137 tips cannot exceed that employer unreported tips.';
      END IF;
      IF v_qualified > 0 AND (
        v_employer->'tippedOccupationIsListed' IS DISTINCT FROM 'true'::jsonb
        OR v_employer->'tradeOrBusinessIsNotSpecifiedServiceBusiness' IS DISTINCT FROM 'true'::jsonb
        OR v_employer->'supportingStatementAvailable' IS DISTINCT FROM 'true'::jsonb
        OR NULLIF(btrim(v_employer->>'sourceDocumentReference'), '') IS NULL
      ) THEN
        RAISE EXCEPTION 'Qualified Form 4137 tips require eligible occupation and supporting source facts.';
      END IF;
      IF v_medicare_only > v_line6 THEN
        RAISE EXCEPTION 'Medicare-only government tips cannot exceed that employer unreported tips.';
      END IF;

      IF EXISTS (
        SELECT 1
        FROM public.tax_w2_records w
        WHERE w.tax_profile_id = p_tax_profile_id
          AND w.recipient = v_recipient
          AND w.employer_id = v_employer_id
          AND w.box8_allocated_tips_cents IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.tax_w2_records replacement
            WHERE replacement.corrects_w2_id = w.id
          )
      ) THEN
        RAISE EXCEPTION 'Form W-2 box 8 allocated tips must be explicitly resolved before Form 4137 facts can be saved.';
      END IF;

      SELECT COALESCE(SUM(w.box8_allocated_tips_cents), 0) INTO v_allocated
      FROM public.tax_w2_records w
      WHERE w.tax_profile_id = p_tax_profile_id
        AND w.recipient = v_recipient
        AND w.employer_id = v_employer_id
        AND NOT EXISTS (
          SELECT 1 FROM public.tax_w2_records replacement
          WHERE replacement.corrects_w2_id = w.id
        );
      IF v_allocated > 9007199254740991 THEN
        RAISE EXCEPTION 'Combined Form W-2 box 8 allocated tips exceed safe integer cents.';
      END IF;
      IF v_line4 < v_allocated AND (
        v_employer->'adequateRecordsSupportAllocatedTipsBelowBox8' IS DISTINCT FROM 'true'::jsonb
        OR v_employer->'supportingStatementAvailable' IS DISTINCT FROM 'true'::jsonb
        OR NULLIF(btrim(v_employer->>'sourceDocumentReference'), '') IS NULL
      ) THEN
        RAISE EXCEPTION 'Tips below W-2 box 8 require adequate records and a source-document reference.';
      END IF;
      IF v_employer->'adequateRecordsSupportAllocatedTipsBelowBox8' = 'true'::jsonb AND (
        v_employer->'supportingStatementAvailable' IS DISTINCT FROM 'true'::jsonb
        OR NULLIF(btrim(v_employer->>'sourceDocumentReference'), '') IS NULL
      ) THEN
        RAISE EXCEPTION 'A lower allocated-tip claim requires supporting records and a source-document reference.';
      END IF;

    END LOOP;

    IF EXISTS (
      SELECT 1
      FROM public.tax_w2_records w
      WHERE w.tax_profile_id = p_tax_profile_id
        AND w.recipient = v_recipient
        AND NOT EXISTS (
          SELECT 1 FROM public.tax_w2_records replacement
          WHERE replacement.corrects_w2_id = w.id
        )
        AND NOT EXISTS (
          SELECT 1
          FROM jsonb_array_elements(v_item->'employers') AS supplied(value)
          WHERE supplied.value->>'employerId' = w.employer_id
        )
    ) THEN
      RAISE EXCEPTION 'Form 4137 facts must cover every active Form W-2 employer for that recipient.';
    END IF;

    INSERT INTO public.tax_form_4137_recipient_facts (
      tax_profile_id, recipient, rrta_compensation_cents, employers, data_source
    ) VALUES (
      p_tax_profile_id, v_recipient, v_rrta::bigint, v_item->'employers', v_item->>'dataSource'
    )
    ON CONFLICT (tax_profile_id, recipient) DO UPDATE SET
      rrta_compensation_cents = EXCLUDED.rrta_compensation_cents,
      employers = EXCLUDED.employers,
      data_source = EXCLUDED.data_source
    RETURNING * INTO v_record;

    RETURN NEXT v_record;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM public.tax_w2_records w
    WHERE w.tax_profile_id = p_tax_profile_id
      AND NOT EXISTS (
        SELECT 1 FROM public.tax_w2_records replacement
        WHERE replacement.corrects_w2_id = w.id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_records) AS recipient_record(value)
        WHERE recipient_record.value->>'recipient' = w.recipient
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements(recipient_record.value->'employers') AS supplied(value)
            WHERE supplied.value->>'employerId' = w.employer_id
          )
      )
  ) THEN
    RAISE EXCEPTION 'Form 4137 recipient facts must cover every active Form W-2 employer.';
  END IF;
  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase6_is_valid_iso_date(date_value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  raw_date text;
BEGIN
  IF jsonb_typeof(date_value) = 'null' THEN RETURN true; END IF;
  IF jsonb_typeof(date_value) IS DISTINCT FROM 'string' THEN RETURN false; END IF;
  raw_date := date_value #>> '{}';
  IF raw_date !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN false; END IF;
  BEGIN
    PERFORM make_date(substring(raw_date FROM 1 FOR 4)::integer, substring(raw_date FROM 6 FOR 2)::integer, substring(raw_date FROM 9 FOR 2)::integer);
  EXCEPTION WHEN OTHERS THEN
    RETURN false;
  END;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase6_validate_date_field(field_value jsonb)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  field_status text;
  date_value text;
BEGIN
  IF jsonb_typeof(field_value) IS DISTINCT FROM 'object'
     OR public.phase6_json_object_key_count(field_value) <> 2
     OR NOT (field_value ?& ARRAY['status', 'value'])
     OR jsonb_typeof(field_value->'status') IS DISTINCT FROM 'string'
     OR field_value->>'status' NOT IN ('not_reviewed', 'blank', 'reported') THEN
    RAISE EXCEPTION 'A Form 1095-A date field has an invalid status/value shape.';
  END IF;
  field_status := field_value->>'status';
  IF field_status = 'reported' THEN
    IF jsonb_typeof(field_value->'value') IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'A reported Form 1095-A date requires a string value.';
    END IF;
    date_value := field_value->>'value';
    IF date_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
      RAISE EXCEPTION 'A reported Form 1095-A date must use YYYY-MM-DD.';
    END IF;
    BEGIN
      PERFORM make_date(substring(date_value FROM 1 FOR 4)::integer, substring(date_value FROM 6 FOR 2)::integer, substring(date_value FROM 9 FOR 2)::integer);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'A reported Form 1095-A date must be a real calendar date.';
    END;
  ELSIF jsonb_typeof(field_value->'value') IS DISTINCT FROM 'null' THEN
    RAISE EXCEPTION 'A blank or unreviewed Form 1095-A date cannot retain a value.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_planning_scenario_draft(
  p_tax_profile_id uuid,
  p_input jsonb
)
RETURNS TABLE (
  id uuid,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_user_id uuid;
  v_profile_tax_year integer;
  v_input_tax_year_numeric numeric;
  v_input_tax_year integer;
  v_normalized_input jsonb;
BEGIN
  v_actor_user_id := auth.uid();

  IF v_actor_user_id IS NULL OR NOT app_private.can_access_tax_profile(p_tax_profile_id) THEN
    RAISE EXCEPTION 'You do not have access to this tax profile.' USING ERRCODE = '42501';
  END IF;

  IF p_input IS NULL OR jsonb_typeof(p_input) <> 'object' THEN
    RAISE EXCEPTION 'Planning draft input must be a JSON object.' USING ERRCODE = '22023';
  END IF;

  IF NOT (p_input ?& ARRAY[
    'taxYear',
    'state',
    'targetState',
    'businessType',
    'filingStatus',
    'annualIncomeDollars',
    'knownDeductionsDollars',
    'growthRatePercent',
    'deductionBoostPercent',
    'retirementContributionDollars',
    'comparisonMode'
  ])
  OR EXISTS (
    SELECT 1
    FROM jsonb_object_keys(p_input) AS supplied(key_name)
    WHERE supplied.key_name NOT IN (
      'taxYear',
      'state',
      'targetState',
      'businessType',
      'filingStatus',
      'annualIncomeDollars',
      'knownDeductionsDollars',
      'growthRatePercent',
      'deductionBoostPercent',
      'retirementContributionDollars',
      'comparisonMode'
    )
  ) THEN
    RAISE EXCEPTION 'Planning draft input has missing or unsupported fields.' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(p_input -> 'taxYear') <> 'number'
    OR jsonb_typeof(p_input -> 'state') <> 'string'
    OR jsonb_typeof(p_input -> 'targetState') <> 'string'
    OR jsonb_typeof(p_input -> 'businessType') <> 'string'
    OR jsonb_typeof(p_input -> 'filingStatus') <> 'string'
    OR jsonb_typeof(p_input -> 'annualIncomeDollars') <> 'number'
    OR jsonb_typeof(p_input -> 'knownDeductionsDollars') <> 'number'
    OR jsonb_typeof(p_input -> 'growthRatePercent') <> 'number'
    OR jsonb_typeof(p_input -> 'deductionBoostPercent') <> 'number'
    OR jsonb_typeof(p_input -> 'retirementContributionDollars') <> 'number'
    OR jsonb_typeof(p_input -> 'comparisonMode') <> 'string' THEN
    RAISE EXCEPTION 'Planning draft field types are invalid.' USING ERRCODE = '22023';
  END IF;

  v_input_tax_year_numeric := (p_input ->> 'taxYear')::numeric;
  IF v_input_tax_year_numeric <> trunc(v_input_tax_year_numeric)
    OR v_input_tax_year_numeric < 2024
    OR v_input_tax_year_numeric > 2026 THEN
    RAISE EXCEPTION 'Planning draft tax year is unsupported.' USING ERRCODE = '22023';
  END IF;
  v_input_tax_year := v_input_tax_year_numeric::integer;

  IF (p_input ->> 'state') !~ '^[A-Za-z]{2}$'
    OR (p_input ->> 'targetState') !~ '^[A-Za-z]{2}$' THEN
    RAISE EXCEPTION 'Planning draft state codes are invalid.' USING ERRCODE = '22023';
  END IF;

  IF (p_input ->> 'businessType') NOT IN (
    'sole_proprietorship', 'llc', 's_corp', 'c_corp', 'partnership', 'other'
  ) OR (p_input ->> 'filingStatus') NOT IN (
    'single', 'married_jointly', 'married_separately', 'head_of_household'
  ) OR (p_input ->> 'comparisonMode') NOT IN (
    'full_matrix', 'relocation', 'entity', 'retirement', 'quarterly'
  ) THEN
    RAISE EXCEPTION 'Planning draft classification is invalid.' USING ERRCODE = '22023';
  END IF;

  IF (p_input ->> 'annualIncomeDollars')::numeric NOT BETWEEN 0 AND 100000000
    OR (p_input ->> 'knownDeductionsDollars')::numeric NOT BETWEEN 0 AND 100000000
    OR (p_input ->> 'growthRatePercent')::numeric NOT BETWEEN -90 AND 1000
    OR (p_input ->> 'deductionBoostPercent')::numeric NOT BETWEEN 0 AND 100
    OR (p_input ->> 'retirementContributionDollars')::numeric NOT BETWEEN 0 AND 100000000 THEN
    RAISE EXCEPTION 'Planning draft amount is outside the supported range.' USING ERRCODE = '22023';
  END IF;

  SELECT tax_year
  INTO v_profile_tax_year
  FROM public.tax_profiles AS tax_profile
  WHERE tax_profile.id = p_tax_profile_id
    AND status = 'active';

  IF v_profile_tax_year IS NULL OR v_profile_tax_year <> v_input_tax_year THEN
    RAISE EXCEPTION 'An active tax profile for the requested tax year is required.' USING ERRCODE = '22023';
  END IF;

  v_normalized_input := jsonb_build_object(
    'taxYear', v_input_tax_year,
    'state', upper(p_input ->> 'state'),
    'targetState', upper(p_input ->> 'targetState'),
    'businessType', p_input ->> 'businessType',
    'filingStatus', p_input ->> 'filingStatus',
    'annualIncomeDollars', (p_input ->> 'annualIncomeDollars')::numeric,
    'knownDeductionsDollars', (p_input ->> 'knownDeductionsDollars')::numeric,
    'growthRatePercent', (p_input ->> 'growthRatePercent')::numeric,
    'deductionBoostPercent', (p_input ->> 'deductionBoostPercent')::numeric,
    'retirementContributionDollars', (p_input ->> 'retirementContributionDollars')::numeric,
    'comparisonMode', p_input ->> 'comparisonMode'
  );

  RETURN QUERY
  INSERT INTO public.simulation_scenarios (
    tax_profile_id,
    created_by,
    name,
    scenario_type,
    status,
    input_snapshot,
    result_snapshot,
    is_shareable
  )
  VALUES (
    p_tax_profile_id,
    v_actor_user_id,
    'Unverified planning scenario',
    'custom',
    'draft',
    jsonb_build_object(
      'schemaVersion', 1,
      'source', 'browser_entered_planning_draft',
      'calculationScope', 'planning_only',
      'filingReady', false,
      'notice', 'This draft records user-entered scenario inputs only. It contains no certified tax, deduction, refund, payment, or safe-harbor result.',
      'input', v_normalized_input
    ),
    NULL,
    false
  )
  RETURNING simulation_scenarios.id, simulation_scenarios.updated_at;
END;
$$;
