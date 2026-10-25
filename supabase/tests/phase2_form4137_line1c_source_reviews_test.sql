CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(16);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('37000000-0000-4000-8000-000000000101', 'taos-line1c-owner@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('37000000-0000-4000-8000-000000000102', 'taos-line1c-reviewer@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('37000000-0000-4000-8000-000000000103', 'taos-line1c-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);
INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES ('37000000-0000-4000-8000-000000000201', '37000000-0000-4000-8000-000000000101', 2024, 'single', 'CA');
INSERT INTO public.tax_form_4137_recipient_facts (
  id, tax_profile_id, tax_year, recipient, rrta_compensation_cents, employers, data_source
)
VALUES (
  '37000000-0000-4000-8000-000000000301', '37000000-0000-4000-8000-000000000201', 2024, 'primary', 0,
  '[{"employerId":"line1c-employer","qualifiedUnreportedTipsCents":0}]'::jsonb, 'user_entered'
);
INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES ('37000000-0000-4000-8000-000000000401', '37000000-0000-4000-8000-000000000101', 'form4137-line1c.pdf', 'application/pdf', 1, 'taos-line1c/form4137.pdf', repeat('a', 64));
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"sub":"37000000-0000-4000-8000-000000000101","role":"service_role"}', true);
INSERT INTO public.tax_return_source_artifacts (
  id, tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
VALUES (
  '37000000-0000-4000-8000-000000000501', '37000000-0000-4000-8000-000000000201', 2024,
  '37000000-0000-4000-8000-000000000401', 'tax_form_4137_recipient_facts',
  '37000000-0000-4000-8000-000000000301', 'form_4137_employer_identity', repeat('a', 64),
  '37000000-0000-4000-8000-000000000101'
);
INSERT INTO public.tax_phase2_form4137_line1c_independent_reviews (
  tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id,
  reported_value_sha256, observed_value_sha256, source_document_sha256, source_page,
  review_outcome, reviewer_role, reviewed_by
)
VALUES (
  '37000000-0000-4000-8000-000000000201', 2024, '37000000-0000-4000-8000-000000000301',
  '37000000-0000-4000-8000-000000000501', 'primary', 'line1c-employer', repeat('c', 64), repeat('c', 64),
  repeat('a', 64), 1, 'reviewer_matches_source', 'tax-reviewer', '37000000-0000-4000-8000-000000000102'
);
RESET ROLE;

SELECT ok(to_regclass('public.tax_phase2_form4137_line1c_independent_reviews') IS NOT NULL, 'the line 1(c) review ledger exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase2_form4137_line1c_independent_reviews'::regclass), 'the line 1(c) ledger enables RLS');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_form4137_line1c_independent_reviews', 'SELECT'), 'authenticated owners may read their history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_line1c_independent_reviews', 'INSERT'), 'taxpayers cannot append independent reviews');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_line1c_independent_reviews', 'UPDATE'), 'authenticated users cannot edit reviews');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_line1c_independent_reviews', 'DELETE'), 'authenticated users cannot delete reviews');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_form4137_line1c_independent_reviews', 'INSERT'), 'the server can append reviews');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_form4137_line1c_independent_reviews', 'UPDATE'), 'the server cannot rewrite reviews');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_form4137_line1c_independent_reviews', 'DELETE'), 'the server cannot delete reviews');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'tax_phase2_form4137_line1c_independent_reviews'
    AND column_name IN ('reported_amount_cents', 'observed_amount_cents')
), 'the review ledger stores no raw amount fields');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_form4137_line1c_independent_reviews), 1, 'an explicit zero comparison can be retained');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_line1c_independent_reviews (
    tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id,
    reported_value_sha256, observed_value_sha256, source_document_sha256, source_page,
    review_outcome, reviewer_role, reviewed_by
  ) VALUES (
    '37000000-0000-4000-8000-000000000201', 2024, '37000000-0000-4000-8000-000000000301',
    '37000000-0000-4000-8000-000000000501', 'primary', 'line1c-employer', repeat('c', 64), NULL,
    repeat('a', 64), 1, 'reviewer_conflicts_with_source', 'tax-reviewer', '37000000-0000-4000-8000-000000000102'
  )$$,
  '23514', NULL, 'a conflict must carry a nonmatching observed digest'
);

SELECT set_config('request.jwt.claims', '{"sub":"37000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_form4137_line1c_independent_reviews), 1, 'the taxpayer can read owner-scoped line 1(c) review history');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"sub":"37000000-0000-4000-8000-000000000103","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_form4137_line1c_independent_reviews), 0, 'another taxpayer cannot read the line 1(c) history');
RESET ROLE;

SELECT throws_ok(
  $$UPDATE public.tax_phase2_form4137_line1c_independent_reviews SET employer_id = 'changed'$$,
  'P0001', 'Form 4137 line 1(c) reviews are append-only.', 'prior comparisons cannot be edited'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase2_form4137_line1c_independent_reviews$$,
  'P0001', 'Form 4137 line 1(c) reviews are append-only.', 'prior comparisons cannot be deleted'
);

SELECT * FROM finish();
ROLLBACK;
