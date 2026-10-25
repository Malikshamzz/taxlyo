CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(43);

CREATE FUNCTION pg_temp.schedule_se_history_facts(
  target_year integer,
  history_year integer,
  facts_recipient text DEFAULT 'primary',
  section_override text DEFAULT NULL,
  line2_value text DEFAULT 'reported'
)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'schemaVersion','schedule-se-optional-method-history-v2',
    'taxYear',target_year,
    'recipient',facts_recipient,
    'historyTaxYear',history_year,
    'historyCoverageStartTaxYear',1990,
    'formAuthorityId',a.authority_id,
    'formAuthoritySha256',a.form_sha256,
    'scheduleSEFiled','filed',
    'sourceCoverage','schedule_se',
    'scheduleSESection',COALESCE(section_override,CASE WHEN a.form_section_layout='single_long' THEN 'single' ELSE 'long' END),
    'actualNetEarningsLine',CASE
      WHEN COALESCE(section_override,CASE WHEN a.form_section_layout='single_long' THEN 'single' ELSE 'long' END)='short' THEN '4'
      ELSE '4a'
    END,
    'actualNetEarningsDollars',27705,
    'line2Status',line2_value
  )
  FROM public.tax_phase3_schedule_se_history_form_authorities a
  WHERE a.tax_year=history_year;
$$;

INSERT INTO auth.users (id,email,aud,role,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('65000000-0000-4000-8000-000000000101','taos-se-history-owner@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb),
  ('65000000-0000-4000-8000-000000000102','taos-se-history-reviewer@example.test','authenticated','authenticated','{"role":"tax-reviewer"}'::jsonb,'{}'::jsonb),
  ('65000000-0000-4000-8000-000000000103','taos-se-history-outsider@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb);

INSERT INTO public.tax_profiles (id,user_id,tax_year,filing_status,primary_state_code)
VALUES ('65000000-0000-4000-8000-000000000201','65000000-0000-4000-8000-000000000101',2025,'single','CA');

INSERT INTO public.documents (id,user_id,file_name,file_type,file_size,storage_path,checksum_sha256)
VALUES
  ('65000000-0000-4000-8000-000000000301','65000000-0000-4000-8000-000000000101','schedule-se-history.pdf','application/pdf',100,'taos-smoke/schedule-se-history.pdf',repeat('a',64)),
  ('65000000-0000-4000-8000-000000000302','65000000-0000-4000-8000-000000000103','outsider.pdf','application/pdf',100,'taos-smoke/outsider.pdf',repeat('b',64)),
  ('65000000-0000-4000-8000-000000000303','65000000-0000-4000-8000-000000000101','schedule-se-history-other.pdf','application/pdf',100,'taos-smoke/schedule-se-history-other.pdf',repeat('f',64));

SELECT ok(to_regclass('public.tax_phase3_schedule_se_history_form_authorities') IS NOT NULL,'annual IRS Schedule SE authority table exists');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_history_form_authorities),36,'annual IRS form authorities cover 1990 through 2025');
SELECT is((SELECT form_section_layout FROM public.tax_phase3_schedule_se_history_form_authorities WHERE tax_year=1990),'short_and_long','1990 authority records separate short and long layouts');
SELECT is((SELECT form_section_layout FROM public.tax_phase3_schedule_se_history_form_authorities WHERE tax_year=2021),'single_long','2021 authority records the single long layout');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_schedule_se_optional_method_history'::regclass),'history statements have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_schedule_se_optional_method_history_reviews'::regclass),'history reviews have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_schedule_se_history_form_authorities'::regclass),'annual authorities have RLS enabled');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.validate_tax_phase3_schedule_se_optional_method_history()'::regprocedure),'history validator is SECURITY INVOKER');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.validate_tax_phase3_schedule_se_optional_method_history_review()'::regprocedure),'history review validator is SECURITY INVOKER');
SELECT ok(has_table_privilege('authenticated','public.tax_phase3_schedule_se_optional_method_history','SELECT'),'owners may read history subject to RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.tax_phase3_schedule_se_optional_method_history','INSERT'),'owners cannot bypass the authenticated history route');
SELECT ok(NOT has_table_privilege('authenticated','public.tax_phase3_schedule_se_history_form_authorities','SELECT'),'annual authority table is not directly exposed to authenticated users');
SELECT ok(has_table_privilege('service_role','public.tax_phase3_schedule_se_history_form_authorities','SELECT'),'server may read annual authorities');
SELECT ok(NOT has_table_privilege('service_role','public.tax_phase3_schedule_se_history_form_authorities','INSERT'),'annual IRS authorities cannot be changed through the application service role');

INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,pg_temp.schedule_se_history_facts(2025,2024),repeat('c',64),'65000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_optional_method_history),1,'a source-bound 2024 single-layout history row is accepted');

INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
VALUES ('65000000-0000-4000-8000-000000000201',2025,1990,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,pg_temp.schedule_se_history_facts(2025,1990,'primary','short','blank'),repeat('d',64),'65000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_optional_method_history),2,'a 1990 short-form line 4 history row is accepted');

INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
VALUES ('65000000-0000-4000-8000-000000000201',2025,2023,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,pg_temp.schedule_se_history_facts(2025,2023,'primary',NULL,'skipped'),repeat('e',64),'65000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_optional_method_history),3,'a skipped line 2 is retained as reported nonfarm method evidence');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,pg_temp.schedule_se_history_facts(2025,2025),repeat('f',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE optional-method history must refer to a year before the target tax year.','history cannot be from the target year'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,pg_temp.schedule_se_history_facts(2025,2024,'primary','long'),repeat('f',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Filed Schedule SE history must use the correct annual section, line 4/4a, source coverage, and line 2 status.','wrong annual form section is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule_se_history_facts(2025,2024),'{actualNetEarningsLine}','"4"'),repeat('f',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Filed Schedule SE history must use the correct annual section, line 4/4a, source coverage, and line 2 status.','wrong annual actual-earnings line is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('b',64),1,2,pg_temp.schedule_se_history_facts(2025,2024),repeat('f',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE optional-method history must use the exact owner document and checksum.','history cannot cite another checksum or owner document'
);

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,pg_temp.schedule_se_history_facts(2025,2024) || jsonb_build_object('extra','not allowed'),repeat('f',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE history must use the strict v2 annual-layout contract and the retained evidence range beginning in 1990.','extra history facts are rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule_se_history_facts(2025,2024),'{formAuthoritySha256}',to_jsonb(repeat('f',64))),repeat('f',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule SE history row must bind to the exact retained annual IRS form authority.','wrong annual authority hash is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,
      pg_temp.schedule_se_history_facts(2025,2024) || jsonb_build_object('scheduleSEFiled','not_filed','sourceCoverage','schedule_se','scheduleSESection','not_applicable','actualNetEarningsLine','not_applicable','actualNetEarningsDollars',NULL,'line2Status','not_applicable'),repeat('f',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','No Schedule SE can be recorded only from a complete filed return; earnings remain unknown for that year.','no-Schedule-SE row requires complete return coverage'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,
      pg_temp.schedule_se_history_facts(2025,2024) || jsonb_build_object('scheduleSEFiled','not_filed','sourceCoverage','complete_return','scheduleSESection','not_applicable','actualNetEarningsLine','not_applicable','line2Status','not_applicable'),repeat('f',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','No Schedule SE can be recorded only from a complete filed return; earnings remain unknown for that year.','nonfiled return cannot fabricate actual earnings'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule_se_history_facts(2025,2024),'{actualNetEarningsDollars}','90071992547410'),repeat('f',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Reported actual earnings must be a safe signed whole-dollar line 4 or line 4a amount whose cents conversion remains exact.','actual earnings are bounded to exact cents conversion'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,pg_temp.schedule_se_history_facts(2025,2024),repeat('f',64),'65000000-0000-4000-8000-000000000103')$$,
  'P0001','Schedule SE optional-method history must belong to the exact owner and target tax-year profile.','another creator cannot write into the owner profile'
);

INSERT INTO public.tax_phase3_schedule_se_optional_method_history_reviews(history_statement_id,tax_profile_id,tax_year,history_tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
SELECT id,tax_profile_id,tax_year,history_tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','tax-reviewer','65000000-0000-4000-8000-000000000102'
FROM public.tax_phase3_schedule_se_optional_method_history WHERE tax_profile_id='65000000-0000-4000-8000-000000000201' AND history_tax_year=2024;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_optional_method_history_reviews),1,'a separate reviewer can append a digest-matched annual source comparison');

INSERT INTO public.tax_phase3_schedule_se_optional_method_history(tax_profile_id,tax_year,history_tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
VALUES ('65000000-0000-4000-8000-000000000201',2025,2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,pg_temp.schedule_se_history_facts(2025,2024),repeat('9',64),'65000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_optional_method_history WHERE history_tax_year=2024),2,'a corrected annual history statement supersedes without replacing the original');
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history_reviews(history_statement_id,tax_profile_id,tax_year,history_tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
    SELECT id,tax_profile_id,tax_year,history_tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','tax-reviewer','65000000-0000-4000-8000-000000000102'
    FROM public.tax_phase3_schedule_se_optional_method_history WHERE history_tax_year=2024 ORDER BY statement_sequence ASC LIMIT 1$$,
  'P0001','Only the latest Schedule SE history revision for this year and recipient can be reviewed.','superseded annual statements cannot be reviewed'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history_reviews(history_statement_id,tax_profile_id,tax_year,history_tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
    SELECT id,tax_profile_id,tax_year,history_tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','tax-reviewer','65000000-0000-4000-8000-000000000101'
    FROM public.tax_phase3_schedule_se_optional_method_history WHERE history_tax_year=2024 ORDER BY statement_sequence DESC LIMIT 1$$,
  'P0001','A Schedule SE optional-method history owner cannot independently review their own statement.','owner self-review is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule_se_optional_method_history_reviews(history_statement_id,tax_profile_id,tax_year,history_tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
    SELECT id,tax_profile_id,tax_year,history_tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','developer-admin','65000000-0000-4000-8000-000000000102'
    FROM public.tax_phase3_schedule_se_optional_method_history WHERE history_tax_year=2024 ORDER BY statement_sequence DESC LIMIT 1$$,
  'P0001','Schedule SE optional-method history review requires the tax-reviewer role assigned by the authenticated route.','unapproved reviewer role is rejected'
);

SELECT throws_ok($$UPDATE public.tax_phase3_schedule_se_optional_method_history SET reported_facts_sha256=repeat('8',64)$$,'P0001','Schedule SE optional-method history statements and reviews are append-only.','history statements cannot be updated');
SELECT throws_ok($$DELETE FROM public.tax_phase3_schedule_se_optional_method_history$$,'P0001','Schedule SE optional-method history statements and reviews are append-only.','history statements cannot be deleted');
SELECT throws_ok($$UPDATE public.tax_phase3_schedule_se_optional_method_history_reviews SET review_outcome='reviewer_unable_to_reconcile'$$,'P0001','Schedule SE optional-method history statements and reviews are append-only.','history reviews cannot be updated');
SELECT throws_ok($$DELETE FROM public.tax_phase3_schedule_se_optional_method_history_reviews$$,'P0001','Schedule SE optional-method history statements and reviews are append-only.','history reviews cannot be deleted');

SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
SET LOCAL ROLE service_role;
INSERT INTO public.tax_return_source_artifacts (
  tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by
)
SELECT tax_profile_id,tax_year,source_document_id,'tax_phase3_schedule_se_optional_method_history',id,
  'schedule_se_optional_method_history',source_document_sha256,created_by
FROM public.tax_phase3_schedule_se_optional_method_history
WHERE tax_profile_id='65000000-0000-4000-8000-000000000201' AND history_tax_year=2024
ORDER BY statement_sequence ASC LIMIT 1;
SELECT is((SELECT count(*)::integer FROM public.tax_return_source_artifacts
  WHERE source_kind='schedule_se_optional_method_history' AND evidence_status='uploaded_needs_review'),1,
  'an exact 2025 Schedule SE history statement can receive a review-only source link');
SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts(tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by)
    SELECT tax_profile_id,tax_year,source_document_id,'tax_phase3_schedule_se_optional_method_history',id,'schedule_se',source_document_sha256,created_by
    FROM public.tax_phase3_schedule_se_optional_method_history WHERE tax_profile_id='65000000-0000-4000-8000-000000000201' AND history_tax_year=2024 ORDER BY statement_sequence ASC LIMIT 1$$,
  'P0001','Phase 3 statement source category does not match its reported-statement table.','a history row cannot use another statement category'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts(tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by)
    SELECT r.tax_profile_id,r.tax_year,'65000000-0000-4000-8000-000000000303','tax_phase3_schedule_se_optional_method_history',r.id,'schedule_se_optional_method_history',repeat('f',64),r.created_by
    FROM public.tax_phase3_schedule_se_optional_method_history r WHERE r.tax_profile_id='65000000-0000-4000-8000-000000000201' AND r.history_tax_year=2024 ORDER BY r.statement_sequence ASC LIMIT 1$$,
  'P0001','Phase 3 source artifact must bind to the exact owner-year statement and its recorded source document checksum.','a different owner document cannot be linked to a history statement'
);
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',true);

SELECT set_config('request.jwt.claims','{"sub":"65000000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_optional_method_history),4,'the owner can read their source history statements');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_optional_method_history_reviews),1,'the owner can read the independent annual review');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"65000000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_optional_method_history),0,'another taxpayer cannot read annual history statements');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule_se_optional_method_history_reviews),0,'another taxpayer cannot read annual history reviews');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
