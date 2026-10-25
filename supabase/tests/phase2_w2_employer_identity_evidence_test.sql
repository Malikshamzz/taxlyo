CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(13);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES ('30000000-0000-4000-8000-000000000501', 'taos-w2-identity@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);
INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES ('30000000-0000-4000-8000-000000000502', '30000000-0000-4000-8000-000000000501', 2025, 'single', 'CA');

SELECT ok(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tax_w2_records' AND column_name = 'employer_name'
      AND is_nullable = 'YES'
  ),
  'W-2 employer name exists and can remain unresolved'
);
SELECT ok(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tax_w2_records' AND column_name = 'employer_ein'
      AND is_nullable = 'YES'
  ),
  'W-2 employer EIN exists and can remain unresolved'
);
SELECT ok(
  EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tax_w2_records'::regclass AND conname = 'tax_w2_records_employer_name_check'),
  'W-2 employer names have a shape constraint'
);
SELECT ok(
  EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tax_w2_records'::regclass AND conname = 'tax_w2_records_employer_ein_check'),
  'W-2 employer EINs must be nine digits when present'
);
SELECT ok(
  EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tax_phase2_w2_independent_reviews'::regclass AND conname = 'tax_phase2_w2_independent_reviews_source_field_check'),
  'the independent review allowlist includes employer identity fields'
);
SELECT ok(
  to_regprocedure('public.save_tax_w2_record_with_employer_identity(uuid,uuid,text,text,text,text,uuid,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,jsonb,jsonb,text,text,text,jsonb,text,text)') IS NOT NULL,
  'the atomic owner-scoped W-2 identity writer exists'
);
SELECT ok(
  has_function_privilege('authenticated', to_regprocedure('public.save_tax_w2_record_with_employer_identity(uuid,uuid,text,text,text,text,uuid,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,jsonb,jsonb,text,text,text,jsonb,text,text)'), 'EXECUTE'),
  'authenticated users can call the owner-scoped W-2 writer'
);
SELECT ok(
  NOT has_function_privilege('anon', to_regprocedure('public.save_tax_w2_record_with_employer_identity(uuid,uuid,text,text,text,text,uuid,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,jsonb,jsonb,text,text,text,jsonb,text,text)'), 'EXECUTE'),
  'anonymous users cannot call the W-2 writer'
);
SELECT ok(
  NOT has_function_privilege('service_role', to_regprocedure('public.save_tax_w2_record_with_employer_identity(uuid,uuid,text,text,text,text,uuid,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,jsonb,jsonb,text,text,text,jsonb,text,text)'), 'EXECUTE'),
  'the service role cannot call the W-2 writer'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_w2_records'::regclass),
  'the existing owner-scoped W-2 table remains protected by RLS'
);

SELECT set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-000000000501","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.saved_w2_identity_id', (
  SELECT (public.save_tax_w2_record_with_employer_identity(
    '30000000-0000-4000-8000-000000000502', NULL,
    'employer-key-1', 'job-1', 'primary', 'original', NULL,
    7500000, 600000, 7500000, 465000, 7500000, 108750, 0, 0, 0, 0,
    NULL, NULL, '[]'::jsonb, NULL, 'user_entered', NULL, '{}'::jsonb,
    'Harbor House Hotel LLC', '123456789'
  )).id::text
), true);
RESET ROLE;
SELECT is(
  (SELECT employer_name FROM public.tax_w2_records WHERE id = current_setting('taos.saved_w2_identity_id')::uuid),
  'Harbor House Hotel LLC',
  'the owner-scoped atomic writer saves the W-2 employer name'
);
SELECT is(
  (SELECT employer_ein FROM public.tax_w2_records WHERE id = current_setting('taos.saved_w2_identity_id')::uuid),
  '123456789',
  'the owner-scoped atomic writer saves the canonical nine-digit employer EIN'
);
SELECT is(
  (SELECT count(*)::integer FROM public.tax_w2_records WHERE tax_profile_id = '30000000-0000-4000-8000-000000000502'),
  1,
  'the new writer persists one W-2 record with its employer identity in the same transaction'
);

SELECT * FROM finish();
ROLLBACK;
