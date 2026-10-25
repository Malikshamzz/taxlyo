CREATE OR REPLACE FUNCTION public.validate_tax_phase3_farm_k1_inventory_statement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  owner_id uuid;
  profile_year smallint;
  source_owner uuid;
  source_checksum text;
  entry jsonb;
  amount_entry jsonb;
  doc_id uuid;
  doc_checksum text;
  source_start integer;
  source_end integer;
  coverage_status text;
  entry_count integer;
  amount_key text;
  amount_status text;
  amount_value jsonb;
  schema_version text;
  expected_entry_keys text[];
  amount_keys text[];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO owner_id, profile_year
  FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF owner_id IS NULL OR owner_id <> NEW.created_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Farm Schedule K-1 inventory must belong to the exact owner and tax-year profile.';
  END IF;

  schema_version := NEW.inventory_facts->>'schemaVersion';
  IF jsonb_typeof(NEW.inventory_facts) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(NEW.inventory_facts)) <> 5
     OR NOT (NEW.inventory_facts ?& ARRAY['schemaVersion','taxYear','coverageStatus','coverageSource','entries'])
     OR schema_version IS NULL
     OR schema_version NOT IN ('phase3-farm-k1-inventory-v1','phase3-farm-k1-inventory-v2')
     OR NEW.inventory_facts->>'taxYear' IS DISTINCT FROM NEW.tax_year::text
     OR COALESCE(NEW.inventory_facts->>'coverageStatus','') NOT IN ('complete_with_k1s','complete_no_k1s','unresolved')
     OR jsonb_typeof(NEW.inventory_facts->'coverageSource') <> 'object'
     OR jsonb_typeof(NEW.inventory_facts->'entries') <> 'array' THEN
    RAISE EXCEPTION 'Farm Schedule K-1 inventory does not match a strict year-bound v1 or v2 contract.';
  END IF;

  IF schema_version = 'phase3-farm-k1-inventory-v1' THEN
    expected_entry_keys := ARRAY[
      'entryId','partnershipName','partnershipEIN','partnershipTaxPeriodStart','partnershipTaxPeriodEnd',
      'recipient','farmTradeStatus','partnerStatus','finalK1','amendedK1','box14CodeA','box14CodeB','box14CodeC','source'
    ];
    amount_keys := ARRAY['box14CodeA','box14CodeB','box14CodeC'];
  ELSE
    expected_entry_keys := ARRAY[
      'entryId','partnershipName','partnershipEIN','partnershipTaxPeriodStart','partnershipTaxPeriodEnd',
      'recipient','farmTradeStatus','partnerStatus','finalK1','amendedK1','box14CodeA','box14CodeB','box14CodeC','box20CodeAQ','source'
    ];
    amount_keys := ARRAY['box14CodeA','box14CodeB','box14CodeC','box20CodeAQ'];
  END IF;

  coverage_status := NEW.inventory_facts->>'coverageStatus';
  entry_count := jsonb_array_length(NEW.inventory_facts->'entries');
  IF entry_count > 250
     OR (coverage_status = 'complete_no_k1s' AND entry_count <> 0)
     OR (coverage_status = 'complete_with_k1s' AND entry_count = 0) THEN
    RAISE EXCEPTION 'A complete farm Schedule K-1 inventory must explicitly contain one or more K-1s, or explicitly contain none.';
  END IF;

  IF (SELECT count(*) FROM jsonb_object_keys(NEW.inventory_facts->'coverageSource')) <> 4
     OR NOT (NEW.inventory_facts->'coverageSource' ?& ARRAY['documentId','documentSha256','pageStart','pageEnd'])
     OR (NEW.inventory_facts->'coverageSource'->>'documentId') !~* '^[0-9a-f-]{36}$'
     OR (NEW.inventory_facts->'coverageSource'->>'documentSha256') !~ '^[0-9a-f]{64}$'
     OR (NEW.inventory_facts->'coverageSource'->>'pageStart') !~ '^[1-9][0-9]*$'
     OR (NEW.inventory_facts->'coverageSource'->>'pageEnd') !~ '^[1-9][0-9]*$' THEN
    RAISE EXCEPTION 'Farm Schedule K-1 inventory coverage source is malformed.';
  END IF;
  doc_id := (NEW.inventory_facts->'coverageSource'->>'documentId')::uuid;
  doc_checksum := NEW.inventory_facts->'coverageSource'->>'documentSha256';
  source_start := (NEW.inventory_facts->'coverageSource'->>'pageStart')::integer;
  source_end := (NEW.inventory_facts->'coverageSource'->>'pageEnd')::integer;
  IF source_start NOT BETWEEN 1 AND 300 OR source_end NOT BETWEEN source_start AND 300 THEN
    RAISE EXCEPTION 'Farm Schedule K-1 coverage source page range is invalid.';
  END IF;
  SELECT user_id, checksum_sha256 INTO source_owner, source_checksum
  FROM public.documents WHERE id = doc_id;
  IF source_owner IS DISTINCT FROM owner_id OR source_checksum IS DISTINCT FROM doc_checksum
     OR doc_checksum IS DISTINCT FROM NEW.coverage_document_sha256 THEN
    RAISE EXCEPTION 'Farm Schedule K-1 coverage source must be the exact owner document and checksum.';
  END IF;

  FOR entry IN SELECT value FROM jsonb_array_elements(NEW.inventory_facts->'entries') LOOP
    IF jsonb_typeof(entry) <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(entry)) <> cardinality(expected_entry_keys)
       OR NOT (entry ?& expected_entry_keys)
       OR (entry->>'entryId') !~* '^[0-9a-f-]{36}$'
       OR COALESCE(length(btrim(entry->>'partnershipName')),0) NOT BETWEEN 1 AND 255
       OR (entry->>'partnershipEIN') !~ '^\d{9}$'
       OR (entry->>'partnershipTaxPeriodStart') !~ '^\d{4}-\d{2}-\d{2}$'
       OR (entry->>'partnershipTaxPeriodEnd') !~ '^\d{4}-\d{2}-\d{2}$'
       OR (entry->>'partnershipTaxPeriodEnd')::date < (entry->>'partnershipTaxPeriodStart')::date
       OR COALESCE(entry->>'recipient','') NOT IN ('primary','spouse','unresolved')
       OR COALESCE(entry->>'farmTradeStatus','') NOT IN ('farm','nonfarm','unresolved')
       OR COALESCE(entry->>'partnerStatus','') NOT IN ('general_partner','limited_partner','other','unresolved')
       OR jsonb_typeof(entry->'finalK1') <> 'boolean'
       OR jsonb_typeof(entry->'amendedK1') <> 'boolean'
       OR jsonb_typeof(entry->'source') <> 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(entry->'source')) <> 4
       OR NOT (entry->'source' ?& ARRAY['documentId','documentSha256','pageStart','pageEnd'])
       OR (entry->'source'->>'documentId') !~* '^[0-9a-f-]{36}$'
       OR (entry->'source'->>'documentSha256') !~ '^[0-9a-f]{64}$'
       OR (entry->'source'->>'pageStart') !~ '^[1-9][0-9]*$'
       OR (entry->'source'->>'pageEnd') !~ '^[1-9][0-9]*$' THEN
      RAISE EXCEPTION 'Farm Schedule K-1 entry has an invalid source, identity, or tax-period shape.';
    END IF;
    IF (SELECT count(*) FROM jsonb_array_elements(NEW.inventory_facts->'entries') prior
        WHERE prior->>'entryId' = entry->>'entryId') <> 1 THEN
      RAISE EXCEPTION 'Farm Schedule K-1 inventory contains duplicate entry identifiers.';
    END IF;

    source_start := (entry->'source'->>'pageStart')::integer;
    source_end := (entry->'source'->>'pageEnd')::integer;
    IF source_start NOT BETWEEN 1 AND 300 OR source_end NOT BETWEEN source_start AND 300 THEN
      RAISE EXCEPTION 'Farm Schedule K-1 source page range is invalid.';
    END IF;
    doc_id := (entry->'source'->>'documentId')::uuid;
    doc_checksum := entry->'source'->>'documentSha256';
    SELECT user_id, checksum_sha256 INTO source_owner, source_checksum
    FROM public.documents WHERE id = doc_id;
    IF source_owner IS DISTINCT FROM owner_id OR source_checksum IS DISTINCT FROM doc_checksum THEN
      RAISE EXCEPTION 'Every listed Schedule K-1 must bind to an exact owner document checksum.';
    END IF;

    FOREACH amount_key IN ARRAY amount_keys LOOP
      amount_entry := entry->amount_key;
      IF jsonb_typeof(amount_entry) <> 'object'
         OR (SELECT count(*) FROM jsonb_object_keys(amount_entry)) <> 2
         OR NOT (amount_entry ?& ARRAY['status','amountDollars']) THEN
        RAISE EXCEPTION 'Schedule K-1 reported amount codes must be explicitly reported, blank, or unresolved.';
      END IF;
      amount_status := amount_entry->>'status';
      amount_value := amount_entry->'amountDollars';
      IF amount_status = 'reported' THEN
        IF jsonb_typeof(amount_value) <> 'number'
           OR (amount_value #>> '{}') !~ '^-?(0|[1-9][0-9]*)$'
           OR (amount_value #>> '{}')::numeric NOT BETWEEN -9007199254740991 AND 9007199254740991
           OR (amount_key = 'box20CodeAQ' AND (amount_value #>> '{}')::numeric < 0) THEN
          RAISE EXCEPTION 'Reported Schedule K-1 amounts must be safe whole-dollar integers; box 20 code AQ must not be negative.';
        END IF;
      ELSIF amount_status IN ('blank','unresolved') THEN
        IF jsonb_typeof(amount_value) <> 'null' THEN
          RAISE EXCEPTION 'Blank or unresolved Schedule K-1 amounts must not contain an amount.';
        END IF;
      ELSE
        RAISE EXCEPTION 'Schedule K-1 amount status is unsupported.';
      END IF;
    END LOOP;
  END LOOP;
  RETURN NEW;
END;
$$;
