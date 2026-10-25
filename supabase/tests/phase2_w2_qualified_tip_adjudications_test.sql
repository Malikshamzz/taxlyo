CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(24);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('35000000-0000-4000-8000-000000000101', 'taos-w2-tip-owner-2025@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('35000000-0000-4000-8000-000000000102', 'taos-w2-tip-reviewer@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('35000000-0000-4000-8000-000000000103', 'taos-w2-tip-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES ('35000000-0000-4000-8000-000000000201', '35000000-0000-4000-8000-000000000101', 2025, 'single', 'CA');

INSERT INTO public.income_sources (id, tax_profile_id, income_type, amount_cents, tax_year_earned)
VALUES ('35000000-0000-4000-8000-000000000301', '35000000-0000-4000-8000-000000000201', 'w2', 1000000, 2025);

INSERT INTO public.tax_w2_records (
  id, tax_profile_id, income_source_id, employer_id, employment_relationship_id,
  recipient, reporting_status, box7_social_security_tips_cents, compensation_lines
)
VALUES (
  '35000000-0000-4000-8000-000000000401', '35000000-0000-4000-8000-000000000201',
  '35000000-0000-4000-8000-000000000301', 'restaurant-2025', 'restaurant-job-2025',
  'primary', 'original', 100000,
  '[{"kind":"qualified_tip","amountCents":80000,"tippedOccupationIsListed":true,"supportingStatementAvailable":true}]'::jsonb
);

INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES ('35000000-0000-4000-8000-000000000501', '35000000-0000-4000-8000-000000000101', 'w2-tip-record-2025.pdf', 'application/pdf', 1, 'taos-smoke/w2-tip-record-2025.pdf', repeat('b', 64));

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"sub":"35000000-0000-4000-8000-000000000101","role":"service_role"}', true);
INSERT INTO public.tax_return_source_artifacts (
  id, tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
VALUES (
  '35000000-0000-4000-8000-000000000601', '35000000-0000-4000-8000-000000000201', 2025,
  '35000000-0000-4000-8000-000000000501', 'tax_w2_records', '35000000-0000-4000-8000-000000000401',
  'w2_qualified_tip', repeat('b', 64), '35000000-0000-4000-8000-000000000101'
);
INSERT INTO public.tax_phase2_w2_tip_eligibility_adjudications (
  tax_profile_id, tax_year, w2_record_id, source_artifact_id, tip_fact_sha256,
  reported_amount_sha256, observed_amount_sha256, source_document_sha256, source_page,
  occupation_code, criteria, amount_review_outcome, adjudication_status,
  rule_package_version, reviewer_role, reviewed_by
)
VALUES (
  '35000000-0000-4000-8000-000000000201', 2025, '35000000-0000-4000-8000-000000000401',
  '35000000-0000-4000-8000-000000000601', repeat('a', 64), repeat('c', 64), repeat('c', 64),
  repeat('b', 64), 2, '101',
  '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomerOrTipSharing":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatementOrForm4137":true,"notFromProhibitedService":true}'::jsonb,
  'reviewer_matches_source', 'eligible_candidate', '2025-section224-final-v1', 'tax-reviewer',
  '35000000-0000-4000-8000-000000000102'
);
RESET ROLE;

SELECT ok(to_regclass('public.tax_phase2_w2_tip_eligibility_adjudications') IS NOT NULL, 'the W-2 qualified-tip adjudication ledger exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase2_w2_tip_eligibility_adjudications'::regclass), 'the ledger enables row-level security');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_w2_tip_eligibility_adjudications', 'SELECT'), 'authenticated owners can read their own adjudication history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_w2_tip_eligibility_adjudications', 'INSERT'), 'authenticated users cannot fabricate adjudications');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_w2_tip_eligibility_adjudications', 'UPDATE'), 'authenticated users cannot edit adjudications');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_w2_tip_eligibility_adjudications', 'DELETE'), 'authenticated users cannot delete adjudications');
SELECT ok(NOT has_table_privilege('anon', 'public.tax_phase2_w2_tip_eligibility_adjudications', 'SELECT'), 'anonymous users cannot read adjudications');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_w2_tip_eligibility_adjudications', 'SELECT'), 'the server can revalidate adjudications');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_w2_tip_eligibility_adjudications', 'INSERT'), 'the server can append authorized adjudications');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_w2_tip_eligibility_adjudications', 'UPDATE'), 'the server cannot update prior adjudications');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_w2_tip_eligibility_adjudications', 'DELETE'), 'the server cannot delete prior adjudications');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'tax_phase2_w2_tip_eligibility_adjudications'
    AND column_name IN ('observed_amount_cents', 'qualified_tip_amount_cents')
), 'the ledger stores digests rather than copied source dollar amounts');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tax_return_source_artifacts'::regclass
    AND conname = 'tax_return_source_artifacts_source_kind_check'
    AND pg_get_constraintdef(oid) LIKE '%w2_qualified_tip%'
), 'source artifacts recognize the separately linked W-2 tip-support kind');
SELECT is((SELECT count(*)::integer FROM public.tax_return_source_artifacts WHERE source_kind = 'w2_qualified_tip'), 1, 'the exact W-2 tip-support source is linked');
SELECT is((SELECT evidence_status FROM public.tax_return_source_artifacts WHERE id = '35000000-0000-4000-8000-000000000601'), 'uploaded_needs_review'::text, 'an eligibility adjudication does not mark its source verified');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_w2_tip_eligibility_adjudications WHERE tax_year = 2025), 1, 'the independent supported-year adjudication is persisted');

SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts (
      tax_profile_id, tax_year, document_id, source_record_table, source_record_id, source_kind, sha256_at_link, created_by
    ) VALUES (
      '35000000-0000-4000-8000-000000000201', 2025, '35000000-0000-4000-8000-000000000501', 'tax_w2_records',
      '35000000-0000-4000-8000-000000000401', 'w2_qualified_tip', repeat('b', 64), '35000000-0000-4000-8000-000000000101'
    )$$,
  '23505', NULL, 'a W-2 row cannot acquire competing tip-support source documents'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_w2_tip_eligibility_adjudications (
      tax_profile_id, tax_year, w2_record_id, source_artifact_id, tip_fact_sha256, reported_amount_sha256,
      observed_amount_sha256, source_document_sha256, source_page, occupation_code, criteria,
      amount_review_outcome, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '35000000-0000-4000-8000-000000000201', 2025, '35000000-0000-4000-8000-000000000401',
      '35000000-0000-4000-8000-000000000601', repeat('a', 64), repeat('c', 64), repeat('c', 64),
      repeat('b', 64), 2, '101', '{"occupationOnIrsList":true}'::jsonb,
      'reviewer_matches_source', 'eligible_candidate', '2025-section224-final-v1', 'tax-reviewer', '35000000-0000-4000-8000-000000000102'
    )$$,
  '23514', NULL, 'all independent criteria must be persisted with exact boolean or unresolved values'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_w2_tip_eligibility_adjudications (
      tax_profile_id, tax_year, w2_record_id, source_artifact_id, tip_fact_sha256, reported_amount_sha256,
      observed_amount_sha256, source_document_sha256, source_page, occupation_code, criteria,
      amount_review_outcome, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '35000000-0000-4000-8000-000000000201', 2025, '35000000-0000-4000-8000-000000000401',
      '35000000-0000-4000-8000-000000000601', repeat('a', 64), repeat('c', 64), repeat('c', 64),
      repeat('b', 64), 2, '101',
      '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomerOrTipSharing":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatementOrForm4137":true,"notFromProhibitedService":true}'::jsonb,
      'reviewer_matches_source', 'eligible_candidate', '2025-section224-final-v1', 'tax-reviewer', '35000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Independent W-2 tip review requires a different reviewer and the exact owner tax-year W-2 row.', 'the taxpayer cannot adjudicate their own tip claim'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_w2_tip_eligibility_adjudications (
      tax_profile_id, tax_year, w2_record_id, source_artifact_id, tip_fact_sha256, reported_amount_sha256,
      observed_amount_sha256, source_document_sha256, source_page, occupation_code, criteria,
      amount_review_outcome, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '35000000-0000-4000-8000-000000000201', 2025, '35000000-0000-4000-8000-000000000401',
      '35000000-0000-4000-8000-000000000601', repeat('a', 64), repeat('c', 64), repeat('c', 64),
      repeat('d', 64), 2, '101',
      '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomerOrTipSharing":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatementOrForm4137":true,"notFromProhibitedService":true}'::jsonb,
      'reviewer_matches_source', 'eligible_candidate', '2025-section224-final-v1', 'tax-reviewer', '35000000-0000-4000-8000-000000000102'
    )$$,
  'P0001', 'Independent W-2 tip review must use the checksum-linked tip-support source for this owner, W-2 row, and year.', 'a review cannot claim a different document digest'
);

SELECT set_config('request.jwt.claims', '{"sub":"35000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.owner_w2_tip_review_count', (
  SELECT count(*)::text FROM public.tax_phase2_w2_tip_eligibility_adjudications WHERE tax_profile_id = '35000000-0000-4000-8000-000000000201'
), true);
RESET ROLE;
SELECT is(current_setting('taos.owner_w2_tip_review_count'), '1', 'the taxpayer can read only their own W-2 tip review history');

SELECT set_config('request.jwt.claims', '{"sub":"35000000-0000-4000-8000-000000000103","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.outsider_w2_tip_review_count', (
  SELECT count(*)::text FROM public.tax_phase2_w2_tip_eligibility_adjudications WHERE tax_profile_id = '35000000-0000-4000-8000-000000000201'
), true);
RESET ROLE;
SELECT is(current_setting('taos.outsider_w2_tip_review_count'), '0', 'an unrelated account cannot read W-2 tip adjudications');

SELECT throws_ok(
  $$UPDATE public.tax_phase2_w2_tip_eligibility_adjudications SET source_page = 3 WHERE tax_year = 2025$$,
  'P0001', 'Independent W-2 qualified-tip adjudications are append-only.', 'a review cannot be changed'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase2_w2_tip_eligibility_adjudications WHERE tax_year = 2025$$,
  'P0001', 'Independent W-2 qualified-tip adjudications are append-only.', 'a review cannot be deleted'
);

SELECT * FROM finish();
ROLLBACK;
