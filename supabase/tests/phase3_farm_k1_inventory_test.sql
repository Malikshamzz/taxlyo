CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(36);

CREATE FUNCTION pg_temp.farm_k1_inventory_facts(
  target_year integer,
  target_coverage_status text,
  coverage_document_id uuid,
  coverage_checksum text,
  k1_document_id uuid,
  k1_checksum text,
  target_schema_version text DEFAULT 'phase3-farm-k1-inventory-v2',
  target_code_aq jsonb DEFAULT '{"status":"reported","amountDollars":750}'::jsonb
)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'schemaVersion',target_schema_version,
    'taxYear',target_year,
    'coverageStatus',target_coverage_status,
    'coverageSource',jsonb_build_object(
      'documentId',coverage_document_id,
      'documentSha256',coverage_checksum,
      'pageStart',1,
      'pageEnd',2
    ),
    'entries',CASE WHEN target_coverage_status = 'complete_no_k1s' THEN '[]'::jsonb ELSE jsonb_build_array(
      jsonb_build_object(
        'entryId','53000000-0000-4000-8000-000000000701',
        'partnershipName','North Farm Partnership',
        'partnershipEIN','123456789',
        'partnershipTaxPeriodStart',format('%s-01-01',target_year),
        'partnershipTaxPeriodEnd',format('%s-12-31',target_year),
        'recipient','primary',
        'farmTradeStatus','farm',
        'partnerStatus','general_partner',
        'finalK1',false,
        'amendedK1',false,
        'box14CodeA',jsonb_build_object('status','reported','amountDollars',5000),
        'box14CodeB',jsonb_build_object('status','blank','amountDollars',NULL),
        'box14CodeC',jsonb_build_object('status','unresolved','amountDollars',NULL),
        'source',jsonb_build_object(
          'documentId',k1_document_id,
          'documentSha256',k1_checksum,
          'pageStart',3,
          'pageEnd',4
        )
      ) || CASE WHEN target_schema_version = 'phase3-farm-k1-inventory-v2'
        THEN jsonb_build_object('box20CodeAQ',target_code_aq) ELSE '{}'::jsonb END
    ) END
  );
$$;

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('53000000-0000-4000-8000-000000000101','taos-farm-k1-owner-2024@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb),
  ('53000000-0000-4000-8000-000000000102','taos-farm-k1-owner-2025@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb),
  ('53000000-0000-4000-8000-000000000103','taos-farm-k1-owner-2026@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb),
  ('53000000-0000-4000-8000-000000000104','taos-farm-k1-reviewer@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb),
  ('53000000-0000-4000-8000-000000000105','taos-farm-k1-outsider@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES
  ('53000000-0000-4000-8000-000000000201','53000000-0000-4000-8000-000000000101',2024,'single','CA'),
  ('53000000-0000-4000-8000-000000000202','53000000-0000-4000-8000-000000000102',2025,'single','CA'),
  ('53000000-0000-4000-8000-000000000203','53000000-0000-4000-8000-000000000103',2026,'single','CA');

INSERT INTO public.documents (id,user_id,file_name,file_type,file_size,storage_path,checksum_sha256)
VALUES
  ('53000000-0000-4000-8000-000000000301','53000000-0000-4000-8000-000000000101','coverage-2024.pdf','application/pdf',100,'taos-smoke/farm-k1-coverage-2024.pdf',repeat('a',64)),
  ('53000000-0000-4000-8000-000000000302','53000000-0000-4000-8000-000000000101','k1-2024.pdf','application/pdf',100,'taos-smoke/farm-k1-2024.pdf',repeat('b',64)),
  ('53000000-0000-4000-8000-000000000303','53000000-0000-4000-8000-000000000102','coverage-2025.pdf','application/pdf',100,'taos-smoke/farm-k1-coverage-2025.pdf',repeat('c',64)),
  ('53000000-0000-4000-8000-000000000304','53000000-0000-4000-8000-000000000102','k1-2025.pdf','application/pdf',100,'taos-smoke/farm-k1-2025.pdf',repeat('d',64)),
  ('53000000-0000-4000-8000-000000000305','53000000-0000-4000-8000-000000000103','coverage-2026.pdf','application/pdf',100,'taos-smoke/farm-k1-coverage-2026.pdf',repeat('e',64)),
  ('53000000-0000-4000-8000-000000000306','53000000-0000-4000-8000-000000000103','k1-2026.pdf','application/pdf',100,'taos-smoke/farm-k1-2026.pdf',repeat('f',64));

SELECT ok(to_regclass('public.tax_phase3_farm_k1_inventory_statements') IS NOT NULL,'farm K-1 inventory statement table exists');
SELECT ok(to_regclass('public.tax_phase3_farm_k1_inventory_reviews') IS NOT NULL,'farm K-1 independent review table exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_farm_k1_inventory_statements'::regclass),'inventory statements have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_farm_k1_inventory_reviews'::regclass),'inventory reviews have RLS enabled');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.validate_tax_phase3_farm_k1_inventory_statement()'::regprocedure),'statement validator is SECURITY INVOKER');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.validate_tax_phase3_farm_k1_inventory_review()'::regprocedure),'review validator is SECURITY INVOKER');
SELECT ok(has_table_privilege('authenticated','public.tax_phase3_farm_k1_inventory_statements','SELECT'),'authenticated owners may read under RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.tax_phase3_farm_k1_inventory_statements','INSERT'),'owners cannot bypass the source-verifying API');
SELECT ok(has_table_privilege('service_role','public.tax_phase3_farm_k1_inventory_statements','SELECT,INSERT'),'server can read and append inventory statements');
SELECT ok(NOT has_table_privilege('service_role','public.tax_phase3_farm_k1_inventory_statements','UPDATE,DELETE'),'inventory statements cannot be mutated or deleted');
SELECT ok(has_table_privilege('authenticated','public.tax_phase3_farm_k1_inventory_reviews','SELECT'),'owners may read their review ledger under RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.tax_phase3_farm_k1_inventory_reviews','INSERT'),'owners cannot write independent review rows');
SELECT ok(has_table_privilege('service_role','public.tax_phase3_farm_k1_inventory_reviews','SELECT,INSERT'),'server can read and append independent reviews');
SELECT ok(NOT has_table_privilege('service_role','public.tax_phase3_farm_k1_inventory_reviews','UPDATE,DELETE'),'independent review rows cannot be mutated or deleted');
SELECT is((SELECT count(*)::integer FROM pg_trigger WHERE tgrelid='public.tax_phase3_farm_k1_inventory_statements'::regclass AND NOT tgisinternal),2,'statement validation and append-only triggers exist');
SELECT is((SELECT count(*)::integer FROM pg_trigger WHERE tgrelid='public.tax_phase3_farm_k1_inventory_reviews'::regclass AND NOT tgisinternal),2,'review validation and append-only triggers exist');

SET LOCAL ROLE service_role;
INSERT INTO public.tax_phase3_farm_k1_inventory_statements (
  id,tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by
)
VALUES
  ('53000000-0000-4000-8000-000000000401','53000000-0000-4000-8000-000000000201',2024,
    pg_temp.farm_k1_inventory_facts(2024,'complete_with_k1s','53000000-0000-4000-8000-000000000301',repeat('a',64),'53000000-0000-4000-8000-000000000302',repeat('b',64),'phase3-farm-k1-inventory-v1'),repeat('1',64),repeat('a',64),'53000000-0000-4000-8000-000000000101'),
  ('53000000-0000-4000-8000-000000000402','53000000-0000-4000-8000-000000000202',2025,
    pg_temp.farm_k1_inventory_facts(2025,'complete_with_k1s','53000000-0000-4000-8000-000000000303',repeat('c',64),'53000000-0000-4000-8000-000000000304',repeat('d',64)),repeat('2',64),repeat('c',64),'53000000-0000-4000-8000-000000000102'),
  ('53000000-0000-4000-8000-000000000403','53000000-0000-4000-8000-000000000203',2026,
    pg_temp.farm_k1_inventory_facts(2026,'complete_with_k1s','53000000-0000-4000-8000-000000000305',repeat('e',64),'53000000-0000-4000-8000-000000000306',repeat('f',64)),repeat('3',64),repeat('e',64),'53000000-0000-4000-8000-000000000103');

INSERT INTO public.tax_phase3_farm_k1_inventory_reviews (
  inventory_statement_id,tax_profile_id,tax_year,inventory_facts_sha256,observed_inventory_facts_sha256,
  coverage_document_sha256,review_outcome,reviewer_role,reviewed_by
)
VALUES
  ('53000000-0000-4000-8000-000000000401','53000000-0000-4000-8000-000000000201',2024,repeat('1',64),repeat('1',64),repeat('a',64),'reviewer_matches_source','tax-reviewer','53000000-0000-4000-8000-000000000104'),
  ('53000000-0000-4000-8000-000000000402','53000000-0000-4000-8000-000000000202',2025,repeat('2',64),repeat('2',64),repeat('c',64),'reviewer_matches_source','tax-reviewer','53000000-0000-4000-8000-000000000104'),
  ('53000000-0000-4000-8000-000000000403','53000000-0000-4000-8000-000000000203',2026,repeat('3',64),repeat('3',64),repeat('e',64),'reviewer_matches_source','tax-reviewer','53000000-0000-4000-8000-000000000104');
RESET ROLE;

SELECT is((SELECT count(*)::integer FROM public.tax_phase3_farm_k1_inventory_statements),3,'the exact owner profiles accept 2024, 2025, and 2026 inventories');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_farm_k1_inventory_reviews),3,'different reviewers may append current comparisons across all supported years');

SET LOCAL ROLE service_role;
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_farm_k1_inventory_statements(tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by)
    VALUES ('53000000-0000-4000-8000-000000000202',2025,
      pg_temp.farm_k1_inventory_facts(2025,'complete_with_k1s','53000000-0000-4000-8000-000000000303',repeat('9',64),'53000000-0000-4000-8000-000000000304',repeat('d',64)),repeat('4',64),repeat('9',64),'53000000-0000-4000-8000-000000000102')$$,
  'P0001','Farm Schedule K-1 coverage source must be the exact owner document and checksum.','changed coverage source checksum is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_farm_k1_inventory_statements(tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by)
    VALUES ('53000000-0000-4000-8000-000000000202',2025,
      jsonb_set(pg_temp.farm_k1_inventory_facts(2025,'complete_with_k1s','53000000-0000-4000-8000-000000000303',repeat('c',64),'53000000-0000-4000-8000-000000000304',repeat('d',64)),'{entries,0,box20CodeAQ,amountDollars}','-1'::jsonb),repeat('4',64),repeat('c',64),'53000000-0000-4000-8000-000000000102')$$,
  'P0001','Reported Schedule K-1 amounts must be safe whole-dollar integers; box 20 code AQ must not be negative.','negative box 20 code AQ is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_farm_k1_inventory_statements(tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by)
    VALUES ('53000000-0000-4000-8000-000000000202',2025,
      jsonb_set(pg_temp.farm_k1_inventory_facts(2025,'complete_with_k1s','53000000-0000-4000-8000-000000000303',repeat('c',64),'53000000-0000-4000-8000-000000000304',repeat('d',64)),'{entries}',jsonb_build_array((pg_temp.farm_k1_inventory_facts(2025,'complete_with_k1s','53000000-0000-4000-8000-000000000303',repeat('c',64),'53000000-0000-4000-8000-000000000304',repeat('d',64))->'entries'->0) - 'box20CodeAQ')),
      repeat('4',64),repeat('c',64),'53000000-0000-4000-8000-000000000102')$$,
  'P0001','Farm Schedule K-1 entry has an invalid source, identity, or tax-period shape.','v2 requires explicit box 20 code AQ status'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_farm_k1_inventory_statements(tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by)
    VALUES ('53000000-0000-4000-8000-000000000202',2025,
      jsonb_set(pg_temp.farm_k1_inventory_facts(2025,'complete_with_k1s','53000000-0000-4000-8000-000000000303',repeat('c',64),'53000000-0000-4000-8000-000000000304',repeat('d',64)),'{schemaVersion}','null'::jsonb),repeat('4',64),repeat('c',64),'53000000-0000-4000-8000-000000000102')$$,
  'P0001','Farm Schedule K-1 inventory does not match a strict year-bound v1 or v2 contract.','null schema version is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_farm_k1_inventory_statements(tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by)
    VALUES ('53000000-0000-4000-8000-000000000202',2025,
      jsonb_set(pg_temp.farm_k1_inventory_facts(2025,'complete_with_k1s','53000000-0000-4000-8000-000000000303',repeat('c',64),'53000000-0000-4000-8000-000000000304',repeat('d',64)),'{coverageStatus}','"complete_no_k1s"'::jsonb),repeat('4',64),repeat('c',64),'53000000-0000-4000-8000-000000000102')$$,
  'P0001','A complete farm Schedule K-1 inventory must explicitly contain one or more K-1s, or explicitly contain none.','no-K-1 declaration cannot include K-1 entries'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_farm_k1_inventory_statements(tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by)
    VALUES ('53000000-0000-4000-8000-000000000202',2025,
      pg_temp.farm_k1_inventory_facts(2025,'complete_with_k1s','53000000-0000-4000-8000-000000000301',repeat('a',64),'53000000-0000-4000-8000-000000000304',repeat('d',64)),repeat('4',64),repeat('a',64),'53000000-0000-4000-8000-000000000102')$$,
  'P0001','Farm Schedule K-1 coverage source must be the exact owner document and checksum.','another taxpayer coverage document is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_farm_k1_inventory_reviews(inventory_statement_id,tax_profile_id,tax_year,inventory_facts_sha256,observed_inventory_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by)
    VALUES ('53000000-0000-4000-8000-000000000402','53000000-0000-4000-8000-000000000202',2025,repeat('2',64),repeat('2',64),repeat('c',64),'reviewer_matches_source','tax-reviewer','53000000-0000-4000-8000-000000000102')$$,
  'P0001','Farm Schedule K-1 inventory review must bind to the exact current owner statement and a different tax reviewer.','a taxpayer cannot review their own inventory'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_farm_k1_inventory_reviews(inventory_statement_id,tax_profile_id,tax_year,inventory_facts_sha256,observed_inventory_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by)
    VALUES ((SELECT id FROM public.tax_phase3_farm_k1_inventory_statements WHERE tax_profile_id='53000000-0000-4000-8000-000000000202' ORDER BY statement_sequence DESC LIMIT 1),'53000000-0000-4000-8000-000000000202',2025,(SELECT inventory_facts_sha256 FROM public.tax_phase3_farm_k1_inventory_statements WHERE tax_profile_id='53000000-0000-4000-8000-000000000202' ORDER BY statement_sequence DESC LIMIT 1),repeat('9',64),repeat('c',64),'reviewer_matches_source','tax-reviewer','53000000-0000-4000-8000-000000000104')$$,
  '23514','new row for relation "tax_phase3_farm_k1_inventory_reviews" violates check constraint "tax_phase3_farm_k1_inventory_review_observation_ck"','match review requires identical observation digest'
);

INSERT INTO public.tax_phase3_farm_k1_inventory_statements(tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256,coverage_document_sha256,created_by)
VALUES ('53000000-0000-4000-8000-000000000202',2025,
  pg_temp.farm_k1_inventory_facts(2025,'complete_with_k1s','53000000-0000-4000-8000-000000000303',repeat('c',64),'53000000-0000-4000-8000-000000000304',repeat('d',64)),repeat('4',64),repeat('c',64),'53000000-0000-4000-8000-000000000102');
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_farm_k1_inventory_reviews(inventory_statement_id,tax_profile_id,tax_year,inventory_facts_sha256,observed_inventory_facts_sha256,coverage_document_sha256,review_outcome,reviewer_role,reviewed_by)
    VALUES ('53000000-0000-4000-8000-000000000402','53000000-0000-4000-8000-000000000202',2025,repeat('2',64),repeat('2',64),repeat('c',64),'reviewer_matches_source','tax-reviewer','53000000-0000-4000-8000-000000000104')$$,
  'P0001','Farm Schedule K-1 inventory review must bind to the exact current owner statement and a different tax reviewer.','review of a superseded inventory revision is rejected'
);
RESET ROLE;
SELECT throws_ok($$UPDATE public.tax_phase3_farm_k1_inventory_statements SET inventory_facts_sha256=repeat('9',64) WHERE id='53000000-0000-4000-8000-000000000401'$$,'P0001','Farm Schedule K-1 inventory statements and reviews are append-only.','inventory statement cannot be updated');
SELECT throws_ok($$DELETE FROM public.tax_phase3_farm_k1_inventory_statements WHERE id='53000000-0000-4000-8000-000000000401'$$,'P0001','Farm Schedule K-1 inventory statements and reviews are append-only.','inventory statement cannot be deleted');
SELECT throws_ok($$UPDATE public.tax_phase3_farm_k1_inventory_reviews SET review_outcome='reviewer_unable_to_reconcile' WHERE inventory_statement_id='53000000-0000-4000-8000-000000000401'$$,'P0001','Farm Schedule K-1 inventory statements and reviews are append-only.','independent K-1 review cannot be updated');
SELECT throws_ok($$DELETE FROM public.tax_phase3_farm_k1_inventory_reviews WHERE inventory_statement_id='53000000-0000-4000-8000-000000000401'$$,'P0001','Farm Schedule K-1 inventory statements and reviews are append-only.','independent K-1 review cannot be deleted');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"53000000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_farm_k1_inventory_statements WHERE id='53000000-0000-4000-8000-000000000401'),1,'the taxpayer can read their 2024 K-1 inventory');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_farm_k1_inventory_reviews WHERE inventory_statement_id='53000000-0000-4000-8000-000000000401'),1,'the taxpayer can read the independent K-1 review');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_farm_k1_inventory_statements WHERE id='53000000-0000-4000-8000-000000000402'),0,'the taxpayer cannot read another owner inventory');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"53000000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_farm_k1_inventory_statements WHERE id='53000000-0000-4000-8000-000000000401'),0,'another taxpayer cannot read the owner inventory');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_farm_k1_inventory_reviews WHERE inventory_statement_id='53000000-0000-4000-8000-000000000401'),0,'another taxpayer cannot read the owner review');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
