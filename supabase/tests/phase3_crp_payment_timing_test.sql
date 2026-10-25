CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(23);

CREATE FUNCTION pg_temp.crp_payment_facts(
  target_year integer,
  target_coverage_status text,
  coverage_document_id uuid,
  coverage_checksum text,
  payment_document_id uuid,
  payment_checksum text,
  benefit_document_id uuid,
  benefit_checksum text,
  include_event boolean DEFAULT true,
  event_benefit_status text DEFAULT 'receiving_retirement'
)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'schemaVersion','phase3-crp-payment-timing-v1',
    'taxYear',target_year,
    'coverageStatus',target_coverage_status,
    'coverageSource',jsonb_build_object(
      'documentId',coverage_document_id,
      'documentSha256',coverage_checksum,
      'pageStart',1,
      'pageEnd',2
    ),
    'events',CASE WHEN NOT include_event THEN '[]'::jsonb ELSE jsonb_build_array(
      jsonb_build_object(
        'eventId','64000000-0000-4000-8000-000000000004',
        'sourceKind','schedule_f_line4b',
        'sourceRecordId','64000000-0000-4000-8000-000000000006',
        'recipient','primary',
        'dateReceived',jsonb_build_object('status','reported','value',format('%s-02-15',target_year)),
        'amount',jsonb_build_object('status','reported','amountCents',125000),
        'benefitStatusAtReceipt',event_benefit_status,
        'paymentSource',jsonb_build_object(
          'documentId',payment_document_id,
          'documentSha256',payment_checksum,
          'pageStart',3,
          'pageEnd',4
        ),
        'benefitStatusSource',CASE WHEN event_benefit_status = 'unresolved' THEN NULL ELSE jsonb_build_object(
          'documentId',benefit_document_id,
          'documentSha256',benefit_checksum,
          'pageStart',5,
          'pageEnd',6
        ) END
      )
    ) END
  );
$$;

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('64000000-0000-4000-8000-000000000101','taos-crp-owner@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb),
  ('64000000-0000-4000-8000-000000000102','taos-crp-reviewer@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb),
  ('64000000-0000-4000-8000-000000000103','taos-crp-outsider@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES ('64000000-0000-4000-8000-000000000201','64000000-0000-4000-8000-000000000101',2025,'single','CA');

INSERT INTO public.documents (id,user_id,file_name,file_type,file_size,storage_path,checksum_sha256)
VALUES
  ('64000000-0000-4000-8000-000000000301','64000000-0000-4000-8000-000000000101','coverage.pdf','application/pdf',100,'taos-smoke/crp-coverage.pdf',repeat('a',64)),
  ('64000000-0000-4000-8000-000000000302','64000000-0000-4000-8000-000000000101','payment.pdf','application/pdf',100,'taos-smoke/crp-payment.pdf',repeat('b',64)),
  ('64000000-0000-4000-8000-000000000303','64000000-0000-4000-8000-000000000101','benefit.pdf','application/pdf',100,'taos-smoke/crp-benefit.pdf',repeat('c',64));

SELECT ok(to_regclass('public.tax_phase3_crp_payment_timing_statements') IS NOT NULL,'CRP timing statements table exists');
SELECT ok(to_regclass('public.tax_phase3_crp_payment_timing_reviews') IS NOT NULL,'CRP timing reviews table exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_crp_payment_timing_statements'::regclass),'CRP timing statements have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_crp_payment_timing_reviews'::regclass),'CRP timing reviews have RLS enabled');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.validate_tax_phase3_crp_payment_timing_statement()'::regprocedure),'statement validator is SECURITY INVOKER');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.validate_tax_phase3_crp_payment_timing_review()'::regprocedure),'review validator is SECURITY INVOKER');

INSERT INTO public.tax_phase3_crp_payment_timing_statements(tax_profile_id,tax_year,payment_facts,payment_facts_sha256,coverage_document_sha256,created_by)
VALUES ('64000000-0000-4000-8000-000000000201',2025,
  pg_temp.crp_payment_facts(2025,'complete_with_payments','64000000-0000-4000-8000-000000000301',repeat('a',64),'64000000-0000-4000-8000-000000000302',repeat('b',64),'64000000-0000-4000-8000-000000000303',repeat('c',64)),
  repeat('4',64),repeat('a',64),'64000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_crp_payment_timing_statements WHERE tax_profile_id='64000000-0000-4000-8000-000000000201'),1,'valid dated CRP event with owner-bound payment and benefit sources is accepted');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_crp_payment_timing_statements(tax_profile_id,tax_year,payment_facts,payment_facts_sha256,coverage_document_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2025,
      jsonb_set(pg_temp.crp_payment_facts(2025,'complete_with_payments','64000000-0000-4000-8000-000000000301',repeat('a',64),'64000000-0000-4000-8000-000000000302',repeat('b',64),'64000000-0000-4000-8000-000000000303',repeat('c',64)), '{events,0,benefitStatusSource}', 'null'::jsonb),
      repeat('5',64),repeat('a',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','A reported Social Security benefit status requires a linked source document.','a resolved benefit status cannot omit source evidence'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_crp_payment_timing_statements(tax_profile_id,tax_year,payment_facts,payment_facts_sha256,coverage_document_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2024,
      pg_temp.crp_payment_facts(2024,'complete_with_payments','64000000-0000-4000-8000-000000000301',repeat('a',64),'64000000-0000-4000-8000-000000000302',repeat('b',64),'64000000-0000-4000-8000-000000000303',repeat('c',64)),
      repeat('5',64),repeat('a',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','CRP payment timing facts must belong to the exact owner and tax-year profile.','facts cannot cross tax years'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_crp_payment_timing_statements(tax_profile_id,tax_year,payment_facts,payment_facts_sha256,coverage_document_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2025,
      pg_temp.crp_payment_facts(2025,'complete_no_payments','64000000-0000-4000-8000-000000000301',repeat('a',64),'64000000-0000-4000-8000-000000000302',repeat('b',64),'64000000-0000-4000-8000-000000000303',repeat('c',64)),
      repeat('5',64),repeat('a',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','CRP payment coverage status must agree with the recorded event inventory.','no-payment attestation cannot contain an event'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_crp_payment_timing_statements(tax_profile_id,tax_year,payment_facts,payment_facts_sha256,coverage_document_sha256,created_by)
    VALUES ('64000000-0000-4000-8000-000000000201',2025,
      pg_temp.crp_payment_facts(2025,'complete_with_payments','64000000-0000-4000-8000-000000000301',repeat('a',64),'64000000-0000-4000-8000-000000000302',repeat('d',64),'64000000-0000-4000-8000-000000000303',repeat('c',64)),
      repeat('5',64),repeat('a',64),'64000000-0000-4000-8000-000000000101')$$,
  'P0001','CRP payment source document must be owned by the taxpayer and match its stored checksum.','payment evidence checksum must be current'
);

INSERT INTO public.tax_phase3_crp_payment_timing_statements(tax_profile_id,tax_year,payment_facts,payment_facts_sha256,coverage_document_sha256,created_by)
VALUES ('64000000-0000-4000-8000-000000000201',2025,
  pg_temp.crp_payment_facts(2025,'complete_no_payments','64000000-0000-4000-8000-000000000301',repeat('a',64),'64000000-0000-4000-8000-000000000302',repeat('b',64),'64000000-0000-4000-8000-000000000303',repeat('c',64),false),
  repeat('6',64),repeat('a',64),'64000000-0000-4000-8000-000000000101');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_crp_payment_timing_reviews(payment_timing_statement_id,tax_profile_id,tax_year,payment_facts_sha256,observed_payment_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by)
    VALUES ((SELECT id FROM public.tax_phase3_crp_payment_timing_statements ORDER BY statement_sequence DESC LIMIT 1),'64000000-0000-4000-8000-000000000201',2025,repeat('6',64),repeat('6',64),repeat('a',64),'reviewer_matches_source','tax-reviewer','64000000-0000-4000-8000-000000000101')$$,
  'P0001','CRP payment timing review must match the latest owner statement and cannot be self-reviewed.','owner cannot independently review their own CRP evidence'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_crp_payment_timing_reviews(payment_timing_statement_id,tax_profile_id,tax_year,payment_facts_sha256,observed_payment_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by)
    VALUES ((SELECT id FROM public.tax_phase3_crp_payment_timing_statements ORDER BY statement_sequence DESC LIMIT 1),'64000000-0000-4000-8000-000000000201',2025,repeat('6',64),repeat('7',64),repeat('a',64),'reviewer_matches_source','tax-reviewer','64000000-0000-4000-8000-000000000102')$$,
  'P0001','CRP payment timing reviewer outcome does not match its independent observation.','review outcome requires digest-consistent evidence'
);
INSERT INTO public.tax_phase3_crp_payment_timing_reviews(payment_timing_statement_id,tax_profile_id,tax_year,payment_facts_sha256,observed_payment_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by)
VALUES ((SELECT id FROM public.tax_phase3_crp_payment_timing_statements ORDER BY statement_sequence DESC LIMIT 1),'64000000-0000-4000-8000-000000000201',2025,repeat('6',64),repeat('6',64),repeat('a',64),'reviewer_matches_source','tax-reviewer','64000000-0000-4000-8000-000000000102');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_crp_payment_timing_reviews),1,'different tax reviewer can append a matching complete no-payment observation');

INSERT INTO public.tax_phase3_crp_payment_timing_statements(tax_profile_id,tax_year,payment_facts,payment_facts_sha256,coverage_document_sha256,created_by)
VALUES ('64000000-0000-4000-8000-000000000201',2025,
  pg_temp.crp_payment_facts(2025,'complete_no_payments','64000000-0000-4000-8000-000000000301',repeat('a',64),'64000000-0000-4000-8000-000000000302',repeat('b',64),'64000000-0000-4000-8000-000000000303',repeat('c',64),false),
  repeat('7',64),repeat('a',64),'64000000-0000-4000-8000-000000000101');
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_crp_payment_timing_reviews(payment_timing_statement_id,tax_profile_id,tax_year,payment_facts_sha256,observed_payment_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by)
    VALUES ((SELECT id FROM public.tax_phase3_crp_payment_timing_statements ORDER BY statement_sequence ASC LIMIT 1),'64000000-0000-4000-8000-000000000201',2025,repeat('6',64),repeat('6',64),repeat('a',64),'reviewer_matches_source','tax-reviewer','64000000-0000-4000-8000-000000000102')$$,
  'P0001','CRP payment timing review must match the latest owner statement and cannot be self-reviewed.','review of a superseded CRP timing revision is rejected'
);

SELECT throws_ok($$UPDATE public.tax_phase3_crp_payment_timing_statements SET payment_facts_sha256=repeat('9',64)$$,'P0001','Phase 3 CRP payment timing evidence is append-only.','CRP timing statements cannot be updated');
SELECT throws_ok($$DELETE FROM public.tax_phase3_crp_payment_timing_statements$$,'P0001','Phase 3 CRP payment timing evidence is append-only.','CRP timing statements cannot be deleted');
SELECT throws_ok($$UPDATE public.tax_phase3_crp_payment_timing_reviews SET review_outcome='reviewer_unable_to_reconcile'$$,'P0001','Phase 3 CRP payment timing reviews are append-only.','CRP timing reviews cannot be updated');
SELECT throws_ok($$DELETE FROM public.tax_phase3_crp_payment_timing_reviews$$,'P0001','Phase 3 CRP payment timing reviews are append-only.','CRP timing reviews cannot be deleted');

SELECT set_config('request.jwt.claims','{"sub":"64000000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_crp_payment_timing_statements),3,'the taxpayer can read their CRP timing statements');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_crp_payment_timing_reviews),1,'the taxpayer can read their independent CRP timing review');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"64000000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_crp_payment_timing_statements),0,'another taxpayer cannot read CRP timing statements');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_crp_payment_timing_reviews),0,'another taxpayer cannot read CRP timing reviews');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
