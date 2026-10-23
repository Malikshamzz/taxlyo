BEGIN;

CREATE OR REPLACE FUNCTION public.phase6_is_valid_form1095a_amount(amount_value jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
  SELECT CASE jsonb_typeof(amount_value)
    WHEN 'null' THEN true
    WHEN 'number' THEN (amount_value #>> '{}')::numeric >= 0
      AND (amount_value #>> '{}')::numeric <= 9007199254740991
      AND trunc((amount_value #>> '{}')::numeric) = (amount_value #>> '{}')::numeric
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public.phase6_is_valid_iso_date(date_value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  parsed_date date;
  raw_date text;
BEGIN
  IF jsonb_typeof(date_value) = 'null' THEN RETURN true; END IF;
  IF jsonb_typeof(date_value) IS DISTINCT FROM 'string' THEN RETURN false; END IF;
  raw_date := date_value #>> '{}';
  IF raw_date !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN false; END IF;
  BEGIN
    parsed_date := raw_date::date;
  EXCEPTION WHEN OTHERS THEN
    RETURN false;
  END;
  RETURN parsed_date::text = raw_date;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase6_validate_v4_identity(
  identity_value jsonb,
  profile_id uuid,
  spouse_field boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  name_status text;
  ssn_status text;
  date_of_birth_status text;
  person_reference jsonb;
  allowed_statuses text[] := ARRAY['not_reviewed', 'blank', 'reported'];
BEGIN
  IF jsonb_typeof(identity_value) IS DISTINCT FROM 'object'
     OR public.phase6_json_object_key_count(identity_value) <> 4
     OR NOT (identity_value ?& ARRAY['nameStatus', 'personReference', 'ssnStatus', 'dateOfBirthStatus']) THEN
    RAISE EXCEPTION 'Form 1095-A V4 identity fields must use the exact privacy-minimized name, SSN, DOB, and profile-link shape.';
  END IF;
  name_status := identity_value->>'nameStatus';
  ssn_status := identity_value->>'ssnStatus';
  date_of_birth_status := identity_value->>'dateOfBirthStatus';
  person_reference := identity_value->'personReference';
  IF spouse_field THEN
    allowed_statuses := ARRAY['not_reviewed', 'not_applicable', 'blank', 'reported'];
  END IF;
  IF jsonb_typeof(identity_value->'nameStatus') IS DISTINCT FROM 'string'
     OR NOT (name_status = ANY(allowed_statuses))
     OR jsonb_typeof(identity_value->'ssnStatus') IS DISTINCT FROM 'string'
     OR NOT (ssn_status = ANY(allowed_statuses))
     OR jsonb_typeof(identity_value->'dateOfBirthStatus') IS DISTINCT FROM 'string'
     OR NOT (date_of_birth_status = ANY(allowed_statuses)) THEN
    RAISE EXCEPTION 'Form 1095-A V4 identity statuses are invalid.';
  END IF;
  IF jsonb_typeof(person_reference) = 'object' THEN
    PERFORM public.phase6_validate_person_reference(person_reference, profile_id);
  ELSIF jsonb_typeof(person_reference) IS DISTINCT FROM 'null' THEN
    RAISE EXCEPTION 'Form 1095-A V4 identity links must be null or a privacy-minimized profile reference.';
  END IF;
  IF spouse_field AND name_status = 'not_applicable' THEN
    IF person_reference IS DISTINCT FROM 'null'::jsonb
       OR ssn_status <> 'not_applicable'
       OR date_of_birth_status <> 'not_applicable' THEN
      RAISE EXCEPTION 'A not-applicable spouse must not retain identity columns or a profile link.';
    END IF;
    RETURN;
  END IF;
  IF spouse_field AND (ssn_status = 'not_applicable' OR date_of_birth_status = 'not_applicable') THEN
    RAISE EXCEPTION 'Spouse identity columns can be not applicable only when the spouse name is not applicable.';
  END IF;
  IF ((name_status = 'reported' OR ssn_status = 'reported' OR date_of_birth_status = 'reported')
      <> (jsonb_typeof(person_reference) = 'object')) THEN
    RAISE EXCEPTION 'A reported Form 1095-A identity field must link to a profile person or be marked unmapped.';
  END IF;
  IF date_of_birth_status = 'reported' AND ssn_status <> 'blank' THEN
    RAISE EXCEPTION 'Form 1095-A date of birth is reported only when the SSN field is blank.';
  END IF;
  IF ssn_status = 'reported' AND date_of_birth_status <> 'blank' THEN
    RAISE EXCEPTION 'Form 1095-A date of birth must be blank when an SSN is reported.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase6_validate_v4_partii_page(lines jsonb, profile_id uuid)
RETURNS integer
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  line_record record;
  line_value jsonb;
  line_status text;
  ssn_status text;
  dob_status text;
  person_reference jsonb;
  coverage_start jsonb;
  coverage_termination jsonb;
  ordinal integer;
  reported_line_count integer := 0;
BEGIN
  IF jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_array_length(lines) <> 5 THEN
    RAISE EXCEPTION 'Each V4 Form 1095-A Part II page must contain exactly lines 16 through 20.';
  END IF;
  FOR line_record IN
    SELECT value, ordinality::integer AS ordinal
    FROM jsonb_array_elements(lines) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    line_value := line_record.value;
    ordinal := line_record.ordinal;
    IF jsonb_typeof(line_value) IS DISTINCT FROM 'object'
       OR public.phase6_json_object_key_count(line_value) <> 7
       OR NOT (line_value ?& ARRAY[
         'lineNumber', 'lineStatus', 'personReference', 'ssnStatus', 'dateOfBirthStatus',
         'coverageStartDate', 'coverageTerminationDate'
       ])
       OR jsonb_typeof(line_value->'lineNumber') IS DISTINCT FROM 'number'
       OR (line_value->>'lineNumber')::numeric <> 15 + ordinal THEN
      RAISE EXCEPTION 'V4 Form 1095-A Part II rows must preserve source lines 16 through 20 and the exact identity/date fields.';
    END IF;
    line_status := line_value->>'lineStatus';
    ssn_status := line_value->>'ssnStatus';
    dob_status := line_value->>'dateOfBirthStatus';
    person_reference := line_value->'personReference';
    coverage_start := line_value->'coverageStartDate';
    coverage_termination := line_value->'coverageTerminationDate';
    IF jsonb_typeof(line_value->'lineStatus') IS DISTINCT FROM 'string'
       OR line_status NOT IN ('not_reviewed', 'blank', 'person_reported')
       OR jsonb_typeof(line_value->'ssnStatus') IS DISTINCT FROM 'string'
       OR ssn_status NOT IN ('not_reviewed', 'blank', 'reported')
       OR jsonb_typeof(line_value->'dateOfBirthStatus') IS DISTINCT FROM 'string'
       OR dob_status NOT IN ('not_reviewed', 'blank', 'reported') THEN
      RAISE EXCEPTION 'V4 Form 1095-A Part II identity statuses are invalid.';
    END IF;
    IF jsonb_typeof(person_reference) = 'object' THEN
      PERFORM public.phase6_validate_person_reference(person_reference, profile_id);
    ELSIF jsonb_typeof(person_reference) IS DISTINCT FROM 'null' THEN
      RAISE EXCEPTION 'V4 Form 1095-A Part II identity links must be null or a privacy-minimized profile reference.';
    END IF;
    IF ((line_status = 'person_reported' OR ssn_status = 'reported' OR dob_status = 'reported')
        <> (jsonb_typeof(person_reference) = 'object')) THEN
      RAISE EXCEPTION 'A reported V4 Part II identity column must link to a profile person or be marked unmapped.';
    END IF;
    IF dob_status = 'reported' AND ssn_status <> 'blank' THEN
      RAISE EXCEPTION 'Form 1095-A Part II DOB is reported only when the SSN field is blank.';
    END IF;
    IF ssn_status = 'reported' AND dob_status <> 'blank' THEN
      RAISE EXCEPTION 'Form 1095-A Part II DOB must be blank when an SSN is reported.';
    END IF;
    IF NOT public.phase6_is_valid_iso_date(coverage_start)
       OR NOT public.phase6_is_valid_iso_date(coverage_termination) THEN
      RAISE EXCEPTION 'V4 Form 1095-A Part II coverage dates must be valid ISO calendar dates or null.';
    END IF;
    IF jsonb_typeof(coverage_start) = 'string' AND jsonb_typeof(coverage_termination) = 'string'
       AND (coverage_start #>> '{}')::date > (coverage_termination #>> '{}')::date THEN
      RAISE EXCEPTION 'Part II coverage termination cannot precede the reported coverage start date.';
    END IF;
    IF line_status = 'person_reported' OR ssn_status = 'reported' OR dob_status = 'reported'
       OR jsonb_typeof(coverage_start) = 'string' OR jsonb_typeof(coverage_termination) = 'string' THEN
      reported_line_count := reported_line_count + 1;
    END IF;
  END LOOP;
  RETURN reported_line_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_tax_phase6_claim_inventory_v4()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  report jsonb;
  statement_row jsonb;
  part_i jsonb;
  part_ii_continuation_status text;
  amount_field text;
  amount_value jsonb;
  month_record record;
  page_record record;
  status_field text;
  policy_status text;
  monthly_total numeric;
  previous_statement jsonb;
  cursor_statement jsonb;
  predecessor_key text;
  visited_keys text[];
  covered_person_count integer;
BEGIN
  IF NEW.credit_family <> 'premium_tax_credit'
     OR NEW.reported_facts->'form1095AReportedFacts'->>'schemaVersion' IS DISTINCT FROM 'phase6-form-1095-a-reported-v4' THEN
    RETURN NEW;
  END IF;
  report := NEW.reported_facts->'form1095AReportedFacts';
  IF NEW.tax_year <> 2025
     OR public.phase6_json_object_key_count(NEW.reported_facts) <> 1
     OR jsonb_typeof(report) IS DISTINCT FROM 'object'
     OR public.phase6_json_object_key_count(report) <> 2
     OR NOT (report ?& ARRAY['schemaVersion', 'statements'])
     OR jsonb_typeof(report->'statements') IS DISTINCT FROM 'array'
     OR jsonb_array_length(report->'statements') NOT BETWEEN 1 AND 25 THEN
    RAISE EXCEPTION 'Form 1095-A V4 requires one bounded, privacy-minimized 2025 report.';
  END IF;

  FOR statement_row IN SELECT value FROM jsonb_array_elements(report->'statements') AS item(value)
  LOOP
    IF jsonb_typeof(statement_row) IS DISTINCT FROM 'object'
       OR public.phase6_json_object_key_count(statement_row) <> 10
       OR NOT (statement_row ?& ARRAY[
         'statementRecordKey', 'correctionChainKey', 'formStatus', 'supersedesStatementRecordKey',
         'monthlyAmounts', 'annualTotals', 'partI', 'coveredIndividuals',
         'partIIContinuationStatus', 'continuationSheets'
       ])
       OR jsonb_typeof(statement_row->'statementRecordKey') IS DISTINCT FROM 'string'
       OR (statement_row->>'statementRecordKey') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       OR jsonb_typeof(statement_row->'correctionChainKey') IS DISTINCT FROM 'string'
       OR (statement_row->>'correctionChainKey') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       OR jsonb_typeof(statement_row->'formStatus') IS DISTINCT FROM 'string'
       OR statement_row->>'formStatus' NOT IN ('original', 'corrected', 'void')
       OR (statement_row->>'formStatus' = 'original' AND statement_row->'supersedesStatementRecordKey' IS DISTINCT FROM 'null'::jsonb)
       OR (statement_row->>'formStatus' <> 'original' AND (
         jsonb_typeof(statement_row->'supersedesStatementRecordKey') IS DISTINCT FROM 'string'
         OR (statement_row->>'supersedesStatementRecordKey') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       ))
       OR jsonb_typeof(statement_row->'monthlyAmounts') IS DISTINCT FROM 'array'
       OR jsonb_array_length(statement_row->'monthlyAmounts') <> 12
       OR jsonb_typeof(statement_row->'annualTotals') IS DISTINCT FROM 'object'
       OR public.phase6_json_object_key_count(statement_row->'annualTotals') <> 3
       OR NOT ((statement_row->'annualTotals') ?& ARRAY[
         'columnAEnrollmentPremiumDollars', 'columnBSLCSPremiumDollars', 'columnCAdvancePremiumTaxCreditDollars'
       ])
       OR jsonb_typeof(statement_row->'continuationSheets') IS DISTINCT FROM 'array'
       OR jsonb_array_length(statement_row->'continuationSheets') > 24 THEN
      RAISE EXCEPTION 'Every V4 Form 1095-A statement must match the exact Part I, Part II, and Part III shape.';
    END IF;

    FOR month_record IN
      SELECT value, ordinality::integer AS ordinal
      FROM jsonb_array_elements(statement_row->'monthlyAmounts') WITH ORDINALITY AS item(value, ordinality)
    LOOP
      IF NOT public.phase6_is_valid_form1095a_month(month_record.value, month_record.ordinal) THEN
        RAISE EXCEPTION 'Form 1095-A Part III monthly rows must be complete and ordered January through December.';
      END IF;
      FOREACH amount_field IN ARRAY ARRAY[
        'columnAEnrollmentPremiumDollars', 'columnBSLCSPremiumDollars', 'columnCAdvancePremiumTaxCreditDollars'
      ]
      LOOP
        amount_value := month_record.value->amount_field;
        IF NOT public.phase6_is_valid_form1095a_amount(amount_value) THEN
          RAISE EXCEPTION 'Form 1095-A monthly values must be bounded nonnegative whole dollars or null.';
        END IF;
      END LOOP;
    END LOOP;
    FOREACH amount_field IN ARRAY ARRAY[
      'columnAEnrollmentPremiumDollars', 'columnBSLCSPremiumDollars', 'columnCAdvancePremiumTaxCreditDollars'
    ]
    LOOP
      amount_value := statement_row->'annualTotals'->amount_field;
      IF NOT public.phase6_is_valid_form1095a_amount(amount_value) THEN
        RAISE EXCEPTION 'Form 1095-A annual values must be bounded nonnegative whole dollars or null.';
      END IF;
      IF jsonb_typeof(amount_value) = 'number'
         AND NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(statement_row->'monthlyAmounts') AS month(value)
           WHERE jsonb_typeof(month.value->amount_field) = 'null'
         ) THEN
        SELECT sum((month.value->>amount_field)::numeric) INTO monthly_total
        FROM jsonb_array_elements(statement_row->'monthlyAmounts') AS month(value);
        IF monthly_total <> (amount_value #>> '{}')::numeric THEN
          RAISE EXCEPTION 'The Form 1095-A annual total must equal the twelve reported monthly values when all months are present.';
        END IF;
      END IF;
    END LOOP;

    part_i := statement_row->'partI';
    IF jsonb_typeof(part_i) IS DISTINCT FROM 'object'
       OR public.phase6_json_object_key_count(part_i) <> 8
       OR NOT (part_i ?& ARRAY[
         'marketplaceIdentifier', 'policyNumber', 'issuerName', 'recipient', 'spouse',
         'policyStartDate', 'policyTerminationDate', 'recipientAddress'
       ]) THEN
      RAISE EXCEPTION 'Form 1095-A V4 Part I must use the exact privacy-minimized line contract.';
    END IF;
    PERFORM public.phase6_validate_text_field(part_i->'marketplaceIdentifier', 100);
    PERFORM public.phase6_validate_text_field(part_i->'issuerName', 160);
    PERFORM public.phase6_validate_v4_identity(part_i->'recipient', NEW.tax_profile_id, false);
    PERFORM public.phase6_validate_v4_identity(part_i->'spouse', NEW.tax_profile_id, true);
    PERFORM public.phase6_validate_date_field(part_i->'policyStartDate');
    PERFORM public.phase6_validate_date_field(part_i->'policyTerminationDate');
    IF part_i->'policyStartDate'->>'status' = 'reported'
       AND part_i->'policyTerminationDate'->>'status' = 'reported'
       AND (part_i->'policyStartDate'->>'value')::date > (part_i->'policyTerminationDate'->>'value')::date THEN
      RAISE EXCEPTION 'Policy termination cannot precede policy start.';
    END IF;
    IF jsonb_typeof(part_i->'policyNumber') IS DISTINCT FROM 'object'
       OR public.phase6_json_object_key_count(part_i->'policyNumber') <> 2
       OR NOT ((part_i->'policyNumber') ?& ARRAY['status', 'sha256'])
       OR jsonb_typeof(part_i->'policyNumber'->'status') IS DISTINCT FROM 'string'
       OR part_i->'policyNumber'->>'status' NOT IN ('not_reviewed', 'blank', 'reported') THEN
      RAISE EXCEPTION 'Form 1095-A policy number must use a status and fingerprint only.';
    END IF;
    policy_status := part_i->'policyNumber'->>'status';
    IF policy_status = 'reported' THEN
      IF jsonb_typeof(part_i->'policyNumber'->'sha256') IS DISTINCT FROM 'string'
         OR (part_i->'policyNumber'->>'sha256') !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'A reported policy number must contain only its lowercase SHA-256 fingerprint.';
      END IF;
    ELSIF jsonb_typeof(part_i->'policyNumber'->'sha256') IS DISTINCT FROM 'null' THEN
      RAISE EXCEPTION 'A blank or unreviewed policy number cannot retain a fingerprint.';
    END IF;
    IF jsonb_typeof(part_i->'recipientAddress') IS DISTINCT FROM 'object'
       OR public.phase6_json_object_key_count(part_i->'recipientAddress') <> 4
       OR NOT ((part_i->'recipientAddress') ?& ARRAY[
         'streetStatus', 'cityStatus', 'stateOrProvinceStatus', 'countryAndPostalCodeStatus'
       ]) THEN
      RAISE EXCEPTION 'Form 1095-A V4 recipient address must contain four line-specific statuses and no address text.';
    END IF;
    FOREACH status_field IN ARRAY ARRAY['streetStatus', 'cityStatus', 'stateOrProvinceStatus', 'countryAndPostalCodeStatus']
    LOOP
      IF jsonb_typeof(part_i->'recipientAddress'->status_field) IS DISTINCT FROM 'string'
         OR part_i->'recipientAddress'->>status_field NOT IN ('not_reviewed', 'blank', 'reported') THEN
        RAISE EXCEPTION 'Form 1095-A V4 recipient address line status is invalid.';
      END IF;
    END LOOP;

    PERFORM public.phase6_validate_v4_partii_page(statement_row->'coveredIndividuals', NEW.tax_profile_id);
    part_ii_continuation_status := statement_row->>'partIIContinuationStatus';
    IF jsonb_typeof(statement_row->'partIIContinuationStatus') IS DISTINCT FROM 'string'
       OR part_ii_continuation_status NOT IN ('not_reviewed', 'none', 'present') THEN
      RAISE EXCEPTION 'Form 1095-A V4 Part II continuation status is invalid.';
    END IF;
    IF part_ii_continuation_status = 'present' AND jsonb_array_length(statement_row->'continuationSheets') = 0 THEN
      RAISE EXCEPTION 'Present Part II continuation status requires at least one additional page.';
    END IF;
    IF part_ii_continuation_status <> 'present' AND jsonb_array_length(statement_row->'continuationSheets') > 0 THEN
      RAISE EXCEPTION 'Part II continuation pages require continuation status present.';
    END IF;
    FOR page_record IN
      SELECT value, ordinality::integer AS ordinal
      FROM jsonb_array_elements(statement_row->'continuationSheets') WITH ORDINALITY AS item(value, ordinality)
    LOOP
      IF jsonb_typeof(page_record.value) IS DISTINCT FROM 'object'
         OR public.phase6_json_object_key_count(page_record.value) <> 2
         OR NOT (page_record.value ?& ARRAY['sheetNumber', 'coveredIndividuals'])
         OR jsonb_typeof(page_record.value->'sheetNumber') IS DISTINCT FROM 'number'
         OR (page_record.value->>'sheetNumber')::numeric <> page_record.ordinal + 1
         OR (page_record.value->>'sheetNumber')::integer NOT BETWEEN 2 AND 25 THEN
        RAISE EXCEPTION 'Part II continuation pages must be consecutive and contain only covered-person rows.';
      END IF;
      covered_person_count := public.phase6_validate_v4_partii_page(page_record.value->'coveredIndividuals', NEW.tax_profile_id);
      IF covered_person_count = 0 THEN
        RAISE EXCEPTION 'Each additional Part II page must contain at least one reported identity or coverage field.';
      END IF;
    END LOOP;

    IF EXISTS (
      WITH profile_people AS (
        SELECT person->'personReference' AS reference
        FROM jsonb_array_elements(statement_row->'coveredIndividuals') AS person(value)
        WHERE person.value->'personReference'->>'kind' IN ('taxpayer', 'household_member')
          AND (person.value->>'lineStatus' = 'person_reported'
            OR person.value->>'ssnStatus' = 'reported'
            OR person.value->>'dateOfBirthStatus' = 'reported')
        UNION ALL
        SELECT person.value->'personReference' AS reference
        FROM jsonb_array_elements(statement_row->'continuationSheets') AS page(value)
        CROSS JOIN LATERAL jsonb_array_elements(page.value->'coveredIndividuals') AS person(value)
        WHERE person.value->'personReference'->>'kind' IN ('taxpayer', 'household_member')
          AND (person.value->>'lineStatus' = 'person_reported'
            OR person.value->>'ssnStatus' = 'reported'
            OR person.value->>'dateOfBirthStatus' = 'reported')
      )
      SELECT 1 FROM profile_people GROUP BY reference HAVING count(*) > 1
    ) THEN
      RAISE EXCEPTION 'A profile person can appear only once across the primary and continuation Part II pages.';
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(report->'statements') AS item(value)
    GROUP BY item.value->>'statementRecordKey' HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Form 1095-A statement record keys must be unique within one report.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(report->'statements') AS item(value)
    GROUP BY item.value->>'correctionChainKey'
    HAVING count(*) FILTER (WHERE item.value->>'formStatus' = 'original') <> 1
  ) THEN
    RAISE EXCEPTION 'Each Form 1095-A correction chain must have exactly one original statement.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(report->'statements') AS successor(value)
    WHERE successor.value->>'formStatus' <> 'original'
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(report->'statements') AS predecessor(value)
        WHERE predecessor.value->>'statementRecordKey' = successor.value->>'supersedesStatementRecordKey'
          AND predecessor.value->>'correctionChainKey' = successor.value->>'correctionChainKey'
          AND predecessor.value->>'formStatus' <> 'void'
      )
  ) THEN
    RAISE EXCEPTION 'Every corrected or void statement must supersede a non-void statement in its own report correction chain.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(report->'statements') AS item(value)
    WHERE item.value->>'formStatus' <> 'original'
    GROUP BY item.value->>'supersedesStatementRecordKey' HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'A Form 1095-A statement cannot have multiple correction successors.';
  END IF;

  FOR statement_row IN
    SELECT value FROM jsonb_array_elements(report->'statements') AS item(value)
  LOOP
    cursor_statement := statement_row;
    visited_keys := ARRAY[statement_row->>'statementRecordKey'];
    WHILE cursor_statement->>'formStatus' <> 'original' LOOP
      predecessor_key := cursor_statement->>'supersedesStatementRecordKey';
      IF predecessor_key IS NULL OR predecessor_key = ANY(visited_keys) THEN
        RAISE EXCEPTION 'Form 1095-A correction history cannot contain cycles or disconnected statements.';
      END IF;
      visited_keys := array_append(visited_keys, predecessor_key);
      SELECT value INTO previous_statement
      FROM jsonb_array_elements(report->'statements') AS item(value)
      WHERE value->>'statementRecordKey' = predecessor_key;
      IF previous_statement IS NULL
         OR previous_statement->>'correctionChainKey' <> statement_row->>'correctionChainKey'
         OR previous_statement->>'formStatus' = 'void' THEN
        RAISE EXCEPTION 'Form 1095-A correction history must resolve to its own non-void original statement.';
      END IF;
      cursor_statement := previous_statement;
    END LOOP;
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.phase6_is_valid_form1095a_amount(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.phase6_is_valid_iso_date(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.phase6_validate_v4_identity(jsonb, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.phase6_validate_v4_partii_page(jsonb, uuid) FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_tax_phase6_claim_inventory_coverage_people_validate ON public.tax_federal_credit_claim_inventory;
CREATE TRIGGER tr_tax_phase6_claim_inventory_coverage_people_validate
  BEFORE INSERT OR UPDATE ON public.tax_federal_credit_claim_inventory
  FOR EACH ROW
  WHEN (COALESCE(NEW.reported_facts->'form1095AReportedFacts'->>'schemaVersion' NOT IN (
    'phase6-form-1095-a-reported-v3', 'phase6-form-1095-a-reported-v4'
  ), TRUE))
  EXECUTE FUNCTION public.validate_tax_phase6_claim_inventory_coverage_people();

DROP TRIGGER IF EXISTS tr_tax_phase6_claim_inventory_v4_validate ON public.tax_federal_credit_claim_inventory;
CREATE TRIGGER tr_tax_phase6_claim_inventory_v4_validate
  BEFORE INSERT OR UPDATE ON public.tax_federal_credit_claim_inventory
  FOR EACH ROW
  WHEN (NEW.credit_family = 'premium_tax_credit'
    AND NEW.reported_facts->'form1095AReportedFacts'->>'schemaVersion' = 'phase6-form-1095-a-reported-v4')
  EXECUTE FUNCTION public.validate_tax_phase6_claim_inventory_v4();

ALTER TABLE public.tax_phase6_claim_independent_reviews
  DROP CONSTRAINT IF EXISTS tax_phase6_claim_independent_reviews_source_field_check_v3,
  ADD CONSTRAINT tax_phase6_claim_independent_reviews_source_field_check_v4 CHECK (
    source_field IN (
      'form_status', 'monthly_column_a', 'monthly_column_b', 'monthly_column_c',
      'annual_column_a', 'annual_column_b', 'annual_column_c',
      'part_i_marketplace_identifier_status', 'part_i_marketplace_identifier_value',
      'part_i_policy_number_status', 'part_i_policy_number_sha256',
      'part_i_issuer_name_status', 'part_i_issuer_name_value',
      'part_i_recipient_status', 'part_i_recipient_person_reference', 'part_i_recipient_identity_column',
      'part_i_spouse_status', 'part_i_spouse_person_reference', 'part_i_spouse_identity_column',
      'part_i_recipient_name_status', 'part_i_recipient_ssn_status', 'part_i_recipient_date_of_birth_status',
      'part_i_spouse_name_status', 'part_i_spouse_ssn_status', 'part_i_spouse_date_of_birth_status',
      'part_i_street_address_status', 'part_i_city_status', 'part_i_state_or_province_status',
      'part_i_country_and_postal_code_status',
      'part_i_policy_start_date_status', 'part_i_policy_start_date_value',
      'part_i_policy_termination_date_status', 'part_i_policy_termination_date_value',
      'part_i_recipient_address_status', 'part_ii_continuation_status'
    )
    OR source_field ~ '^part_ii_(line_status|person_reference|ssn_status|date_of_birth_status|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$'
    OR source_field ~ '^part_ii_continuation_sheet_(2[0-5]|[2-9])_(line_status|person_reference|ssn_status|date_of_birth_status|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$'
  );

ALTER TABLE public.tax_phase6_claim_source_reviews
  DROP CONSTRAINT IF EXISTS tax_phase6_claim_source_reviews_source_field_check_v3,
  ADD CONSTRAINT tax_phase6_claim_source_reviews_source_field_check_v4 CHECK (
    source_field IN (
      'form_status', 'supersedes_statement', 'monthly_column_a', 'monthly_column_b', 'monthly_column_c',
      'annual_column_a', 'annual_column_b', 'annual_column_c',
      'part_i_marketplace_identifier_status', 'part_i_marketplace_identifier_value',
      'part_i_policy_number_status', 'part_i_policy_number_sha256',
      'part_i_issuer_name_status', 'part_i_issuer_name_value',
      'part_i_recipient_status', 'part_i_recipient_person_reference', 'part_i_recipient_identity_column',
      'part_i_spouse_status', 'part_i_spouse_person_reference', 'part_i_spouse_identity_column',
      'part_i_recipient_name_status', 'part_i_recipient_ssn_status', 'part_i_recipient_date_of_birth_status',
      'part_i_spouse_name_status', 'part_i_spouse_ssn_status', 'part_i_spouse_date_of_birth_status',
      'part_i_street_address_status', 'part_i_city_status', 'part_i_state_or_province_status',
      'part_i_country_and_postal_code_status',
      'part_i_policy_start_date_status', 'part_i_policy_start_date_value',
      'part_i_policy_termination_date_status', 'part_i_policy_termination_date_value',
      'part_i_recipient_address_status', 'part_ii_continuation_status'
    )
    OR source_field ~ '^part_ii_(line_status|person_reference|ssn_status|date_of_birth_status|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$'
    OR source_field ~ '^part_ii_continuation_sheet_(2[0-5]|[2-9])_(line_status|person_reference|ssn_status|date_of_birth_status|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$'
  );

CREATE OR REPLACE FUNCTION public.phase6_statement_report_value(statement_row jsonb, source_field text, selected_month smallint)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  selected_key text;
  field_parts text[];
  line_row jsonb;
  page_number integer;
  line_number integer;
BEGIN
  IF source_field = 'form_status' THEN RETURN statement_row->'formStatus'; END IF;
  IF source_field = 'supersedes_statement' THEN RETURN statement_row->'supersedesStatementRecordKey'; END IF;
  IF source_field = 'part_ii_continuation_status' THEN RETURN statement_row->'partIIContinuationStatus'; END IF;

  selected_key := CASE source_field
    WHEN 'monthly_column_a' THEN 'columnAEnrollmentPremiumDollars'
    WHEN 'monthly_column_b' THEN 'columnBSLCSPremiumDollars'
    WHEN 'monthly_column_c' THEN 'columnCAdvancePremiumTaxCreditDollars'
    WHEN 'annual_column_a' THEN 'columnAEnrollmentPremiumDollars'
    WHEN 'annual_column_b' THEN 'columnBSLCSPremiumDollars'
    WHEN 'annual_column_c' THEN 'columnCAdvancePremiumTaxCreditDollars'
  END;
  IF selected_key IS NOT NULL AND source_field LIKE 'monthly_%' THEN
    SELECT value INTO line_row FROM jsonb_array_elements(statement_row->'monthlyAmounts') AS item(value)
    WHERE value->>'month' = selected_month::text;
    RETURN line_row->selected_key;
  ELSIF selected_key IS NOT NULL THEN
    RETURN statement_row->'annualTotals'->selected_key;
  END IF;

  IF source_field LIKE 'part_i_%' THEN
    RETURN CASE source_field
      WHEN 'part_i_marketplace_identifier_status' THEN statement_row->'partI'->'marketplaceIdentifier'->'status'
      WHEN 'part_i_marketplace_identifier_value' THEN statement_row->'partI'->'marketplaceIdentifier'->'value'
      WHEN 'part_i_policy_number_status' THEN statement_row->'partI'->'policyNumber'->'status'
      WHEN 'part_i_policy_number_sha256' THEN statement_row->'partI'->'policyNumber'->'sha256'
      WHEN 'part_i_issuer_name_status' THEN statement_row->'partI'->'issuerName'->'status'
      WHEN 'part_i_issuer_name_value' THEN statement_row->'partI'->'issuerName'->'value'
      WHEN 'part_i_recipient_status' THEN statement_row->'partI'->'recipient'->'status'
      WHEN 'part_i_recipient_person_reference' THEN statement_row->'partI'->'recipient'->'personReference'
      WHEN 'part_i_recipient_identity_column' THEN statement_row->'partI'->'recipient'->'identityColumn'
      WHEN 'part_i_spouse_status' THEN statement_row->'partI'->'spouse'->'status'
      WHEN 'part_i_spouse_person_reference' THEN statement_row->'partI'->'spouse'->'personReference'
      WHEN 'part_i_spouse_identity_column' THEN statement_row->'partI'->'spouse'->'identityColumn'
      WHEN 'part_i_recipient_name_status' THEN statement_row->'partI'->'recipient'->'nameStatus'
      WHEN 'part_i_recipient_ssn_status' THEN statement_row->'partI'->'recipient'->'ssnStatus'
      WHEN 'part_i_recipient_date_of_birth_status' THEN statement_row->'partI'->'recipient'->'dateOfBirthStatus'
      WHEN 'part_i_spouse_name_status' THEN statement_row->'partI'->'spouse'->'nameStatus'
      WHEN 'part_i_spouse_ssn_status' THEN statement_row->'partI'->'spouse'->'ssnStatus'
      WHEN 'part_i_spouse_date_of_birth_status' THEN statement_row->'partI'->'spouse'->'dateOfBirthStatus'
      WHEN 'part_i_street_address_status' THEN statement_row->'partI'->'recipientAddress'->'streetStatus'
      WHEN 'part_i_city_status' THEN statement_row->'partI'->'recipientAddress'->'cityStatus'
      WHEN 'part_i_state_or_province_status' THEN statement_row->'partI'->'recipientAddress'->'stateOrProvinceStatus'
      WHEN 'part_i_country_and_postal_code_status' THEN statement_row->'partI'->'recipientAddress'->'countryAndPostalCodeStatus'
      WHEN 'part_i_policy_start_date_status' THEN statement_row->'partI'->'policyStartDate'->'status'
      WHEN 'part_i_policy_start_date_value' THEN statement_row->'partI'->'policyStartDate'->'value'
      WHEN 'part_i_policy_termination_date_status' THEN statement_row->'partI'->'policyTerminationDate'->'status'
      WHEN 'part_i_policy_termination_date_value' THEN statement_row->'partI'->'policyTerminationDate'->'value'
      WHEN 'part_i_recipient_address_status' THEN statement_row->'partI'->'recipientAddressStatus'
    END;
  END IF;

  field_parts := regexp_match(source_field, '^part_ii_(line_status|person_reference|ssn_status|date_of_birth_status|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$');
  IF field_parts IS NOT NULL THEN
    selected_key := CASE field_parts[1]
      WHEN 'line_status' THEN 'lineStatus'
      WHEN 'person_reference' THEN 'personReference'
      WHEN 'ssn_status' THEN 'ssnStatus'
      WHEN 'date_of_birth_status' THEN 'dateOfBirthStatus'
      WHEN 'coverage_start_date' THEN 'coverageStartDate'
      WHEN 'coverage_termination_date' THEN 'coverageTerminationDate'
    END;
    line_number := field_parts[2]::integer;
    SELECT value INTO line_row FROM jsonb_array_elements(statement_row->'coveredIndividuals') AS item(value)
    WHERE value->>'lineNumber' = line_number::text;
    RETURN line_row->selected_key;
  END IF;

  field_parts := regexp_match(source_field, '^part_ii_continuation_sheet_(2[0-5]|[2-9])_(line_status|person_reference|ssn_status|date_of_birth_status|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$');
  IF field_parts IS NOT NULL THEN
    page_number := field_parts[1]::integer;
    line_number := field_parts[3]::integer;
    selected_key := CASE field_parts[2]
      WHEN 'line_status' THEN 'lineStatus'
      WHEN 'person_reference' THEN 'personReference'
      WHEN 'ssn_status' THEN 'ssnStatus'
      WHEN 'date_of_birth_status' THEN 'dateOfBirthStatus'
      WHEN 'coverage_start_date' THEN 'coverageStartDate'
      WHEN 'coverage_termination_date' THEN 'coverageTerminationDate'
    END;
    SELECT line.value INTO line_row
    FROM jsonb_array_elements(statement_row->'continuationSheets') AS page(value)
    CROSS JOIN LATERAL jsonb_array_elements(page.value->'coveredIndividuals') AS line(value)
    WHERE page.value->>'sheetNumber' = page_number::text AND line.value->>'lineNumber' = line_number::text;
    RETURN line_row->selected_key;
  END IF;
  RETURN NULL;
END;
$$;

-- Extend the database-side independent reviewer validator without replacing its
-- existing owner, reviewer-role, artifact-digest, and append-only checks.
DO $phase6_v4_review_gate$
DECLARE
  function_definition text;
  old_chain text;
  new_chain text;
  old_primary_version_gate text;
  new_primary_version_gate text;
  old_v3_version_gate text;
  new_v4_version_gate text;
  old_partii_pattern text;
  new_partii_pattern text;
  replacements integer := 0;
BEGIN
  function_definition := pg_get_functiondef('public.validate_tax_phase6_claim_independent_review()'::regprocedure);
  old_chain := quote_literal('phase6-form-1095-a-reported-v1') || ', '
    || quote_literal('phase6-form-1095-a-reported-v2') || ', '
    || quote_literal('phase6-form-1095-a-reported-v3');
  new_chain := old_chain || ', ' || quote_literal('phase6-form-1095-a-reported-v4');
  old_primary_version_gate := 'NOT IN (' || quote_literal('phase6-form-1095-a-reported-v2') || ', '
    || quote_literal('phase6-form-1095-a-reported-v3') || ')';
  new_primary_version_gate := 'NOT IN (' || quote_literal('phase6-form-1095-a-reported-v2') || ', '
    || quote_literal('phase6-form-1095-a-reported-v3') || ', '
    || quote_literal('phase6-form-1095-a-reported-v4') || ')';
  old_v3_version_gate := '<> ' || quote_literal('phase6-form-1095-a-reported-v3');
  new_v4_version_gate := 'NOT IN (' || quote_literal('phase6-form-1095-a-reported-v3') || ', '
    || quote_literal('phase6-form-1095-a-reported-v4') || ')';
  old_partii_pattern := 'line_status|person_reference|coverage_start_date|coverage_termination_date';
  new_partii_pattern := 'line_status|person_reference|ssn_status|date_of_birth_status|coverage_start_date|coverage_termination_date';

  IF strpos(function_definition, old_chain) > 0 THEN
    function_definition := replace(function_definition, old_chain, new_chain);
    replacements := replacements + 1;
  END IF;
  IF strpos(function_definition, old_primary_version_gate) > 0 THEN
    function_definition := replace(function_definition, old_primary_version_gate, new_primary_version_gate);
    replacements := replacements + 1;
  END IF;
  IF strpos(function_definition, old_v3_version_gate) > 0 THEN
    function_definition := replace(function_definition, old_v3_version_gate, new_v4_version_gate);
    replacements := replacements + 1;
  END IF;
  IF strpos(function_definition, old_partii_pattern) > 0 THEN
    function_definition := replace(function_definition, old_partii_pattern, new_partii_pattern);
    replacements := replacements + 1;
  END IF;
  IF replacements < 4 THEN
    RAISE EXCEPTION 'The Phase 6 independent review validator has an unexpected version or field pattern.';
  END IF;
  EXECUTE function_definition;
END;
$phase6_v4_review_gate$;

NOTIFY pgrst, 'reload schema';
COMMIT;
