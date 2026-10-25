CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(17);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('31000000-0000-4000-8000-000000000101', 'taos-magi-2026-owner@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('31000000-0000-4000-8000-000000000102', 'taos-magi-2026-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES
  ('31000000-0000-4000-8000-000000000201', '31000000-0000-4000-8000-000000000101', 2026, 'single', 'CA'),
  ('31000000-0000-4000-8000-000000000202', '31000000-0000-4000-8000-000000000102', 2026, 'single', 'CA'),
  ('31000000-0000-4000-8000-000000000203', '31000000-0000-4000-8000-000000000101', 2025, 'single', 'CA');

INSERT INTO public.tax_phase2_schedule1a_2026_magi_facts (
  id, tax_profile_id, tax_year, puerto_rico_excluded_income_cents,
  form2555_line45_cents, form2555_line50_cents, form4563_line15_cents
)
VALUES ('31000000-0000-4000-8000-000000000301', '31000000-0000-4000-8000-000000000201', 2026, 0, 0, 0, 0);

SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_2026_magi_facts', 'SELECT'), 'authenticated owners can read draft-year MAGI facts');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_2026_magi_facts', 'INSERT'), 'authenticated owners can insert draft-year MAGI facts');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_2026_magi_facts', 'UPDATE'), 'authenticated owners can update draft-year MAGI facts');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_2026_magi_facts', 'DELETE'), 'authenticated users cannot delete draft-year MAGI facts');
SELECT ok(NOT has_table_privilege('anon', 'public.tax_phase2_schedule1a_2026_magi_facts', 'SELECT'), 'anonymous users cannot read draft-year MAGI facts');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_2026_magi_facts', 'SELECT'), 'the server role can read a fact to validate private evidence');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_2026_magi_facts', 'INSERT'), 'the server role cannot insert draft-year facts');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_2026_magi_facts', 'UPDATE'), 'the server role cannot update draft-year facts');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_2026_magi_facts', 'DELETE'), 'the server role cannot delete draft-year facts');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_2026_magi_facts (tax_profile_id, tax_year, form2555_line45_cents)
    VALUES ('31000000-0000-4000-8000-000000000201', 2026, 101)$$,
  '23514', NULL, 'fractional-dollar cents are rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_2026_magi_facts (tax_profile_id, tax_year)
    VALUES ('31000000-0000-4000-8000-000000000203', 2026)$$,
  'P0001', 'Draft Schedule 1-A MAGI facts must belong to a 2026 tax profile.', 'a 2025 profile cannot own 2026 MAGI facts'
);

INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES (
  '31000000-0000-4000-8000-000000000401',
  '31000000-0000-4000-8000-000000000101',
  'schedule1a-2026-magi-evidence.pdf',
  'application/pdf', 1, 'taos-smoke/schedule1a-2026-magi-evidence.pdf', repeat('b', 64)
);

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"sub":"31000000-0000-4000-8000-000000000101","role":"service_role"}', true);
INSERT INTO public.tax_return_source_artifacts (
  tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
VALUES (
  '31000000-0000-4000-8000-000000000201', 2026,
  '31000000-0000-4000-8000-000000000401',
  'tax_phase2_schedule1a_2026_magi_facts', '31000000-0000-4000-8000-000000000301',
  'schedule1a_magi', repeat('b', 64), '31000000-0000-4000-8000-000000000101'
);
RESET ROLE;

SELECT is(
  (SELECT evidence_status FROM public.tax_return_source_artifacts WHERE source_record_id = '31000000-0000-4000-8000-000000000301'),
  'uploaded_needs_review'::text,
  'a valid 2026 MAGI source link remains unreviewed'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts (
      tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
      source_kind, sha256_at_link, created_by
    ) VALUES (
      '31000000-0000-4000-8000-000000000201', 2025,
      '31000000-0000-4000-8000-000000000401',
      'tax_phase2_schedule1a_2026_magi_facts', '31000000-0000-4000-8000-000000000301',
      'schedule1a_magi', repeat('b', 64), '31000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Draft Schedule 1-A MAGI evidence must use the 2026 Schedule 1-A MAGI source category.', 'a 2026 MAGI row cannot be linked to a 2025 return'
);

SELECT set_config('request.jwt.claims', '{"sub":"31000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.owner_magi_rows', (SELECT count(*)::text FROM public.tax_phase2_schedule1a_2026_magi_facts WHERE tax_profile_id = '31000000-0000-4000-8000-000000000201'), true);
WITH updated AS (
  UPDATE public.tax_phase2_schedule1a_2026_magi_facts
  SET form4563_line15_cents = 100
  WHERE tax_profile_id = '31000000-0000-4000-8000-000000000201'
  RETURNING 1
)
SELECT set_config('taos.owner_update_rows', (SELECT count(*)::text FROM updated), true);
RESET ROLE;
SELECT is(current_setting('taos.owner_magi_rows'), '1', 'the 2026 profile owner can read the draft-year fact row');
SELECT is(current_setting('taos.owner_update_rows'), '1', 'the 2026 profile owner can update the draft-year fact row');

SELECT set_config('request.jwt.claims', '{"sub":"31000000-0000-4000-8000-000000000102","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.outsider_magi_rows', (SELECT count(*)::text FROM public.tax_phase2_schedule1a_2026_magi_facts WHERE tax_profile_id = '31000000-0000-4000-8000-000000000201'), true);
WITH updated AS (
  UPDATE public.tax_phase2_schedule1a_2026_magi_facts
  SET form4563_line15_cents = 200
  WHERE tax_profile_id = '31000000-0000-4000-8000-000000000201'
  RETURNING 1
)
SELECT set_config('taos.outsider_update_rows', (SELECT count(*)::text FROM updated), true);
RESET ROLE;
SELECT is(current_setting('taos.outsider_magi_rows'), '0', 'another authenticated user cannot read the draft-year row');
SELECT is(current_setting('taos.outsider_update_rows'), '0', 'another authenticated user cannot update the draft-year row');

SELECT * FROM finish();
ROLLBACK;
