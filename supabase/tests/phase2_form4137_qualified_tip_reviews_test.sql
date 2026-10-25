CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(28);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('33000000-0000-4000-8000-000000000101', 'taos-4137-owner-2025@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('33000000-0000-4000-8000-000000000102', 'taos-4137-owner-2026@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('33000000-0000-4000-8000-000000000103', 'taos-4137-reviewer@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('33000000-0000-4000-8000-000000000104', 'taos-4137-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES
  ('33000000-0000-4000-8000-000000000201', '33000000-0000-4000-8000-000000000101', 2025, 'single', 'CA'),
  ('33000000-0000-4000-8000-000000000202', '33000000-0000-4000-8000-000000000102', 2026, 'single', 'CA');

INSERT INTO public.tax_form_4137_recipient_facts (
  id, tax_profile_id, tax_year, recipient, rrta_compensation_cents, employers, data_source
)
VALUES
  ('33000000-0000-4000-8000-000000000301', '33000000-0000-4000-8000-000000000201', 2025, 'primary', 0,
    '[{"employerId":"employer-2025","qualifiedUnreportedTipsCents":10000}]'::jsonb, 'user_entered'),
  ('33000000-0000-4000-8000-000000000302', '33000000-0000-4000-8000-000000000202', 2026, 'primary', 0,
    '[{"employerId":"employer-2026","qualifiedUnreportedTipsCents":20000}]'::jsonb, 'user_entered');

INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES
  ('33000000-0000-4000-8000-000000000401', '33000000-0000-4000-8000-000000000101', 'form4137-2025-source.pdf', 'application/pdf', 1, 'taos-smoke/form4137-2025-source.pdf', repeat('b', 64)),
  ('33000000-0000-4000-8000-000000000402', '33000000-0000-4000-8000-000000000102', 'form4137-2026-draft-source.pdf', 'application/pdf', 1, 'taos-smoke/form4137-2026-draft-source.pdf', repeat('c', 64)),
  ('33000000-0000-4000-8000-000000000403', '33000000-0000-4000-8000-000000000101', 'form4137-2025-source-second.pdf', 'application/pdf', 1, 'taos-smoke/form4137-2025-source-second.pdf', repeat('e', 64));

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"sub":"33000000-0000-4000-8000-000000000101","role":"service_role"}', true);
INSERT INTO public.tax_return_source_artifacts (
  id, tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
VALUES
  ('33000000-0000-4000-8000-000000000501', '33000000-0000-4000-8000-000000000201', 2025, '33000000-0000-4000-8000-000000000401', 'tax_form_4137_recipient_facts', '33000000-0000-4000-8000-000000000301', 'form_4137_qualified_tip', repeat('b', 64), '33000000-0000-4000-8000-000000000101'),
  ('33000000-0000-4000-8000-000000000502', '33000000-0000-4000-8000-000000000202', 2026, '33000000-0000-4000-8000-000000000402', 'tax_form_4137_recipient_facts', '33000000-0000-4000-8000-000000000302', 'form_4137_qualified_tip', repeat('c', 64), '33000000-0000-4000-8000-000000000102');
INSERT INTO public.tax_phase2_form4137_qualified_tip_independent_reviews (
  tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id,
  reported_value_sha256, observed_value_sha256, source_document_sha256, source_page,
  review_outcome, reviewer_role, reviewed_by
)
VALUES
  ('33000000-0000-4000-8000-000000000201', 2025, '33000000-0000-4000-8000-000000000301', '33000000-0000-4000-8000-000000000501', 'primary', 'employer-2025', repeat('a', 64), repeat('a', 64), repeat('b', 64), 2, 'reviewer_matches_source', 'tax-reviewer', '33000000-0000-4000-8000-000000000103'),
  ('33000000-0000-4000-8000-000000000202', 2026, '33000000-0000-4000-8000-000000000302', '33000000-0000-4000-8000-000000000502', 'primary', 'employer-2026', repeat('d', 64), repeat('d', 64), repeat('c', 64), 3, 'reviewer_matches_source', 'tax-reviewer', '33000000-0000-4000-8000-000000000103');
RESET ROLE;

SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts (
      tax_profile_id, tax_year, document_id, source_record_table, source_record_id, source_kind, sha256_at_link, created_by
    ) VALUES (
      '33000000-0000-4000-8000-000000000201', 2025, '33000000-0000-4000-8000-000000000403',
      'tax_form_4137_recipient_facts', '33000000-0000-4000-8000-000000000301', 'form_4137_qualified_tip', repeat('e', 64), '33000000-0000-4000-8000-000000000101'
    )$$,
  '23505', NULL, 'a Form 4137 recipient fact row cannot be linked to multiple competing source documents'
);

SELECT ok(to_regclass('public.tax_phase2_form4137_qualified_tip_independent_reviews') IS NOT NULL, 'the independent Form 4137 qualified-tip review ledger exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase2_form4137_qualified_tip_independent_reviews'::regclass), 'the review ledger enables row-level security');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_form4137_qualified_tip_independent_reviews', 'SELECT'), 'authenticated owners can read their own review history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_qualified_tip_independent_reviews', 'INSERT'), 'authenticated users cannot fabricate independent reviews');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_qualified_tip_independent_reviews', 'UPDATE'), 'authenticated users cannot edit review history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_qualified_tip_independent_reviews', 'DELETE'), 'authenticated users cannot delete review history');
SELECT ok(NOT has_table_privilege('anon', 'public.tax_phase2_form4137_qualified_tip_independent_reviews', 'SELECT'), 'anonymous users cannot read review history');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_form4137_qualified_tip_independent_reviews', 'SELECT'), 'the server can revalidate current comparison history');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_form4137_qualified_tip_independent_reviews', 'INSERT'), 'the server can append an authorized reviewer comparison');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_form4137_qualified_tip_independent_reviews', 'UPDATE'), 'the server cannot update prior reviewer comparisons');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_form4137_qualified_tip_independent_reviews', 'DELETE'), 'the server cannot delete prior reviewer comparisons');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'tax_phase2_form4137_qualified_tip_independent_reviews'
    AND column_name IN ('reported_value_cents', 'observed_value_cents', 'observed_value_dollars')
), 'the append-only ledger retains digests rather than raw reviewed amounts');
SELECT ok(EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'tax_form_4137_recipient_facts' AND column_name = 'id'
), 'Form 4137 recipient facts have a stable row identity for source links');
SELECT is((SELECT tax_year::integer FROM public.tax_form_4137_recipient_facts WHERE id = '33000000-0000-4000-8000-000000000301'), 2025, 'the 2025 source row is bound to its exact tax year');
SELECT is((SELECT tax_year::integer FROM public.tax_form_4137_recipient_facts WHERE id = '33000000-0000-4000-8000-000000000302'), 2026, 'the 2026 draft source row is bound to its exact tax year');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_form4137_qualified_tip_independent_reviews WHERE tax_year = 2025), 1, 'the 2025 qualified-tip comparison is retained separately');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_form4137_qualified_tip_independent_reviews WHERE tax_year = 2026), 1, 'the 2026 draft qualified-tip comparison is year-bound');
SELECT is((SELECT evidence_status FROM public.tax_return_source_artifacts WHERE id = '33000000-0000-4000-8000-000000000501'), 'uploaded_needs_review'::text, 'linking a source does not mark it verified');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_qualified_tip_independent_reviews (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id,
      reported_value_sha256, observed_value_sha256, source_document_sha256, source_page,
      review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '33000000-0000-4000-8000-000000000201', 2025, '33000000-0000-4000-8000-000000000301', '33000000-0000-4000-8000-000000000501', 'primary', 'employer-2025',
      repeat('a', 64), repeat('a', 64), repeat('b', 64), 2, 'reviewer_matches_source', 'tax-reviewer', '33000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Independent Form 4137 qualified-tip review requires a different reviewer and the exact owner tax-year profile.', 'a taxpayer cannot review their own qualified-tip source'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_qualified_tip_independent_reviews (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id,
      reported_value_sha256, observed_value_sha256, source_document_sha256, source_page,
      review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '33000000-0000-4000-8000-000000000201', 2025, '33000000-0000-4000-8000-000000000301', '33000000-0000-4000-8000-000000000501', 'primary', 'another-employer',
      repeat('a', 64), repeat('a', 64), repeat('b', 64), 2, 'reviewer_matches_source', 'tax-reviewer', '33000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', 'Independent Form 4137 comparison must bind to the exact current recipient and employer qualified-tip fact.', 'review cannot bind to another employer key'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_qualified_tip_independent_reviews (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id,
      reported_value_sha256, observed_value_sha256, source_document_sha256, source_page,
      review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '33000000-0000-4000-8000-000000000201', 2025, '33000000-0000-4000-8000-000000000301', '33000000-0000-4000-8000-000000000501', 'primary', 'employer-2025',
      repeat('a', 64), repeat('a', 64), repeat('f', 64), 2, 'reviewer_matches_source', 'tax-reviewer', '33000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', 'Independent Form 4137 comparison must use the immutable source linked to this owner, facts row, and year.', 'review cannot claim a different document checksum'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_qualified_tip_independent_reviews (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id,
      reported_value_sha256, observed_value_sha256, source_document_sha256, source_page,
      review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '33000000-0000-4000-8000-000000000201', 2025, '33000000-0000-4000-8000-000000000301', '33000000-0000-4000-8000-000000000501', 'primary', 'employer-2025',
      repeat('a', 64), repeat('e', 64), repeat('b', 64), 2, 'reviewer_matches_source', 'tax-reviewer', '33000000-0000-4000-8000-000000000103'
    )$$,
  '23514', NULL, 'a match outcome must bind identical reported and observed digests'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_qualified_tip_independent_reviews (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id,
      reported_value_sha256, observed_value_sha256, source_document_sha256, source_page,
      review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '33000000-0000-4000-8000-000000000201', 2024, '33000000-0000-4000-8000-000000000301', '33000000-0000-4000-8000-000000000501', 'primary', 'employer-2025',
      repeat('a', 64), repeat('a', 64), repeat('b', 64), 2, 'reviewer_matches_source', 'tax-reviewer', '33000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', 'Independent Form 4137 qualified-tip review requires a different reviewer and the exact owner tax-year profile.', '2024 qualified-tip evidence cannot enter the ledger'
);

SELECT set_config('request.jwt.claims', '{"sub":"33000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.owner_4137_review_count', (
  SELECT count(*)::text FROM public.tax_phase2_form4137_qualified_tip_independent_reviews WHERE tax_profile_id = '33000000-0000-4000-8000-000000000201'
), true);
RESET ROLE;
SELECT is(current_setting('taos.owner_4137_review_count'), '1', 'a taxpayer can read only their own Form 4137 review history');

SELECT set_config('request.jwt.claims', '{"sub":"33000000-0000-4000-8000-000000000104","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.outsider_4137_review_count', (
  SELECT count(*)::text FROM public.tax_phase2_form4137_qualified_tip_independent_reviews WHERE tax_profile_id = '33000000-0000-4000-8000-000000000201'
), true);
RESET ROLE;
SELECT is(current_setting('taos.outsider_4137_review_count'), '0', 'an unrelated account cannot read Form 4137 review history');

SELECT throws_ok(
  $$UPDATE public.tax_phase2_form4137_qualified_tip_independent_reviews SET source_page = 4 WHERE tax_year = 2025$$,
  'P0001', 'Independent Form 4137 qualified-tip source reviews are append-only.', 'a review cannot be edited after insertion'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase2_form4137_qualified_tip_independent_reviews WHERE tax_year = 2025$$,
  'P0001', 'Independent Form 4137 qualified-tip source reviews are append-only.', 'a review cannot be deleted after insertion'
);

SELECT * FROM finish();
ROLLBACK;
