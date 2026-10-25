BEGIN;
SELECT plan(26);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('32000000-0000-4000-8000-000000000101', 'taos-magi-review-owner-2025@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('32000000-0000-4000-8000-000000000102', 'taos-magi-review-owner-2026@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('32000000-0000-4000-8000-000000000103', 'taos-magi-reviewer@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('32000000-0000-4000-8000-000000000104', 'taos-magi-review-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES
  ('32000000-0000-4000-8000-000000000201', '32000000-0000-4000-8000-000000000101', 2025, 'single', 'CA'),
  ('32000000-0000-4000-8000-000000000202', '32000000-0000-4000-8000-000000000102', 2026, 'single', 'CA');

INSERT INTO public.tax_phase2_schedule1a_magi_facts (
  id, tax_profile_id, tax_year, puerto_rico_excluded_income_cents,
  form2555_line45_cents, form2555_line50_cents, form4563_line15_cents
)
VALUES ('32000000-0000-4000-8000-000000000301', '32000000-0000-4000-8000-000000000201', 2025, 0, 0, 0, 0);

INSERT INTO public.tax_phase2_schedule1a_2026_magi_facts (
  id, tax_profile_id, tax_year, puerto_rico_excluded_income_cents,
  form2555_line45_cents, form2555_line50_cents, form4563_line15_cents
)
VALUES ('32000000-0000-4000-8000-000000000302', '32000000-0000-4000-8000-000000000202', 2026, 0, 0, 0, 0);

INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES
  ('32000000-0000-4000-8000-000000000401', '32000000-0000-4000-8000-000000000101', 'schedule1a-2025-magi.pdf', 'application/pdf', 1, 'taos-smoke/schedule1a-2025-magi.pdf', repeat('b', 64)),
  ('32000000-0000-4000-8000-000000000402', '32000000-0000-4000-8000-000000000102', 'schedule1a-2026-magi.pdf', 'application/pdf', 1, 'taos-smoke/schedule1a-2026-magi.pdf', repeat('c', 64));

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"sub":"32000000-0000-4000-8000-000000000101","role":"service_role"}', true);
INSERT INTO public.tax_return_source_artifacts (
  id, tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
VALUES
  ('32000000-0000-4000-8000-000000000501', '32000000-0000-4000-8000-000000000201', 2025, '32000000-0000-4000-8000-000000000401', 'tax_phase2_schedule1a_magi_facts', '32000000-0000-4000-8000-000000000301', 'schedule1a_magi', repeat('b', 64), '32000000-0000-4000-8000-000000000101'),
  ('32000000-0000-4000-8000-000000000502', '32000000-0000-4000-8000-000000000202', 2026, '32000000-0000-4000-8000-000000000402', 'tax_phase2_schedule1a_2026_magi_facts', '32000000-0000-4000-8000-000000000302', 'schedule1a_magi', repeat('c', 64), '32000000-0000-4000-8000-000000000102');
INSERT INTO public.tax_phase2_schedule1a_magi_independent_reviews (
  tax_profile_id, tax_year, source_record_table, source_record_id, source_artifact_id,
  source_field, reported_value_sha256, observed_value_sha256, source_document_sha256,
  source_page, review_outcome, reviewer_role, reviewed_by
)
VALUES
  ('32000000-0000-4000-8000-000000000201', 2025, 'tax_phase2_schedule1a_magi_facts', '32000000-0000-4000-8000-000000000301', '32000000-0000-4000-8000-000000000501', 'puerto_rico_excluded_income_cents', repeat('a', 64), repeat('a', 64), repeat('b', 64), 2, 'reviewer_matches_source', 'tax-reviewer', '32000000-0000-4000-8000-000000000103'),
  ('32000000-0000-4000-8000-000000000202', 2026, 'tax_phase2_schedule1a_2026_magi_facts', '32000000-0000-4000-8000-000000000302', '32000000-0000-4000-8000-000000000502', 'puerto_rico_excluded_income_cents', repeat('d', 64), repeat('d', 64), repeat('c', 64), 2, 'reviewer_matches_source', 'tax-reviewer', '32000000-0000-4000-8000-000000000103');
RESET ROLE;

SELECT ok(to_regclass('public.tax_phase2_schedule1a_magi_independent_reviews') IS NOT NULL, 'the year-aware independent MAGI review ledger exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase2_schedule1a_magi_independent_reviews'::regclass), 'the review ledger has row-level security enabled');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_magi_independent_reviews', 'SELECT'), 'authenticated profile owners can read their own review history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_magi_independent_reviews', 'INSERT'), 'authenticated users cannot fabricate reviewer records');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_magi_independent_reviews', 'UPDATE'), 'authenticated users cannot edit reviewer records');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_magi_independent_reviews', 'DELETE'), 'authenticated users cannot delete reviewer records');
SELECT ok(NOT has_table_privilege('anon', 'public.tax_phase2_schedule1a_magi_independent_reviews', 'SELECT'), 'anonymous users cannot read reviewer records');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_magi_independent_reviews', 'SELECT'), 'the server can revalidate reviewer history');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_magi_independent_reviews', 'INSERT'), 'the server can append a separately authorized reviewer record');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_magi_independent_reviews', 'UPDATE'), 'the server cannot update prior reviewer records');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_magi_independent_reviews', 'DELETE'), 'the server cannot delete prior reviewer records');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'tax_phase2_schedule1a_magi_independent_reviews'
    AND column_name IN ('reported_value_cents', 'observed_value_cents', 'observed_value_dollars')
), 'the append-only ledger stores value digests instead of raw observations');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_constraint
  WHERE conrelid = 'public.tax_phase2_schedule1a_magi_independent_reviews'::regclass
    AND conname = 'tax_phase2_schedule1a_magi_review_year_table_contract'
), 'the table independently constrains year-to-facts-table mappings');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_schedule1a_magi_independent_reviews WHERE tax_year = 2025), 1, 'the 2025 MAGI facts table accepts exact-year independent comparisons');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_schedule1a_magi_independent_reviews WHERE tax_year = 2026), 1, 'the isolated 2026 MAGI facts table accepts separate draft-year comparisons');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_magi_independent_reviews (
      tax_profile_id, tax_year, source_record_table, source_record_id, source_artifact_id,
      source_field, reported_value_sha256, observed_value_sha256, source_document_sha256,
      source_page, review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '32000000-0000-4000-8000-000000000201', 2025, 'tax_phase2_schedule1a_magi_facts', '32000000-0000-4000-8000-000000000301', '32000000-0000-4000-8000-000000000501',
      'puerto_rico_excluded_income_cents', repeat('a', 64), repeat('e', 64), repeat('b', 64),
      2, 'reviewer_matches_source', 'tax-reviewer', '32000000-0000-4000-8000-000000000103'
    )$$,
  '23514', NULL, 'a match outcome must bind identical reported and observed digests'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_magi_independent_reviews (
      tax_profile_id, tax_year, source_record_table, source_record_id, source_artifact_id,
      source_field, reported_value_sha256, observed_value_sha256, source_document_sha256,
      source_page, review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '32000000-0000-4000-8000-000000000201', 2025, 'tax_phase2_schedule1a_2026_magi_facts', '32000000-0000-4000-8000-000000000301', '32000000-0000-4000-8000-000000000501',
      'puerto_rico_excluded_income_cents', repeat('a', 64), repeat('a', 64), repeat('b', 64),
      2, 'reviewer_matches_source', 'tax-reviewer', '32000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', 'Independent Schedule 1-A MAGI review must bind to the exact year-specific facts row.', 'cross-year facts-table mappings are rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_magi_independent_reviews (
      tax_profile_id, tax_year, source_record_table, source_record_id, source_artifact_id,
      source_field, reported_value_sha256, observed_value_sha256, source_document_sha256,
      source_page, review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '32000000-0000-4000-8000-000000000201', 2025, 'tax_phase2_schedule1a_magi_facts', '32000000-0000-4000-8000-000000000301', '32000000-0000-4000-8000-000000000501',
      'form2555_line45_cents', repeat('a', 64), repeat('a', 64), repeat('b', 64),
      2, 'reviewer_matches_source', 'tax-reviewer', '32000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Independent Schedule 1-A MAGI review requires a different reviewer and the exact owner tax-year profile.', 'a taxpayer cannot independently review their own MAGI source'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_magi_independent_reviews (
      tax_profile_id, tax_year, source_record_table, source_record_id, source_artifact_id,
      source_field, reported_value_sha256, observed_value_sha256, source_document_sha256,
      source_page, review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '32000000-0000-4000-8000-000000000201', 2025, 'tax_phase2_schedule1a_magi_facts', '32000000-0000-4000-8000-000000000399', '32000000-0000-4000-8000-000000000501',
      'form2555_line45_cents', repeat('a', 64), repeat('a', 64), repeat('b', 64),
      2, 'reviewer_matches_source', 'tax-reviewer', '32000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', 'Independent Schedule 1-A MAGI review must bind to the exact year-specific facts row.', 'a review cannot reference a different facts row'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_magi_independent_reviews (
      tax_profile_id, tax_year, source_record_table, source_record_id, source_artifact_id,
      source_field, reported_value_sha256, observed_value_sha256, source_document_sha256,
      source_page, review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '32000000-0000-4000-8000-000000000201', 2025, 'tax_phase2_schedule1a_magi_facts', '32000000-0000-4000-8000-000000000301', '32000000-0000-4000-8000-000000000501',
      'form2555_line45_cents', repeat('a', 64), repeat('a', 64), repeat('f', 64),
      2, 'reviewer_matches_source', 'tax-reviewer', '32000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', 'Independent Schedule 1-A MAGI review must use the immutable source linked to this owner, facts row, and year.', 'a review cannot claim a different linked document digest'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_magi_independent_reviews (
      tax_profile_id, tax_year, source_record_table, source_record_id, source_artifact_id,
      source_field, reported_value_sha256, observed_value_sha256, source_document_sha256,
      source_page, review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '32000000-0000-4000-8000-000000000201', 2025, 'tax_phase2_schedule1a_magi_facts', '32000000-0000-4000-8000-000000000301', '32000000-0000-4000-8000-000000000501',
      'form2555_line45_cents', repeat('a', 64), repeat('a', 64), repeat('b', 64),
      0, 'reviewer_matches_source', 'tax-reviewer', '32000000-0000-4000-8000-000000000103'
    )$$,
  '23514', NULL, 'a source page is required for each comparison'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_magi_independent_reviews (
      tax_profile_id, tax_year, source_record_table, source_record_id, source_artifact_id,
      source_field, reported_value_sha256, observed_value_sha256, source_document_sha256,
      source_page, review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '32000000-0000-4000-8000-000000000201', 2024, 'tax_phase2_schedule1a_magi_facts', '32000000-0000-4000-8000-000000000301', '32000000-0000-4000-8000-000000000501',
      'form2555_line45_cents', repeat('a', 64), repeat('a', 64), repeat('b', 64),
      2, 'reviewer_matches_source', 'tax-reviewer', '32000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', 'Independent Schedule 1-A MAGI review requires a different reviewer and the exact owner tax-year profile.', 'the review ledger does not infer Schedule 1-A support for 2024'
);

SELECT set_config('request.jwt.claims', '{"sub":"32000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.owner_review_count', (
  SELECT count(*)::text FROM public.tax_phase2_schedule1a_magi_independent_reviews
  WHERE tax_profile_id = '32000000-0000-4000-8000-000000000201'
), true);
RESET ROLE;
SELECT is(current_setting('taos.owner_review_count'), '1', 'a taxpayer can read only their own MAGI review history');

SELECT set_config('request.jwt.claims', '{"sub":"32000000-0000-4000-8000-000000000104","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.outsider_review_count', (
  SELECT count(*)::text FROM public.tax_phase2_schedule1a_magi_independent_reviews
  WHERE tax_profile_id = '32000000-0000-4000-8000-000000000201'
), true);
RESET ROLE;
SELECT is(current_setting('taos.outsider_review_count'), '0', 'another authenticated user cannot read MAGI review history');

SELECT throws_ok(
  $$UPDATE public.tax_phase2_schedule1a_magi_independent_reviews SET source_page = 3 WHERE tax_year = 2025$$,
  'P0001', 'Independent Schedule 1-A MAGI source reviews are append-only.', 'a reviewer comparison cannot be edited after insertion'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase2_schedule1a_magi_independent_reviews WHERE tax_year = 2025$$,
  'P0001', 'Independent Schedule 1-A MAGI source reviews are append-only.', 'a reviewer comparison cannot be deleted after insertion'
);

SELECT * FROM finish();
ROLLBACK;
