BEGIN;

-- V3 records Part I without taxpayer names, full SSNs, birth dates, or address
-- values. A policy number is stored only as a SHA-256 fingerprint. Additional
-- Part II pages belong to one statement and therefore contain no Part III data.

CREATE OR REPLACE FUNCTION public.phase6_json_object_key_count(value jsonb)
RETURNS integer
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
  SELECT count(*)::integer
  FROM jsonb_object_keys(CASE WHEN jsonb_typeof(value) = 'object' THEN value ELSE '{}'::jsonb END);
$$;

CREATE OR REPLACE FUNCTION public.phase6_validate_person_reference(reference jsonb, profile_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  member_id uuid;
BEGIN
  IF jsonb_typeof(reference) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'A reported identity must use a privacy-minimized profile reference.';
  END IF;
  IF reference->>'kind' = 'taxpayer' THEN
    IF public.phase6_json_object_key_count(reference) <> 1
       OR NOT (reference ? 'kind')
       OR NOT EXISTS (SELECT 1 FROM public.personal_profiles p WHERE p.tax_profile_id = profile_id) THEN
      RAISE EXCEPTION 'A taxpayer identity must resolve to the same tax profile.';
    END IF;
  ELSIF reference->>'kind' = 'household_member' THEN
    IF public.phase6_json_object_key_count(reference) <> 2
       OR NOT (reference ?& ARRAY['kind', 'householdMemberId'])
       OR COALESCE(reference->>'householdMemberId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'A household identity must contain exactly one valid profile member identifier.';
    END IF;
    member_id := (reference->>'householdMemberId')::uuid;
    IF NOT EXISTS (SELECT 1 FROM public.household_members hm WHERE hm.id = member_id AND hm.tax_profile_id = profile_id) THEN
      RAISE EXCEPTION 'A household identity must resolve to the same tax profile.';
    END IF;
  ELSIF reference->>'kind' = 'unmapped' THEN
    IF public.phase6_json_object_key_count(reference) <> 1 OR NOT (reference ? 'kind') THEN
      RAISE EXCEPTION 'An unmapped identity cannot contain additional personal information.';
    END IF;
  ELSE
    RAISE EXCEPTION 'The privacy-minimized identity reference kind is invalid.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase6_validate_text_field(field_value jsonb, max_length integer)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  field_status text;
  text_value text;
BEGIN
  IF jsonb_typeof(field_value) IS DISTINCT FROM 'object'
     OR public.phase6_json_object_key_count(field_value) <> 2
     OR NOT (field_value ?& ARRAY['status', 'value'])
     OR jsonb_typeof(field_value->'status') IS DISTINCT FROM 'string'
     OR field_value->>'status' NOT IN ('not_reviewed', 'blank', 'reported') THEN
    RAISE EXCEPTION 'A Form 1095-A text field has an invalid status/value shape.';
  END IF;
  field_status := field_value->>'status';
  IF field_status = 'reported' THEN
    IF jsonb_typeof(field_value->'value') IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'A reported Form 1095-A text field requires a string value.';
    END IF;
    text_value := field_value->>'value';
    IF text_value = '' OR text_value <> btrim(text_value) OR length(text_value) > max_length THEN
      RAISE EXCEPTION 'A reported Form 1095-A text field must be trimmed and within its source-specific limit.';
    END IF;
  ELSIF jsonb_typeof(field_value->'value') IS DISTINCT FROM 'null' THEN
    RAISE EXCEPTION 'A blank or unreviewed Form 1095-A text field cannot retain a value.';
  END IF;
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
  parsed_date date;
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
    parsed_date := date_value::date;
  ELSIF jsonb_typeof(field_value->'value') IS DISTINCT FROM 'null' THEN
    RAISE EXCEPTION 'A blank or unreviewed Form 1095-A date cannot retain a value.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase6_validate_identity_field(field_value jsonb, profile_id uuid, spouse_field boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  field_status text;
  identity_column text;
  reference jsonb;
BEGIN
  IF jsonb_typeof(field_value) IS DISTINCT FROM 'object'
     OR public.phase6_json_object_key_count(field_value) <> 3
     OR NOT (field_value ?& ARRAY['status', 'personReference', 'identityColumn'])
     OR jsonb_typeof(field_value->'status') IS DISTINCT FROM 'string'
     OR jsonb_typeof(field_value->'identityColumn') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'A Form 1095-A identity field has an invalid privacy-minimized shape.';
  END IF;
  field_status := field_value->>'status';
  identity_column := field_value->>'identityColumn';
  reference := field_value->'personReference';
  IF spouse_field THEN
    IF field_status NOT IN ('not_reviewed', 'not_applicable', 'blank', 'reported') THEN
      RAISE EXCEPTION 'A Form 1095-A spouse field status is invalid.';
    END IF;
  ELSIF field_status NOT IN ('not_reviewed', 'blank', 'reported') THEN
    RAISE EXCEPTION 'A Form 1095-A recipient field status is invalid.';
  END IF;

  IF field_status = 'not_reviewed' THEN
    IF jsonb_typeof(reference) IS DISTINCT FROM 'null' OR identity_column <> 'not_reviewed' THEN
      RAISE EXCEPTION 'An unreviewed identity field cannot contain a profile link or identity-column result.';
    END IF;
  ELSIF field_status IN ('blank', 'not_applicable') THEN
    IF jsonb_typeof(reference) IS DISTINCT FROM 'null' OR identity_column <> 'blank' THEN
      RAISE EXCEPTION 'An absent identity field cannot contain a profile link or identity-column result.';
    END IF;
  ELSE
    IF identity_column NOT IN ('ssn', 'date_of_birth', 'blank') THEN
      RAISE EXCEPTION 'A reported identity field must record the source identity column.';
    END IF;
    PERFORM public.phase6_validate_person_reference(reference, profile_id);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase6_validate_partii_page(lines jsonb, profile_id uuid)
RETURNS integer
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  line_record record;
  line_value jsonb;
  line_status text;
  person_reference jsonb;
  start_value text;
  termination_value text;
  start_date date;
  termination_date date;
  reported_count integer := 0;
BEGIN
  IF jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_array_length(lines) <> 5 THEN
    RAISE EXCEPTION 'Each Form 1095-A Part II page must preserve five lines, 16 through 20.';
  END IF;
  FOR line_record IN
    SELECT value, ordinality::integer AS ordinal
    FROM jsonb_array_elements(lines) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    line_value := line_record.value;
    IF jsonb_typeof(line_value) IS DISTINCT FROM 'object'
       OR public.phase6_json_object_key_count(line_value) <> 5
       OR NOT (line_value ?& ARRAY['lineNumber', 'lineStatus', 'personReference', 'coverageStartDate', 'coverageTerminationDate'])
       OR jsonb_typeof(line_value->'lineNumber') IS DISTINCT FROM 'number'
       OR (line_value->>'lineNumber')::numeric <> 15 + line_record.ordinal
       OR jsonb_typeof(line_value->'lineStatus') IS DISTINCT FROM 'string'
       OR line_value->>'lineStatus' NOT IN ('not_reviewed', 'blank', 'person_reported') THEN
      RAISE EXCEPTION 'Part II source lines must be complete, ordered, and use a valid status.';
    END IF;
    line_status := line_value->>'lineStatus';
    person_reference := line_value->'personReference';
    IF jsonb_typeof(line_value->'coverageStartDate') NOT IN ('null', 'string')
       OR jsonb_typeof(line_value->'coverageTerminationDate') NOT IN ('null', 'string') THEN
      RAISE EXCEPTION 'Part II coverage dates must be strings or explicit blanks.';
    END IF;
    start_value := line_value->>'coverageStartDate';
    termination_value := line_value->>'coverageTerminationDate';
    start_date := NULL;
    termination_date := NULL;
    IF jsonb_typeof(line_value->'coverageStartDate') = 'string' THEN
      IF start_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Part II coverage dates must use YYYY-MM-DD.'; END IF;
      start_date := start_value::date;
    END IF;
    IF jsonb_typeof(line_value->'coverageTerminationDate') = 'string' THEN
      IF termination_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Part II coverage dates must use YYYY-MM-DD.'; END IF;
      termination_date := termination_value::date;
    END IF;
    IF start_date IS NOT NULL AND termination_date IS NOT NULL AND start_date > termination_date THEN
      RAISE EXCEPTION 'Part II coverage termination cannot precede coverage start.';
    END IF;
    IF line_status = 'person_reported' THEN
      reported_count := reported_count + 1;
      PERFORM public.phase6_validate_person_reference(person_reference, profile_id);
    ELSIF jsonb_typeof(person_reference) IS DISTINCT FROM 'null'
       OR jsonb_typeof(line_value->'coverageStartDate') IS DISTINCT FROM 'null'
       OR jsonb_typeof(line_value->'coverageTerminationDate') IS DISTINCT FROM 'null' THEN
      RAISE EXCEPTION 'Blank and unreviewed Part II lines cannot retain a profile link or dates.';
    END IF;
  END LOOP;
  RETURN reported_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_tax_phase6_claim_inventory_part_i_continuations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  report jsonb;
  statement_row jsonb;
  part_i jsonb;
  field_value jsonb;
  policy_number jsonb;
  page_record record;
  line_count integer;
  policy_start date;
  policy_termination date;
  policy_status text;
  status_value text;
  amount_field text;
  amount_value jsonb;
  month_record record;
  continuation_status text;
  previous_sheet_number integer := 1;
BEGIN
  IF NEW.credit_family <> 'premium_tax_credit'
     OR NOT (NEW.reported_facts ? 'form1095AReportedFacts') THEN
    RETURN NEW;
  END IF;
  report := NEW.reported_facts->'form1095AReportedFacts';
  IF jsonb_typeof(report) IS DISTINCT FROM 'object'
     OR report->>'schemaVersion' IS DISTINCT FROM 'phase6-form-1095-a-reported-v3' THEN
    RETURN NEW;
  END IF;
  IF NEW.tax_year <> 2025
     OR public.phase6_json_object_key_count(NEW.reported_facts) <> 1
     OR public.phase6_json_object_key_count(report) <> 2
     OR NOT (report ?& ARRAY['schemaVersion', 'statements'])
     OR jsonb_typeof(report->'statements') IS DISTINCT FROM 'array'
     OR jsonb_array_length(report->'statements') NOT BETWEEN 1 AND 25 THEN
    RAISE EXCEPTION 'Form 1095-A V3 requires one bounded, privacy-minimized 2025 report.';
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
       OR (statement_row->>'formStatus' = 'original' AND jsonb_typeof(statement_row->'supersedesStatementRecordKey') IS DISTINCT FROM 'null')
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
      RAISE EXCEPTION 'Every V3 Form 1095-A statement must match the exact Part I, Part II, and Part III shape.';
    END IF;

    FOR month_record IN
      SELECT value, ordinality::integer AS ordinal
      FROM jsonb_array_elements(statement_row->'monthlyAmounts') WITH ORDINALITY AS item(value, ordinality)
    LOOP
      IF jsonb_typeof(month_record.value) IS DISTINCT FROM 'object'
         OR public.phase6_json_object_key_count(month_record.value) <> 4
         OR NOT ((month_record.value) ?& ARRAY[
           'month', 'columnAEnrollmentPremiumDollars', 'columnBSLCSPPremiumDollars', 'columnCAdvancePremiumTaxCreditDollars'
         ])
         OR jsonb_typeof(month_record.value->'month') IS DISTINCT FROM 'number'
         OR (month_record.value->>'month')::numeric <> month_record.ordinal THEN
        RAISE EXCEPTION 'Form 1095-A Part III monthly rows must be complete and ordered January through December.';
      END IF;
      FOREACH amount_field IN ARRAY ARRAY['columnAEnrollmentPremiumDollars', 'columnBSLCSPPremiumDollars', 'columnCAdvancePremiumTaxCreditDollars']
      LOOP
        amount_value := month_record.value->amount_field;
        IF jsonb_typeof(amount_value) NOT IN ('null', 'number') THEN RAISE EXCEPTION 'Form 1095-A monthly values must be dollars or blanks.'; END IF;
        IF jsonb_typeof(amount_value) = 'number' THEN
          IF (amount_value #>> '{}')::numeric < 0 OR (amount_value #>> '{}')::numeric > 9007199254740991 OR trunc((amount_value #>> '{}')::numeric) <> (amount_value #>> '{}')::numeric THEN
            RAISE EXCEPTION 'Form 1095-A monthly values must be bounded nonnegative whole dollars.';
          END IF;
        END IF;
      END LOOP;
    END LOOP;
    FOREACH amount_field IN ARRAY ARRAY['columnAEnrollmentPremiumDollars', 'columnBSLCSPPremiumDollars', 'columnCAdvancePremiumTaxCreditDollars']
    LOOP
      amount_value := statement_row->'annualTotals'->amount_field;
      IF jsonb_typeof(amount_value) NOT IN ('null', 'number') THEN RAISE EXCEPTION 'Form 1095-A annual values must be dollars or blanks.'; END IF;
      IF jsonb_typeof(amount_value) = 'number'
         AND ((amount_value #>> '{}')::numeric < 0 OR (amount_value #>> '{}')::numeric > 9007199254740991 OR trunc((amount_value #>> '{}')::numeric) <> (amount_value #>> '{}')::numeric) THEN
        RAISE EXCEPTION 'Form 1095-A annual values must be bounded nonnegative whole dollars.';
      END IF;
    END LOOP;

    part_i := statement_row->'partI';
    IF jsonb_typeof(part_i) IS DISTINCT FROM 'object'
       OR public.phase6_json_object_key_count(part_i) <> 8
       OR NOT (part_i ?& ARRAY[
         'marketplaceIdentifier', 'policyNumber', 'issuerName', 'recipient', 'spouse',
         'policyStartDate', 'policyTerminationDate', 'recipientAddressStatus'
       ]) THEN
      RAISE EXCEPTION 'Form 1095-A Part I must use the bounded privacy-minimized field contract.';
    END IF;
    PERFORM public.phase6_validate_text_field(part_i->'marketplaceIdentifier', 100);
    PERFORM public.phase6_validate_text_field(part_i->'issuerName', 160);
    PERFORM public.phase6_validate_identity_field(part_i->'recipient', NEW.tax_profile_id, false);
    PERFORM public.phase6_validate_identity_field(part_i->'spouse', NEW.tax_profile_id, true);
    PERFORM public.phase6_validate_date_field(part_i->'policyStartDate');
    PERFORM public.phase6_validate_date_field(part_i->'policyTerminationDate');
    policy_number := part_i->'policyNumber';
    IF jsonb_typeof(policy_number) IS DISTINCT FROM 'object'
       OR public.phase6_json_object_key_count(policy_number) <> 2
       OR NOT (policy_number ?& ARRAY['status', 'sha256'])
       OR jsonb_typeof(policy_number->'status') IS DISTINCT FROM 'string'
       OR policy_number->>'status' NOT IN ('not_reviewed', 'blank', 'reported') THEN
      RAISE EXCEPTION 'Form 1095-A policy number must use a status and fingerprint only.';
    END IF;
    policy_status := policy_number->>'status';
    IF policy_status = 'reported' THEN
      IF jsonb_typeof(policy_number->'sha256') IS DISTINCT FROM 'string'
         OR (policy_number->>'sha256') !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'A reported policy number must contain only its lowercase SHA-256 fingerprint.';
      END IF;
    ELSIF jsonb_typeof(policy_number->'sha256') IS DISTINCT FROM 'null' THEN
      RAISE EXCEPTION 'A blank or unreviewed policy number cannot retain a fingerprint.';
    END IF;
    status_value := part_i->>'recipientAddressStatus';
    IF jsonb_typeof(part_i->'recipientAddressStatus') IS DISTINCT FROM 'string'
       OR status_value NOT IN ('not_reviewed', 'blank', 'reported') THEN
      RAISE EXCEPTION 'Form 1095-A recipient address status is invalid.';
    END IF;
    IF part_i->'policyStartDate'->>'status' = 'reported' AND part_i->'policyTerminationDate'->>'status' = 'reported' THEN
      policy_start := (part_i->'policyStartDate'->>'value')::date;
      policy_termination := (part_i->'policyTerminationDate'->>'value')::date;
      IF policy_start > policy_termination THEN RAISE EXCEPTION 'Policy termination cannot precede policy start.'; END IF;
    END IF;

    PERFORM public.phase6_validate_partii_page(statement_row->'coveredIndividuals', NEW.tax_profile_id);
    continuation_status := statement_row->>'partIIContinuationStatus';
    IF jsonb_typeof(statement_row->'partIIContinuationStatus') IS DISTINCT FROM 'string'
       OR continuation_status NOT IN ('not_reviewed', 'none', 'present') THEN
      RAISE EXCEPTION 'Part II continuation status is invalid.';
    END IF;
    IF continuation_status = 'present' AND jsonb_array_length(statement_row->'continuationSheets') = 0 THEN
      RAISE EXCEPTION 'Present Part II continuation status requires at least one additional page.';
    END IF;
    IF continuation_status <> 'present' AND jsonb_array_length(statement_row->'continuationSheets') > 0 THEN
      RAISE EXCEPTION 'Part II continuation pages require continuation status present.';
    END IF;
    previous_sheet_number := 1;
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
        RAISE EXCEPTION 'Part II continuation pages must be consecutively numbered, exact, and contain only covered-person rows.';
      END IF;
      previous_sheet_number := (page_record.value->>'sheetNumber')::integer;
      line_count := public.phase6_validate_partii_page(page_record.value->'coveredIndividuals', NEW.tax_profile_id);
      IF line_count = 0 THEN RAISE EXCEPTION 'Each Part II continuation page must report at least one covered person.'; END IF;
    END LOOP;

    IF EXISTS (
      WITH lines AS (
        SELECT item->'personReference' AS reference
        FROM jsonb_array_elements(statement_row->'coveredIndividuals') AS primary_line(item)
        WHERE item->>'lineStatus' = 'person_reported'
        UNION ALL
        SELECT person_line.item->'personReference' AS reference
        FROM jsonb_array_elements(statement_row->'continuationSheets') AS page(item)
        CROSS JOIN LATERAL jsonb_array_elements(page.item->'coveredIndividuals') AS person_line(item)
        WHERE person_line.item->>'lineStatus' = 'person_reported'
      )
      SELECT 1 FROM lines
      WHERE reference->>'kind' IN ('taxpayer', 'household_member')
      GROUP BY reference HAVING count(*) > 1
    ) THEN
      RAISE EXCEPTION 'A profile person can appear only once across the primary and continuation Part II pages.';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_tax_phase6_claim_inventory_coverage_people_validate ON public.tax_federal_credit_claim_inventory;
CREATE TRIGGER tr_tax_phase6_claim_inventory_coverage_people_validate
  BEFORE INSERT OR UPDATE ON public.tax_federal_credit_claim_inventory
  FOR EACH ROW
  WHEN (COALESCE(NEW.reported_facts->'form1095AReportedFacts'->>'schemaVersion' <> 'phase6-form-1095-a-reported-v3', TRUE))
  EXECUTE FUNCTION public.validate_tax_phase6_claim_inventory_coverage_people();

DROP TRIGGER IF EXISTS tr_tax_phase6_claim_inventory_part_i_continuations_validate ON public.tax_federal_credit_claim_inventory;
CREATE TRIGGER tr_tax_phase6_claim_inventory_part_i_continuations_validate
  BEFORE INSERT OR UPDATE ON public.tax_federal_credit_claim_inventory
  FOR EACH ROW
  WHEN (NEW.credit_family = 'premium_tax_credit' AND NEW.reported_facts->'form1095AReportedFacts'->>'schemaVersion' = 'phase6-form-1095-a-reported-v3')
  EXECUTE FUNCTION public.validate_tax_phase6_claim_inventory_part_i_continuations();

ALTER TABLE public.tax_phase6_claim_independent_reviews
  DROP CONSTRAINT IF EXISTS tax_phase6_claim_independent_reviews_source_field_check_v2,
  ADD CONSTRAINT tax_phase6_claim_independent_reviews_source_field_check_v3 CHECK (
    source_field IN (
      'form_status', 'monthly_column_a', 'monthly_column_b', 'monthly_column_c',
      'annual_column_a', 'annual_column_b', 'annual_column_c',
      'part_i_marketplace_identifier_status', 'part_i_marketplace_identifier_value',
      'part_i_policy_number_status', 'part_i_policy_number_sha256',
      'part_i_issuer_name_status', 'part_i_issuer_name_value',
      'part_i_recipient_status', 'part_i_recipient_person_reference', 'part_i_recipient_identity_column',
      'part_i_spouse_status', 'part_i_spouse_person_reference', 'part_i_spouse_identity_column',
      'part_i_policy_start_date_status', 'part_i_policy_start_date_value',
      'part_i_policy_termination_date_status', 'part_i_policy_termination_date_value',
      'part_i_recipient_address_status', 'part_ii_continuation_status'
    )
    OR source_field ~ '^part_ii_(line_status|person_reference|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$'
    OR source_field ~ '^part_ii_continuation_sheet_(2[0-5]|[2-9])_(line_status|person_reference|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$'
  );

ALTER TABLE public.tax_phase6_claim_source_reviews
  DROP CONSTRAINT IF EXISTS tax_phase6_claim_source_reviews_source_field_check,
  ADD CONSTRAINT tax_phase6_claim_source_reviews_source_field_check_v3 CHECK (
    source_field IN (
      'form_status', 'supersedes_statement', 'monthly_column_a', 'monthly_column_b', 'monthly_column_c',
      'annual_column_a', 'annual_column_b', 'annual_column_c',
      'part_i_marketplace_identifier_status', 'part_i_marketplace_identifier_value',
      'part_i_policy_number_status', 'part_i_policy_number_sha256',
      'part_i_issuer_name_status', 'part_i_issuer_name_value',
      'part_i_recipient_status', 'part_i_recipient_person_reference', 'part_i_recipient_identity_column',
      'part_i_spouse_status', 'part_i_spouse_person_reference', 'part_i_spouse_identity_column',
      'part_i_policy_start_date_status', 'part_i_policy_start_date_value',
      'part_i_policy_termination_date_status', 'part_i_policy_termination_date_value',
      'part_i_recipient_address_status', 'part_ii_continuation_status'
    )
    OR source_field ~ '^part_ii_(line_status|person_reference|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$'
    OR source_field ~ '^part_ii_continuation_sheet_(2[0-5]|[2-9])_(line_status|person_reference|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$'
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
      WHEN 'part_i_policy_start_date_status' THEN statement_row->'partI'->'policyStartDate'->'status'
      WHEN 'part_i_policy_start_date_value' THEN statement_row->'partI'->'policyStartDate'->'value'
      WHEN 'part_i_policy_termination_date_status' THEN statement_row->'partI'->'policyTerminationDate'->'status'
      WHEN 'part_i_policy_termination_date_value' THEN statement_row->'partI'->'policyTerminationDate'->'value'
      WHEN 'part_i_recipient_address_status' THEN statement_row->'partI'->'recipientAddressStatus'
    END;
  END IF;

  field_parts := regexp_match(source_field, '^part_ii_(line_status|person_reference|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$');
  IF field_parts IS NOT NULL THEN
    selected_key := CASE field_parts[1]
      WHEN 'line_status' THEN 'lineStatus'
      WHEN 'person_reference' THEN 'personReference'
      WHEN 'coverage_start_date' THEN 'coverageStartDate'
      WHEN 'coverage_termination_date' THEN 'coverageTerminationDate'
    END;
    line_number := field_parts[2]::integer;
    SELECT value INTO line_row FROM jsonb_array_elements(statement_row->'coveredIndividuals') AS item(value)
    WHERE value->>'lineNumber' = line_number::text;
    RETURN line_row->selected_key;
  END IF;

  field_parts := regexp_match(source_field, '^part_ii_continuation_sheet_(2[0-5]|[2-9])_(line_status|person_reference|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$');
  IF field_parts IS NOT NULL THEN
    page_number := field_parts[1]::integer;
    line_number := field_parts[3]::integer;
    selected_key := CASE field_parts[2]
      WHEN 'line_status' THEN 'lineStatus'
      WHEN 'person_reference' THEN 'personReference'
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

CREATE OR REPLACE FUNCTION public.validate_tax_phase6_claim_independent_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year integer;
  reviewer_metadata jsonb;
  claim_row public.tax_federal_credit_claim_inventory%ROWTYPE;
  artifact_matches boolean := false;
  statement_row jsonb;
  selected_value jsonb;
  part_ii_match text[];
  continuation_match text[];
  field_name text;
  person_ref jsonb;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR profile_owner_id = NEW.reviewed_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'An independent Phase 6 review requires a different reviewer and the exact owner tax-year profile.';
  END IF;
  SELECT raw_app_meta_data INTO reviewer_metadata FROM auth.users WHERE id = NEW.reviewed_by;
  IF COALESCE(reviewer_metadata->>'role', '') <> 'tax-reviewer' OR NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Independent Phase 6 review requires the separately assigned tax-reviewer role.';
  END IF;
  SELECT * INTO claim_row FROM public.tax_federal_credit_claim_inventory
  WHERE id = NEW.claim_id AND tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year
    AND credit_family = 'premium_tax_credit' AND fact_status = 'reported_needs_review';
  IF NOT FOUND OR jsonb_typeof(claim_row.reported_facts->'form1095AReportedFacts'->'statements') IS DISTINCT FROM 'array'
     OR claim_row.reported_facts->'form1095AReportedFacts'->>'schemaVersion' NOT IN (
       'phase6-form-1095-a-reported-v1', 'phase6-form-1095-a-reported-v2', 'phase6-form-1095-a-reported-v3'
     ) THEN
    RAISE EXCEPTION 'Independent source review must reference a structured 2025 Form 1095-A PTC claim.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tax_federal_credit_claim_inventory successor
    WHERE successor.supersedes_id = NEW.claim_id AND successor.tax_profile_id = NEW.tax_profile_id AND successor.tax_year = NEW.tax_year) THEN
    RAISE EXCEPTION 'Independent source review cannot be added to a superseded claim revision.';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.tax_return_source_artifacts a JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id AND a.tax_profile_id = NEW.tax_profile_id AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'tax_federal_credit_claim_inventory' AND a.source_record_id = NEW.claim_id
      AND a.source_kind = 'federal_credit' AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = profile_owner_id AND d.user_id = profile_owner_id
      AND d.checksum_sha256 = a.sha256_at_link AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;
  IF NOT artifact_matches THEN RAISE EXCEPTION 'Independent source review must use the immutable document linked to this owner, claim, and year.'; END IF;

  SELECT item INTO statement_row FROM jsonb_array_elements(claim_row.reported_facts->'form1095AReportedFacts'->'statements') AS statement(item)
  WHERE item->>'statementRecordKey' = NEW.statement_record_key::text;
  IF statement_row IS NULL OR jsonb_typeof(statement_row) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Independent source review statement key is not present in the immutable claim report.';
  END IF;
  IF NEW.month IS NOT NULL AND NEW.source_field NOT LIKE 'monthly_%' THEN RAISE EXCEPTION 'Only monthly source comparisons may select a month.'; END IF;
  IF NEW.source_field LIKE 'monthly_%' AND NEW.month IS NULL THEN RAISE EXCEPTION 'Monthly source comparisons require a month.'; END IF;

  part_ii_match := regexp_match(NEW.source_field, '^part_ii_(line_status|person_reference|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$');
  continuation_match := regexp_match(NEW.source_field, '^part_ii_continuation_sheet_(2[0-5]|[2-9])_(line_status|person_reference|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$');
  IF part_ii_match IS NOT NULL THEN
    IF claim_row.reported_facts->'form1095AReportedFacts'->>'schemaVersion' NOT IN ('phase6-form-1095-a-reported-v2', 'phase6-form-1095-a-reported-v3') THEN
      RAISE EXCEPTION 'Part II comparisons require a V2 or V3 Form 1095-A report.';
    END IF;
    field_name := part_ii_match[1];
    selected_value := public.phase6_statement_report_value(statement_row, NEW.source_field, NEW.month);
  ELSIF continuation_match IS NOT NULL THEN
    IF claim_row.reported_facts->'form1095AReportedFacts'->>'schemaVersion' <> 'phase6-form-1095-a-reported-v3' THEN
      RAISE EXCEPTION 'Continuation-page comparisons require a V3 Form 1095-A report.';
    END IF;
    field_name := continuation_match[2];
    selected_value := public.phase6_statement_report_value(statement_row, NEW.source_field, NEW.month);
  ELSIF NEW.source_field LIKE 'part_i_%' OR NEW.source_field = 'part_ii_continuation_status' THEN
    IF claim_row.reported_facts->'form1095AReportedFacts'->>'schemaVersion' <> 'phase6-form-1095-a-reported-v3'
       OR jsonb_typeof(statement_row->'partI') IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Part I and continuation-status comparisons require a V3 Form 1095-A report.';
    END IF;
    selected_value := public.phase6_statement_report_value(statement_row, NEW.source_field, NEW.month);
  ELSE
    selected_value := public.phase6_statement_report_value(statement_row, NEW.source_field, NEW.month);
  END IF;
  IF selected_value IS NULL THEN RAISE EXCEPTION 'Independent source review field is not present in the immutable claim report.'; END IF;

  IF NEW.source_field LIKE '%person_reference%' AND jsonb_typeof(selected_value) = 'object' THEN
    PERFORM public.phase6_validate_person_reference(selected_value, NEW.tax_profile_id);
  ELSIF NEW.source_field LIKE '%person_reference%' AND jsonb_typeof(selected_value) IS DISTINCT FROM 'null' THEN
    RAISE EXCEPTION 'Profile identity comparison values must be privacy-minimized references or null.';
  END IF;
  IF jsonb_typeof(selected_value) NOT IN ('null', 'number', 'string')
     AND NOT (NEW.source_field LIKE '%person_reference%' AND jsonb_typeof(selected_value) = 'object') THEN
    RAISE EXCEPTION 'Independent source review field has an unsupported report value type.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_tax_phase6_claim_source_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year integer;
  claim_row public.tax_federal_credit_claim_inventory%ROWTYPE;
  statement_row jsonb;
  selected_value jsonb;
  artifact_matches boolean := false;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR profile_owner_id <> NEW.reviewed_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Phase 6 source review must be created by the owner of the selected tax-year profile.';
  END IF;
  SELECT * INTO claim_row FROM public.tax_federal_credit_claim_inventory
  WHERE id = NEW.claim_id AND tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year AND credit_family = 'premium_tax_credit';
  IF NOT FOUND OR jsonb_typeof(claim_row.reported_facts->'form1095AReportedFacts'->'statements') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Phase 6 source review must reference a structured Form 1095-A PTC claim.';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.tax_return_source_artifacts a JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id AND a.tax_profile_id = NEW.tax_profile_id AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'tax_federal_credit_claim_inventory' AND a.source_record_id = NEW.claim_id
      AND a.source_kind = 'federal_credit' AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = NEW.reviewed_by AND d.user_id = NEW.reviewed_by AND d.checksum_sha256 = a.sha256_at_link
  ) INTO artifact_matches;
  IF NOT artifact_matches THEN RAISE EXCEPTION 'Phase 6 source review must use the owner-linked immutable source artifact.'; END IF;
  SELECT item INTO statement_row FROM jsonb_array_elements(claim_row.reported_facts->'form1095AReportedFacts'->'statements') AS statement(item)
  WHERE item->>'statementRecordKey' = NEW.statement_record_key::text;
  IF statement_row IS NULL OR jsonb_typeof(statement_row) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'The selected statement is not in this claim report.'; END IF;
  IF (NEW.source_field LIKE 'monthly_%') <> (NEW.month IS NOT NULL) THEN RAISE EXCEPTION 'The selected review month does not match the source field.'; END IF;
  selected_value := public.phase6_statement_report_value(statement_row, NEW.source_field, NEW.month);
  IF selected_value IS NULL THEN RAISE EXCEPTION 'Phase 6 source review field is not present in this claim report.'; END IF;
  IF NEW.source_field LIKE '%person_reference%' AND jsonb_typeof(selected_value) = 'object' THEN
    PERFORM public.phase6_validate_person_reference(selected_value, NEW.tax_profile_id);
  END IF;
  IF jsonb_typeof(selected_value) NOT IN ('null', 'number', 'string')
     AND NOT (NEW.source_field LIKE '%person_reference%' AND jsonb_typeof(selected_value) = 'object') THEN
    RAISE EXCEPTION 'Phase 6 source review only supports bounded scalar values and identity references.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_tax_phase6_claim_independent_reviews_validate ON public.tax_phase6_claim_independent_reviews;
CREATE TRIGGER tr_tax_phase6_claim_independent_reviews_validate
  BEFORE INSERT ON public.tax_phase6_claim_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase6_claim_independent_review();

DROP TRIGGER IF EXISTS tr_tax_phase6_claim_source_reviews_validate ON public.tax_phase6_claim_source_reviews;
CREATE TRIGGER tr_tax_phase6_claim_source_reviews_validate
  BEFORE INSERT ON public.tax_phase6_claim_source_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase6_claim_source_review();

COMMENT ON TABLE public.tax_phase6_claim_independent_reviews IS
  'Append-only Phase 6 independent comparisons for Form 1095-A Part I, Part II primary and continuation pages, and Part III. Policy numbers are compared by transient normalization to SHA-256; reports remain review-only.';

NOTIFY pgrst, 'reload schema';
COMMIT;
