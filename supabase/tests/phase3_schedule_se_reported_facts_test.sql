CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(36);

CREATE FUNCTION pg_temp.schedule_se_facts(target_year integer)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'schemaVersion','schedule-se-reported-facts-v1',
    'taxYear',target_year,
    'recipient','primary',
    'form4361Exception','unchecked',
    'farmOptionalMethod','not_elected',
    'nonfarmOptionalMethod','not_elected',
    'reportedLineAmounts',(SELECT jsonb_object_agg(line,jsonb_build_object('status','blank','amountDollars',NULL))
      FROM unnest(ARRAY['1a','1b','2','3','4a','4b','4c','5a','5b','6','8a','8b','8c','8d','9','10','11','12','13','15','16','17']) line)
  );
$$;

CREATE FUNCTION pg_temp.schedule_se_farm_optional_facts(target_year integer)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(
          jsonb_set(pg_temp.schedule_se_facts(target_year),'{farmOptionalMethod}','"elected"'::jsonb),
          '{reportedLineAmounts,1a}','{"status":"skipped","amountDollars":null}'::jsonb),
        '{reportedLineAmounts,1b}','{"status":"skipped","amountDollars":null}'::jsonb),
      '{reportedLineAmounts,4b}','{"status":"reported","amountDollars":5000}'::jsonb),
    '{reportedLineAmounts,15}','{"status":"reported","amountDollars":5000}'::jsonb
  );
$$;

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('64000000-0000-4000-8000-000000000101','taos-schedule-se-owner@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb),
  ('64000000-0000-4000-8000-000000000102','taos-schedule-se-reviewer@example.test','authenticated','authenticated','{"role":"tax-reviewer"}'::jsonb,'{}'::jsonb),
  ('64000000-0000-4000-8000-000000000103','taos-schedule-se-outsider@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES ('64000000-0000-4000-8000-000000000201','64000000-0000-4000-8000-000000000101',2025,'single','CA');

INSERT INTO public.documents (id,user_id,file_name,file_type,file_size,storage_path,checksum_sha256)
VALUES
  ('64000000-0000-4000-8000-000000000301','64000000-0000-4000-8000-000000000101','schedule-se.pdf','application/pdf',100,'taos-smoke/schedule-se.pdf',repeat('a',64)),
  ('64000000-0000-4000-8000-000000000302','64000000-0000-4000-8000-000000000103','outsider.pdf','application/pdf',100,'taos-smoke/outsider.pdf',repeat('b',64)),
  ('64000000-0000-4000-8000-000000000303','64000000-0000-4000-8000-000000000101','schedule-se-other.pdf','application/pdf',100,'taos-smoke/schedule-se-other.pdf',repeat('f',64));

SELECT ok(to_regclass('public.tax_phase3_schedule_se_reported_facts') IS NOT NULL,'Schedule SE reported-facts table exists');
SELECT ok(to_regclass('public.tax_phase3_schedule_se_independent_reviews') IS NOT NULL,'Schedule SE independent-review table exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_schedule_se_reported_facts'::regclass),'Schedule SE facts have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_schedule_se_independent_reviews'::regclass),'Schedule SE reviews have RLS enabled');
SELECT ok(to_regclass('public.tax_phase3_schedule_se_facts_created_by_idx') IS NOT NULL,'Schedule SE statement creator foreign key is indexed');
SELECT ok(to_regclass('public.tax_phase3_schedule_se_facts_source_document_idx') IS NOT NULL,'Schedule SE source document foreign key is indexed');
SELECT ok(to_regclass('public.tax_phase3_schedule_se_reviews_reviewed_by_idx') IS NOT NULL,'Schedule SE reviewer foreign key is indexed');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.validate_tax_phase3_schedule_se_reported_facts()'::regprocedure),'facts validator is SECURITY INVOKER');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.validate_tax_phase3_schedule_se_independent_review()'::regprocedure),'review validator is SECURITY INVOKER');
SELECT ok(has_table_privilege('authenticated','public.tax_phase3_schedule_se_reported_facts','SELECT'),'owners may read facts subject to RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.tax_phase3_schedule_se_reported_facts','INSERT'),'owners cannot bypass the authenticated route');

INSERT INTO public.tax_phase3_schedule_se_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
VALUES ('64000000-0000-4000-8000-000000000201',2025,'primary','64000000-0000-4000-8000-000000000301',repeat('a',64),1,2,
  jsonb_set(pg_temp.schedule_se_facts(2025),'{reportedLineAmounts,2}','{"status":"reported","amountDollars":-1250}'::jsonb),
  repeat('c',64),'64000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_reported_facts WHERE tax_profile_id='64000000-0000-4000-8000-000000000201'),1,'a current whole-dollar Schedule SE transcription including a reported loss is accepted');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2024,'primary','64000000-0000-4000-8000-000000000301',repeat('a',64),1,2,pg_temp.schedule_se_facts(2024),repeat('d',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE reported facts must belong to the exact owner and tax-year profile.','facts cannot cross tax years'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2025,'primary','64000000-0000-4000-8000-000000000302',repeat('b',64),1,2,pg_temp.schedule_se_facts(2025),repeat('d',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE source must be the exact owner document and checksum.','another owner’s document cannot be used'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2025,'primary','64000000-0000-4000-8000-000000000301',repeat('a',64),3,2,pg_temp.schedule_se_facts(2025),repeat('d',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE source page range is invalid.','invalid source page range is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2025,'primary','64000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule_se_facts(2025),'{reportedLineAmounts}','{}'::jsonb),repeat('d',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE must record exactly the supported taxpayer-entered amount lines for this form.','missing amount lines are rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2025,'primary','64000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule_se_facts(2025),'{reportedLineAmounts,7}','{"status":"blank","amountDollars":null}'::jsonb),repeat('d',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE must record exactly the supported taxpayer-entered amount lines for this form.','printed line 7 is not an owner-entered amount line'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2025,'primary','64000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule_se_facts(2025),'{reportedLineAmounts,2}','{"status":"reported","amountDollars":1.25}'::jsonb),repeat('d',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','Reported Schedule SE line 2 must be a safe whole-dollar integer.','fractional dollar amounts are rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2025,'primary','64000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule_se_facts(2025),'{farmOptionalMethod}','"elected"'::jsonb),repeat('d',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE lines 1a and 1b must be skipped when the farm optional method is reported as elected.','farm optional method line dependencies are enforced'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2025,'primary','64000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule_se_facts(2025),'{nonfarmOptionalMethod}','"elected"'::jsonb),repeat('d',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE line 2 must be skipped when the nonfarm optional method is reported as elected.','nonfarm optional method line dependency is enforced'
);

INSERT INTO public.tax_phase3_schedule_se_independent_reviews(schedule_se_statement_id,tax_profile_id,tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
SELECT id,tax_profile_id,tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','tax-reviewer','64000000-0000-4000-8000-000000000102'
FROM public.tax_phase3_schedule_se_reported_facts
WHERE tax_profile_id='64000000-0000-4000-8000-000000000201' AND tax_year=2025 AND recipient='primary'
ORDER BY statement_sequence DESC LIMIT 1;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_independent_reviews),1,'a separate reviewer can append a digest-matched review');

INSERT INTO public.tax_phase3_schedule_se_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
VALUES ('64000000-0000-4000-8000-000000000201',2025,'primary','64000000-0000-4000-8000-000000000301',repeat('a',64),1,2,
  pg_temp.schedule_se_farm_optional_facts(2025),repeat('e',64),'64000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_reported_facts WHERE reported_facts->>'farmOptionalMethod'='elected'),1,'reported farm optional method facts require skipped lines 1a/1b and explicit lines 4b/15');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_independent_reviews(schedule_se_statement_id,tax_profile_id,tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
    SELECT id,tax_profile_id,tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','tax-reviewer','64000000-0000-4000-8000-000000000102'
    FROM public.tax_phase3_schedule_se_reported_facts WHERE recipient='primary' ORDER BY statement_sequence ASC LIMIT 1$$,
  'P0001','Only the latest Schedule SE statement revision can be independently reviewed.','superseded Schedule SE revisions cannot be reviewed'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_independent_reviews(schedule_se_statement_id,tax_profile_id,tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
    SELECT id,tax_profile_id,tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','tax-reviewer','64000000-0000-4000-8000-000000000101'
    FROM public.tax_phase3_schedule_se_reported_facts WHERE recipient='primary' ORDER BY statement_sequence DESC LIMIT 1$$,
  'P0001','A Schedule SE owner cannot independently review their own statement.','owner self-review is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_independent_reviews(schedule_se_statement_id,tax_profile_id,tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
    SELECT id,tax_profile_id,tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','developer-admin','64000000-0000-4000-8000-000000000102'
    FROM public.tax_phase3_schedule_se_reported_facts WHERE recipient='primary' ORDER BY statement_sequence DESC LIMIT 1$$,
  'P0001','Schedule SE review requires the tax-reviewer role assigned by the authenticated review route.','non-reviewer role claim is rejected'
);

SELECT throws_ok($$UPDATE public.tax_phase3_schedule_se_reported_facts SET reported_facts_sha256=repeat('9',64)$$,'P0001','Schedule SE statements and reviews are append-only.','Schedule SE statements cannot be updated');
SELECT throws_ok($$DELETE FROM public.tax_phase3_schedule_se_reported_facts$$,'P0001','Schedule SE statements and reviews are append-only.','Schedule SE statements cannot be deleted');
SELECT throws_ok($$UPDATE public.tax_phase3_schedule_se_independent_reviews SET review_outcome='reviewer_unable_to_reconcile'$$,'P0001','Schedule SE statements and reviews are append-only.','Schedule SE reviews cannot be updated');
SELECT throws_ok($$DELETE FROM public.tax_phase3_schedule_se_independent_reviews$$,'P0001','Schedule SE statements and reviews are append-only.','Schedule SE reviews cannot be deleted');

SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
SET LOCAL ROLE service_role;
INSERT INTO public.tax_return_source_artifacts (
  tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by
)
SELECT tax_profile_id,tax_year,source_document_id,'tax_phase3_schedule_se_reported_facts',id,
  'schedule_se',source_document_sha256,created_by
FROM public.tax_phase3_schedule_se_reported_facts
WHERE tax_profile_id='64000000-0000-4000-8000-000000000201' AND tax_year=2025
ORDER BY statement_sequence ASC LIMIT 1;
SELECT is((SELECT count(*)::integer FROM public.tax_return_source_artifacts
  WHERE source_kind='schedule_se' AND evidence_status='uploaded_needs_review'),1,
  'an exact 2025 Schedule SE statement can receive a review-only source link');
SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts(tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by)
    SELECT tax_profile_id,tax_year,source_document_id,'tax_phase3_schedule_se_reported_facts',id,'schedule_f',source_document_sha256,created_by
    FROM public.tax_phase3_schedule_se_reported_facts WHERE tax_profile_id='64000000-0000-4000-8000-000000000201' AND tax_year=2025 ORDER BY statement_sequence ASC LIMIT 1$$,
  'P0001','Phase 3 statement source category does not match its reported-statement table.','a Schedule SE row cannot use another statement category'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts(tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by)
    SELECT r.tax_profile_id,r.tax_year,'64000000-0000-4000-8000-000000000303','tax_phase3_schedule_se_reported_facts',r.id,'schedule_se',repeat('f',64),r.created_by
    FROM public.tax_phase3_schedule_se_reported_facts r WHERE r.tax_profile_id='64000000-0000-4000-8000-000000000201' AND r.tax_year=2025 ORDER BY r.statement_sequence ASC LIMIT 1$$,
  'P0001','Phase 3 source artifact must bind to the exact owner-year statement and its recorded source document checksum.','a different owner document cannot be linked to a Schedule SE statement'
);
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',true);

SELECT set_config('request.jwt.claims','{"sub":"64000000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_reported_facts),2,'the owner can read their Schedule SE facts');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_independent_reviews),1,'the owner can read the independent Schedule SE review');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"64000000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_reported_facts),0,'another taxpayer cannot read Schedule SE facts');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_independent_reviews),0,'another taxpayer cannot read Schedule SE reviews');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
