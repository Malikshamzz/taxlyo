CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(55);

CREATE FUNCTION pg_temp.schedule1_part_i_facts(target_year integer)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'schemaVersion','schedule1-part-i-reported-facts-v4',
    'taxYear',target_year,
    'recipient','primary',
    'reportedLineAmounts',(SELECT jsonb_object_agg(line,jsonb_build_object('status','blank','amountDollars',NULL))
      FROM unnest(ARRAY[
        '1','2a','3','4','5','6','7',
        '8a','8b','8c','8d','8e','8f','8g','8h','8i','8j','8k','8l','8m','8n','8o','8p','8q','8r','8s','8t','8u','8v','8z',
        '9','10'
      ]) line),
    'reportedLineAdjustments',(SELECT jsonb_object_agg(line,jsonb_build_object('status','blank','amountDollars',NULL))
      FROM unnest(ARRAY[
        '11','12','13','14','15','16','17','18','19a','20','21','23',
        '24a','24b','24c','24d','24e','24f','24g','24h','24i','24j','24k','24z','25','26'
      ]) line),
    'form1099KErrorOrPersonalLossAmount',jsonb_build_object('status','unresolved','amountDollars',NULL),
    'line2bAgreementDate',jsonb_build_object('status','unresolved','date',NULL),
    'line4FormIndicators',CASE WHEN target_year = 2024
      THEN jsonb_build_object('formLayout','no_form_check_boxes_2024')
      ELSE jsonb_build_object('formLayout','form_check_boxes_2025_2026','form4797',jsonb_build_object('status','unresolved'),'form4684',jsonb_build_object('status','unresolved')) END,
    'line7UnemploymentRepaymentIndicator',CASE WHEN target_year = 2024
      THEN jsonb_build_object('formLayout','no_repaid_overpayment_checkbox_2024')
      WHEN target_year = 2025
      THEN jsonb_build_object('formLayout','repaid_overpayment_checkbox_2025','repaidOverpayment',jsonb_build_object('status','unresolved'))
      ELSE jsonb_build_object('formLayout','repaid_overpayment_checkbox_2026_draft','repaidOverpayment',jsonb_build_object('status','unresolved')) END,
    'line8zDescriptions',jsonb_build_object('status','unresolved','entries','[]'::jsonb),
    'line14MovingExpenseIndicator',CASE WHEN target_year = 2024
      THEN jsonb_build_object('formLayout','no_storage_only_checkbox_2024')
      WHEN target_year = 2025 THEN jsonb_build_object('formLayout','storage_only_checkbox_2025','storageOnly',jsonb_build_object('status','unresolved'))
      ELSE jsonb_build_object('formLayout','storage_only_checkbox_2026_draft','storageOnly',jsonb_build_object('status','unresolved')) END,
    'line19bRecipientSsnStatus',jsonb_build_object('status','unresolved'),
    'line19cAgreementDate',jsonb_build_object('status','unresolved','date',NULL),
    'line20MfsLivedApartIndicator',CASE WHEN target_year = 2024
      THEN jsonb_build_object('formLayout','no_mfs_lived_apart_checkbox_2024')
      ELSE jsonb_build_object('formLayout','mfs_lived_apart_checkbox_2025_2026','livedApartAllYear',jsonb_build_object('status','unresolved')) END,
    'line24zDescriptions',jsonb_build_object('status','unresolved','entries','[]'::jsonb)
  );
$$;

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('65000000-0000-4000-8000-000000000101','taos-schedule1-owner@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb),
  ('65000000-0000-4000-8000-000000000102','taos-schedule1-reviewer@example.test','authenticated','authenticated','{"role":"tax-reviewer"}'::jsonb,'{}'::jsonb),
  ('65000000-0000-4000-8000-000000000103','taos-schedule1-outsider@example.test','authenticated','authenticated','{}'::jsonb,'{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES
  ('65000000-0000-4000-8000-000000000201','65000000-0000-4000-8000-000000000101',2025,'single','CA'),
  ('65000000-0000-4000-8000-000000000202','65000000-0000-4000-8000-000000000101',2024,'single','CA'),
  ('65000000-0000-4000-8000-000000000203','65000000-0000-4000-8000-000000000101',2026,'single','CA');

INSERT INTO public.documents (id,user_id,file_name,file_type,file_size,storage_path,checksum_sha256)
VALUES
  ('65000000-0000-4000-8000-000000000301','65000000-0000-4000-8000-000000000101','schedule1.pdf','application/pdf',100,'taos-smoke/schedule1.pdf',repeat('a',64)),
  ('65000000-0000-4000-8000-000000000302','65000000-0000-4000-8000-000000000103','outsider.pdf','application/pdf',100,'taos-smoke/schedule1-outsider.pdf',repeat('b',64)),
  ('65000000-0000-4000-8000-000000000303','65000000-0000-4000-8000-000000000101','schedule1-2024.pdf','application/pdf',100,'taos-smoke/schedule1-2024.pdf',repeat('c',64)),
  ('65000000-0000-4000-8000-000000000304','65000000-0000-4000-8000-000000000101','schedule1-2026-draft.pdf','application/pdf',100,'taos-smoke/schedule1-2026-draft.pdf',repeat('d',64)),
  ('65000000-0000-4000-8000-000000000305','65000000-0000-4000-8000-000000000101','schedule1-other.pdf','application/pdf',100,'taos-smoke/schedule1-other.pdf',repeat('f',64));

SELECT ok(to_regclass('public.tax_phase3_schedule1_part_i_reported_facts') IS NOT NULL,'Schedule 1 Part I reported-facts table exists');
SELECT ok(to_regclass('public.tax_phase3_schedule1_part_i_independent_reviews') IS NOT NULL,'Schedule 1 Part I independent-review table exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_schedule1_part_i_reported_facts'::regclass),'Schedule 1 Part I facts have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_phase3_schedule1_part_i_independent_reviews'::regclass),'Schedule 1 Part I reviews have RLS enabled');
SELECT ok(to_regclass('public.tax_phase3_schedule1_part_i_facts_created_by_idx') IS NOT NULL,'Schedule 1 Part I creator foreign key is indexed');
SELECT ok(to_regclass('public.tax_phase3_schedule1_part_i_facts_source_document_idx') IS NOT NULL,'Schedule 1 Part I source document foreign key is indexed');
SELECT ok(to_regclass('public.tax_phase3_schedule1_part_i_reviews_reviewed_by_idx') IS NOT NULL,'Schedule 1 Part I reviewer foreign key is indexed');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.validate_tax_phase3_schedule1_part_i_reported_facts()'::regprocedure),'facts validator is SECURITY INVOKER');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.validate_tax_phase3_schedule1_part_i_independent_review()'::regprocedure),'review validator is SECURITY INVOKER');
SELECT ok(has_table_privilege('authenticated','public.tax_phase3_schedule1_part_i_reported_facts','SELECT'),'owners may read facts subject to RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.tax_phase3_schedule1_part_i_reported_facts','INSERT'),'owners cannot bypass the authenticated route');

INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,
  jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAmounts,6}','{"status":"reported","amountDollars":-100}'::jsonb),'{reportedLineAmounts,7}','{"status":"reported","amountDollars":0}'::jsonb),'{reportedLineAmounts,8z}','{"status":"reported","amountDollars":25}'::jsonb),'{line8zDescriptions}','{"status":"reported","entries":[{"description":"Other income","amountDollars":25}]}'::jsonb),'{line19bRecipientSsnStatus}','{"status":"reported"}'::jsonb),'{form1099KErrorOrPersonalLossAmount}','{"status":"reported","amountDollars":100}'::jsonb),'{line7UnemploymentRepaymentIndicator,repaidOverpayment}','{"status":"observed","checked":true}'::jsonb),
  repeat('c',64),'65000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule1_part_i_reported_facts WHERE tax_profile_id='65000000-0000-4000-8000-000000000201'),1,'a whole-dollar transcription with a reported loss and reconciled line 8z details is accepted');

INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
VALUES ('65000000-0000-4000-8000-000000000202',2024,'primary','65000000-0000-4000-8000-000000000303',repeat('c',64),1,2,pg_temp.schedule1_part_i_facts(2024),repeat('f',64),'65000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule1_part_i_reported_facts WHERE tax_profile_id='65000000-0000-4000-8000-000000000202'),1,'the final 2024 form accepts its printed no-checkbox layout');

INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
VALUES ('65000000-0000-4000-8000-000000000203',2026,'primary','65000000-0000-4000-8000-000000000304',repeat('d',64),1,2,pg_temp.schedule1_part_i_facts(2026),repeat('e',64),'65000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule1_part_i_reported_facts WHERE tax_profile_id='65000000-0000-4000-8000-000000000203'),1,'the 2026 draft form accepts its year-specific checkbox fields as review-only facts');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2024,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,pg_temp.schedule1_part_i_facts(2024),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 Part I reported facts must belong to the exact owner and tax-year profile.','facts cannot cross tax years'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000302',repeat('b',64),1,2,pg_temp.schedule1_part_i_facts(2025),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 Part I source must be the exact owner document and checksum.','another owner’s document cannot be used'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),3,2,pg_temp.schedule1_part_i_facts(2025),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 Part I source page range is invalid.','invalid source page range is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAmounts}','{}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 Part I must record exactly the supported taxpayer-entered amount lines.','missing amount lines are rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAmounts,8w}','{"status":"blank","amountDollars":null}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 Part I must record exactly the supported taxpayer-entered amount lines.','a line absent from the form is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAmounts,6}','{"status":"reported","amountDollars":10.5}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Reported Schedule 1 Part I line 6 must be a safe whole-dollar integer.','fractional amount is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAmounts,6}','{"status":"skipped","amountDollars":null}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 Part I line 6 has an unsupported status.','unsupported amount status is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{line2bAgreementDate,status}','"reported"'::jsonb),'{line2bAgreementDate,date}','"2019-02-30"'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','A reported Schedule 1 line2bAgreementDate must be a valid calendar date.','invalid agreement date is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{line4FormIndicators,formLayout}','"no_form_check_boxes_2024"'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','The 2025 and 2026 Schedule 1 line 4 indicators must identify both form check boxes.','year-incompatible checkbox inventory is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{form1099KErrorOrPersonalLossAmount}','{"status":"reported","amountDollars":-1}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','A reported Schedule 1 Form 1099-K header amount must be a safe nonnegative whole-dollar integer.','negative Form 1099-K header amount is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{line7UnemploymentRepaymentIndicator,formLayout}','"repaid_overpayment_checkbox_2026_draft"'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','The retained Schedule 1 line 7 must use the exact annual unemployment overpayment-repaid checkbox layout.','line 7 checkbox layout is year-bound'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{line7UnemploymentRepaymentIndicator}','{"formLayout":"repaid_overpayment_checkbox_2025"}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','The retained Schedule 1 line 7 must use the exact annual unemployment overpayment-repaid checkbox layout.','line 7 checkbox cannot be omitted'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{line7UnemploymentRepaymentIndicator,repaidOverpayment}','{"status":"observed","checked":true}'::jsonb),'{reportedLineAmounts,7}','{"status":"blank","amountDollars":null}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','A checked Schedule 1 line 7 unemployment checkbox requires the related line 7 amount to be reported.','checked line 7 checkbox requires line 7 amount'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAmounts,8z}','{"status":"reported","amountDollars":100}'::jsonb),'{line8zDescriptions}','{"status":"blank","entries":[]}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','A reported nonzero Schedule 1 line 8z amount requires detail descriptions.','nonzero line 8z requires descriptions'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAmounts,8z}','{"status":"reported","amountDollars":100}'::jsonb),'{line8zDescriptions}','{"status":"reported","entries":[{"description":"Other income","amountDollars":99}]}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 line 8z descriptions must add to the reported amount.','line 8z detail total must match the reported amount'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAdjustments,11}','{"status":"reported","amountDollars":2.5}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Reported Schedule 1 Part II line 11 must be a safe whole-dollar integer.','fractional Part II adjustment is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{line14MovingExpenseIndicator,formLayout}','"no_storage_only_checkbox_2024"'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','The retained Schedule 1 line 14 must use the exact annual storage-only checkbox layout.','line 14 checkbox shape is year-bound'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000203',2026,'primary','65000000-0000-4000-8000-000000000304',repeat('d',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2026),'{line14MovingExpenseIndicator,formLayout}','"storage_only_checkbox_2025"'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','The retained Schedule 1 line 14 must use the exact annual storage-only checkbox layout.','draft 2026 line 14 layout cannot reuse 2025 identifier'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{line20MfsLivedApartIndicator,formLayout}','"no_mfs_lived_apart_checkbox_2024"'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','The 2025 and 2026 Schedule 1 line 20 must record its MFS lived-apart checkbox.','line 20 checkbox shape is year-bound'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAdjustments,24z}','{"status":"reported","amountDollars":100}'::jsonb),'{line24zDescriptions}','{"status":"reported","entries":[{"description":"Other adjustment","amountDollars":99}]}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 line 24z descriptions must add to the reported amount.','line 24z detail total must match the reported amount'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAmounts,8z}','{"status":"unresolved","amountDollars":null}'::jsonb),'{line8zDescriptions}','{"status":"reported","entries":[{"description":"Other income","amountDollars":10}]}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 line 8z descriptions require its amount to be reported.','line 8z details require a reported amount'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAdjustments,24z}','{"status":"unresolved","amountDollars":null}'::jsonb),'{line24zDescriptions}','{"status":"reported","entries":[{"description":"Other adjustment","amountDollars":10}]}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 line 24z descriptions require its amount to be reported.','line 24z details require a reported amount'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{line19bRecipientSsnStatus}','{"status":"reported","value":"123-45-6789"}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 line 19b stores only the recipient SSN field status; SSN values are not retained.','line 19b cannot persist an SSN value'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{line19bRecipientSsnStatus}','{"status":null}'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 line 19b stores only the recipient SSN field status; SSN values are not retained.','null line 19b status is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
    VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{schemaVersion}','null'::jsonb),repeat('d',64),'65000000-0000-4000-8000-000000000101')$$,
  'P0001','Schedule 1 Part I and Part II reported facts do not match the strict year-bound v4 contract.','null schema version is rejected'
);

INSERT INTO public.tax_phase3_schedule1_part_i_independent_reviews(schedule1_statement_id,tax_profile_id,tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
SELECT id,tax_profile_id,tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','tax-reviewer','65000000-0000-4000-8000-000000000102'
FROM public.tax_phase3_schedule1_part_i_reported_facts WHERE tax_profile_id='65000000-0000-4000-8000-000000000201' AND tax_year=2025 AND recipient='primary'
ORDER BY statement_sequence DESC LIMIT 1;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule1_part_i_independent_reviews),1,'a separate reviewer can append a digest-matched comparison');

INSERT INTO public.tax_phase3_schedule1_part_i_reported_facts(tax_profile_id,tax_year,recipient,source_document_id,source_document_sha256,source_page_start,source_page_end,reported_facts,reported_facts_sha256,created_by)
VALUES ('65000000-0000-4000-8000-000000000201',2025,'primary','65000000-0000-4000-8000-000000000301',repeat('a',64),1,2,
  jsonb_set(pg_temp.schedule1_part_i_facts(2025),'{reportedLineAmounts,6}','{"status":"reported","amountDollars":100}'::jsonb),
  repeat('e',64),'65000000-0000-4000-8000-000000000101');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule1_part_i_reported_facts WHERE tax_profile_id='65000000-0000-4000-8000-000000000201'),2,'a later owner revision is appended');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_independent_reviews(schedule1_statement_id,tax_profile_id,tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
    SELECT id,tax_profile_id,tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','tax-reviewer','65000000-0000-4000-8000-000000000102'
    FROM public.tax_phase3_schedule1_part_i_reported_facts WHERE tax_profile_id='65000000-0000-4000-8000-000000000201' AND tax_year=2025 AND recipient='primary' ORDER BY statement_sequence ASC LIMIT 1$$,
  'P0001','Only the latest Schedule 1 Part I statement revision can be independently reviewed.','superseded statements cannot be reviewed'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_independent_reviews(schedule1_statement_id,tax_profile_id,tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
    SELECT id,tax_profile_id,tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','tax-reviewer','65000000-0000-4000-8000-000000000101'
    FROM public.tax_phase3_schedule1_part_i_reported_facts WHERE tax_profile_id='65000000-0000-4000-8000-000000000201' AND tax_year=2025 AND recipient='primary' ORDER BY statement_sequence DESC LIMIT 1$$,
  'P0001','A Schedule 1 Part I owner cannot independently review their own statement.','owner self-review is rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase3_schedule1_part_i_independent_reviews(schedule1_statement_id,tax_profile_id,tax_year,recipient,reported_facts_sha256,observed_facts_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by)
    SELECT id,tax_profile_id,tax_year,recipient,reported_facts_sha256,reported_facts_sha256,source_document_sha256,'reviewer_matches_source','developer-admin','65000000-0000-4000-8000-000000000102'
    FROM public.tax_phase3_schedule1_part_i_reported_facts WHERE tax_profile_id='65000000-0000-4000-8000-000000000201' AND tax_year=2025 AND recipient='primary' ORDER BY statement_sequence DESC LIMIT 1$$,
  'P0001','Schedule 1 Part I review requires the tax-reviewer role assigned by the authenticated review route.','non-reviewer role claim is rejected'
);

SELECT throws_ok($$UPDATE public.tax_phase3_schedule1_part_i_reported_facts SET reported_facts_sha256=repeat('9',64)$$,'P0001','Schedule 1 Part I statements and reviews are append-only.','owner statements cannot be updated');
SELECT throws_ok($$DELETE FROM public.tax_phase3_schedule1_part_i_reported_facts$$,'P0001','Schedule 1 Part I statements and reviews are append-only.','owner statements cannot be deleted');
SELECT throws_ok($$UPDATE public.tax_phase3_schedule1_part_i_independent_reviews SET review_outcome='reviewer_unable_to_reconcile'$$,'P0001','Schedule 1 Part I statements and reviews are append-only.','reviewer comparisons cannot be updated');
SELECT throws_ok($$DELETE FROM public.tax_phase3_schedule1_part_i_independent_reviews$$,'P0001','Schedule 1 Part I statements and reviews are append-only.','reviewer comparisons cannot be deleted');

SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
SET LOCAL ROLE service_role;
INSERT INTO public.tax_return_source_artifacts (
  tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by
)
SELECT tax_profile_id,tax_year,source_document_id,'tax_phase3_schedule1_part_i_reported_facts',id,
  'schedule1_part_i',source_document_sha256,created_by
FROM public.tax_phase3_schedule1_part_i_reported_facts
WHERE tax_profile_id='65000000-0000-4000-8000-000000000201' AND tax_year=2025
ORDER BY statement_sequence ASC LIMIT 1;
SELECT is((SELECT count(*)::integer FROM public.tax_return_source_artifacts
  WHERE source_kind='schedule1_part_i' AND evidence_status='uploaded_needs_review'),1,
  'an exact 2025 Schedule 1 Part I statement can receive a review-only source link');
SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts(tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by)
    SELECT tax_profile_id,tax_year,source_document_id,'tax_phase3_schedule1_part_i_reported_facts',id,'schedule_se',source_document_sha256,created_by
    FROM public.tax_phase3_schedule1_part_i_reported_facts WHERE tax_profile_id='65000000-0000-4000-8000-000000000201' AND tax_year=2025 ORDER BY statement_sequence ASC LIMIT 1$$,
  'P0001','Phase 3 statement source category does not match its reported-statement table.','a Schedule 1 Part I row cannot use another statement category'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts(tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,created_by)
    SELECT r.tax_profile_id,r.tax_year,'65000000-0000-4000-8000-000000000305','tax_phase3_schedule1_part_i_reported_facts',r.id,'schedule1_part_i',repeat('f',64),r.created_by
    FROM public.tax_phase3_schedule1_part_i_reported_facts r WHERE r.tax_profile_id='65000000-0000-4000-8000-000000000201' AND r.tax_year=2025 ORDER BY r.statement_sequence ASC LIMIT 1$$,
  'P0001','Phase 3 source artifact must bind to the exact owner-year statement and its recorded source document checksum.','a different owner document cannot be linked to a Schedule 1 statement'
);
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',true);

SELECT set_config('request.jwt.claims','{"sub":"65000000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule1_part_i_reported_facts),4,'the owner can read their Schedule 1 facts across 2024, 2025, and 2026');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule1_part_i_independent_reviews),1,'the owner can read the independent Schedule 1 Part I review');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"65000000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule1_part_i_reported_facts),0,'another taxpayer cannot read Schedule 1 Part I facts');
SELECT is((SELECT count(*)::integer FROM public.tax_phase3_schedule1_part_i_independent_reviews),0,'another taxpayer cannot read Schedule 1 Part I reviews');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
