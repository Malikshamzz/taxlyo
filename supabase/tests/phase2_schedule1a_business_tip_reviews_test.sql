CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(38);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('38000000-0000-4000-8000-000000000101', 'taos-business-tip-2024@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('38000000-0000-4000-8000-000000000102', 'taos-business-tip-2025@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('38000000-0000-4000-8000-000000000103', 'taos-business-tip-2026@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('38000000-0000-4000-8000-000000000104', 'taos-business-tip-reviewer@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('38000000-0000-4000-8000-000000000105', 'taos-business-tip-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES
  ('38000000-0000-4000-8000-000000000201', '38000000-0000-4000-8000-000000000101', 2024, 'single', 'CA'),
  ('38000000-0000-4000-8000-000000000202', '38000000-0000-4000-8000-000000000102', 2025, 'single', 'CA'),
  ('38000000-0000-4000-8000-000000000203', '38000000-0000-4000-8000-000000000103', 2026, 'single', 'CA');

INSERT INTO public.tax_businesses (
  id, tax_profile_id, tax_year, business_name, recipient, entity_type, activity_type, accounting_method,
  is_specified_service_trade_or_business, uses_agricultural_or_horticultural_cooperative,
  phase2_schedule1a_schedule_c_line31_net_profit_cents,
  phase2_schedule1a_deductible_self_employment_tax_cents,
  phase2_schedule1a_self_employed_retirement_plan_deduction_cents,
  phase2_schedule1a_se_health_insurance_deduction_cents,
  phase2_schedule1a_other_allocable_excluding_named_cents
)
VALUES (
  '38000000-0000-4000-8000-000000000302', '38000000-0000-4000-8000-000000000202', 2025,
  '2025 Services', 'primary', 'sole_proprietorship', 'service', 'cash', false, false, 1000000, 0, 100, 200, 300
), (
  '38000000-0000-4000-8000-000000000303', '38000000-0000-4000-8000-000000000203', 2026,
  '2026 Services', 'primary', 'sole_proprietorship', 'service', 'cash', false, false, 1000000, 0, 0, 0, 0
);

SELECT throws_ok(
  $$INSERT INTO public.tax_businesses (
    id, tax_profile_id, tax_year, business_name, recipient, entity_type, activity_type, accounting_method,
    is_specified_service_trade_or_business, uses_agricultural_or_horticultural_cooperative,
    phase2_schedule1a_schedule_c_line31_net_profit_cents
  ) VALUES (
    '38000000-0000-4000-8000-000000000301', '38000000-0000-4000-8000-000000000201', 2024,
    '2024 Services', 'primary', 'sole_proprietorship', 'service', 'cash', false, false, 0
  )$$,
  'P0001', 'Schedule 1-A business-tip facts are not applicable to tax year 2024.', '2024 rejects even an explicit zero business-tip fact'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_businesses (
    id, tax_profile_id, tax_year, business_name, recipient, entity_type, activity_type, accounting_method,
    is_specified_service_trade_or_business, uses_agricultural_or_horticultural_cooperative,
    phase2_schedule1a_deductible_self_employment_tax_cents
  ) VALUES (
    '38000000-0000-4000-8000-000000000304', '38000000-0000-4000-8000-000000000201', 2024,
    '2024 Services', 'primary', 'sole_proprietorship', 'service', 'cash', false, false, 0
  )$$,
  'P0001', 'Schedule 1-A business-tip deduction components are not applicable to tax year 2024.', '2024 rejects a typed allocable deduction fact'
);
SELECT is((SELECT phase2_schedule1a_deductible_self_employment_tax_cents FROM public.tax_businesses WHERE id = '38000000-0000-4000-8000-000000000302'), 0::bigint, '2025 accepts an explicit zero deductible self-employment-tax amount');
SELECT is((SELECT phase2_schedule1a_self_employed_retirement_plan_deduction_cents FROM public.tax_businesses WHERE id = '38000000-0000-4000-8000-000000000302'), 100::bigint, '2025 stores retirement-plan deduction separately');
SELECT is((SELECT phase2_schedule1a_se_health_insurance_deduction_cents FROM public.tax_businesses WHERE id = '38000000-0000-4000-8000-000000000302'), 200::bigint, '2025 stores health-insurance deduction separately');
SELECT is((SELECT phase2_schedule1a_other_allocable_excluding_named_cents FROM public.tax_businesses WHERE id = '38000000-0000-4000-8000-000000000302'), 300::bigint, '2025 stores residual deductions excluding named components');
SELECT is((SELECT count(*)::integer FROM public.tax_businesses WHERE id = '38000000-0000-4000-8000-000000000303' AND phase2_schedule1a_deductible_self_employment_tax_cents = 0 AND phase2_schedule1a_self_employed_retirement_plan_deduction_cents = 0 AND phase2_schedule1a_se_health_insurance_deduction_cents = 0 AND phase2_schedule1a_other_allocable_excluding_named_cents = 0), 1, '2026 draft rows accept each component as an explicit zero');
SELECT throws_ok($$UPDATE public.tax_businesses SET phase2_schedule1a_deductible_self_employment_tax_cents = -1 WHERE id = '38000000-0000-4000-8000-000000000302'$$, '23514', NULL, 'negative self-employment tax deductions are rejected');
SELECT throws_ok($$UPDATE public.tax_businesses SET phase2_schedule1a_self_employed_retirement_plan_deduction_cents = -1 WHERE id = '38000000-0000-4000-8000-000000000302'$$, '23514', NULL, 'negative retirement deductions are rejected');
SELECT throws_ok($$UPDATE public.tax_businesses SET phase2_schedule1a_se_health_insurance_deduction_cents = -1 WHERE id = '38000000-0000-4000-8000-000000000302'$$, '23514', NULL, 'negative health-insurance deductions are rejected');
SELECT throws_ok($$UPDATE public.tax_businesses SET phase2_schedule1a_other_allocable_excluding_named_cents = -1 WHERE id = '38000000-0000-4000-8000-000000000302'$$, '23514', NULL, 'negative residual deductions are rejected');

INSERT INTO public.tax_1099_forms (
  id, business_id, tax_profile_id, form_type, payer_name, recipient, reporting_status,
  nec_box1_nonemployee_compensation_cents, nec_box4_federal_income_tax_withheld_cents,
  k_box1a_gross_amount_cents, k_box4_federal_income_tax_withheld_cents,
  misc_box1_rents_cents, misc_box2_royalties_cents, misc_box3_other_income_cents,
  misc_box4_federal_income_tax_withheld_cents, payment_processor_fees_cents, nominee_amount_cents,
  phase2_schedule1a_qualified_tips_cents
)
VALUES (
  '38000000-0000-4000-8000-000000000402', '38000000-0000-4000-8000-000000000302',
  '38000000-0000-4000-8000-000000000202', '1099_nec', 'Platform A', 'primary', 'original',
  200000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
);

INSERT INTO public.tax_1099_forms (
  id, business_id, tax_profile_id, form_type, payer_name, recipient, reporting_status,
  nec_box1_nonemployee_compensation_cents, nec_box4_federal_income_tax_withheld_cents,
  k_box1a_gross_amount_cents, k_box4_federal_income_tax_withheld_cents,
  misc_box1_rents_cents, misc_box2_royalties_cents, misc_box3_other_income_cents,
  misc_box4_federal_income_tax_withheld_cents, payment_processor_fees_cents, nominee_amount_cents,
  nec_box1b_qualified_tips_cents
)
VALUES (
  '38000000-0000-4000-8000-000000000403', '38000000-0000-4000-8000-000000000303',
  '38000000-0000-4000-8000-000000000203', '1099_nec', 'Platform B', 'primary', 'original',
  200000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
);

SELECT throws_ok(
  $$INSERT INTO public.tax_1099_forms (
    business_id, tax_profile_id, form_type, payer_name, recipient, reporting_status,
    phase2_schedule1a_qualified_tips_cents, nec_box1_nonemployee_compensation_cents, nec_box4_federal_income_tax_withheld_cents,
    k_box1a_gross_amount_cents, k_box4_federal_income_tax_withheld_cents,
    misc_box1_rents_cents, misc_box2_royalties_cents, misc_box3_other_income_cents,
    misc_box4_federal_income_tax_withheld_cents, payment_processor_fees_cents, nominee_amount_cents,
    nec_box1b_qualified_tips_cents
  ) VALUES (
    '38000000-0000-4000-8000-000000000302', '38000000-0000-4000-8000-000000000202',
    '1099_nec', 'Platform A', 'primary', 'original', 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
  )$$,
  'P0001', 'The new separate Form 1099 qualified-tip boxes are reserved for draft tax year 2026.', '2025 rejects draft Form 1099 qualified-tip boxes'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_1099_forms (
    business_id, tax_profile_id, form_type, payer_name, recipient, reporting_status,
    phase2_schedule1a_qualified_tips_cents, nec_box1_nonemployee_compensation_cents, nec_box4_federal_income_tax_withheld_cents,
    k_box1a_gross_amount_cents, k_box4_federal_income_tax_withheld_cents,
    misc_box1_rents_cents, misc_box2_royalties_cents, misc_box3_other_income_cents,
    misc_box4_federal_income_tax_withheld_cents, payment_processor_fees_cents, nominee_amount_cents
  ) VALUES (
    '38000000-0000-4000-8000-000000000302', '38000000-0000-4000-8000-000000000202',
    '1099_nec', 'Platform A', 'primary', 'original', 11, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0
  )$$,
  'P0001', 'Reported 2025 qualified business tips cannot exceed the corresponding Form 1099 reported amount.', '2025 tip amount cannot exceed matching Form 1099 amount'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_1099_forms (
    business_id, tax_profile_id, form_type, payer_name, recipient, reporting_status,
    phase2_schedule1a_qualified_tips_cents, nec_box1_nonemployee_compensation_cents, nec_box4_federal_income_tax_withheld_cents,
    k_box1a_gross_amount_cents, k_box4_federal_income_tax_withheld_cents,
    misc_box1_rents_cents, misc_box2_royalties_cents, misc_box3_other_income_cents,
    misc_box4_federal_income_tax_withheld_cents, payment_processor_fees_cents, nominee_amount_cents
  ) VALUES (
    '38000000-0000-4000-8000-000000000302', '38000000-0000-4000-8000-000000000202',
    '1099_nec', 'Platform A', 'spouse', 'original', 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0
  )$$,
  'P0001', 'Schedule 1-A Form 1099 tip facts must use the linked business recipient.', '2025 tip rows must match linked business recipient'
);
SELECT throws_ok(
  $$UPDATE public.tax_1099_forms SET recipient = 'spouse' WHERE id = '38000000-0000-4000-8000-000000000402'$$,
  'P0001', 'Schedule 1-A Form 1099 tip facts must use the linked business recipient.', 'changing a current 1099 recipient revalidates its reported tip fact'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_1099_forms (
    business_id, tax_profile_id, form_type, payer_name, recipient, reporting_status,
    phase2_schedule1a_qualified_tips_cents, nec_box1_nonemployee_compensation_cents, nec_box4_federal_income_tax_withheld_cents,
    k_box1a_gross_amount_cents, k_box4_federal_income_tax_withheld_cents,
    misc_box1_rents_cents, misc_box2_royalties_cents, misc_box3_other_income_cents,
    misc_box4_federal_income_tax_withheld_cents, payment_processor_fees_cents, nominee_amount_cents
  ) VALUES (
    '38000000-0000-4000-8000-000000000303', '38000000-0000-4000-8000-000000000203',
    '1099_nec', 'Platform B', 'primary', 'original', 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0
  )$$,
  'P0001', 'Use the exact separate qualified-tip box for draft tax year 2026.', '2026 rejects the 2025 generic qualified-tip field'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_1099_forms (
    business_id, tax_profile_id, form_type, payer_name, recipient, reporting_status,
    nec_box1b_qualified_tips_cents, nec_box1_nonemployee_compensation_cents, nec_box4_federal_income_tax_withheld_cents,
    k_box1a_gross_amount_cents, k_box4_federal_income_tax_withheld_cents,
    misc_box1_rents_cents, misc_box2_royalties_cents, misc_box3_other_income_cents,
    misc_box4_federal_income_tax_withheld_cents, payment_processor_fees_cents, nominee_amount_cents
  ) VALUES (
    '38000000-0000-4000-8000-000000000303', '38000000-0000-4000-8000-000000000203',
    '1099_nec', 'Platform B', 'primary', 'original', 101, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0
  )$$,
  'P0001', 'Form 1099-NEC box 1(b) qualified tips cannot exceed box 1 nonemployee compensation.', '2026 qualified-tip amount is checked against its matching gross box'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_1099_forms (
    business_id, tax_profile_id, form_type, payer_name, recipient, reporting_status,
    misc_box13a_qualified_tips_cents, nec_box1_nonemployee_compensation_cents, nec_box4_federal_income_tax_withheld_cents,
    k_box1a_gross_amount_cents, k_box4_federal_income_tax_withheld_cents,
    misc_box1_rents_cents, misc_box2_royalties_cents, misc_box3_other_income_cents,
    misc_box4_federal_income_tax_withheld_cents, payment_processor_fees_cents, nominee_amount_cents
  ) VALUES (
    '38000000-0000-4000-8000-000000000303', '38000000-0000-4000-8000-000000000203',
    '1099_nec', 'Platform B', 'primary', 'original', 1, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0
  )$$,
  'P0001', 'A qualified-tip amount may be recorded only in the matching 2026 Form 1099 box.', '2026 qualified-tip boxes cannot be placed on the wrong form type'
);

INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES
  ('38000000-0000-4000-8000-000000000501', '38000000-0000-4000-8000-000000000102', 'schedule-c-2025.pdf', 'application/pdf', 1, 'taos-business-tips/schedule-c-2025.pdf', repeat('a', 64)),
  ('38000000-0000-4000-8000-000000000502', '38000000-0000-4000-8000-000000000102', 'schedule1a-2025-tips.pdf', 'application/pdf', 1, 'taos-business-tips/schedule1a-2025-tips.pdf', repeat('b', 64)),
  ('38000000-0000-4000-8000-000000000503', '38000000-0000-4000-8000-000000000102', 'schedule1a-2025-tips-copy.pdf', 'application/pdf', 1, 'taos-business-tips/schedule1a-2025-tips-copy.pdf', repeat('d', 64));

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"sub":"38000000-0000-4000-8000-000000000102","role":"service_role"}', true);
SELECT lives_ok(
  $$SELECT public.insert_reported_phase3_fact(
    'tax_businesses', '38000000-0000-4000-8000-000000000202', 2025::smallint,
    '38000000-0000-4000-8000-000000000102',
    '{"business_name":"RPC component test","recipient":"primary","entity_type":"sole_proprietorship","activity_type":"service","principal_activity_code":null,"accounting_method":"cash","is_specified_service_trade_or_business":false,"uses_agricultural_or_horticultural_cooperative":false,"phase2_schedule1a_schedule_c_line31_net_profit_cents":10000,"phase2_schedule1a_deductible_self_employment_tax_cents":0,"phase2_schedule1a_self_employed_retirement_plan_deduction_cents":0,"phase2_schedule1a_se_health_insurance_deduction_cents":0,"phase2_schedule1a_other_allocable_excluding_named_cents":0}'::jsonb
  )$$,
  'the owner-scoped Phase 3 RPC accepts explicitly reported decomposed deduction inputs'
);
SELECT throws_ok(
  $$SELECT public.insert_reported_phase3_fact(
    'tax_businesses', '38000000-0000-4000-8000-000000000202', 2025::smallint,
    '38000000-0000-4000-8000-000000000102',
    '{"business_name":"RPC legacy test","recipient":"primary","entity_type":"sole_proprietorship","activity_type":"service","principal_activity_code":null,"accounting_method":"cash","is_specified_service_trade_or_business":false,"uses_agricultural_or_horticultural_cooperative":false,"phase2_schedule1a_other_allocable_deductions_cents":0}'::jsonb
  )$$,
  '22023', 'Phase 3 fact contains an unsupported field', 'new Phase 3 submissions reject the ambiguous legacy combined deduction field'
);
INSERT INTO public.tax_return_source_artifacts (
  id, tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
VALUES
  ('38000000-0000-4000-8000-000000000601', '38000000-0000-4000-8000-000000000202', 2025, '38000000-0000-4000-8000-000000000501', 'tax_businesses', '38000000-0000-4000-8000-000000000302', 'schedule_c', repeat('a', 64), '38000000-0000-4000-8000-000000000102'),
  ('38000000-0000-4000-8000-000000000602', '38000000-0000-4000-8000-000000000202', 2025, '38000000-0000-4000-8000-000000000502', 'tax_businesses', '38000000-0000-4000-8000-000000000302', 'schedule1a_business_tips', repeat('b', 64), '38000000-0000-4000-8000-000000000102');
SELECT throws_ok(
  $$INSERT INTO public.tax_return_source_artifacts (
    tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
    source_kind, sha256_at_link, created_by
  ) VALUES (
    '38000000-0000-4000-8000-000000000202', 2025, '38000000-0000-4000-8000-000000000503',
    'tax_businesses', '38000000-0000-4000-8000-000000000302', 'schedule1a_business_tips', repeat('d', 64),
    '38000000-0000-4000-8000-000000000102'
  )$$,
  '23505', NULL, 'one Schedule 1-A business-tip source is allowed per exact fact row'
);
INSERT INTO public.tax_phase2_schedule1a_business_tip_independent_reviews (
  tax_profile_id, tax_year, source_record_table, source_record_id, source_artifact_id,
  recipient, source_field, reported_value_sha256, observed_value_sha256,
  source_document_sha256, source_page, review_outcome, reviewer_role, reviewed_by
)
VALUES (
  '38000000-0000-4000-8000-000000000202', 2025, 'tax_businesses', '38000000-0000-4000-8000-000000000302',
  '38000000-0000-4000-8000-000000000602', 'primary', 'phase2_schedule1a_deductible_self_employment_tax_cents',
  repeat('c', 64), repeat('c', 64), repeat('b', 64), 1, 'reviewer_matches_source', 'tax-reviewer', '38000000-0000-4000-8000-000000000104'
), (
  '38000000-0000-4000-8000-000000000202', 2025, 'tax_businesses', '38000000-0000-4000-8000-000000000302',
  '38000000-0000-4000-8000-000000000602', 'primary', 'phase2_schedule1a_self_employed_retirement_plan_deduction_cents',
  repeat('c', 64), repeat('c', 64), repeat('b', 64), 1, 'reviewer_matches_source', 'tax-reviewer', '38000000-0000-4000-8000-000000000104'
), (
  '38000000-0000-4000-8000-000000000202', 2025, 'tax_businesses', '38000000-0000-4000-8000-000000000302',
  '38000000-0000-4000-8000-000000000602', 'primary', 'phase2_schedule1a_se_health_insurance_deduction_cents',
  repeat('c', 64), repeat('c', 64), repeat('b', 64), 1, 'reviewer_matches_source', 'tax-reviewer', '38000000-0000-4000-8000-000000000104'
), (
  '38000000-0000-4000-8000-000000000202', 2025, 'tax_businesses', '38000000-0000-4000-8000-000000000302',
  '38000000-0000-4000-8000-000000000602', 'primary', 'phase2_schedule1a_other_allocable_excluding_named_cents',
  repeat('c', 64), repeat('c', 64), repeat('b', 64), 1, 'reviewer_matches_source', 'tax-reviewer', '38000000-0000-4000-8000-000000000104'
);
RESET ROLE;

SELECT ok(to_regclass('public.tax_phase2_schedule1a_business_tip_independent_reviews') IS NOT NULL, 'the business-tip independent review ledger exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase2_schedule1a_business_tip_independent_reviews'::regclass), 'the business-tip ledger has RLS enabled');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_independent_reviews', 'SELECT'), 'authenticated owners can read their own reviewer history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_independent_reviews', 'INSERT'), 'authenticated users cannot create independent reviewer records');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_independent_reviews', 'UPDATE'), 'authenticated users cannot edit reviewer history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_independent_reviews', 'DELETE'), 'authenticated users cannot delete reviewer history');
SELECT ok(NOT has_table_privilege('anon', 'public.tax_phase2_schedule1a_business_tip_independent_reviews', 'SELECT'), 'anonymous users cannot read reviewer history');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_independent_reviews', 'INSERT'), 'the server can append reviewer comparisons');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_independent_reviews', 'UPDATE'), 'the server cannot edit prior reviewer comparisons');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_independent_reviews', 'DELETE'), 'the server cannot delete prior reviewer comparisons');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'tax_phase2_schedule1a_business_tip_independent_reviews'
    AND column_name IN ('reported_amount_cents', 'observed_amount_cents', 'observed_value_dollars')
), 'reviewer observations are retained as digests rather than raw amounts');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_schedule1a_business_tip_independent_reviews), 4, 'all four separately reported deduction components accept append-only source comparisons');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_independent_reviews (
    tax_profile_id, tax_year, source_record_table, source_record_id, source_artifact_id,
    recipient, source_field, reported_value_sha256, observed_value_sha256,
    source_document_sha256, source_page, review_outcome, reviewer_role, reviewed_by
  ) VALUES (
    '38000000-0000-4000-8000-000000000202', 2025, 'tax_businesses', '38000000-0000-4000-8000-000000000302',
    '38000000-0000-4000-8000-000000000602', 'primary', 'phase2_schedule1a_deductible_self_employment_tax_cents',
    repeat('d', 64), repeat('d', 64), repeat('b', 64), 1, 'reviewer_matches_source', 'tax-reviewer', '38000000-0000-4000-8000-000000000102'
  )$$,
  'P0001', 'Business-tip source review must be recorded by a reviewer other than the taxpayer.', 'a taxpayer cannot independently review their own source'
);
SELECT throws_ok(
  $$UPDATE public.tax_phase2_schedule1a_business_tip_independent_reviews SET source_page = 2$$,
  'P0001', 'Independent Schedule 1-A business-tip source reviews are append-only.', 'review history cannot be edited'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase2_schedule1a_business_tip_independent_reviews$$,
  'P0001', 'Independent Schedule 1-A business-tip source reviews are append-only.', 'review history cannot be deleted'
);

SELECT set_config('request.jwt.claims', '{"sub":"38000000-0000-4000-8000-000000000102","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.business_tip_owner_count', (
  SELECT count(*)::text FROM public.tax_phase2_schedule1a_business_tip_independent_reviews
  WHERE tax_profile_id = '38000000-0000-4000-8000-000000000202'
), true);
RESET ROLE;
SELECT is(current_setting('taos.business_tip_owner_count'), '4', 'an owner can read its own source-comparison history');

SELECT set_config('request.jwt.claims', '{"sub":"38000000-0000-4000-8000-000000000105","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.business_tip_outsider_count', (
  SELECT count(*)::text FROM public.tax_phase2_schedule1a_business_tip_independent_reviews
  WHERE tax_profile_id = '38000000-0000-4000-8000-000000000202'
), true);
RESET ROLE;
SELECT is(current_setting('taos.business_tip_outsider_count'), '0', 'another taxpayer cannot read the business-tip reviewer history');

SELECT * FROM finish();
ROLLBACK;
