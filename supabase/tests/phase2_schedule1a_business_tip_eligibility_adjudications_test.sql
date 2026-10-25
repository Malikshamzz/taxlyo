CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(21);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('71000000-0000-4000-8000-000000000101', 'taos-business-tip-eligibility-owner@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('71000000-0000-4000-8000-000000000102', 'taos-business-tip-eligibility-reviewer@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('71000000-0000-4000-8000-000000000103', 'taos-business-tip-eligibility-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES ('71000000-0000-4000-8000-000000000201', '71000000-0000-4000-8000-000000000101', 2025, 'single', 'CA');

INSERT INTO public.tax_businesses (
  id, tax_profile_id, tax_year, business_name, recipient, entity_type, activity_type, accounting_method,
  is_specified_service_trade_or_business, uses_agricultural_or_horticultural_cooperative,
  phase2_schedule1a_schedule_c_line31_net_profit_cents,
  phase2_schedule1a_deductible_self_employment_tax_cents,
  phase2_schedule1a_self_employed_retirement_plan_deduction_cents,
  phase2_schedule1a_se_health_insurance_deduction_cents,
  phase2_schedule1a_other_allocable_excluding_named_cents,
  updated_at
)
VALUES (
  '71000000-0000-4000-8000-000000000301', '71000000-0000-4000-8000-000000000201', 2025,
  '2025 Food Cart', 'primary', 'sole_proprietorship', 'service', 'cash', false, false,
  1000000, 100000, 50000, 25000, 0, '2025-01-01 00:00:00+00'
);

INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES
  ('71000000-0000-4000-8000-000000000401', '71000000-0000-4000-8000-000000000101', 'schedule-c-source.pdf', 'application/pdf', 1, 'taos-smoke/business-tip-eligibility-schedule-c.pdf', repeat('b', 64)),
  ('71000000-0000-4000-8000-000000000402', '71000000-0000-4000-8000-000000000101', 'activity-inventory-source.pdf', 'application/pdf', 1, 'taos-smoke/business-tip-eligibility-inventory.pdf', repeat('c', 64));

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"sub":"71000000-0000-4000-8000-000000000101","role":"service_role"}', true);
INSERT INTO public.tax_return_source_artifacts (
  id, tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
VALUES (
  '71000000-0000-4000-8000-000000000501', '71000000-0000-4000-8000-000000000201', 2025,
  '71000000-0000-4000-8000-000000000401', 'tax_businesses', '71000000-0000-4000-8000-000000000301',
  'schedule_c', repeat('b', 64), '71000000-0000-4000-8000-000000000101'
);

INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
  id, tax_profile_id, tax_year, activity_inventory, inventory_sha256,
  source_document_id, source_document_sha256, attests_complete_inventory, created_by
)
VALUES (
  '71000000-0000-4000-8000-000000000601', '71000000-0000-4000-8000-000000000201', 2025,
  '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"71000000-0000-4000-8000-000000000611","kind":"schedule_c","businessRecordId":"71000000-0000-4000-8000-000000000301","businessRecordUpdatedAt":"2025-01-01T00:00:00Z","activityName":"2025 Food Cart","recipient":"primary","reportedTipIncomeCents":50000}],"sourceRecordCrosswalk":[]}'::jsonb,
  repeat('d', 64), '71000000-0000-4000-8000-000000000402', repeat('c', 64), true, '71000000-0000-4000-8000-000000000101'
);
INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_reviews (
  inventory_attestation_id, tax_profile_id, tax_year, inventory_sha256, observed_inventory_sha256,
  source_document_sha256, source_page_start, source_page_end, review_outcome, reviewer_role, reviewed_by
)
VALUES (
  '71000000-0000-4000-8000-000000000601', '71000000-0000-4000-8000-000000000201', 2025,
  repeat('d', 64), repeat('d', 64), repeat('c', 64), 1, 1, 'reviewer_matches_source',
  'tax-reviewer', '71000000-0000-4000-8000-000000000102'
);

INSERT INTO public.tax_phase2_schedule1a_business_tip_eligibility_adjudications (
  tax_profile_id, tax_year, business_id, inventory_attestation_id, source_artifact_id, recipient,
  business_tip_fact_sha256, inventory_sha256, source_document_sha256, source_page, occupation_code,
  criteria, net_income_limit_cents, adjudication_status, rule_package_version, reviewer_role, reviewed_by
)
VALUES (
  '71000000-0000-4000-8000-000000000201', 2025, '71000000-0000-4000-8000-000000000301',
  '71000000-0000-4000-8000-000000000601', '71000000-0000-4000-8000-000000000501', 'primary',
  repeat('a', 64), repeat('d', 64), repeat('b', 64), 2, '701',
  '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomer":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatement":true,"sourceRecordsSupportTipAmount":true,"notFromProhibitedService":true,"specifiedServiceTradeOrBusinessRuleSatisfied":true,"allocableDeductionsSupported":true}'::jsonb,
  825000, 'eligible_candidate', '2025-section224-business-tip-review-v1', 'tax-reviewer', '71000000-0000-4000-8000-000000000102'
);
RESET ROLE;

SELECT ok(to_regclass('public.tax_phase2_schedule1a_business_tip_eligibility_adjudications') IS NOT NULL, 'the separate business-tip eligibility ledger exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase2_schedule1a_business_tip_eligibility_adjudications'::regclass), 'the eligibility ledger enables row-level security');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_eligibility_adjudications', 'SELECT'), 'authenticated owners can read their own adjudication history subject to RLS');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_eligibility_adjudications', 'INSERT'), 'authenticated users cannot fabricate eligibility reviews');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_eligibility_adjudications', 'UPDATE'), 'authenticated users cannot edit saved eligibility reviews');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_eligibility_adjudications', 'DELETE'), 'authenticated users cannot delete saved eligibility reviews');
SELECT ok(NOT has_table_privilege('anon', 'public.tax_phase2_schedule1a_business_tip_eligibility_adjudications', 'SELECT'), 'anonymous users cannot read eligibility reviews');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_eligibility_adjudications', 'SELECT'), 'the server can revalidate eligibility reviews');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_eligibility_adjudications', 'INSERT'), 'the server can append eligibility reviews');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_eligibility_adjudications', 'UPDATE'), 'the server cannot update prior eligibility reviews');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_eligibility_adjudications', 'DELETE'), 'the server cannot delete prior eligibility reviews');
SELECT is((SELECT net_income_limit_cents FROM public.tax_phase2_schedule1a_business_tip_eligibility_adjudications), 825000::bigint, 'the append-only review stores the per-business worksheet limit, not an input amount');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'tax_phase2_schedule1a_business_tip_eligibility_adjudications'
     AND column_name IN ('reported_tip_amount_cents', 'reviewer_entered_net_income_limit_cents')
), 'the ledger does not copy the taxpayer tip amount or accept a manually entered net-income limit');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"71000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_schedule1a_business_tip_eligibility_adjudications), 1, 'the taxpayer can read their own eligibility review');
SELECT set_config('request.jwt.claims', '{"sub":"71000000-0000-4000-8000-000000000103","role":"authenticated"}', true);
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_schedule1a_business_tip_eligibility_adjudications), 0, 'an unrelated taxpayer cannot read another owner’s eligibility review');
RESET ROLE;

SELECT throws_ok(
  $$UPDATE public.tax_phase2_schedule1a_business_tip_eligibility_adjudications SET adjudication_status = 'ineligible'$$,
  'P0001', 'Business-tip eligibility adjudications are append-only.', 'eligibility decisions cannot be rewritten'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase2_schedule1a_business_tip_eligibility_adjudications$$,
  'P0001', 'Business-tip eligibility adjudications are append-only.', 'eligibility decisions cannot be deleted'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_eligibility_adjudications (
      tax_profile_id, tax_year, business_id, inventory_attestation_id, source_artifact_id, recipient,
      business_tip_fact_sha256, inventory_sha256, source_document_sha256, source_page, occupation_code,
      criteria, net_income_limit_cents, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '71000000-0000-4000-8000-000000000201', 2025, '71000000-0000-4000-8000-000000000301',
      '71000000-0000-4000-8000-000000000601', '71000000-0000-4000-8000-000000000501', 'primary',
      repeat('e', 64), repeat('d', 64), repeat('b', 64), 2, '701',
      '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomer":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatement":true,"sourceRecordsSupportTipAmount":true,"notFromProhibitedService":true,"specifiedServiceTradeOrBusinessRuleSatisfied":true,"allocableDeductionsSupported":true}'::jsonb,
      825000, 'eligible_candidate', '2025-section224-business-tip-review-v1', 'tax-reviewer', '71000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Business-tip eligibility must be adjudicated by a reviewer other than the taxpayer.', 'the owner cannot adjudicate their own business-tip facts'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_eligibility_adjudications (
      tax_profile_id, tax_year, business_id, inventory_attestation_id, source_artifact_id, recipient,
      business_tip_fact_sha256, inventory_sha256, source_document_sha256, source_page, occupation_code,
      criteria, net_income_limit_cents, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '71000000-0000-4000-8000-000000000201', 2025, '71000000-0000-4000-8000-000000000301',
      '71000000-0000-4000-8000-000000000601', '71000000-0000-4000-8000-000000000501', 'primary',
      repeat('e', 64), repeat('d', 64), repeat('b', 64), 2, '701',
      '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomer":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatement":true,"sourceRecordsSupportTipAmount":true,"notFromProhibitedService":false,"specifiedServiceTradeOrBusinessRuleSatisfied":true,"allocableDeductionsSupported":true}'::jsonb,
      825000, 'eligible_candidate', '2025-section224-business-tip-review-v1', 'tax-reviewer', '71000000-0000-4000-8000-000000000102'
    )$$,
  '23514', NULL, 'a failed eligibility criterion cannot be saved as an eligible candidate'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_eligibility_adjudications (
      tax_profile_id, tax_year, business_id, inventory_attestation_id, source_artifact_id, recipient,
      business_tip_fact_sha256, inventory_sha256, source_document_sha256, source_page, occupation_code,
      criteria, net_income_limit_cents, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '71000000-0000-4000-8000-000000000201', 2025, '71000000-0000-4000-8000-000000000301',
      '71000000-0000-4000-8000-000000000601', '71000000-0000-4000-8000-000000000501', 'primary',
      repeat('e', 64), repeat('d', 64), repeat('b', 64), 2, '701',
      '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomer":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatement":true,"sourceRecordsSupportTipAmount":true,"notFromProhibitedService":true,"specifiedServiceTradeOrBusinessRuleSatisfied":true,"allocableDeductionsSupported":true}'::jsonb,
      825000, 'eligible_candidate', '2026-draft-section224-business-tip-review-v1', 'tax-reviewer', '71000000-0000-4000-8000-000000000102'
    )$$,
  '23514', NULL, '2025 eligibility reviews cannot use the 2026 draft rule package'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_eligibility_adjudications (
      tax_profile_id, tax_year, business_id, inventory_attestation_id, source_artifact_id, recipient,
      business_tip_fact_sha256, inventory_sha256, source_document_sha256, source_page, occupation_code,
      criteria, net_income_limit_cents, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '71000000-0000-4000-8000-000000000201', 2024, '71000000-0000-4000-8000-000000000301',
      '71000000-0000-4000-8000-000000000601', '71000000-0000-4000-8000-000000000501', 'primary',
      repeat('e', 64), repeat('d', 64), repeat('b', 64), 2, '701',
      '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomer":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatement":true,"sourceRecordsSupportTipAmount":true,"notFromProhibitedService":true,"specifiedServiceTradeOrBusinessRuleSatisfied":true,"allocableDeductionsSupported":true}'::jsonb,
      825000, 'eligible_candidate', '2025-section224-business-tip-review-v1', 'tax-reviewer', '71000000-0000-4000-8000-000000000102'
    )$$,
  'P0001', 'Business-tip eligibility review must target the exact 2025 or 2026 taxpayer profile.', '2024 cannot be adjudicated under the section 224 business-tip rules'
);

SELECT * FROM finish();
ROLLBACK;
