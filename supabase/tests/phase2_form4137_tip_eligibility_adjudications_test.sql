CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(26);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('34000000-0000-4000-8000-000000000101', 'taos-tip-eligibility-owner-2025@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('34000000-0000-4000-8000-000000000102', 'taos-tip-eligibility-owner-2026@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('34000000-0000-4000-8000-000000000103', 'taos-tip-eligibility-reviewer@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('34000000-0000-4000-8000-000000000104', 'taos-tip-eligibility-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES
  ('34000000-0000-4000-8000-000000000201', '34000000-0000-4000-8000-000000000101', 2025, 'single', 'CA'),
  ('34000000-0000-4000-8000-000000000202', '34000000-0000-4000-8000-000000000102', 2026, 'single', 'CA');

INSERT INTO public.tax_form_4137_recipient_facts (
  id, tax_profile_id, tax_year, recipient, rrta_compensation_cents, employers, data_source
)
VALUES
  ('34000000-0000-4000-8000-000000000301', '34000000-0000-4000-8000-000000000201', 2025, 'primary', 0,
   '[{"employerId":"eligibility-employer-2025","qualifiedUnreportedTipsCents":10000}]'::jsonb, 'user_entered'),
  ('34000000-0000-4000-8000-000000000302', '34000000-0000-4000-8000-000000000202', 2026, 'primary', 0,
   '[{"employerId":"eligibility-employer-2026","qualifiedUnreportedTipsCents":20000}]'::jsonb, 'user_entered');

INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES
  ('34000000-0000-4000-8000-000000000401', '34000000-0000-4000-8000-000000000101', 'form4137-eligibility-2025.pdf', 'application/pdf', 1, 'taos-smoke/form4137-eligibility-2025.pdf', repeat('b', 64)),
  ('34000000-0000-4000-8000-000000000402', '34000000-0000-4000-8000-000000000102', 'form4137-eligibility-2026.pdf', 'application/pdf', 1, 'taos-smoke/form4137-eligibility-2026.pdf', repeat('c', 64));

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"sub":"34000000-0000-4000-8000-000000000101","role":"service_role"}', true);
INSERT INTO public.tax_return_source_artifacts (
  id, tax_profile_id, tax_year, document_id, source_record_table, source_record_id,
  source_kind, sha256_at_link, created_by
)
VALUES
  ('34000000-0000-4000-8000-000000000501', '34000000-0000-4000-8000-000000000201', 2025, '34000000-0000-4000-8000-000000000401', 'tax_form_4137_recipient_facts', '34000000-0000-4000-8000-000000000301', 'form_4137_qualified_tip', repeat('b', 64), '34000000-0000-4000-8000-000000000101'),
  ('34000000-0000-4000-8000-000000000502', '34000000-0000-4000-8000-000000000202', 2026, '34000000-0000-4000-8000-000000000402', 'tax_form_4137_recipient_facts', '34000000-0000-4000-8000-000000000302', 'form_4137_qualified_tip', repeat('c', 64), '34000000-0000-4000-8000-000000000102');

INSERT INTO public.tax_phase2_form4137_tip_eligibility_adjudications (
  tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id,
  tip_fact_sha256, source_document_sha256, source_page, occupation_code, criteria,
  adjudication_status, rule_package_version, reviewer_role, reviewed_by
)
VALUES
  ('34000000-0000-4000-8000-000000000201', 2025, '34000000-0000-4000-8000-000000000301', '34000000-0000-4000-8000-000000000501', 'primary', 'eligibility-employer-2025', repeat('a', 64), repeat('b', 64), 2, '101',
   '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomerOrTipSharing":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatementOrForm4137":true,"notFromProhibitedService":true}'::jsonb,
   'eligible_candidate', '2025-section224-final-v1', 'tax-reviewer', '34000000-0000-4000-8000-000000000103'),
  ('34000000-0000-4000-8000-000000000202', 2026, '34000000-0000-4000-8000-000000000302', '34000000-0000-4000-8000-000000000502', 'primary', 'eligibility-employer-2026', repeat('d', 64), repeat('c', 64), 3, '101',
   '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomerOrTipSharing":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatementOrForm4137":true,"notFromProhibitedService":true}'::jsonb,
   'eligible_candidate', '2026-section224-draft-v1', 'tax-reviewer', '34000000-0000-4000-8000-000000000103');
RESET ROLE;

SELECT ok(to_regclass('public.tax_phase2_form4137_tip_eligibility_adjudications') IS NOT NULL, 'the Form 4137 eligibility adjudication ledger exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase2_form4137_tip_eligibility_adjudications'::regclass), 'the ledger enables row-level security');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_form4137_tip_eligibility_adjudications', 'SELECT'), 'authenticated owners can read their own adjudication history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_tip_eligibility_adjudications', 'INSERT'), 'authenticated users cannot fabricate adjudications');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_tip_eligibility_adjudications', 'UPDATE'), 'authenticated users cannot edit adjudications');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_form4137_tip_eligibility_adjudications', 'DELETE'), 'authenticated users cannot delete adjudications');
SELECT ok(NOT has_table_privilege('anon', 'public.tax_phase2_form4137_tip_eligibility_adjudications', 'SELECT'), 'anonymous users cannot read adjudications');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_form4137_tip_eligibility_adjudications', 'SELECT'), 'the server can revalidate adjudications');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_form4137_tip_eligibility_adjudications', 'INSERT'), 'the server can append authorized adjudications');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_form4137_tip_eligibility_adjudications', 'UPDATE'), 'the server cannot update prior adjudications');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_form4137_tip_eligibility_adjudications', 'DELETE'), 'the server cannot delete prior adjudications');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'tax_phase2_form4137_tip_eligibility_adjudications'
    AND column_name IN ('qualified_unreported_tips_cents', 'observed_amount_cents')
), 'the adjudication ledger does not copy the taxpayer-reported amount');
SELECT ok((SELECT pg_get_constraintdef(oid) LIKE '%2025%' AND pg_get_constraintdef(oid) LIKE '%2026%'
  FROM pg_constraint
  WHERE conrelid = 'public.tax_phase2_form4137_tip_eligibility_adjudications'::regclass
    AND conname = 'tax_phase2_form4137_tip_eligibility_adjudication_tax_year_check'), 'the table contract limits eligibility adjudications to 2025 and 2026');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_form4137_tip_eligibility_adjudications WHERE tax_year = 2025), 1, '2025 supported-rule adjudications are separately year-bound');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_form4137_tip_eligibility_adjudications WHERE tax_year = 2026), 1, '2026 draft-only adjudications are separately year-bound');
SELECT is((SELECT evidence_status FROM public.tax_return_source_artifacts WHERE id = '34000000-0000-4000-8000-000000000501'), 'uploaded_needs_review'::text, 'an eligibility adjudication does not mark its document verified');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_tip_eligibility_adjudications (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id, tip_fact_sha256,
      source_document_sha256, source_page, occupation_code, criteria, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '34000000-0000-4000-8000-000000000201', 2024, '34000000-0000-4000-8000-000000000301', '34000000-0000-4000-8000-000000000501', 'primary', 'eligibility-employer-2025',
      repeat('e', 64), repeat('b', 64), 2, '101', '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomerOrTipSharing":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatementOrForm4137":true,"notFromProhibitedService":true}'::jsonb, 'eligible_candidate', '2024-not-applicable-v1', 'tax-reviewer', '34000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', 'Tip eligibility adjudication requires a different reviewer and the exact owner tax-year profile.', '2024 cannot bind to a 2025 taxpayer profile'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_tip_eligibility_adjudications (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id, tip_fact_sha256,
      source_document_sha256, source_page, occupation_code, criteria, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '34000000-0000-4000-8000-000000000201', 2025, '34000000-0000-4000-8000-000000000301', '34000000-0000-4000-8000-000000000501', 'primary', 'eligibility-employer-2025',
      repeat('e', 64), repeat('b', 64), 2, '101', '{"occupationOnIrsList":true}'::jsonb, 'eligible_candidate', '2026-section224-draft-v1', 'tax-reviewer', '34000000-0000-4000-8000-000000000103'
    )$$,
  '23514', NULL, 'a 2025 adjudication cannot use the 2026 draft rule package'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_tip_eligibility_adjudications (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id, tip_fact_sha256,
      source_document_sha256, source_page, occupation_code, criteria, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '34000000-0000-4000-8000-000000000201', 2025, '34000000-0000-4000-8000-000000000301', '34000000-0000-4000-8000-000000000501', 'primary', 'eligibility-employer-2025',
      repeat('e', 64), repeat('b', 64), 2, '101', '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomerOrTipSharing":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatementOrForm4137":true,"notFromProhibitedService":false}'::jsonb,
      'eligible_candidate', '2025-section224-final-v1', 'tax-reviewer', '34000000-0000-4000-8000-000000000103'
    )$$,
  '23514', NULL, 'an eligible candidate requires every statutory criterion to be explicitly supported'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_tip_eligibility_adjudications (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id, tip_fact_sha256,
      source_document_sha256, source_page, occupation_code, criteria, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '34000000-0000-4000-8000-000000000201', 2025, '34000000-0000-4000-8000-000000000301', '34000000-0000-4000-8000-000000000501', 'primary', 'eligibility-employer-2025',
      repeat('e', 64), repeat('b', 64), 2, '101', '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomerOrTipSharing":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatementOrForm4137":true,"notFromProhibitedService":true}'::jsonb,
      'eligible_candidate', '2025-section224-final-v1', 'tax-reviewer', '34000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Tip eligibility adjudication requires a different reviewer and the exact owner tax-year profile.', 'a taxpayer cannot adjudicate their own Form 4137 tips'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_tip_eligibility_adjudications (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id, tip_fact_sha256,
      source_document_sha256, source_page, occupation_code, criteria, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '34000000-0000-4000-8000-000000000201', 2025, '34000000-0000-4000-8000-000000000301', '34000000-0000-4000-8000-000000000501', 'primary', 'other-employer',
      repeat('e', 64), repeat('b', 64), 2, '101', '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomerOrTipSharing":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatementOrForm4137":true,"notFromProhibitedService":true}'::jsonb,
      'eligible_candidate', '2025-section224-final-v1', 'tax-reviewer', '34000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', 'Tip eligibility adjudication must bind to an exact positive current Form 4137 employer fact.', 'an adjudication cannot bind to another employer'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_form4137_tip_eligibility_adjudications (
      tax_profile_id, tax_year, recipient_fact_id, source_artifact_id, recipient, employer_id, tip_fact_sha256,
      source_document_sha256, source_page, occupation_code, criteria, adjudication_status, rule_package_version, reviewer_role, reviewed_by
    ) VALUES (
      '34000000-0000-4000-8000-000000000201', 2025, '34000000-0000-4000-8000-000000000301', '34000000-0000-4000-8000-000000000501', 'primary', 'eligibility-employer-2025',
      repeat('e', 64), repeat('f', 64), 2, '101', '{"occupationOnIrsList":true,"cashOrCashEquivalent":true,"receivedFromCustomerOrTipSharing":true,"voluntaryWithoutNonpaymentConsequence":true,"notSubjectToNegotiation":true,"customerOrPayorDeterminedAmount":true,"serviceChargeRuleSatisfied":true,"reportedOnPermittedStatementOrForm4137":true,"notFromProhibitedService":true}'::jsonb,
      'eligible_candidate', '2025-section224-final-v1', 'tax-reviewer', '34000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', 'Tip eligibility adjudication must use the private source linked to this owner, facts row, and tax year.', 'an adjudication cannot claim a different source checksum'
);

SELECT set_config('request.jwt.claims', '{"sub":"34000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.owner_tip_eligibility_count', (
  SELECT count(*)::text FROM public.tax_phase2_form4137_tip_eligibility_adjudications WHERE tax_profile_id = '34000000-0000-4000-8000-000000000201'
), true);
RESET ROLE;
SELECT is(current_setting('taos.owner_tip_eligibility_count'), '1', 'a taxpayer can read only their own eligibility history');

SELECT set_config('request.jwt.claims', '{"sub":"34000000-0000-4000-8000-000000000104","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('taos.outsider_tip_eligibility_count', (
  SELECT count(*)::text FROM public.tax_phase2_form4137_tip_eligibility_adjudications WHERE tax_profile_id = '34000000-0000-4000-8000-000000000201'
), true);
RESET ROLE;
SELECT is(current_setting('taos.outsider_tip_eligibility_count'), '0', 'an unrelated account cannot read eligibility history');

SELECT throws_ok(
  $$UPDATE public.tax_phase2_form4137_tip_eligibility_adjudications SET source_page = 4 WHERE tax_year = 2025$$,
  'P0001', 'Form 4137 tip eligibility adjudications are append-only.', 'an adjudication cannot be changed'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase2_form4137_tip_eligibility_adjudications WHERE tax_year = 2025$$,
  'P0001', 'Form 4137 tip eligibility adjudications are append-only.', 'an adjudication cannot be deleted'
);

SELECT * FROM finish();
ROLLBACK;
