-- V2 adds the accrual inventory valuation method used by the Schedule F line 49 branch.
-- Existing append-only v1 statements remain readable; new owner statements must use v2.
BEGIN;
CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule_f_reported_facts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year smallint;
  document_owner_id uuid;
  document_checksum text;
  current_inventory_id uuid;
  current_inventory_sha256 text;
  current_inventory jsonb;
  farm_activity_matches boolean := false;
  expected_lines text[];
  cash_method_only text[] := ARRAY['1a','1b','1c','2','3a','3b','4a','4b','5a','5b','5c','6a','6b','6d','7','8'];
  accrual_method_only text[] := ARRAY['37','38a','38b','39a','39b','40a','40b','40c','41','42','43','44','45','46','47','48','49','50'];
  line_key text;
  line_value jsonb;
  line_status text;
  line_amount jsonb;
  description_key text;
  description_value jsonb;
  description_status text;
  crop_activity_code jsonb;
  crop_activity_name jsonb;
  recipient text;
  accounting_method text;
  deferral_election text;
BEGIN
  -- Inventory writes take this same lock before their snapshot reads.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));

  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR profile_owner_id <> NEW.created_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Schedule F reported facts must belong to the exact owner and tax-year profile.';
  END IF;

  IF NEW.reported_facts->>'schemaVersion' <> 'schedule-f-reported-facts-v2'
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts)) <> 16
     OR NOT (NEW.reported_facts ?& ARRAY[
       'schemaVersion','taxYear','farmActivityId','farmActivityName','recipient',
       'principalCropOrActivity','principalActivityCode','accountingMethod','materialParticipation',
       'required1099Payments','required1099Filing','cropInsuranceDeferralElection','investmentAtRisk',
       'reportedLineAmounts','line32Descriptions','inventoryValuationMethod'
     ])
     OR NEW.reported_facts->>'taxYear' <> NEW.tax_year::text
     OR NEW.reported_facts->>'farmActivityId' <> NEW.farm_activity_id::text
     OR length(btrim(COALESCE(NEW.reported_facts->>'farmActivityName', ''))) NOT BETWEEN 1 AND 255
     OR COALESCE(NEW.reported_facts->>'recipient', '') NOT IN ('primary','spouse','unresolved')
     OR COALESCE(NEW.reported_facts->>'accountingMethod', '') NOT IN ('cash','accrual')
     OR COALESCE(NEW.reported_facts->>'materialParticipation', '') NOT IN ('yes','no','unresolved')
     OR COALESCE(NEW.reported_facts->>'required1099Payments', '') NOT IN ('yes','no','unresolved')
     OR COALESCE(NEW.reported_facts->>'required1099Filing', '') NOT IN ('yes','no','not_applicable','unresolved')
     OR COALESCE(NEW.reported_facts->>'investmentAtRisk', '') NOT IN ('all','some','blank','unresolved')
     OR jsonb_typeof(NEW.reported_facts->'reportedLineAmounts') <> 'object'
     OR jsonb_typeof(NEW.reported_facts->'line32Descriptions') <> 'object' THEN
    RAISE EXCEPTION 'Schedule F reported facts do not match the strict year-bound v2 contract.';
  END IF;

  crop_activity_name := NEW.reported_facts->'principalCropOrActivity';
  crop_activity_code := NEW.reported_facts->'principalActivityCode';
  IF (jsonb_typeof(crop_activity_name) NOT IN ('string','null'))
     OR (jsonb_typeof(crop_activity_name) = 'string' AND length(crop_activity_name #>> '{}') > 255)
     OR (jsonb_typeof(crop_activity_code) NOT IN ('string','null'))
     OR (jsonb_typeof(crop_activity_code) = 'string' AND (crop_activity_code #>> '{}') !~ '^\d{6}$') THEN
    RAISE EXCEPTION 'Schedule F principal activity fields have an invalid shape.';
  END IF;

  recipient := NEW.reported_facts->>'recipient';
  accounting_method := NEW.reported_facts->>'accountingMethod';
  deferral_election := NEW.reported_facts->>'cropInsuranceDeferralElection';
  IF (accounting_method = 'cash' AND deferral_election NOT IN ('checked','unchecked','unresolved'))
     OR (accounting_method = 'accrual' AND deferral_election <> 'not_applicable') THEN
    RAISE EXCEPTION 'Schedule F crop-insurance deferral status must match the selected accounting method.';
  END IF;

  IF (accounting_method = 'cash' AND COALESCE(NEW.reported_facts->>'inventoryValuationMethod', '') <> 'not_applicable')
     OR (accounting_method = 'accrual' AND COALESCE(NEW.reported_facts->>'inventoryValuationMethod', '') NOT IN (
       'cost','lower_of_cost_or_market','farm_price','unit_livestock_price','other','unresolved'
     )) THEN
    RAISE EXCEPTION 'Schedule F inventory valuation method must match the selected accounting method and v2 facts contract.';
  END IF;

  IF NEW.tax_year = 2026 THEN
    expected_lines := ARRAY[
      '1a','1b','1c','2','3a','3b','4a','4b','5a','5b','5c','6a','6b','6d','7','8','9',
      '10','11','12','13','14','15','16','17','18','19','20','21a','21b','21c','22','23',
      '24a','24b','25','26','27','28','29','30','31','32a','32b','32c','32d','32e','32f','33','34',
      '37','38a','38b','39a','39b','40a','40b','40c','41','42','43','44','45','46','47','48','49','50'
    ];
  ELSE
    expected_lines := ARRAY[
      '1a','1b','1c','2','3a','3b','4a','4b','5a','5b','5c','6a','6b','6d','7','8','9',
      '10','11','12','13','14','15','16','17','18','19','20','21a','21b','22','23','24a','24b',
      '25','26','27','28','29','30','31','32a','32b','32c','32d','32e','32f','33','34',
      '37','38a','38b','39a','39b','40a','40b','40c','41','42','43','44','45','46','47','48','49','50'
    ];
  END IF;

  IF (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts->'reportedLineAmounts')) <> cardinality(expected_lines)
     OR EXISTS (SELECT 1 FROM unnest(expected_lines) AS expected(line) WHERE NOT (NEW.reported_facts->'reportedLineAmounts' ? expected.line)) THEN
    RAISE EXCEPTION 'Schedule F must explicitly preserve every amount line for this exact annual form.';
  END IF;

  FOR line_key, line_value IN SELECT key, value FROM jsonb_each(NEW.reported_facts->'reportedLineAmounts') LOOP
    IF NOT (line_key = ANY(expected_lines)) OR jsonb_typeof(line_value) <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(line_value)) <> 2 OR NOT (line_value ?& ARRAY['status','amountDollars']) THEN
      RAISE EXCEPTION 'Schedule F amount line has an unknown key or invalid line-entry shape.';
    END IF;
    line_status := line_value->>'status';
    line_amount := line_value->'amountDollars';
    IF line_status = 'reported' THEN
      IF jsonb_typeof(line_amount) <> 'number'
         OR (line_amount #>> '{}') !~ '^-?(0|[1-9][0-9]*)$'
         OR (line_amount #>> '{}')::numeric NOT BETWEEN -9007199254740991 AND 9007199254740991 THEN
        RAISE EXCEPTION 'Schedule F reported amounts must be safe whole-dollar integers.';
      END IF;
    ELSIF line_status IN ('blank','not_applicable','unresolved') THEN
      IF jsonb_typeof(line_amount) <> 'null' THEN
        RAISE EXCEPTION 'Blank, not-applicable, and unresolved Schedule F lines must not contain an amount.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Schedule F line status is not supported.';
    END IF;

    IF accounting_method = 'cash' AND line_key = ANY(accrual_method_only) THEN
      IF line_status <> 'not_applicable' THEN RAISE EXCEPTION 'Accrual-only Schedule F lines must be not applicable for cash method.'; END IF;
    ELSIF accounting_method = 'accrual' AND line_key = ANY(cash_method_only) THEN
      IF line_status <> 'not_applicable' THEN RAISE EXCEPTION 'Cash-only Schedule F lines must be not applicable for accrual method.'; END IF;
    ELSIF line_status = 'not_applicable' THEN
      RAISE EXCEPTION 'A Schedule F line applicable to the selected method cannot be not applicable.';
    END IF;
  END LOOP;

  IF (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts->'line32Descriptions')) <> 6
     OR EXISTS (
       SELECT 1 FROM unnest(ARRAY['32a','32b','32c','32d','32e','32f']) AS expected(line)
       WHERE NOT (NEW.reported_facts->'line32Descriptions' ? expected.line)
     ) THEN
    RAISE EXCEPTION 'Schedule F requires explicit descriptions for each line 32a through 32f.';
  END IF;
  FOR description_key, description_value IN SELECT key, value FROM jsonb_each(NEW.reported_facts->'line32Descriptions') LOOP
    IF description_key NOT IN ('32a','32b','32c','32d','32e','32f')
       OR jsonb_typeof(description_value) <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(description_value)) <> 2
       OR NOT (description_value ?& ARRAY['status','description']) THEN
      RAISE EXCEPTION 'Schedule F other-expense description has an invalid shape.';
    END IF;
    description_status := description_value->>'status';
    IF description_status = 'reported' THEN
      IF jsonb_typeof(description_value->'description') <> 'string'
         OR length(btrim(description_value->>'description')) NOT BETWEEN 1 AND 255 THEN
        RAISE EXCEPTION 'Reported Schedule F other-expense descriptions must contain 1 to 255 characters.';
      END IF;
    ELSIF description_status IN ('blank','unresolved') THEN
      IF jsonb_typeof(description_value->'description') <> 'null' THEN
        RAISE EXCEPTION 'Blank or unresolved Schedule F descriptions must not contain text.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Schedule F other-expense description status is not supported.';
    END IF;
  END LOOP;

  SELECT user_id, checksum_sha256 INTO document_owner_id, document_checksum
  FROM public.documents WHERE id = NEW.source_document_id;
  IF document_owner_id IS DISTINCT FROM profile_owner_id
     OR document_checksum IS DISTINCT FROM NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Schedule F source document must be owner-scoped and use its current immutable checksum.';
  END IF;

  IF NEW.tax_year IN (2025, 2026) THEN
    SELECT id, inventory_sha256, activity_inventory
      INTO current_inventory_id, current_inventory_sha256, current_inventory
    FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations
    WHERE tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year
    ORDER BY inventory_sequence DESC LIMIT 1;
    IF current_inventory_id IS NULL
       OR current_inventory_id IS DISTINCT FROM NEW.inventory_attestation_id
       OR current_inventory_sha256 IS DISTINCT FROM NEW.inventory_sha256
       OR current_inventory->>'schemaVersion' <> 'business-tip-inventory-v3' THEN
      RAISE EXCEPTION 'Schedule F facts must bind to the current v3 activity inventory.';
    END IF;
    IF NOT public.phase3_schedule_f_inventory_sources_are_current(
      NEW.tax_profile_id, NEW.tax_year, NEW.inventory_attestation_id, NEW.inventory_sha256
    ) THEN
      RAISE EXCEPTION 'Schedule F facts require a current v3 inventory whose Schedule C, business-profile, rental, and Form 1099 rows still match their recorded revisions.';
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM jsonb_array_elements(current_inventory->'activities') activity
      WHERE activity->>'activityId' = NEW.farm_activity_id::text
        AND activity->>'kind' = 'schedule_f'
        AND activity->>'activityName' = NEW.reported_facts->>'farmActivityName'
        AND activity->>'recipient' = recipient
    ) INTO farm_activity_matches;
    IF NOT farm_activity_matches THEN
      RAISE EXCEPTION 'Schedule F facts must match a farm activity in the exact current inventory.';
    END IF;
  ELSIF NEW.inventory_attestation_id IS NOT NULL OR NEW.inventory_sha256 IS NOT NULL THEN
    RAISE EXCEPTION '2024 Schedule F facts must not bind to a Schedule 1-A activity inventory.';
  END IF;

  RETURN NEW;
END;
$$;
COMMIT;