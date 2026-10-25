BEGIN;

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule1_part_i_reported_facts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year smallint;
  source_owner_id uuid;
  source_checksum text;
  line_key text;
  line_entry jsonb;
  line_status text;
  line_amount jsonb;
  fact_field text;
  agreement_date_value text;
  agreement_date date;
  indicator_key text;
  indicator jsonb;
  details_field text;
  details jsonb;
  detail jsonb;
  details_total numeric;
  expected_part_i_lines text[] := ARRAY[
    '1','2a','3','4','5','6','7',
    '8a','8b','8c','8d','8e','8f','8g','8h','8i','8j','8k','8l','8m','8n','8o','8p','8q','8r','8s','8t','8u','8v','8z',
    '9','10'
  ];
  expected_part_ii_lines text[] := ARRAY[
    '11','12','13','14','15','16','17','18','19a','20','21','23',
    '24a','24b','24c','24d','24e','24f','24g','24h','24i','24j','24k','24z','25','26'
  ];
  reported_lines jsonb;
  reported_adjustments jsonb;
  header_1099k_amount jsonb;
  line4_indicators jsonb;
  line7_indicator jsonb;
  line14_indicator jsonb;
  line19b_status jsonb;
  line20_indicator jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR profile_owner_id <> NEW.created_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Schedule 1 Part I reported facts must belong to the exact owner and tax-year profile.';
  END IF;

  SELECT user_id, checksum_sha256 INTO source_owner_id, source_checksum
  FROM public.documents WHERE id = NEW.source_document_id;
  IF source_owner_id IS DISTINCT FROM profile_owner_id OR source_checksum IS DISTINCT FROM NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Schedule 1 Part I source must be the exact owner document and checksum.';
  END IF;
  IF NEW.source_page_end < NEW.source_page_start OR NEW.source_page_start NOT BETWEEN 1 AND 300 OR NEW.source_page_end > 300 THEN
    RAISE EXCEPTION 'Schedule 1 Part I source page range is invalid.';
  END IF;

  IF jsonb_typeof(NEW.reported_facts) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts)) <> 15
     OR NOT (NEW.reported_facts ?& ARRAY[
       'schemaVersion','taxYear','recipient','reportedLineAmounts','reportedLineAdjustments','form1099KErrorOrPersonalLossAmount',
       'line2bAgreementDate','line4FormIndicators','line7UnemploymentRepaymentIndicator','line8zDescriptions','line14MovingExpenseIndicator',
       'line19bRecipientSsnStatus','line19cAgreementDate','line20MfsLivedApartIndicator','line24zDescriptions'
     ])
     OR NEW.reported_facts->>'schemaVersion' IS DISTINCT FROM 'schedule1-part-i-reported-facts-v4'
     OR NEW.reported_facts->>'taxYear' IS DISTINCT FROM NEW.tax_year::text
     OR NEW.reported_facts->>'recipient' IS DISTINCT FROM NEW.recipient
     OR COALESCE(NEW.reported_facts->>'recipient','') NOT IN ('primary','spouse','unresolved')
     OR jsonb_typeof(NEW.reported_facts->'reportedLineAmounts') <> 'object'
     OR jsonb_typeof(NEW.reported_facts->'reportedLineAdjustments') <> 'object' THEN
    RAISE EXCEPTION 'Schedule 1 Part I and Part II reported facts do not match the strict year-bound v4 contract.';
  END IF;

  reported_lines := NEW.reported_facts->'reportedLineAmounts';
  IF (SELECT count(*) FROM jsonb_object_keys(reported_lines)) <> cardinality(expected_part_i_lines)
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(reported_lines) k WHERE k <> ALL(expected_part_i_lines)) THEN
    RAISE EXCEPTION 'Schedule 1 Part I must record exactly the supported taxpayer-entered amount lines.';
  END IF;
  FOREACH line_key IN ARRAY expected_part_i_lines LOOP
    line_entry := reported_lines->line_key;
    IF jsonb_typeof(line_entry) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line_entry)) <> 2
       OR NOT (line_entry ?& ARRAY['status','amountDollars']) THEN
      RAISE EXCEPTION 'Schedule 1 Part I line % must use the strict status and amount shape.', line_key;
    END IF;
    line_status := line_entry->>'status';
    line_amount := line_entry->'amountDollars';
    IF line_status = 'reported' THEN
      IF jsonb_typeof(line_amount) <> 'number' OR (line_amount #>> '{}') !~ '^-?(0|[1-9][0-9]*)$'
         OR (line_amount #>> '{}')::numeric NOT BETWEEN -9007199254740991 AND 9007199254740991 THEN
        RAISE EXCEPTION 'Reported Schedule 1 Part I line % must be a safe whole-dollar integer.', line_key;
      END IF;
    ELSIF line_status IN ('blank','unresolved') THEN
      IF jsonb_typeof(line_amount) <> 'null' THEN
        RAISE EXCEPTION 'Blank or unresolved Schedule 1 Part I line % must not contain an amount.', line_key;
      END IF;
    ELSE
      RAISE EXCEPTION 'Schedule 1 Part I line % has an unsupported status.', line_key;
    END IF;
  END LOOP;

  header_1099k_amount := NEW.reported_facts->'form1099KErrorOrPersonalLossAmount';
  IF jsonb_typeof(header_1099k_amount) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(header_1099k_amount)) <> 2
     OR NOT (header_1099k_amount ?& ARRAY['status','amountDollars']) THEN
    RAISE EXCEPTION 'The Schedule 1 Form 1099-K error or personal-loss header amount must use a strict status and amount shape.';
  END IF;
  line_status := header_1099k_amount->>'status';
  line_amount := header_1099k_amount->'amountDollars';
  IF line_status = 'reported' THEN
    IF jsonb_typeof(line_amount) <> 'number' OR (line_amount #>> '{}') !~ '^(0|[1-9][0-9]*)$'
       OR (line_amount #>> '{}')::numeric NOT BETWEEN 0 AND 9007199254740991 THEN
      RAISE EXCEPTION 'A reported Schedule 1 Form 1099-K header amount must be a safe nonnegative whole-dollar integer.';
    END IF;
  ELSIF line_status IN ('blank','unresolved') THEN
    IF jsonb_typeof(line_amount) <> 'null' THEN
      RAISE EXCEPTION 'A blank or unresolved Schedule 1 Form 1099-K header amount must not contain an amount.';
    END IF;
  ELSE
    RAISE EXCEPTION 'The Schedule 1 Form 1099-K header amount has an unsupported status.';
  END IF;

  reported_adjustments := NEW.reported_facts->'reportedLineAdjustments';
  IF (SELECT count(*) FROM jsonb_object_keys(reported_adjustments)) <> cardinality(expected_part_ii_lines)
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(reported_adjustments) k WHERE k <> ALL(expected_part_ii_lines)) THEN
    RAISE EXCEPTION 'Schedule 1 Part II must record exactly the supported taxpayer-entered adjustment amount lines.';
  END IF;
  FOREACH line_key IN ARRAY expected_part_ii_lines LOOP
    line_entry := reported_adjustments->line_key;
    IF jsonb_typeof(line_entry) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line_entry)) <> 2
       OR NOT (line_entry ?& ARRAY['status','amountDollars']) THEN
      RAISE EXCEPTION 'Schedule 1 Part II line % must use the strict status and amount shape.', line_key;
    END IF;
    line_status := line_entry->>'status';
    line_amount := line_entry->'amountDollars';
    IF line_status = 'reported' THEN
      IF jsonb_typeof(line_amount) <> 'number' OR (line_amount #>> '{}') !~ '^-?(0|[1-9][0-9]*)$'
         OR (line_amount #>> '{}')::numeric NOT BETWEEN -9007199254740991 AND 9007199254740991 THEN
        RAISE EXCEPTION 'Reported Schedule 1 Part II line % must be a safe whole-dollar integer.', line_key;
      END IF;
    ELSIF line_status IN ('blank','unresolved') THEN
      IF jsonb_typeof(line_amount) <> 'null' THEN
        RAISE EXCEPTION 'Blank or unresolved Schedule 1 Part II line % must not contain an amount.', line_key;
      END IF;
    ELSE
      RAISE EXCEPTION 'Schedule 1 Part II line % has an unsupported status.', line_key;
    END IF;
  END LOOP;

  FOREACH fact_field IN ARRAY ARRAY['line2bAgreementDate','line19cAgreementDate'] LOOP
    line_entry := NEW.reported_facts->fact_field;
    IF jsonb_typeof(line_entry) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line_entry)) <> 2
       OR NOT (line_entry ?& ARRAY['status','date']) THEN
      RAISE EXCEPTION 'Schedule 1 % must use the strict status and date shape.', fact_field;
    END IF;
    line_status := line_entry->>'status';
    IF line_status = 'reported' THEN
      agreement_date_value := line_entry->>'date';
      IF jsonb_typeof(line_entry->'date') <> 'string' OR agreement_date_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
        RAISE EXCEPTION 'A reported Schedule 1 % must use YYYY-MM-DD.', fact_field;
      END IF;
      BEGIN
        agreement_date := agreement_date_value::date;
      EXCEPTION WHEN others THEN
        RAISE EXCEPTION 'A reported Schedule 1 % must be a valid calendar date.', fact_field;
      END;
      IF to_char(agreement_date,'YYYY-MM-DD') <> agreement_date_value THEN
        RAISE EXCEPTION 'A reported Schedule 1 % must be a valid calendar date.', fact_field;
      END IF;
    ELSIF line_status IN ('blank','unresolved') THEN
      IF jsonb_typeof(line_entry->'date') <> 'null' THEN
        RAISE EXCEPTION 'Blank or unresolved Schedule 1 % must not contain a date.', fact_field;
      END IF;
    ELSE
      RAISE EXCEPTION 'Schedule 1 % has an unsupported status.', fact_field;
    END IF;
  END LOOP;

  line4_indicators := NEW.reported_facts->'line4FormIndicators';
  IF NEW.tax_year = 2024 THEN
    IF jsonb_typeof(line4_indicators) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line4_indicators)) <> 1
       OR line4_indicators->>'formLayout' IS DISTINCT FROM 'no_form_check_boxes_2024' THEN
      RAISE EXCEPTION 'The 2024 Schedule 1 line 4 form does not contain Form 4797 or Form 4684 check boxes.';
    END IF;
  ELSE
    IF jsonb_typeof(line4_indicators) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line4_indicators)) <> 3
       OR line4_indicators->>'formLayout' IS DISTINCT FROM 'form_check_boxes_2025_2026'
       OR NOT (line4_indicators ?& ARRAY['formLayout','form4797','form4684']) THEN
      RAISE EXCEPTION 'The 2025 and 2026 Schedule 1 line 4 indicators must identify both form check boxes.';
    END IF;
    FOREACH indicator_key IN ARRAY ARRAY['form4797','form4684'] LOOP
      indicator := line4_indicators->indicator_key;
      IF jsonb_typeof(indicator) <> 'object' THEN RAISE EXCEPTION 'Schedule 1 line 4 % indicator must be an object.', indicator_key; END IF;
      line_status := indicator->>'status';
      IF line_status = 'observed' THEN
        IF (SELECT count(*) FROM jsonb_object_keys(indicator)) <> 2 OR jsonb_typeof(indicator->'checked') <> 'boolean' THEN
          RAISE EXCEPTION 'Observed Schedule 1 line 4 % indicator must include its checked value.', indicator_key;
        END IF;
      ELSIF line_status = 'unresolved' THEN
        IF (SELECT count(*) FROM jsonb_object_keys(indicator)) <> 1 THEN RAISE EXCEPTION 'Unresolved Schedule 1 line 4 % indicator cannot include a value.', indicator_key; END IF;
      ELSE
        RAISE EXCEPTION 'Schedule 1 line 4 % indicator has an unsupported status.', indicator_key;
      END IF;
    END LOOP;
  END IF;

  line7_indicator := NEW.reported_facts->'line7UnemploymentRepaymentIndicator';
  IF NEW.tax_year = 2024 THEN
    IF jsonb_typeof(line7_indicator) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line7_indicator)) <> 1
       OR line7_indicator->>'formLayout' IS DISTINCT FROM 'no_repaid_overpayment_checkbox_2024' THEN
      RAISE EXCEPTION 'The 2024 Schedule 1 line 7 does not contain the unemployment overpayment-repaid checkbox.';
    END IF;
  ELSE
    indicator := line7_indicator->'repaidOverpayment';
    IF jsonb_typeof(line7_indicator) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line7_indicator)) <> 2
       OR NOT (line7_indicator ?& ARRAY['formLayout','repaidOverpayment'])
       OR line7_indicator->>'formLayout' IS DISTINCT FROM (CASE WHEN NEW.tax_year = 2025 THEN 'repaid_overpayment_checkbox_2025' ELSE 'repaid_overpayment_checkbox_2026_draft' END)
       OR jsonb_typeof(indicator) <> 'object' THEN
      RAISE EXCEPTION 'The retained Schedule 1 line 7 must use the exact annual unemployment overpayment-repaid checkbox layout.';
    END IF;
    line_status := indicator->>'status';
    IF line_status = 'observed' THEN
      IF (SELECT count(*) FROM jsonb_object_keys(indicator)) <> 2 OR jsonb_typeof(indicator->'checked') <> 'boolean' THEN
        RAISE EXCEPTION 'An observed Schedule 1 line 7 unemployment checkbox must include its checked value.';
      END IF;
      IF (indicator->>'checked')::boolean AND reported_lines->'7'->>'status' IS DISTINCT FROM 'reported' THEN
        RAISE EXCEPTION 'A checked Schedule 1 line 7 unemployment checkbox requires the related line 7 amount to be reported.';
      END IF;
    ELSIF line_status = 'unresolved' THEN
      IF (SELECT count(*) FROM jsonb_object_keys(indicator)) <> 1 THEN
        RAISE EXCEPTION 'An unresolved Schedule 1 line 7 unemployment checkbox cannot include a value.';
      END IF;
    ELSE
      RAISE EXCEPTION 'The Schedule 1 line 7 unemployment checkbox has an unsupported status.';
    END IF;
  END IF;

  line14_indicator := NEW.reported_facts->'line14MovingExpenseIndicator';
  IF NEW.tax_year = 2024 THEN
    IF jsonb_typeof(line14_indicator) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line14_indicator)) <> 1
       OR line14_indicator->>'formLayout' IS DISTINCT FROM 'no_storage_only_checkbox_2024' THEN
      RAISE EXCEPTION 'The 2024 Schedule 1 line 14 does not contain the storage-only checkbox.';
    END IF;
  ELSE
    indicator := line14_indicator->'storageOnly';
    IF jsonb_typeof(line14_indicator) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line14_indicator)) <> 2
       OR NOT (line14_indicator ?& ARRAY['formLayout','storageOnly'])
       OR line14_indicator->>'formLayout' IS DISTINCT FROM (CASE WHEN NEW.tax_year = 2025 THEN 'storage_only_checkbox_2025' ELSE 'storage_only_checkbox_2026_draft' END)
       OR jsonb_typeof(indicator) <> 'object' THEN
      RAISE EXCEPTION 'The retained Schedule 1 line 14 must use the exact annual storage-only checkbox layout.';
    END IF;
    line_status := indicator->>'status';
    IF line_status = 'observed' THEN
      IF (SELECT count(*) FROM jsonb_object_keys(indicator)) <> 2 OR jsonb_typeof(indicator->'checked') <> 'boolean' THEN
        RAISE EXCEPTION 'Observed Schedule 1 line 14 storage-only checkbox must include its checked value.';
      END IF;
    ELSIF line_status = 'unresolved' THEN
      IF (SELECT count(*) FROM jsonb_object_keys(indicator)) <> 1 THEN RAISE EXCEPTION 'Unresolved Schedule 1 line 14 checkbox cannot include a value.'; END IF;
    ELSE
      RAISE EXCEPTION 'Schedule 1 line 14 storage-only checkbox has an unsupported status.';
    END IF;
  END IF;

  line19b_status := NEW.reported_facts->'line19bRecipientSsnStatus';
  IF jsonb_typeof(line19b_status) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line19b_status)) <> 1
     OR NOT (line19b_status ? 'status') OR COALESCE(line19b_status->>'status','') NOT IN ('reported','blank','unresolved') THEN
    RAISE EXCEPTION 'Schedule 1 line 19b stores only the recipient SSN field status; SSN values are not retained.';
  END IF;

  line20_indicator := NEW.reported_facts->'line20MfsLivedApartIndicator';
  IF NEW.tax_year = 2024 THEN
    IF jsonb_typeof(line20_indicator) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line20_indicator)) <> 1
       OR line20_indicator->>'formLayout' IS DISTINCT FROM 'no_mfs_lived_apart_checkbox_2024' THEN
      RAISE EXCEPTION 'The 2024 Schedule 1 line 20 does not contain the MFS lived-apart checkbox.';
    END IF;
  ELSE
    indicator := line20_indicator->'livedApartAllYear';
    IF jsonb_typeof(line20_indicator) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line20_indicator)) <> 2
       OR line20_indicator->>'formLayout' IS DISTINCT FROM 'mfs_lived_apart_checkbox_2025_2026' OR jsonb_typeof(indicator) <> 'object' THEN
      RAISE EXCEPTION 'The 2025 and 2026 Schedule 1 line 20 must record its MFS lived-apart checkbox.';
    END IF;
    line_status := indicator->>'status';
    IF line_status = 'observed' THEN
      IF (SELECT count(*) FROM jsonb_object_keys(indicator)) <> 2 OR jsonb_typeof(indicator->'checked') <> 'boolean' THEN
        RAISE EXCEPTION 'Observed Schedule 1 line 20 checkbox must include its checked value.';
      END IF;
    ELSIF line_status = 'unresolved' THEN
      IF (SELECT count(*) FROM jsonb_object_keys(indicator)) <> 1 THEN RAISE EXCEPTION 'Unresolved Schedule 1 line 20 checkbox cannot include a value.'; END IF;
    ELSE
      RAISE EXCEPTION 'Schedule 1 line 20 MFS lived-apart checkbox has an unsupported status.';
    END IF;
  END IF;

  FOREACH details_field IN ARRAY ARRAY['line8zDescriptions','line24zDescriptions'] LOOP
    details := NEW.reported_facts->details_field;
    IF jsonb_typeof(details) <> 'object' OR NOT (details ?& ARRAY['status','entries']) THEN
      RAISE EXCEPTION 'Schedule 1 % must include status and entries.', details_field;
    END IF;
    line_status := details->>'status';
    IF line_status = 'reported' THEN
      IF (SELECT count(*) FROM jsonb_object_keys(details)) <> 2 OR jsonb_typeof(details->'entries') <> 'array'
         OR jsonb_array_length(details->'entries') NOT BETWEEN 1 AND 50 THEN
        RAISE EXCEPTION 'Reported Schedule 1 % must contain one to fifty detail entries.', details_field;
      END IF;
      details_total := 0;
      FOR detail IN SELECT value FROM jsonb_array_elements(details->'entries') LOOP
        IF jsonb_typeof(detail) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(detail)) <> 2
           OR NOT (detail ?& ARRAY['description','amountDollars'])
           OR jsonb_typeof(detail->'description') <> 'string' OR length(btrim(detail->>'description')) NOT BETWEEN 1 AND 240
           OR jsonb_typeof(detail->'amountDollars') <> 'number' OR (detail->>'amountDollars') !~ '^-?(0|[1-9][0-9]*)$'
           OR (detail->>'amountDollars')::numeric NOT BETWEEN -9007199254740991 AND 9007199254740991 THEN
          RAISE EXCEPTION 'Each Schedule 1 % entry requires bounded text and a safe whole-dollar amount.', details_field;
        END IF;
        details_total := details_total + (detail->>'amountDollars')::numeric;
      END LOOP;
    ELSIF line_status IN ('blank','unresolved') THEN
      IF (SELECT count(*) FROM jsonb_object_keys(details)) <> 2 OR jsonb_typeof(details->'entries') <> 'array'
         OR jsonb_array_length(details->'entries') <> 0 THEN
        RAISE EXCEPTION 'Blank or unresolved Schedule 1 % must have an empty entries array.', details_field;
      END IF;
    ELSE
      RAISE EXCEPTION 'Schedule 1 % has an unsupported status.', details_field;
    END IF;

    line_key := CASE details_field WHEN 'line8zDescriptions' THEN '8z' ELSE '24z' END;
    line_entry := CASE details_field WHEN 'line8zDescriptions' THEN reported_lines->line_key ELSE reported_adjustments->line_key END;
    IF line_status = 'blank' AND line_entry->>'status' = 'reported' AND (line_entry->>'amountDollars')::numeric <> 0 THEN
      RAISE EXCEPTION 'A reported nonzero Schedule 1 line % amount requires detail descriptions.', line_key;
    END IF;
    IF line_status = 'reported' AND line_entry->>'status' IS DISTINCT FROM 'reported' THEN
      RAISE EXCEPTION 'Schedule 1 line % descriptions require its amount to be reported.', line_key;
    END IF;
    IF line_status = 'reported' AND line_entry->>'status' = 'reported' AND details_total <> (line_entry->>'amountDollars')::numeric THEN
      RAISE EXCEPTION 'Schedule 1 line % descriptions must add to the reported amount.', line_key;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_schedule1_part_i_reported_facts() FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
