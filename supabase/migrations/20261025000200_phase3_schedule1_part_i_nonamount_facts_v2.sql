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
  line8z_amount jsonb;
  agreement_date_value text;
  agreement_date date;
  indicator_key text;
  indicator jsonb;
  detail jsonb;
  expected_lines text[] := ARRAY[
    '1','2a','3','4','5','6','7',
    '8a','8b','8c','8d','8e','8f','8g','8h','8i','8j','8k','8l','8m','8n','8o','8p','8q','8r','8s','8t','8u','8v','8z',
    '9','10'
  ];
  reported_lines jsonb;
  line4_indicators jsonb;
  line8z_descriptions jsonb;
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
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts)) <> 7
     OR NOT (NEW.reported_facts ?& ARRAY['schemaVersion','taxYear','recipient','reportedLineAmounts','line2bAgreementDate','line4FormIndicators','line8zDescriptions'])
     OR NEW.reported_facts->>'schemaVersion' <> 'schedule1-part-i-reported-facts-v2'
     OR NEW.reported_facts->>'taxYear' <> NEW.tax_year::text
     OR NEW.reported_facts->>'recipient' <> NEW.recipient
     OR COALESCE(NEW.reported_facts->>'recipient','') NOT IN ('primary','spouse','unresolved')
     OR jsonb_typeof(NEW.reported_facts->'reportedLineAmounts') <> 'object' THEN
    RAISE EXCEPTION 'Schedule 1 Part I reported facts do not match the strict year-bound v2 contract.';
  END IF;

  reported_lines := NEW.reported_facts->'reportedLineAmounts';
  IF (SELECT count(*) FROM jsonb_object_keys(reported_lines)) <> cardinality(expected_lines)
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(reported_lines) k WHERE k <> ALL(expected_lines)) THEN
    RAISE EXCEPTION 'Schedule 1 Part I must record exactly the supported taxpayer-entered amount lines.';
  END IF;
  FOREACH line_key IN ARRAY expected_lines LOOP
    line_entry := reported_lines->line_key;
    IF jsonb_typeof(line_entry) <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(line_entry)) <> 2
       OR NOT (line_entry ?& ARRAY['status','amountDollars']) THEN
      RAISE EXCEPTION 'Schedule 1 Part I line % must use the strict status and amount shape.', line_key;
    END IF;
    line_status := line_entry->>'status';
    line_amount := line_entry->'amountDollars';
    IF line_status = 'reported' THEN
      IF jsonb_typeof(line_amount) <> 'number'
         OR (line_amount #>> '{}') !~ '^-?(0|[1-9][0-9]*)$'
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

  line_entry := NEW.reported_facts->'line2bAgreementDate';
  IF jsonb_typeof(line_entry) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(line_entry)) <> 2
     OR NOT (line_entry ?& ARRAY['status','date']) THEN
    RAISE EXCEPTION 'Schedule 1 Part I line 2b must use the strict status and date shape.';
  END IF;
  line_status := line_entry->>'status';
  IF line_status = 'reported' THEN
    agreement_date_value := line_entry->>'date';
    IF jsonb_typeof(line_entry->'date') <> 'string' OR agreement_date_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
      RAISE EXCEPTION 'A reported Schedule 1 line 2b agreement date must use YYYY-MM-DD.';
    END IF;
    BEGIN
      agreement_date := agreement_date_value::date;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'A reported Schedule 1 line 2b agreement date must be a valid calendar date.';
    END;
    IF to_char(agreement_date,'YYYY-MM-DD') <> agreement_date_value THEN
      RAISE EXCEPTION 'A reported Schedule 1 line 2b agreement date must be a valid calendar date.';
    END IF;
  ELSIF line_status IN ('blank','unresolved') THEN
    IF jsonb_typeof(line_entry->'date') <> 'null' THEN
      RAISE EXCEPTION 'Blank or unresolved Schedule 1 line 2b must not contain a date.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Schedule 1 line 2b has an unsupported status.';
  END IF;

  line4_indicators := NEW.reported_facts->'line4FormIndicators';
  IF jsonb_typeof(line4_indicators) <> 'object' THEN
    RAISE EXCEPTION 'Schedule 1 line 4 form indicators must be an object.';
  END IF;
  IF NEW.tax_year = 2024 THEN
    IF (SELECT count(*) FROM jsonb_object_keys(line4_indicators)) <> 1
       OR line4_indicators->>'formLayout' <> 'no_form_check_boxes_2024' THEN
      RAISE EXCEPTION 'The 2024 Schedule 1 line 4 form does not contain Form 4797 or Form 4684 check boxes.';
    END IF;
  ELSE
    IF (SELECT count(*) FROM jsonb_object_keys(line4_indicators)) <> 3
       OR line4_indicators->>'formLayout' <> 'form_check_boxes_2025_2026'
       OR NOT (line4_indicators ?& ARRAY['formLayout','form4797','form4684']) THEN
      RAISE EXCEPTION 'The 2025 and 2026 Schedule 1 line 4 form indicators must identify both form check boxes.';
    END IF;
    FOREACH indicator_key IN ARRAY ARRAY['form4797','form4684'] LOOP
      indicator := line4_indicators->indicator_key;
      IF jsonb_typeof(indicator) <> 'object' THEN
        RAISE EXCEPTION 'Schedule 1 line 4 % indicator must use a strict status shape.', indicator_key;
      END IF;
      line_status := indicator->>'status';
      IF line_status = 'observed' THEN
        IF (SELECT count(*) FROM jsonb_object_keys(indicator)) <> 2
           OR jsonb_typeof(indicator->'checked') <> 'boolean' THEN
          RAISE EXCEPTION 'Observed Schedule 1 line 4 % indicator must include its checked value.', indicator_key;
        END IF;
      ELSIF line_status = 'unresolved' THEN
        IF (SELECT count(*) FROM jsonb_object_keys(indicator)) <> 1 THEN
          RAISE EXCEPTION 'Unresolved Schedule 1 line 4 % indicator cannot include a checkbox value.', indicator_key;
        END IF;
      ELSE
        RAISE EXCEPTION 'Schedule 1 line 4 % indicator has an unsupported status.', indicator_key;
      END IF;
    END LOOP;
  END IF;

  line8z_descriptions := NEW.reported_facts->'line8zDescriptions';
  IF jsonb_typeof(line8z_descriptions) <> 'object'
     OR NOT (line8z_descriptions ?& ARRAY['status','entries']) THEN
    RAISE EXCEPTION 'Schedule 1 line 8z descriptions must include status and entries.';
  END IF;
  line_status := line8z_descriptions->>'status';
  IF line_status = 'reported' THEN
    IF (SELECT count(*) FROM jsonb_object_keys(line8z_descriptions)) <> 2
       OR jsonb_typeof(line8z_descriptions->'entries') <> 'array'
       OR jsonb_array_length(line8z_descriptions->'entries') NOT BETWEEN 1 AND 50 THEN
      RAISE EXCEPTION 'Reported Schedule 1 line 8z descriptions require one to fifty entries.';
    END IF;
    FOR detail IN SELECT value FROM jsonb_array_elements(line8z_descriptions->'entries') LOOP
      IF jsonb_typeof(detail) <> 'object'
         OR (SELECT count(*) FROM jsonb_object_keys(detail)) <> 2
         OR NOT (detail ?& ARRAY['description','amountDollars'])
         OR jsonb_typeof(detail->'description') <> 'string'
         OR length(btrim(detail->>'description')) NOT BETWEEN 1 AND 240
         OR jsonb_typeof(detail->'amountDollars') <> 'number'
         OR (detail->>'amountDollars') !~ '^-?(0|[1-9][0-9]*)$'
         OR (detail->>'amountDollars')::numeric NOT BETWEEN -9007199254740991 AND 9007199254740991 THEN
        RAISE EXCEPTION 'Each Schedule 1 line 8z description must have bounded text and a safe whole-dollar amount.';
      END IF;
    END LOOP;
  ELSIF line_status IN ('blank','unresolved') THEN
    IF (SELECT count(*) FROM jsonb_object_keys(line8z_descriptions)) <> 2
       OR jsonb_typeof(line8z_descriptions->'entries') <> 'array'
       OR jsonb_array_length(line8z_descriptions->'entries') <> 0 THEN
      RAISE EXCEPTION 'Blank or unresolved Schedule 1 line 8z descriptions must have an empty entries list.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Schedule 1 line 8z descriptions have an unsupported status.';
  END IF;

  line8z_amount := reported_lines->'8z';
  IF line_status = 'blank' AND line8z_amount->>'status' = 'reported' AND (line8z_amount->>'amountDollars')::numeric <> 0 THEN
    RAISE EXCEPTION 'A reported nonzero Schedule 1 line 8z amount requires type-and-amount descriptions.';
  END IF;
  IF line_status = 'reported' AND line8z_amount->>'status' = 'blank' THEN
    RAISE EXCEPTION 'Schedule 1 line 8z descriptions cannot be reported when the amount line is blank.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_schedule1_part_i_reported_facts() FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
