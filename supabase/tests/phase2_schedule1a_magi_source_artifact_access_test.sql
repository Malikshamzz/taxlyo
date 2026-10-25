CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(15);

-- These synthetic rows are rolled back with this test file.
INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('30000000-0000-4000-8000-000000000101', 'taos-magi-owner@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('30000000-0000-4000-8000-000000000102', 'taos-magi-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES
  ('30000000-0000-4000-8000-000000000201', '30000000-0000-4000-8000-000000000101', 2025, 'single', 'CA'),
  ('30000000-0000-4000-8000-000000000202', '30000000-0000-4000-8000-000000000102', 2025, 'single', 'CA');

INSERT INTO public.tax_phase2_schedule1a_magi_facts (
  id, tax_profile_id, tax_year, puerto_rico_excluded_income_cents,
  form2555_line45_cents, form2555_line50_cents, form4563_line15_cents
)
VALUES ('30000000-0000-4000-8000-000000000301', '30000000-0000-4000-8000-000000000201', 2025, 0, 0, 0, 0);

INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES (
  '30000000-0000-4000-8000-000000000401',
  '30000000-0000-4000-8000-000000000101',
  'schedule1a-magi-evidence.pdf',
  'application/pdf',
  1,
  'taos-smoke/schedule1a-magi-evidence.pdf',
  repeat('a', 64)
);

SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_magi_facts', 'SELECT'), 'authenticated owners can read MAGI facts');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_magi_facts', 'INSERT'), 'authenticated owners can insert MAGI facts');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_magi_facts', 'UPDATE'), 'authenticated owners can update MAGI facts');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_magi_facts', 'DELETE'), 'authenticated users cannot delete MAGI facts');
SELECT ok(NOT has_table_privilege('anon', 'public.tax_phase2_schedule1a_magi_facts', 'SELECT'), 'anonymous users cannot read MAGI facts');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_magi_facts', 'SELECT'), 'the server role can read a fact to validate its private evidence link');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_magi_facts', 'INSERT'), 'the server role cannot insert MAGI facts');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_magi_facts', 'UPDATE'), 'the server role cannot update MAGI facts');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_magi_facts', 'DELETE'), 'the server role cannot delete MAGI facts');

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-000000000101","role":"service_role"}', true);
INSERT INTO public.tax_return_source_artifacts (
  tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
VALUES (
  '30000000-0000-4000-8000-000000000201',
  2025,
  '30000000-0000-4000-8000-000000000401',
  'tax_phase2_schedule1a_magi_facts',
  '30000000-0000-4000-8000-000000000301',
  'schedule1a_magi',
  repeat('a', 64),
  '30000000-0000-4000-8000-000000000101'
);
RESET ROLE;

SELECT is(
  (SELECT evidence_status FROM public.tax_return_source_artifacts WHERE source_record_id = '30000000-0000-4000-8000-000000000301'),
  'uploaded_needs_review'::text,
  'a valid MAGI source link remains unreviewed'
);

SELECT set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.owner_magi_rows', (SELECT count(*)::text FROM public.tax_phase2_schedule1a_magi_facts WHERE tax_profile_id = '30000000-0000-4000-8000-000000000201'), true);
SELECT set_config('taos.owner_artifact_rows', (SELECT count(*)::text FROM public.tax_return_source_artifacts WHERE source_record_id = '30000000-0000-4000-8000-000000000301'), true);
WITH updated AS (
  UPDATE public.tax_phase2_schedule1a_magi_facts
  SET form4563_line15_cents = 100
  WHERE tax_profile_id = '30000000-0000-4000-8000-000000000201'
  RETURNING 1
)
SELECT set_config('taos.owner_update_rows', (SELECT count(*)::text FROM updated), true);
RESET ROLE;
SELECT is(current_setting('taos.owner_magi_rows'), '1', 'the profile owner can read the MAGI row');
SELECT is(current_setting('taos.owner_artifact_rows'), '1', 'the profile owner can read the linked evidence');
SELECT is(current_setting('taos.owner_update_rows'), '1', 'the profile owner can update the MAGI row');

SELECT set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-000000000102","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.outsider_magi_rows', (SELECT count(*)::text FROM public.tax_phase2_schedule1a_magi_facts WHERE tax_profile_id = '30000000-0000-4000-8000-000000000201'), true);
WITH updated AS (
  UPDATE public.tax_phase2_schedule1a_magi_facts
  SET form4563_line15_cents = 200
  WHERE tax_profile_id = '30000000-0000-4000-8000-000000000201'
  RETURNING 1
)
SELECT set_config('taos.outsider_update_rows', (SELECT count(*)::text FROM updated), true);
RESET ROLE;
SELECT is(current_setting('taos.outsider_magi_rows'), '0', 'another authenticated user cannot read the MAGI row');
SELECT is(current_setting('taos.outsider_update_rows'), '0', 'another authenticated user cannot update the MAGI row');

SELECT * FROM finish();
ROLLBACK;
