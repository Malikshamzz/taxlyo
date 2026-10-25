CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(18);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('36000000-0000-4000-8000-000000000101', 'taos-ein-owner@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('36000000-0000-4000-8000-000000000102', 'taos-ein-reviewer@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('36000000-0000-4000-8000-000000000103', 'taos-ein-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);
INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES ('36000000-0000-4000-8000-000000000201', '36000000-0000-4000-8000-000000000101', 2025, 'single', 'CA');

SELECT ok(to_regclass('public.tax_phase2_form4137_employer_identity_reviews') IS NOT NULL, 'the EIN reconciliation ledger exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase2_form4137_employer_identity_reviews'::regclass), 'the EIN ledger enables RLS');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_form4137_employer_identity_reviews', 'SELECT'), 'authenticated owners can read their own EIN history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_employer_identity_reviews', 'INSERT'), 'authenticated owners cannot insert their own adjudication');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_employer_identity_reviews', 'UPDATE'), 'authenticated users cannot edit EIN reviews');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_employer_identity_reviews', 'DELETE'), 'authenticated users cannot delete EIN reviews');
SELECT ok(NOT has_table_privilege('anon', 'public.tax_phase2_form4137_employer_identity_reviews', 'SELECT'), 'anonymous users cannot read EIN reviews');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_form4137_employer_identity_reviews', 'SELECT'), 'the server can revalidate EIN reviews');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_form4137_employer_identity_reviews', 'INSERT'), 'the server can append EIN reviews');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_form4137_employer_identity_reviews', 'UPDATE'), 'the server cannot rewrite prior EIN reviews');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_form4137_employer_identity_reviews', 'DELETE'), 'the server cannot delete prior EIN reviews');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'tax_phase2_form4137_employer_identity_reviews'
    AND column_name IN ('reported_ein', 'observed_form4137_ein', 'observed_w2_ein')
), 'the EIN ledger stores digests instead of raw taxpayer identifiers');

SELECT set_config('request.jwt.claims', '{"sub":"36000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.ein_w2_id', (
  SELECT (public.save_tax_w2_record_with_employer_identity(
    '36000000-0000-4000-8000-000000000201', NULL,
    'employer-ein-1', 'job-ein-1', 'primary', 'original', NULL,
    7500000, 600000, 7500000, 465000, 7500000, 108750, 0, 0, 0, 0,
    NULL, NULL, '[]'::jsonb, NULL, 'user_entered', NULL, '{}'::jsonb,
    'Harbor House Hotel LLC', '123456789'
  )).id::text
), true);
RESET ROLE;

INSERT INTO public.tax_form_4137_recipient_facts (
  id, tax_profile_id, tax_year, recipient, rrta_compensation_cents, employers, data_source
)
VALUES (
  '36000000-0000-4000-8000-000000000301', '36000000-0000-4000-8000-000000000201', 2025, 'primary', 0,
  '[{"employerId":"employer-ein-1","qualifiedUnreportedTipsCents":0}]'::jsonb, 'user_entered'
);
INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES
  ('36000000-0000-4000-8000-000000000401', '36000000-0000-4000-8000-000000000101', 'form4137-ein.pdf', 'application/pdf', 1, 'taos-ein/form4137.pdf', repeat('a', 64)),
  ('36000000-0000-4000-8000-000000000402', '36000000-0000-4000-8000-000000000101', 'w2-ein.pdf', 'application/pdf', 1, 'taos-ein/w2.pdf', repeat('b', 64));
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"sub":"36000000-0000-4000-8000-000000000101","role":"service_role"}', true);
INSERT INTO public.tax_return_source_artifacts (
  id, tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
VALUES
  ('36000000-0000-4000-8000-000000000501', '36000000-0000-4000-8000-000000000201', 2025, '36000000-0000-4000-8000-000000000401', 'tax_form_4137_recipient_facts', '36000000-0000-4000-8000-000000000301', 'form_4137_employer_identity', repeat('a', 64), '36000000-0000-4000-8000-000000000101'),
  ('36000000-0000-4000-8000-000000000502', '36000000-0000-4000-8000-000000000201', 2025, '36000000-0000-4000-8000-000000000402', 'tax_w2_records', current_setting('taos.ein_w2_id')::uuid, 'w2', repeat('b', 64), '36000000-0000-4000-8000-000000000101');
INSERT INTO public.tax_phase2_form4137_employer_identity_reviews (
  tax_profile_id, tax_year, recipient_fact_id, w2_record_id, form4137_source_artifact_id, w2_source_artifact_id,
  recipient, employer_id, reported_w2_ein_sha256, observed_w2_ein_sha256, observed_form4137_ein_sha256,
  form4137_source_document_sha256, w2_source_document_sha256, form4137_source_page, w2_source_page,
  review_outcome, reviewer_role, reviewed_by
)
VALUES (
  '36000000-0000-4000-8000-000000000201', 2025, '36000000-0000-4000-8000-000000000301',
  current_setting('taos.ein_w2_id')::uuid, '36000000-0000-4000-8000-000000000501', '36000000-0000-4000-8000-000000000502',
  'primary', 'employer-ein-1', repeat('c', 64), repeat('c', 64), repeat('c', 64), repeat('a', 64), repeat('b', 64),
  1, 1, 'reviewer_matches_source', 'tax-reviewer', '36000000-0000-4000-8000-000000000102'
);
RESET ROLE;

SELECT is((SELECT count(*)::integer FROM public.tax_phase2_form4137_employer_identity_reviews), 1, 'a paired source comparison is retained');
SELECT is((SELECT evidence_status FROM public.tax_return_source_artifacts WHERE id = '36000000-0000-4000-8000-000000000501'), 'uploaded_needs_review'::text, 'an EIN comparison does not mark the linked source as generally verified');

SELECT set_config('request.jwt.claims', '{"sub":"36000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_form4137_employer_identity_reviews), 1, 'the taxpayer can read the owner-scoped EIN review history');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"sub":"36000000-0000-4000-8000-000000000103","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_form4137_employer_identity_reviews), 0, 'another taxpayer cannot read the EIN review history');
RESET ROLE;
SELECT throws_ok(
  $$UPDATE public.tax_phase2_form4137_employer_identity_reviews SET employer_id = 'changed'$$,
  'P0001', 'Form 4137 employer identity reviews are append-only.', 'prior EIN reviews cannot be edited'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase2_form4137_employer_identity_reviews$$,
  'P0001', 'Form 4137 employer identity reviews are append-only.', 'prior EIN reviews cannot be deleted'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
