CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(56);

CREATE FUNCTION pg_temp.schedule_f_test_facts(target_year integer, target_activity_id uuid, activity_name text, activity_recipient text)
RETURNS jsonb
LANGUAGE sql
AS $$
  WITH expected_lines AS (
    SELECT unnest(CASE WHEN target_year = 2026 THEN ARRAY[
      '1a','1b','1c','2','3a','3b','4a','4b','5a','5b','5c','6a','6b','6d','7','8','9',
      '10','11','12','13','14','15','16','17','18','19','20','21a','21b','21c','22','23',
      '24a','24b','25','26','27','28','29','30','31','32a','32b','32c','32d','32e','32f','33','34',
      '37','38a','38b','39a','39b','40a','40b','40c','41','42','43','44','45','46','47','48','49','50'
    ]::text[] ELSE ARRAY[
      '1a','1b','1c','2','3a','3b','4a','4b','5a','5b','5c','6a','6b','6d','7','8','9',
      '10','11','12','13','14','15','16','17','18','19','20','21a','21b','22','23','24a','24b',
      '25','26','27','28','29','30','31','32a','32b','32c','32d','32e','32f','33','34',
      '37','38a','38b','39a','39b','40a','40b','40c','41','42','43','44','45','46','47','48','49','50'
    ]::text[] END) AS line
  ),
  amount_lines AS (
    SELECT jsonb_object_agg(line,
      CASE
        WHEN line = ANY(ARRAY['37','38a','38b','39a','39b','40a','40b','40c','41','42','43','44','45','46','47','48','49','50'])
          THEN jsonb_build_object('status','not_applicable','amountDollars',NULL)
        WHEN line = '9' THEN jsonb_build_object('status','reported','amountDollars',0)
        ELSE jsonb_build_object('status','blank','amountDollars',NULL)
      END
    ) AS value FROM expected_lines
  )
  SELECT jsonb_build_object(
    'schemaVersion','schedule-f-reported-facts-v2',
    'taxYear',target_year,
    'farmActivityId',target_activity_id,
    'farmActivityName',activity_name,
    'recipient',activity_recipient,
    'principalCropOrActivity',NULL,
    'principalActivityCode',NULL,
    'accountingMethod','cash',
    'inventoryValuationMethod','not_applicable',
    'materialParticipation','unresolved',
    'required1099Payments','unresolved',
    'required1099Filing','unresolved',
    'cropInsuranceDeferralElection','unresolved',
    'investmentAtRisk','unresolved',
    'reportedLineAmounts',amount_lines.value,
    'line32Descriptions',jsonb_build_object(
      '32a',jsonb_build_object('status','blank','description',NULL),
      '32b',jsonb_build_object('status','blank','description',NULL),
      '32c',jsonb_build_object('status','blank','description',NULL),
      '32d',jsonb_build_object('status','blank','description',NULL),
      '32e',jsonb_build_object('status','blank','description',NULL),
      '32f',jsonb_build_object('status','blank','description',NULL)
    )
  ) FROM amount_lines;
$$;

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('49000000-0000-4000-8000-000000000101', 'taos-schedulef-owner-2025@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('49000000-0000-4000-8000-000000000102', 'taos-schedulef-owner-2026@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('49000000-0000-4000-8000-000000000103', 'taos-schedulef-owner-2024@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('49000000-0000-4000-8000-000000000104', 'taos-schedulef-reviewer@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('49000000-0000-4000-8000-000000000105', 'taos-schedulef-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES
  ('49000000-0000-4000-8000-000000000201', '49000000-0000-4000-8000-000000000101', 2025, 'single', 'CA'),
  ('49000000-0000-4000-8000-000000000202', '49000000-0000-4000-8000-000000000102', 2026, 'single', 'CA'),
  ('49000000-0000-4000-8000-000000000203', '49000000-0000-4000-8000-000000000103', 2024, 'single', 'CA');

INSERT INTO public.business_profiles (id, tax_profile_id, business_name, business_activity, updated_at)
VALUES ('49000000-0000-4000-8000-000000000301', '49000000-0000-4000-8000-000000000201', 'Legacy Farm Profile', 'Agriculture', '2025-01-02 00:00:00+00');

INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES
  ('49000000-0000-4000-8000-000000000401', '49000000-0000-4000-8000-000000000101', 'schedule-f-2025.pdf', 'application/pdf', 100, 'taos-smoke/schedule-f-2025.pdf', repeat('a', 64)),
  ('49000000-0000-4000-8000-000000000402', '49000000-0000-4000-8000-000000000102', 'schedule-f-2026.pdf', 'application/pdf', 100, 'taos-smoke/schedule-f-2026.pdf', repeat('b', 64)),
  ('49000000-0000-4000-8000-000000000403', '49000000-0000-4000-8000-000000000103', 'schedule-f-2024.pdf', 'application/pdf', 100, 'taos-smoke/schedule-f-2024.pdf', repeat('c', 64)),
  ('49000000-0000-4000-8000-000000000404', '49000000-0000-4000-8000-000000000101', 'schedule-f-other.pdf', 'application/pdf', 100, 'taos-smoke/schedule-f-other.pdf', repeat('f', 64));

SELECT ok(to_regclass('public.tax_phase3_schedule_f_reported_facts') IS NOT NULL, 'Schedule F reported-facts table exists');
SELECT ok(to_regclass('public.tax_phase3_schedule_f_independent_reviews') IS NOT NULL, 'Schedule F independent-review table exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase3_schedule_f_reported_facts'::regclass), 'Schedule F reported facts have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase3_schedule_f_independent_reviews'::regclass), 'Schedule F reviews have RLS enabled');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.validate_tax_phase3_schedule_f_reported_facts()'::regprocedure), 'reported-facts validation is SECURITY INVOKER');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.validate_tax_phase3_schedule_f_independent_review()'::regprocedure), 'review validation is SECURITY INVOKER');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.phase3_schedule_f_inventory_sources_are_current(uuid,smallint,uuid,text)'::regprocedure), 'inventory source-currentness validation is SECURITY INVOKER');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase3_schedule_f_reported_facts', 'SELECT'), 'authenticated profile owners may read reported facts subject to RLS');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase3_schedule_f_reported_facts', 'INSERT'), 'owners cannot bypass the authenticated statement route');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase3_schedule_f_reported_facts', 'UPDATE'), 'owners cannot mutate prior statements');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase3_schedule_f_reported_facts', 'DELETE'), 'owners cannot delete prior statements');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase3_schedule_f_reported_facts', 'SELECT,INSERT'), 'server can read and append reported facts');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase3_schedule_f_reported_facts', 'UPDATE,DELETE'), 'server cannot mutate or delete reported facts');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase3_schedule_f_independent_reviews', 'SELECT,INSERT'), 'server can read and append independent reviews');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase3_schedule_f_independent_reviews', 'UPDATE,DELETE'), 'server cannot mutate or delete independent reviews');
SELECT ok(has_function_privilege('service_role', 'public.phase3_schedule_f_inventory_sources_are_current(uuid,smallint,uuid,text)', 'EXECUTE'), 'server can execute the fail-closed current-source validator');
SELECT is((SELECT count(*)::integer FROM pg_trigger WHERE tgrelid = 'public.tax_phase3_schedule_f_reported_facts'::regclass AND NOT tgisinternal), 2, 'reported-facts validation and append-only triggers are installed');
SELECT is((SELECT count(*)::integer FROM pg_trigger WHERE tgrelid = 'public.tax_phase3_schedule_f_independent_reviews'::regclass AND NOT tgisinternal), 2, 'review validation and append-only triggers are installed');

SET LOCAL ROLE service_role;
INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
  id, tax_profile_id, tax_year, activity_inventory, inventory_sha256,
  source_document_id, source_document_sha256, attests_complete_inventory, created_by
)
VALUES
  ('49000000-0000-4000-8000-000000000501', '49000000-0000-4000-8000-000000000201', 2025,
   '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"49000000-0000-4000-8000-000000000511","kind":"schedule_f","businessRecordId":null,"businessRecordUpdatedAt":null,"activityName":"North Farm","recipient":"primary","reportedTipIncomeCents":null}],"sourceRecordCrosswalk":[{"sourceTable":"business_profiles","sourceRecordId":"49000000-0000-4000-8000-000000000301","sourceUpdatedAt":"2025-01-02T00:00:00Z","disposition":"not_applicable","activityId":null,"reason":"The retained source does not describe current farm activity."}]}'::jsonb,
   repeat('d', 64), '49000000-0000-4000-8000-000000000401', repeat('a', 64), true, '49000000-0000-4000-8000-000000000101'),
  ('49000000-0000-4000-8000-000000000502', '49000000-0000-4000-8000-000000000202', 2026,
   '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"49000000-0000-4000-8000-000000000512","kind":"schedule_f","businessRecordId":null,"businessRecordUpdatedAt":null,"activityName":"Draft Farm","recipient":"spouse","reportedTipIncomeCents":null}],"sourceRecordCrosswalk":[]}'::jsonb,
   repeat('e', 64), '49000000-0000-4000-8000-000000000402', repeat('b', 64), true, '49000000-0000-4000-8000-000000000102'),
  ('49000000-0000-4000-8000-000000000503', '49000000-0000-4000-8000-000000000203', 2024,
   '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"49000000-0000-4000-8000-000000000521","kind":"schedule_f","businessRecordId":null,"businessRecordUpdatedAt":null,"activityName":"2024 Farm","recipient":"unresolved","reportedTipIncomeCents":null}],"sourceRecordCrosswalk":[]}'::jsonb,
   repeat('f', 64), '49000000-0000-4000-8000-000000000403', repeat('c', 64), true, '49000000-0000-4000-8000-000000000103');

INSERT INTO public.tax_phase3_schedule_f_reported_facts (
  id, tax_profile_id, tax_year, farm_activity_id, source_document_id, source_document_sha256,
  source_page_start, source_page_end, inventory_attestation_id, inventory_sha256,
  reported_facts, reported_facts_sha256, created_by
)
VALUES
  ('49000000-0000-4000-8000-000000000601', '49000000-0000-4000-8000-000000000203', 2024,
   '49000000-0000-4000-8000-000000000521', '49000000-0000-4000-8000-000000000403', repeat('c', 64), 1, 4,
   '49000000-0000-4000-8000-000000000503', repeat('f', 64),
   pg_temp.schedule_f_test_facts(2024, '49000000-0000-4000-8000-000000000521', '2024 Farm', 'unresolved'), repeat('1', 64), '49000000-0000-4000-8000-000000000103'),
  ('49000000-0000-4000-8000-000000000602', '49000000-0000-4000-8000-000000000201', 2025,
   '49000000-0000-4000-8000-000000000511', '49000000-0000-4000-8000-000000000401', repeat('a', 64), 2, 7,
   '49000000-0000-4000-8000-000000000501', repeat('d', 64),
   pg_temp.schedule_f_test_facts(2025, '49000000-0000-4000-8000-000000000511', 'North Farm', 'primary'), repeat('2', 64), '49000000-0000-4000-8000-000000000101'),
  ('49000000-0000-4000-8000-000000000603', '49000000-0000-4000-8000-000000000202', 2026,
   '49000000-0000-4000-8000-000000000512', '49000000-0000-4000-8000-000000000402', repeat('b', 64), 1, 5,
   '49000000-0000-4000-8000-000000000502', repeat('e', 64),
   pg_temp.schedule_f_test_facts(2026, '49000000-0000-4000-8000-000000000512', 'Draft Farm', 'spouse'), repeat('3', 64), '49000000-0000-4000-8000-000000000102');

INSERT INTO public.tax_phase3_schedule_f_independent_reviews (
  schedule_f_statement_id, tax_profile_id, tax_year, farm_activity_id,
  reported_facts_sha256, observed_facts_sha256, source_document_sha256,
  inventory_attestation_id, inventory_sha256, source_page_start, source_page_end,
  review_outcome, reviewer_role, reviewed_by
)
VALUES
  ('49000000-0000-4000-8000-000000000601', '49000000-0000-4000-8000-000000000203', 2024,
   '49000000-0000-4000-8000-000000000521', repeat('1', 64), repeat('1', 64), repeat('c', 64),
   '49000000-0000-4000-8000-000000000503', repeat('f', 64), 1, 4,
   'reviewer_matches_source', 'tax-reviewer', '49000000-0000-4000-8000-000000000104'),
  ('49000000-0000-4000-8000-000000000602', '49000000-0000-4000-8000-000000000201', 2025,
   '49000000-0000-4000-8000-000000000511', repeat('2', 64), repeat('2', 64), repeat('a', 64),
   '49000000-0000-4000-8000-000000000501', repeat('d', 64), 2, 7,
   'reviewer_matches_source', 'tax-reviewer', '49000000-0000-4000-8000-000000000104'),
  ('49000000-0000-4000-8000-000000000603', '49000000-0000-4000-8000-000000000202', 2026,
   '49000000-0000-4000-8000-000000000512', repeat('3', 64), repeat('3', 64), repeat('b', 64),
   '49000000-0000-4000-8000-000000000502', repeat('e', 64), 1, 5,
   'reviewer_matches_source', 'tax-reviewer', '49000000-0000-4000-8000-000000000104');
RESET ROLE;

SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_f_reported_facts), 3, 'reported-facts statements persist for 2024, 2025, and draft-only 2026');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_f_independent_reviews), 3, 'different reviewers can append source comparisons for all three tax years');
SELECT is((SELECT reported_facts->'reportedLineAmounts'->'9'->>'amountDollars' FROM public.tax_phase3_schedule_f_reported_facts WHERE id = '49000000-0000-4000-8000-000000000602'), '0', 'an explicit reported zero remains distinct from blank and unresolved');
SELECT ok((SELECT reported_facts->'reportedLineAmounts' ? '21c' FROM public.tax_phase3_schedule_f_reported_facts WHERE id = '49000000-0000-4000-8000-000000000603'), 'the 2026 draft retains its separate line 21c');
SELECT ok((SELECT inventory_attestation_id = '49000000-0000-4000-8000-000000000503' AND inventory_sha256 = repeat('f', 64) FROM public.tax_phase3_schedule_f_reported_facts WHERE id = '49000000-0000-4000-8000-000000000601'), '2024 Schedule F facts bind to the current activity inventory while recording no tip amounts');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tax_phase3_schedule_f_independent_reviews'
    AND column_name IN ('observed_facts', 'observed_facts_json', 'observed_amount_dollars')
), 'review history stores only observed digests and outcomes');
SELECT ok(public.phase3_schedule_f_inventory_sources_are_current('49000000-0000-4000-8000-000000000201', 2025::smallint, '49000000-0000-4000-8000-000000000501', repeat('d', 64)), 'current v3 activity, Schedule C, and profile crosswalk are valid');
SELECT ok(public.phase3_schedule_f_inventory_sources_are_current('49000000-0000-4000-8000-000000000203', 2024::smallint, '49000000-0000-4000-8000-000000000503', repeat('f', 64)), '2024 activity-only inventory is current for Schedule F source binding');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000203',2025,'49000000-0000-4000-8000-000000000522','49000000-0000-4000-8000-000000000403',repeat('c',64),1,2,pg_temp.schedule_f_test_facts(2025,'49000000-0000-4000-8000-000000000522','Farm','primary'),repeat('4',64),'49000000-0000-4000-8000-000000000103')$$,
  'P0001','Schedule F reported facts must belong to the exact owner and tax-year profile.','a 2024 profile cannot write 2025 Schedule F facts'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000203',2024,'49000000-0000-4000-8000-000000000522','49000000-0000-4000-8000-000000000403',repeat('c',64),1,2,pg_temp.schedule_f_test_facts(2024,'49000000-0000-4000-8000-000000000522','Unlisted Farm','primary'),repeat('4',64),'49000000-0000-4000-8000-000000000103')$$,
  'P0001','Schedule F facts must bind to the current v3 activity inventory.','the database rejects new 2024 Schedule F statements without a current inventory binding'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000203',2024,'49000000-0000-4000-8000-000000000523','49000000-0000-4000-8000-000000000403',repeat('c',64),1,2,pg_temp.schedule_f_test_facts(2024,'49000000-0000-4000-8000-000000000523','Farm','primary') - 'reportedLineAmounts',repeat('4',64),'49000000-0000-4000-8000-000000000103')$$,
  'P0001','Schedule F reported facts do not match the strict year-bound v2 contract.','the database rejects missing root fields'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000203',2024,'49000000-0000-4000-8000-000000000530','49000000-0000-4000-8000-000000000403',repeat('c',64),1,2,
      jsonb_set(pg_temp.schedule_f_test_facts(2024,'49000000-0000-4000-8000-000000000530','Legacy Farm','primary'),'{schemaVersion}','"schedule-f-reported-facts-v1"'::jsonb),repeat('4',64),'49000000-0000-4000-8000-000000000103')$$,
  'P0001','Schedule F reported facts do not match the strict year-bound v2 contract.','the database rejects new v1 statements while immutable v1 history remains readable'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000203',2024,'49000000-0000-4000-8000-000000000531','49000000-0000-4000-8000-000000000403',repeat('c',64),1,2,
      jsonb_set(pg_temp.schedule_f_test_facts(2024,'49000000-0000-4000-8000-000000000531','Cash Farm','primary'),'{inventoryValuationMethod}','"cost"'::jsonb),repeat('4',64),'49000000-0000-4000-8000-000000000103')$$,
  'P0001','Schedule F inventory valuation method must match the selected accounting method and v2 facts contract.','cash-method Schedule F cannot claim an accrual inventory valuation method'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000201',2025,'49000000-0000-4000-8000-000000000524','49000000-0000-4000-8000-000000000401',repeat('a',64),1,2,
      pg_temp.schedule_f_test_facts(2025,'49000000-0000-4000-8000-000000000524','North Farm','primary') || jsonb_build_object('reportedLineAmounts', pg_temp.schedule_f_test_facts(2025,'49000000-0000-4000-8000-000000000524','North Farm','primary')->'reportedLineAmounts' || jsonb_build_object('21c',jsonb_build_object('status','reported','amountDollars',0))),repeat('4',64),'49000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule F must explicitly preserve every amount line for this exact annual form.','2025 does not accept a draft-only line 21c'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000201',2025,'49000000-0000-4000-8000-000000000525','49000000-0000-4000-8000-000000000401',repeat('a',64),1,2,
      jsonb_set(pg_temp.schedule_f_test_facts(2025,'49000000-0000-4000-8000-000000000525','North Farm','primary'),'{reportedLineAmounts,9}',jsonb_build_object('status','not_applicable','amountDollars',NULL)),repeat('4',64),'49000000-0000-4000-8000-000000000101')$$,
  'P0001','A Schedule F line applicable to the selected method cannot be not applicable.','an applicable cash-method line cannot be marked not applicable'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000201',2025,'49000000-0000-4000-8000-000000000526','49000000-0000-4000-8000-000000000401',repeat('a',64),1,2,pg_temp.schedule_f_test_facts(2025,'49000000-0000-4000-8000-000000000526','North Farm','primary'),repeat('4',64),'49000000-0000-4000-8000-000000000102')$$,
  'P0001','Schedule F reported facts must belong to the exact owner and tax-year profile.','created_by must be the exact profile owner'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000201',2025,'49000000-0000-4000-8000-000000000527','49000000-0000-4000-8000-000000000402',repeat('b',64),1,2,pg_temp.schedule_f_test_facts(2025,'49000000-0000-4000-8000-000000000527','North Farm','primary'),repeat('4',64),'49000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule F source document must be owner-scoped and use its current immutable checksum.','a source owned by another taxpayer is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000201',2025,'49000000-0000-4000-8000-000000000528','49000000-0000-4000-8000-000000000401',repeat('f',64),1,2,pg_temp.schedule_f_test_facts(2025,'49000000-0000-4000-8000-000000000528','North Farm','primary'),repeat('4',64),'49000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule F source document must be owner-scoped and use its current immutable checksum.','the stored document checksum must match the current document record'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,inventory_attestation_id,inventory_sha256,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000201',2025,'49000000-0000-4000-8000-000000000529','49000000-0000-4000-8000-000000000401',repeat('a',64),1,2,'49000000-0000-4000-8000-000000000501',repeat('d',64),pg_temp.schedule_f_test_facts(2025,'49000000-0000-4000-8000-000000000529','Wrong Activity','primary'),repeat('4',64),'49000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule F facts must match a farm activity in the exact current inventory.','an activity absent from the owner inventory is rejected'
);

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_independent_reviews (schedule_f_statement_id,tax_profile_id,tax_year,farm_activity_id,reported_facts_sha256,observed_facts_sha256,source_document_sha256,inventory_attestation_id,inventory_sha256,source_page_start,source_page_end,review_outcome,reviewer_role,reviewed_by)
    VALUES ('49000000-0000-4000-8000-000000000601','49000000-0000-4000-8000-000000000203',2024,'49000000-0000-4000-8000-000000000521',repeat('1',64),repeat('1',64),repeat('c',64),'49000000-0000-4000-8000-000000000503',repeat('f',64),1,4,'reviewer_matches_source','tax-reviewer','49000000-0000-4000-8000-000000000103')$$,
  'P0001','Schedule F independent review must bind to the exact owner statement and a different reviewer.','a taxpayer cannot review their own Schedule F statement'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_independent_reviews (schedule_f_statement_id,tax_profile_id,tax_year,farm_activity_id,reported_facts_sha256,observed_facts_sha256,source_document_sha256,inventory_attestation_id,inventory_sha256,source_page_start,source_page_end,review_outcome,reviewer_role,reviewed_by)
    VALUES ('49000000-0000-4000-8000-000000000601','49000000-0000-4000-8000-000000000203',2024,'49000000-0000-4000-8000-000000000521',repeat('1',64),repeat('9',64),repeat('c',64),'49000000-0000-4000-8000-000000000503',repeat('f',64),1,4,'reviewer_matches_source','tax-reviewer','49000000-0000-4000-8000-000000000104')$$,
  '23514','new row for relation "tax_phase3_schedule_f_independent_reviews" violates check constraint "tax_phase3_schedule_f_review_observation_ck"','a reviewer match requires the exact owner-facts digest'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_independent_reviews (schedule_f_statement_id,tax_profile_id,tax_year,farm_activity_id,reported_facts_sha256,observed_facts_sha256,source_document_sha256,inventory_attestation_id,inventory_sha256,source_page_start,source_page_end,review_outcome,reviewer_role,reviewed_by)
    VALUES ('49000000-0000-4000-8000-000000000601','49000000-0000-4000-8000-000000000203',2024,'49000000-0000-4000-8000-000000000521',repeat('1',64),repeat('1',64),repeat('c',64),'49000000-0000-4000-8000-000000000503',repeat('f',64),1,4,'reviewer_conflicts_with_source','tax-reviewer','49000000-0000-4000-8000-000000000104')$$,
  '23514','new row for relation "tax_phase3_schedule_f_independent_reviews" violates check constraint "tax_phase3_schedule_f_review_observation_ck"','a reviewer conflict requires a distinct observed digest'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_independent_reviews (schedule_f_statement_id,tax_profile_id,tax_year,farm_activity_id,reported_facts_sha256,observed_facts_sha256,source_document_sha256,inventory_attestation_id,inventory_sha256,source_page_start,source_page_end,review_outcome,reviewer_role,reviewed_by)
    VALUES ('49000000-0000-4000-8000-000000000601','49000000-0000-4000-8000-000000000203',2024,'49000000-0000-4000-8000-000000000521',repeat('1',64),repeat('9',64),repeat('c',64),'49000000-0000-4000-8000-000000000503',repeat('f',64),1,4,'reviewer_unable_to_reconcile','tax-reviewer','49000000-0000-4000-8000-000000000104')$$,
  '23514','new row for relation "tax_phase3_schedule_f_independent_reviews" violates check constraint "tax_phase3_schedule_f_review_observation_ck"','unable-to-reconcile review cannot store an observation digest'
);

INSERT INTO public.tax_phase3_schedule_f_reported_facts (
  id,tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,
  inventory_attestation_id,inventory_sha256,reported_facts,reported_facts_sha256,created_by
)
VALUES ('49000000-0000-4000-8000-000000000604','49000000-0000-4000-8000-000000000201',2025,'49000000-0000-4000-8000-000000000511','49000000-0000-4000-8000-000000000401',repeat('a',64),2,7,
  '49000000-0000-4000-8000-000000000501',repeat('d',64),pg_temp.schedule_f_test_facts(2025,'49000000-0000-4000-8000-000000000511','North Farm','primary'),repeat('4',64),'49000000-0000-4000-8000-000000000101');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_independent_reviews (schedule_f_statement_id,tax_profile_id,tax_year,farm_activity_id,reported_facts_sha256,observed_facts_sha256,source_document_sha256,inventory_attestation_id,inventory_sha256,source_page_start,source_page_end,review_outcome,reviewer_role,reviewed_by)
    VALUES ('49000000-0000-4000-8000-000000000602','49000000-0000-4000-8000-000000000201',2025,'49000000-0000-4000-8000-000000000511',repeat('2',64),repeat('2',64),repeat('a',64),'49000000-0000-4000-8000-000000000501',repeat('d',64),2,7,'reviewer_matches_source','tax-reviewer','49000000-0000-4000-8000-000000000104')$$,
  'P0001','Schedule F review must reference the current statement revision.','a reviewer cannot approve an older Schedule F statement'
);

UPDATE public.business_profiles SET updated_at = '2025-02-02 00:00:00+00' WHERE id = '49000000-0000-4000-8000-000000000301';
SELECT ok(NOT public.phase3_schedule_f_inventory_sources_are_current('49000000-0000-4000-8000-000000000201', 2025::smallint, '49000000-0000-4000-8000-000000000501', repeat('d', 64)), 'a changed crosswalk source invalidates the previously current inventory');
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_reported_facts (tax_profile_id,tax_year,farm_activity_id,source_document_id,source_document_sha256,source_page_start,source_page_end,inventory_attestation_id,inventory_sha256,reported_facts,reported_facts_sha256,created_by)
    VALUES ('49000000-0000-4000-8000-000000000201',2025,'49000000-0000-4000-8000-000000000511','49000000-0000-4000-8000-000000000401',repeat('a',64),2,7,'49000000-0000-4000-8000-000000000501',repeat('d',64),pg_temp.schedule_f_test_facts(2025,'49000000-0000-4000-8000-000000000511','North Farm','primary'),repeat('5',64),'49000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule F facts require a current v3 inventory whose Schedule C, business-profile, rental, and Form 1099 rows still match their recorded revisions.','stale v3 source rows block new Schedule F facts'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_f_independent_reviews (schedule_f_statement_id,tax_profile_id,tax_year,farm_activity_id,reported_facts_sha256,observed_facts_sha256,source_document_sha256,inventory_attestation_id,inventory_sha256,source_page_start,source_page_end,review_outcome,reviewer_role,reviewed_by)
    VALUES ('49000000-0000-4000-8000-000000000604','49000000-0000-4000-8000-000000000201',2025,'49000000-0000-4000-8000-000000000511',repeat('4',64),repeat('4',64),repeat('a',64),'49000000-0000-4000-8000-000000000501',repeat('d',64),2,7,'reviewer_matches_source','tax-reviewer','49000000-0000-4000-8000-000000000104')$$,
  'P0001','Schedule F review requires a current v3 inventory whose source rows still match their recorded revisions.','stale v3 source rows block independent review'
);

SELECT throws_ok(
  $$UPDATE public.tax_phase3_schedule_f_reported_facts SET reported_facts_sha256 = repeat('f',64) WHERE id = '49000000-0000-4000-8000-000000000601'$$,
  'P0001','Schedule F reported-fact statements are append-only.','reported-facts rows cannot be updated'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase3_schedule_f_reported_facts WHERE id = '49000000-0000-4000-8000-000000000601'$$,
  'P0001','Schedule F reported-fact statements are append-only.','reported-facts rows cannot be deleted'
);
SELECT throws_ok(
  $$UPDATE public.tax_phase3_schedule_f_independent_reviews SET review_outcome = 'reviewer_unable_to_reconcile' WHERE schedule_f_statement_id = '49000000-0000-4000-8000-000000000601'$$,
  'P0001','Schedule F independent reviews are append-only.','independent reviews cannot be updated'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase3_schedule_f_independent_reviews WHERE schedule_f_statement_id = '49000000-0000-4000-8000-000000000601'$$,
  'P0001','Schedule F independent reviews are append-only.','independent reviews cannot be deleted'
);

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SET LOCAL ROLE service_role;
INSERT INTO public.tax_return_source_artifacts (
  tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
SELECT tax_profile_id, tax_year, source_document_id, 'tax_phase3_schedule_f_reported_facts', id,
  'schedule_f', source_document_sha256, created_by
FROM public.tax_phase3_schedule_f_reported_facts
WHERE id IN (
  '49000000-0000-4000-8000-000000000601',
  '49000000-0000-4000-8000-000000000602',
  '49000000-0000-4000-8000-000000000603'
);
SELECT is((SELECT count(*)::integer FROM public.tax_return_source_artifacts
  WHERE source_kind = 'schedule_f' AND evidence_status = 'uploaded_needs_review'), 3,
  'Schedule F source links accept exact 2024, 2025, and draft-only 2026 statements and remain unreviewed');
SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts (tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by)
    SELECT tax_profile_id,tax_year,source_document_id,'tax_phase3_schedule_f_reported_facts',id,'schedule_se',source_document_sha256,created_by
    FROM public.tax_phase3_schedule_f_reported_facts WHERE id='49000000-0000-4000-8000-000000000602'$$,
  'P0001','Phase 3 statement source category does not match its reported-statement table.','a Schedule F row cannot use another statement category'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts (tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by)
    SELECT r.tax_profile_id,r.tax_year,'49000000-0000-4000-8000-000000000404','tax_phase3_schedule_f_reported_facts',r.id,'schedule_f',repeat('f',64),r.created_by
    FROM public.tax_phase3_schedule_f_reported_facts r WHERE r.id='49000000-0000-4000-8000-000000000602'$$,
  'P0001','Phase 3 source artifact must bind to the exact owner-year statement and its recorded source document checksum.','a different owner document cannot be linked to a Schedule F statement'
);
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);

SELECT set_config('request.jwt.claims', '{"sub":"49000000-0000-4000-8000-000000000103","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_f_reported_facts WHERE id = '49000000-0000-4000-8000-000000000601'), 1, 'the 2024 profile owner can read their reported-facts row');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_f_independent_reviews WHERE schedule_f_statement_id = '49000000-0000-4000-8000-000000000601'), 1, 'the 2024 profile owner can read its independent review');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"sub":"49000000-0000-4000-8000-000000000105","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_f_reported_facts WHERE id = '49000000-0000-4000-8000-000000000601'), 0, 'another taxpayer cannot read the owner facts');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_f_independent_reviews WHERE schedule_f_statement_id = '49000000-0000-4000-8000-000000000601'), 0, 'another taxpayer cannot read the independent review');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
