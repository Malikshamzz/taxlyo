BEGIN;

-- Count object keys with the supported JSON set-returning function so the V2
-- trigger stays executable and rejects malformed JSON null/type values at
-- malformed JSON null/type values at the database boundary as well as in Zod.
CREATE OR REPLACE FUNCTION public.validate_tax_phase6_claim_inventory_coverage_people()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  report jsonb;
  statement_row jsonb;
  individual_row jsonb;
  person_reference jsonb;
  member_id uuid;
  line_index integer;
  line_record record;
  month_record record;
  amount_record record;
  amount_value numeric;
  coverage_start date;
  coverage_termination date;
BEGIN
  IF NEW.credit_family <> 'premium_tax_credit'
     OR NOT (NEW.reported_facts ? 'form1095AReportedFacts') THEN
    RETURN NEW;
  END IF;

  report := NEW.reported_facts->'form1095AReportedFacts';
  IF jsonb_typeof(report) IS DISTINCT FROM 'object'
     OR jsonb_typeof(report->'schemaVersion') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'Form 1095-A reported facts require a supported structured schema version.';
  END IF;
  IF report->>'schemaVersion' = 'phase6-form-1095-a-reported-v1' THEN
    RETURN NEW;
  END IF;
  IF report->>'schemaVersion' IS DISTINCT FROM 'phase6-form-1095-a-reported-v2' THEN
    RAISE EXCEPTION 'Form 1095-A reported facts use an unsupported schema version.';
  END IF;

  IF NEW.tax_year <> 2025 THEN
    RAISE EXCEPTION 'Form 1095-A Part II V2 is restricted to tax year 2025.';
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts)) <> 1
     OR (SELECT count(*) FROM jsonb_object_keys(report)) <> 2
     OR NOT (report ? 'schemaVersion') OR NOT (report ? 'statements')
     OR jsonb_typeof(report->'statements') IS DISTINCT FROM 'array'
     OR jsonb_array_length(report->'statements') NOT BETWEEN 1 AND 25 THEN
    RAISE EXCEPTION 'Form 1095-A V2 claims require one privacy-minimized report with one to twenty-five statements.';
  END IF;

  FOR statement_row IN SELECT value FROM jsonb_array_elements(report->'statements') AS item(value)
  LOOP
    IF jsonb_typeof(statement_row) IS DISTINCT FROM 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(statement_row)) <> 7
       OR NOT (statement_row ?& ARRAY[
         'statementRecordKey', 'correctionChainKey', 'formStatus',
         'supersedesStatementRecordKey', 'monthlyAmounts', 'annualTotals', 'coveredIndividuals'
       ])
       OR jsonb_typeof(statement_row->'statementRecordKey') IS DISTINCT FROM 'string'
       OR (statement_row->>'statementRecordKey') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       OR jsonb_typeof(statement_row->'correctionChainKey') IS DISTINCT FROM 'string'
       OR (statement_row->>'correctionChainKey') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       OR jsonb_typeof(statement_row->'formStatus') IS DISTINCT FROM 'string'
       OR statement_row->>'formStatus' NOT IN ('original', 'corrected', 'void')
       OR (jsonb_typeof(statement_row->'supersedesStatementRecordKey') IS DISTINCT FROM 'null'
           AND (jsonb_typeof(statement_row->'supersedesStatementRecordKey') IS DISTINCT FROM 'string'
             OR (statement_row->>'supersedesStatementRecordKey') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'))
       OR (statement_row->>'formStatus' = 'original'
           AND jsonb_typeof(statement_row->'supersedesStatementRecordKey') IS DISTINCT FROM 'null')
       OR (statement_row->>'formStatus' <> 'original'
           AND jsonb_typeof(statement_row->'supersedesStatementRecordKey') IS DISTINCT FROM 'string')
       OR jsonb_typeof(statement_row->'monthlyAmounts') IS DISTINCT FROM 'array'
       OR jsonb_array_length(statement_row->'monthlyAmounts') <> 12
       OR jsonb_typeof(statement_row->'annualTotals') IS DISTINCT FROM 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(statement_row->'annualTotals')) <> 3
       OR NOT ((statement_row->'annualTotals') ?& ARRAY[
         'columnAEnrollmentPremiumDollars',
         'columnBSLCSPPremiumDollars',
         'columnCAdvancePremiumTaxCreditDollars'
       ])
       OR jsonb_typeof(statement_row->'coveredIndividuals') IS DISTINCT FROM 'array'
       OR jsonb_array_length(statement_row->'coveredIndividuals') <> 5 THEN
      RAISE EXCEPTION 'Every V2 Form 1095-A statement must preserve the exact Part II and Part III field contract.';
    END IF;

    FOR month_record IN
      SELECT item.value, item.ordinality::integer AS ordinality
      FROM jsonb_array_elements(statement_row->'monthlyAmounts') WITH ORDINALITY AS item(value, ordinality)
    LOOP
      IF jsonb_typeof(month_record.value) IS DISTINCT FROM 'object'
         OR (SELECT count(*) FROM jsonb_object_keys(month_record.value)) <> 4
         OR NOT ((month_record.value) ?& ARRAY[
           'month', 'columnAEnrollmentPremiumDollars',
           'columnBSLCSPPremiumDollars', 'columnCAdvancePremiumTaxCreditDollars'
         ])
         OR jsonb_typeof(month_record.value->'month') IS DISTINCT FROM 'number'
         OR (month_record.value->>'month')::numeric <> month_record.ordinality THEN
        RAISE EXCEPTION 'Form 1095-A Part III monthly rows must be complete, ordered, and unique.';
      END IF;
      FOR amount_record IN
        SELECT key, value
        FROM jsonb_each(month_record.value)
        WHERE key <> 'month'
      LOOP
        IF jsonb_typeof(amount_record.value) NOT IN ('null', 'number') THEN
          RAISE EXCEPTION 'Form 1095-A reported amounts must be whole-dollar numbers or explicit blanks.';
        END IF;
        IF jsonb_typeof(amount_record.value) = 'number' THEN
          amount_value := (amount_record.value #>> '{}')::numeric;
          IF amount_value < 0 OR amount_value > 9007199254740991 OR trunc(amount_value) <> amount_value THEN
            RAISE EXCEPTION 'Form 1095-A reported amounts must be bounded nonnegative whole dollars.';
          END IF;
        END IF;
      END LOOP;
    END LOOP;

    FOR amount_record IN
      SELECT key, value FROM jsonb_each(statement_row->'annualTotals')
    LOOP
      IF jsonb_typeof(amount_record.value) NOT IN ('null', 'number') THEN
        RAISE EXCEPTION 'Form 1095-A annual amounts must be whole-dollar numbers or explicit blanks.';
      END IF;
      IF jsonb_typeof(amount_record.value) = 'number' THEN
        amount_value := (amount_record.value #>> '{}')::numeric;
        IF amount_value < 0 OR amount_value > 9007199254740991 OR trunc(amount_value) <> amount_value THEN
          RAISE EXCEPTION 'Form 1095-A annual amounts must be bounded nonnegative whole dollars.';
        END IF;
      END IF;
    END LOOP;

    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements(statement_row->'coveredIndividuals') AS line(item)
      WHERE line.item->>'lineStatus' = 'person_reported'
        AND line.item->'personReference'->>'kind' IN ('taxpayer', 'household_member')
      GROUP BY line.item->'personReference'
      HAVING count(*) > 1
    ) THEN
      RAISE EXCEPTION 'A profile person can only appear once on a single Form 1095-A Part II.';
    END IF;

    FOR line_record IN
      SELECT item.value, item.ordinality::integer AS ordinality
      FROM jsonb_array_elements(statement_row->'coveredIndividuals') WITH ORDINALITY AS item(value, ordinality)
    LOOP
      individual_row := line_record.value;
      line_index := line_record.ordinality;
      IF jsonb_typeof(individual_row) IS DISTINCT FROM 'object'
         OR (SELECT count(*) FROM jsonb_object_keys(individual_row)) <> 5
         OR NOT (individual_row ?& ARRAY[
           'lineNumber', 'lineStatus', 'personReference', 'coverageStartDate', 'coverageTerminationDate'
         ])
         OR jsonb_typeof(individual_row->'lineNumber') IS DISTINCT FROM 'number'
         OR (individual_row->>'lineNumber')::numeric <> 15 + line_index
         OR jsonb_typeof(individual_row->'lineStatus') IS DISTINCT FROM 'string'
         OR individual_row->>'lineStatus' NOT IN ('not_reviewed', 'blank', 'person_reported') THEN
        RAISE EXCEPTION 'Form 1095-A Part II lines must use ordered line numbers and a valid status.';
      END IF;

      IF jsonb_typeof(individual_row->'coverageStartDate') NOT IN ('null', 'string')
         OR jsonb_typeof(individual_row->'coverageTerminationDate') NOT IN ('null', 'string') THEN
        RAISE EXCEPTION 'Part II coverage dates must be strings or explicit blanks.';
      END IF;
      IF jsonb_typeof(individual_row->'coverageStartDate') = 'string' THEN
        IF (individual_row->>'coverageStartDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
          RAISE EXCEPTION 'Part II coverage dates must use valid YYYY-MM-DD values.';
        END IF;
        coverage_start := (individual_row->>'coverageStartDate')::date;
      ELSE
        coverage_start := NULL;
      END IF;
      IF jsonb_typeof(individual_row->'coverageTerminationDate') = 'string' THEN
        IF (individual_row->>'coverageTerminationDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
          RAISE EXCEPTION 'Part II coverage dates must use valid YYYY-MM-DD values.';
        END IF;
        coverage_termination := (individual_row->>'coverageTerminationDate')::date;
      ELSE
        coverage_termination := NULL;
      END IF;
      IF coverage_start IS NOT NULL AND coverage_termination IS NOT NULL
         AND coverage_start > coverage_termination THEN
        RAISE EXCEPTION 'Part II coverage termination cannot precede coverage start.';
      END IF;

      person_reference := individual_row->'personReference';
      IF individual_row->>'lineStatus' = 'person_reported' THEN
        IF jsonb_typeof(person_reference) IS DISTINCT FROM 'object' THEN
          RAISE EXCEPTION 'A reported covered person must have a profile link or be explicitly unmapped.';
        END IF;
        IF person_reference->>'kind' = 'taxpayer' THEN
          IF (SELECT count(*) FROM jsonb_object_keys(person_reference)) <> 1
             OR NOT EXISTS (
               SELECT 1 FROM public.personal_profiles p
               WHERE p.tax_profile_id = NEW.tax_profile_id
             ) THEN
            RAISE EXCEPTION 'A taxpayer Part II link must reference the same tax profile.';
          END IF;
        ELSIF person_reference->>'kind' = 'household_member' THEN
          IF (SELECT count(*) FROM jsonb_object_keys(person_reference)) <> 2
             OR COALESCE(person_reference->>'householdMemberId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
            RAISE EXCEPTION 'A household Part II link requires one valid household member identifier.';
          END IF;
          member_id := (person_reference->>'householdMemberId')::uuid;
          IF NOT EXISTS (
            SELECT 1 FROM public.household_members hm
            WHERE hm.id = member_id AND hm.tax_profile_id = NEW.tax_profile_id
          ) THEN
            RAISE EXCEPTION 'A Part II household link must reference a member of the same tax profile.';
          END IF;
        ELSIF person_reference->>'kind' = 'unmapped' THEN
          IF (SELECT count(*) FROM jsonb_object_keys(person_reference)) <> 1 THEN
            RAISE EXCEPTION 'An unmapped Part II identity cannot contain additional personal data.';
          END IF;
        ELSE
          RAISE EXCEPTION 'Form 1095-A Part II identity link kind is invalid.';
        END IF;
      ELSIF jsonb_typeof(person_reference) IS DISTINCT FROM 'null'
         OR jsonb_typeof(individual_row->'coverageStartDate') IS DISTINCT FROM 'null'
         OR jsonb_typeof(individual_row->'coverageTerminationDate') IS DISTINCT FROM 'null' THEN
        RAISE EXCEPTION 'Blank and not-reviewed Part II lines cannot contain identity or date values.';
      END IF;
    END LOOP;
  END LOOP;

  RETURN NEW;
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
  month_row jsonb;
  selected_value jsonb;
  selected_key text;
  part_ii_line integer;
  part_ii_field text;
  individual_row jsonb;
  person_reference jsonb;
  member_id uuid;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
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
  IF NOT FOUND OR jsonb_typeof(claim_row.reported_facts->'form1095AReportedFacts'->'statements') <> 'array' THEN
    RAISE EXCEPTION 'Independent source review must reference a structured 2025 Form 1095-A PTC claim.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tax_federal_credit_claim_inventory successor
    WHERE successor.supersedes_id = NEW.claim_id AND successor.tax_profile_id = NEW.tax_profile_id AND successor.tax_year = NEW.tax_year
  ) THEN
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
  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Independent source review must use the immutable source document linked to this owner, claim, and year.';
  END IF;

  SELECT item INTO statement_row
  FROM jsonb_array_elements(claim_row.reported_facts->'form1095AReportedFacts'->'statements') AS statement(item)
  WHERE item->>'statementRecordKey' = NEW.statement_record_key::text;
  IF statement_row IS NULL OR jsonb_typeof(statement_row) <> 'object' THEN
    RAISE EXCEPTION 'Independent source review statement key is not present in the immutable claim report.';
  END IF;

  IF NEW.source_field LIKE 'part_ii_%' THEN
    IF claim_row.reported_facts->'form1095AReportedFacts'->>'schemaVersion' <> 'phase6-form-1095-a-reported-v2'
       OR NEW.month IS NOT NULL THEN
      RAISE EXCEPTION 'Part II reviews require a V2 statement and no monthly selector.';
    END IF;
    part_ii_line := substring(NEW.source_field from '([0-9]+)$')::integer;
    IF part_ii_line NOT BETWEEN 16 AND 20 THEN
      RAISE EXCEPTION 'Part II review line must be between 16 and 20.';
    END IF;
    IF NEW.source_field LIKE 'part_ii_coverage_start_date_%' THEN part_ii_field := 'coverageStartDate';
    ELSIF NEW.source_field LIKE 'part_ii_coverage_termination_date_%' THEN part_ii_field := 'coverageTerminationDate';
    ELSIF NEW.source_field LIKE 'part_ii_person_reference_%' THEN part_ii_field := 'personReference';
    ELSIF NEW.source_field LIKE 'part_ii_line_status_%' THEN part_ii_field := 'lineStatus';
    ELSE RAISE EXCEPTION 'Part II review field is not allowlisted.';
    END IF;
    SELECT item INTO individual_row
    FROM jsonb_array_elements(statement_row->'coveredIndividuals') AS line(item)
    WHERE item->>'lineNumber' = part_ii_line::text;
    IF individual_row IS NULL OR NOT (individual_row ? part_ii_field) THEN
      RAISE EXCEPTION 'Independent Part II field is not present in the immutable claim report.';
    END IF;
    selected_value := individual_row->part_ii_field;
    IF part_ii_field = 'personReference' AND jsonb_typeof(selected_value) = 'object' THEN
      person_reference := selected_value;
      IF person_reference->>'kind' = 'taxpayer' THEN
        IF (SELECT count(*) FROM jsonb_object_keys(person_reference)) <> 1
           OR NOT EXISTS (SELECT 1 FROM public.personal_profiles p WHERE p.tax_profile_id = NEW.tax_profile_id) THEN
          RAISE EXCEPTION 'Reviewed taxpayer links must resolve to the same tax profile.';
        END IF;
      ELSIF person_reference->>'kind' = 'household_member'
         AND COALESCE(person_reference->>'householdMemberId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
        IF (SELECT count(*) FROM jsonb_object_keys(person_reference)) <> 2 THEN
          RAISE EXCEPTION 'Reviewed household links may contain only the profile member identifier.';
        END IF;
        member_id := (person_reference->>'householdMemberId')::uuid;
        IF NOT EXISTS (SELECT 1 FROM public.household_members hm WHERE hm.id = member_id AND hm.tax_profile_id = NEW.tax_profile_id) THEN
          RAISE EXCEPTION 'Reviewed Part II household links must resolve to the same tax profile.';
        END IF;
      ELSIF person_reference->>'kind' = 'unmapped' THEN
        IF (SELECT count(*) FROM jsonb_object_keys(person_reference)) <> 1 THEN
          RAISE EXCEPTION 'Reviewed unmapped links cannot contain additional personal data.';
        END IF;
      ELSE
        RAISE EXCEPTION 'Reviewed Part II identity link kind is invalid.';
      END IF;
    ELSIF part_ii_field = 'personReference' AND jsonb_typeof(selected_value) IS DISTINCT FROM 'null' THEN
      RAISE EXCEPTION 'Reviewed Part II identity values must be null or privacy-minimized profile references.';
    ELSIF part_ii_field = 'lineStatus'
       AND (jsonb_typeof(selected_value) IS DISTINCT FROM 'string'
         OR selected_value #>> '{}' NOT IN ('not_reviewed', 'blank', 'person_reported')) THEN
      RAISE EXCEPTION 'Reviewed Part II line status is invalid.';
    ELSIF part_ii_field IN ('coverageStartDate', 'coverageTerminationDate')
       AND jsonb_typeof(selected_value) NOT IN ('null', 'string') THEN
      RAISE EXCEPTION 'Reviewed Part II coverage dates must be strings or explicit blanks.';
    END IF;
  ELSE
    selected_key := CASE NEW.source_field
      WHEN 'form_status' THEN 'formStatus'
      WHEN 'annual_column_a' THEN 'columnAEnrollmentPremiumDollars'
      WHEN 'annual_column_b' THEN 'columnBSLCSPPremiumDollars'
      WHEN 'annual_column_c' THEN 'columnCAdvancePremiumTaxCreditDollars'
      WHEN 'monthly_column_a' THEN 'columnAEnrollmentPremiumDollars'
      WHEN 'monthly_column_b' THEN 'columnBSLCSPPremiumDollars'
      WHEN 'monthly_column_c' THEN 'columnCAdvancePremiumTaxCreditDollars'
    END;
    IF NEW.source_field IN ('monthly_column_a', 'monthly_column_b', 'monthly_column_c') THEN
      SELECT item INTO month_row FROM jsonb_array_elements(statement_row->'monthlyAmounts') AS month(item)
      WHERE item->>'month' = NEW.month::text;
      IF month_row IS NULL OR NOT (month_row ? selected_key) THEN
        RAISE EXCEPTION 'Independent review month and field are not present in the claim report.';
      END IF;
      selected_value := month_row->selected_key;
    ELSIF NEW.source_field IN ('annual_column_a', 'annual_column_b', 'annual_column_c') THEN
      IF jsonb_typeof(statement_row->'annualTotals') <> 'object' OR NOT (statement_row->'annualTotals' ? selected_key) THEN
        RAISE EXCEPTION 'Independent review annual field is not present in the claim report.';
      END IF;
      selected_value := statement_row->'annualTotals'->selected_key;
    ELSE
      IF NEW.month IS NOT NULL OR NOT (statement_row ? selected_key) THEN
        RAISE EXCEPTION 'Independent review statement field is not present in the claim report.';
      END IF;
      selected_value := statement_row->selected_key;
    END IF;
  END IF;

  IF jsonb_typeof(selected_value) NOT IN ('null', 'number', 'string')
     AND NOT (NEW.source_field LIKE 'part_ii_person_reference_%' AND jsonb_typeof(selected_value) = 'object') THEN
    RAISE EXCEPTION 'Independent source review field has an unsupported report value type.';
  END IF;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
