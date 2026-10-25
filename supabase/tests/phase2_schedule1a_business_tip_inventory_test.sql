CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

BEGIN;
SELECT plan(45);

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('39000000-0000-4000-8000-000000000101', 'taos-inventory-owner-2025@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('39000000-0000-4000-8000-000000000102', 'taos-inventory-owner-2026@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('39000000-0000-4000-8000-000000000103', 'taos-inventory-owner-2024@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('39000000-0000-4000-8000-000000000104', 'taos-inventory-reviewer@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb),
  ('39000000-0000-4000-8000-000000000105', 'taos-inventory-outsider@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.tax_profiles (id, user_id, tax_year, filing_status, primary_state_code)
VALUES
  ('39000000-0000-4000-8000-000000000201', '39000000-0000-4000-8000-000000000101', 2025, 'single', 'CA'),
  ('39000000-0000-4000-8000-000000000202', '39000000-0000-4000-8000-000000000102', 2026, 'single', 'CA'),
  ('39000000-0000-4000-8000-000000000203', '39000000-0000-4000-8000-000000000103', 2024, 'single', 'CA');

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
VALUES
  ('39000000-0000-4000-8000-000000000301', '39000000-0000-4000-8000-000000000201', 2025, '2025 Consulting', 'primary', 'sole_proprietorship', 'service', 'cash', false, false, 100000, 0, 0, 0, 0, '2025-01-01 00:00:00+00'),
  ('39000000-0000-4000-8000-000000000302', '39000000-0000-4000-8000-000000000202', 2026, '2026 Consulting', 'spouse', 'sole_proprietorship', 'service', 'cash', false, false, 100000, 0, 0, 0, 0, '2026-01-01 00:00:00+00');

INSERT INTO public.tax_1099_forms (
  id, business_id, tax_profile_id, form_type, payer_name, recipient, reporting_status,
  nec_box1_nonemployee_compensation_cents, nec_box4_federal_income_tax_withheld_cents,
  k_box1a_gross_amount_cents, k_box4_federal_income_tax_withheld_cents,
  misc_box1_rents_cents, misc_box2_royalties_cents, misc_box3_other_income_cents,
  misc_box4_federal_income_tax_withheld_cents, payment_processor_fees_cents, nominee_amount_cents, updated_at
)
VALUES ('39000000-0000-4000-8000-000000000305', '39000000-0000-4000-8000-000000000301', '39000000-0000-4000-8000-000000000201', '1099_nec', 'Farm and Gig Payer', 'primary', 'original', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '2025-01-04 00:00:00+00');

INSERT INTO public.business_profiles (id, tax_profile_id, business_name, business_activity, updated_at)
VALUES ('39000000-0000-4000-8000-000000000303', '39000000-0000-4000-8000-000000000201', 'Legacy Consulting Profile', 'Consulting', '2025-01-02 00:00:00+00');
INSERT INTO public.rental_properties (id, tax_profile_id, property_type, address_line1, city, state_code, is_active, updated_at)
VALUES ('39000000-0000-4000-8000-000000000304', '39000000-0000-4000-8000-000000000201', 'residential', '1 Test Street', 'Sacramento', 'CA', false, '2025-01-03 00:00:00+00');

INSERT INTO public.documents (id, user_id, file_name, file_type, file_size, storage_path, checksum_sha256)
VALUES
  ('39000000-0000-4000-8000-000000000401', '39000000-0000-4000-8000-000000000101', 'inventory-2025.pdf', 'application/pdf', 100, 'taos-smoke/inventory-2025.pdf', repeat('a', 64)),
  ('39000000-0000-4000-8000-000000000402', '39000000-0000-4000-8000-000000000102', 'inventory-2026.pdf', 'application/pdf', 100, 'taos-smoke/inventory-2026.pdf', repeat('b', 64)),
  ('39000000-0000-4000-8000-000000000403', '39000000-0000-4000-8000-000000000103', 'inventory-2024.pdf', 'application/pdf', 100, 'taos-smoke/inventory-2024.pdf', repeat('e', 64));

SELECT ok(to_regclass('public.tax_phase2_schedule1a_business_tip_inventory_attestations') IS NOT NULL, 'the owner inventory attestation table exists');
SELECT ok(to_regclass('public.tax_phase2_schedule1a_business_tip_inventory_reviews') IS NOT NULL, 'the independent inventory review table exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase2_schedule1a_business_tip_inventory_attestations'::regclass), 'owner inventory attestations have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tax_phase2_schedule1a_business_tip_inventory_reviews'::regclass), 'independent inventory reviews have RLS enabled');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.validate_phase2_schedule1a_business_tip_inventory()'::regprocedure), 'the inventory validator runs as SECURITY INVOKER');
SELECT ok(has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_inventory_attestations', 'SELECT'), 'authenticated owners may read inventory attestations subject to RLS');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_inventory_attestations', 'INSERT'), 'owners cannot bypass the authenticated inventory intake route');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_inventory_attestations', 'UPDATE'), 'owners cannot update prior inventory versions');
SELECT ok(NOT has_table_privilege('authenticated', 'public.tax_phase2_schedule1a_business_tip_inventory_attestations', 'DELETE'), 'owners cannot delete prior inventory versions');
SELECT ok(NOT has_table_privilege('anon', 'public.tax_phase2_schedule1a_business_tip_inventory_reviews', 'SELECT'), 'anonymous users cannot read inventory review records');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_inventory_attestations', 'SELECT'), 'the server can read inventory attestations');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_inventory_attestations', 'INSERT'), 'the server can append inventory attestations');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_inventory_reviews', 'SELECT'), 'the server can read reviewer inventory history');
SELECT ok(has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_inventory_reviews', 'INSERT'), 'the server can append independent inventory reviews');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_inventory_reviews', 'UPDATE'), 'the server cannot update prior reviewer records');
SELECT ok(NOT has_table_privilege('service_role', 'public.tax_phase2_schedule1a_business_tip_inventory_reviews', 'DELETE'), 'the server cannot delete prior reviewer records');
SELECT is((SELECT count(*)::integer FROM pg_trigger WHERE tgrelid = 'public.tax_phase2_schedule1a_business_tip_inventory_attestations'::regclass AND NOT tgisinternal), 2, 'inventory insert validation and append-only triggers are installed');
SELECT is((SELECT count(*)::integer FROM pg_trigger WHERE tgrelid = 'public.tax_phase2_schedule1a_business_tip_inventory_reviews'::regclass AND NOT tgisinternal), 2, 'review validation and append-only triggers are installed');

SET LOCAL ROLE service_role;
INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
  id, tax_profile_id, tax_year, activity_inventory, inventory_sha256,
  source_document_id, source_document_sha256, attests_complete_inventory, created_by
)
VALUES
  ('39000000-0000-4000-8000-000000000501', '39000000-0000-4000-8000-000000000201', 2025,
   '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000501","kind":"schedule_c","businessRecordId":"39000000-0000-4000-8000-000000000301","businessRecordUpdatedAt":"2025-01-01T00:00:00Z","activityName":"2025 Consulting","recipient":"primary","reportedTipIncomeCents":0},{"activityId":"39000000-0000-4000-8000-000000000502","kind":"schedule_f","businessRecordId":null,"businessRecordUpdatedAt":null,"activityName":"North Farm","recipient":"spouse","reportedTipIncomeCents":null}],"sourceRecordCrosswalk":[{"sourceTable":"business_profiles","sourceRecordId":"39000000-0000-4000-8000-000000000303","sourceUpdatedAt":"2025-01-02T00:00:00Z","disposition":"represented","activityId":"39000000-0000-4000-8000-000000000501","reason":null},{"sourceTable":"rental_properties","sourceRecordId":"39000000-0000-4000-8000-000000000304","sourceUpdatedAt":"2025-01-03T00:00:00Z","disposition":"not_applicable","activityId":null,"reason":"The exact-year source workpaper confirms no 2025 rental activity."},{"sourceTable":"tax_1099_forms","sourceRecordId":"39000000-0000-4000-8000-000000000305","sourceUpdatedAt":"2025-01-04T00:00:00Z","disposition":"represented","activityId":"39000000-0000-4000-8000-000000000501","reason":null}]}'::jsonb,
   repeat('c', 64), '39000000-0000-4000-8000-000000000401', repeat('a', 64), true, '39000000-0000-4000-8000-000000000101'),
  ('39000000-0000-4000-8000-000000000502', '39000000-0000-4000-8000-000000000202', 2026,
   '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000503","kind":"schedule_c","businessRecordId":"39000000-0000-4000-8000-000000000302","businessRecordUpdatedAt":"2026-01-01T00:00:00Z","activityName":"2026 Consulting","recipient":"spouse","reportedTipIncomeCents":null}],"sourceRecordCrosswalk":[]}'::jsonb,
   repeat('d', 64), '39000000-0000-4000-8000-000000000402', repeat('b', 64), true, '39000000-0000-4000-8000-000000000102'),
  ('39000000-0000-4000-8000-000000000503', '39000000-0000-4000-8000-000000000203', 2024,
   '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000504","kind":"schedule_f","businessRecordId":null,"businessRecordUpdatedAt":null,"activityName":"2024 Farm","recipient":"primary","reportedTipIncomeCents":null}],"sourceRecordCrosswalk":[]}'::jsonb,
   repeat('f', 64), '39000000-0000-4000-8000-000000000403', repeat('e', 64), true, '39000000-0000-4000-8000-000000000103');

INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_reviews (
  inventory_attestation_id, tax_profile_id, tax_year, inventory_sha256, observed_inventory_sha256,
  source_document_sha256, source_page_start, source_page_end, review_outcome, reviewer_role, reviewed_by
)
VALUES
  ('39000000-0000-4000-8000-000000000501', '39000000-0000-4000-8000-000000000201', 2025, repeat('c', 64), repeat('c', 64), repeat('a', 64), 1, 3, 'reviewer_matches_source', 'tax-reviewer', '39000000-0000-4000-8000-000000000104'),
  ('39000000-0000-4000-8000-000000000502', '39000000-0000-4000-8000-000000000202', 2026, repeat('d', 64), repeat('d', 64), repeat('b', 64), 1, 2, 'reviewer_matches_source', 'tax-reviewer', '39000000-0000-4000-8000-000000000104'),
  ('39000000-0000-4000-8000-000000000503', '39000000-0000-4000-8000-000000000203', 2024, repeat('f', 64), repeat('f', 64), repeat('e', 64), 1, 2, 'reviewer_matches_source', 'tax-reviewer', '39000000-0000-4000-8000-000000000104');
RESET ROLE;

SELECT is((SELECT count(*)::integer FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations), 3, '2024 activity-only plus 2025/2026 review-only inventories are stored separately');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_schedule1a_business_tip_inventory_reviews), 3, 'independent reviews bind to all three exact tax years');
SELECT ok((SELECT activity_inventory->'activities'->1->'reportedTipIncomeCents' = 'null'::jsonb FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations WHERE id = '39000000-0000-4000-8000-000000000501'), 'unresolved tip amount remains JSON null, distinct from explicit zero');
SELECT ok((SELECT activity_inventory->'activities'->0->'reportedTipIncomeCents' = 'null'::jsonb FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations WHERE id = '39000000-0000-4000-8000-000000000503'), '2024 activity-only inventory stores null tip amounts');
SELECT is((SELECT jsonb_array_length(activity_inventory->'sourceRecordCrosswalk') FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations WHERE id = '39000000-0000-4000-8000-000000000501'), 3, 'the saved crosswalk explicitly covers the legacy business profile, inactive rental row, and Form 1099');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'tax_phase2_schedule1a_business_tip_inventory_reviews'
    AND column_name IN ('reported_tip_income_cents', 'observed_tip_income_cents', 'observed_inventory_json')
), 'review history stores digests and outcomes rather than raw reviewer observations');

SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000203', 2024,
      '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000505","kind":"schedule_f","businessRecordId":null,"businessRecordUpdatedAt":null,"activityName":"2024 Farm","recipient":"primary","reportedTipIncomeCents":1}],"sourceRecordCrosswalk":[]}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000403', repeat('e', 64), true, '39000000-0000-4000-8000-000000000103'
    )$$,
  'P0001', '2024 activity coverage must not record tip amounts.', 'the database rejects tip amounts on 2024 activity-only inventories'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000201', 2025,
      '{"schemaVersion":"business-tip-inventory-v3","activities":[],"sourceRecordCrosswalk":[],"ignored":true}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000401', repeat('a', 64), true, '39000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Business-tip activity inventory requires the v3 complete-inventory and current-source crosswalk.', 'unknown top-level inventory fields are rejected'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000201', 2025,
      '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000508","kind":"schedule_c","businessRecordId":"39000000-0000-4000-8000-000000000301","businessRecordUpdatedAt":"2025-01-01T00:00:00Z","activityName":"2025 Consulting","recipient":"primary","reportedTipIncomeCents":0}],"sourceRecordCrosswalk":[]}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000401', repeat('a', 64), true, '39000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'The crosswalk must account for every current business-profile, rental-property, and Form 1099 record exactly once.', 'direct server inserts cannot omit persisted profile or rental rows'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000201', 2025,
      '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000510","kind":"schedule_c","businessRecordId":"39000000-0000-4000-8000-000000000301","businessRecordUpdatedAt":"2025-01-04T00:00:00Z","activityName":"2025 Consulting","recipient":"primary","reportedTipIncomeCents":0}],"sourceRecordCrosswalk":[]}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000401', repeat('a', 64), true, '39000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Schedule C inventory activity must reference the current exact-profile business row revision.', 'a changed Schedule C row revision makes the saved inventory stale'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000201', 2025,
      '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000511","kind":"schedule_c","businessRecordId":"39000000-0000-4000-8000-000000000301","businessRecordUpdatedAt":"2025-01-01T00:00:00Z","activityName":"2025 Consulting","recipient":"primary","reportedTipIncomeCents":0}],"sourceRecordCrosswalk":[{"sourceTable":"business_profiles","sourceRecordId":"39000000-0000-4000-8000-000000000303","sourceUpdatedAt":"2025-01-04T00:00:00Z","disposition":"represented","activityId":"39000000-0000-4000-8000-000000000511","reason":null}]}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000401', repeat('a', 64), true, '39000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Business-profile crosswalk row must match the current exact-profile record revision.', 'a changed profile source row revision cannot be attested as current'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000201', 2025,
      '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000512","kind":"schedule_c","businessRecordId":"39000000-0000-4000-8000-000000000301","businessRecordUpdatedAt":"2025-01-01T00:00:00Z","activityName":"2025 Consulting","recipient":"primary","reportedTipIncomeCents":0}],"sourceRecordCrosswalk":[{"sourceTable":"business_profiles","sourceRecordId":"39000000-0000-4000-8000-000000000303","sourceUpdatedAt":"2025-01-02T00:00:00Z","disposition":"represented","activityId":"39000000-0000-4000-8000-000000000512","reason":null},{"sourceTable":"rental_properties","sourceRecordId":"39000000-0000-4000-8000-000000000304","sourceUpdatedAt":"2025-01-03T00:00:00Z","disposition":"not_applicable","activityId":null,"reason":"No 2025 rental activity."},{"sourceTable":"tax_1099_forms","sourceRecordId":"39000000-0000-4000-8000-000000000305","sourceUpdatedAt":"2025-01-03T00:00:00Z","disposition":"represented","activityId":"39000000-0000-4000-8000-000000000512","reason":null}]}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000401', repeat('a', 64), true, '39000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Form 1099 crosswalk row must match the current exact-profile record revision.', 'a changed Form 1099 revision requires a refreshed inventory'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000201', 2025,
      '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000509","kind":"schedule_c","businessRecordId":"39000000-0000-4000-8000-000000000301","businessRecordUpdatedAt":"2025-01-01T00:00:00Z","activityName":"2025 Consulting","recipient":"primary","reportedTipIncomeCents":0}],"sourceRecordCrosswalk":[{"sourceTable":"business_profiles","sourceRecordId":"39000000-0000-4000-8000-000000000303","sourceUpdatedAt":"2025-01-02T00:00:00Z","disposition":"represented","activityId":"39000000-0000-4000-8000-000000000509","reason":null},{"sourceTable":"rental_properties","sourceRecordId":"39000000-0000-4000-8000-000000000304","sourceUpdatedAt":"2025-01-03T00:00:00Z","disposition":"not_applicable","activityId":null,"reason":""}]}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000401', repeat('a', 64), true, '39000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'A not-applicable profile record requires a reason and cannot link to an activity.', 'not-applicable crosswalk rows require a non-empty reason'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000201', 2025,
      '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000505","kind":"schedule_c","businessRecordId":"39000000-0000-4000-8000-000000000301","businessRecordUpdatedAt":"2025-01-01T00:00:00Z","activityName":"Wrong Name","recipient":"primary","reportedTipIncomeCents":0}],"sourceRecordCrosswalk":[]}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000401', repeat('a', 64), true, '39000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Schedule C inventory activity must reference the current exact-profile business row revision.', 'Schedule C name and recipient must match the saved fact'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000201', 2025, '{"schemaVersion":"business-tip-inventory-v3","activities":[],"sourceRecordCrosswalk":[]}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000401', repeat('a', 64), true, '39000000-0000-4000-8000-000000000104'
    )$$,
  'P0001', 'Business activity inventory must be created by the owner for the exact 2024, 2025, or 2026 profile.', 'an owner cannot submit inventory for another user'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000201', 2025,
      '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000506","kind":"schedule_c","businessRecordId":"39000000-0000-4000-8000-000000000302","businessRecordUpdatedAt":"2026-01-01T00:00:00Z","activityName":"Wrong Year","recipient":"primary","reportedTipIncomeCents":0}],"sourceRecordCrosswalk":[]}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000401', repeat('a', 64), true, '39000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Schedule C inventory activity must reference the current exact-profile business row revision.', 'a Schedule C inventory item cannot cross profiles or years'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_attestations (
      tax_profile_id, tax_year, activity_inventory, inventory_sha256, source_document_id, source_document_sha256, attests_complete_inventory, created_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000201', 2025,
      '{"schemaVersion":"business-tip-inventory-v3","activities":[{"activityId":"39000000-0000-4000-8000-000000000507","kind":"schedule_c","businessRecordId":"39000000-0000-4000-8000-000000000301","businessRecordUpdatedAt":"2025-01-01T00:00:00Z","activityName":"2025 Consulting","recipient":"primary","reportedTipIncomeCents":0}],"sourceRecordCrosswalk":[{"sourceTable":"business_profiles","sourceRecordId":"39000000-0000-4000-8000-000000000303","sourceUpdatedAt":"2025-01-02T00:00:00Z","disposition":"represented","activityId":"39000000-0000-4000-8000-000000000507","reason":null},{"sourceTable":"rental_properties","sourceRecordId":"39000000-0000-4000-8000-000000000304","sourceUpdatedAt":"2025-01-03T00:00:00Z","disposition":"not_applicable","activityId":null,"reason":"No activity per exact-year workpaper."},{"sourceTable":"tax_1099_forms","sourceRecordId":"39000000-0000-4000-8000-000000000305","sourceUpdatedAt":"2025-01-04T00:00:00Z","disposition":"not_applicable","activityId":null,"reason":"No 2025 business tip source."}]}'::jsonb,
      repeat('e', 64), '39000000-0000-4000-8000-000000000402', repeat('b', 64), true, '39000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Business-tip inventory evidence must use the owner’s current source-document checksum.', 'an inventory cannot bind another taxpayer’s source document'
);
SELECT throws_ok(
  $$UPDATE public.tax_phase2_schedule1a_business_tip_inventory_attestations SET inventory_sha256 = repeat('f', 64) WHERE id = '39000000-0000-4000-8000-000000000501'$$,
  'P0001', 'Business-tip activity inventory attestations are append-only.', 'inventory revisions cannot mutate prior snapshots'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations WHERE id = '39000000-0000-4000-8000-000000000501'$$,
  'P0001', 'Business-tip activity inventory attestations are append-only.', 'inventory revisions cannot delete prior snapshots'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_reviews (
      inventory_attestation_id, tax_profile_id, tax_year, inventory_sha256, observed_inventory_sha256,
      source_document_sha256, source_page_start, source_page_end, review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000501', '39000000-0000-4000-8000-000000000201', 2025,
      repeat('c', 64), repeat('c', 64), repeat('a', 64), 1, 3, 'reviewer_matches_source', 'tax-reviewer', '39000000-0000-4000-8000-000000000101'
    )$$,
  'P0001', 'Independent business-tip inventory review must bind the current exact owner, year, attestation, and source checksum.', 'the taxpayer cannot independently review their own inventory'
);
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_reviews (
      inventory_attestation_id, tax_profile_id, tax_year, inventory_sha256, observed_inventory_sha256,
      source_document_sha256, source_page_start, source_page_end, review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000501', '39000000-0000-4000-8000-000000000201', 2025,
      repeat('e', 64), repeat('e', 64), repeat('a', 64), 1, 3, 'reviewer_matches_source', 'tax-reviewer', '39000000-0000-4000-8000-000000000104'
    )$$,
  'P0001', 'Independent business-tip inventory review must bind the current exact owner, year, attestation, and source checksum.', 'a review cannot claim a different inventory digest'
);
SELECT throws_ok(
  $$UPDATE public.tax_phase2_schedule1a_business_tip_inventory_reviews SET review_outcome = 'reviewer_conflicts_with_source' WHERE inventory_attestation_id = '39000000-0000-4000-8000-000000000501'$$,
  'P0001', 'Business-tip activity inventory reviews are append-only.', 'review history cannot be updated'
);
SELECT throws_ok(
  $$DELETE FROM public.tax_phase2_schedule1a_business_tip_inventory_reviews WHERE inventory_attestation_id = '39000000-0000-4000-8000-000000000501'$$,
  'P0001', 'Business-tip activity inventory reviews are append-only.', 'review history cannot be deleted'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"39000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations WHERE tax_profile_id = '39000000-0000-4000-8000-000000000201'), 1, 'owners can read their own inventory attestation');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_schedule1a_business_tip_inventory_reviews WHERE tax_profile_id = '39000000-0000-4000-8000-000000000201'), 1, 'owners can read their own independent inventory review');
SELECT is((SELECT count(*)::integer FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations WHERE tax_profile_id = '39000000-0000-4000-8000-000000000202'), 0, 'owners cannot read another taxpayer’s inventory');
SELECT throws_ok(
  $$INSERT INTO public.tax_phase2_schedule1a_business_tip_inventory_reviews (
      inventory_attestation_id, tax_profile_id, tax_year, inventory_sha256, observed_inventory_sha256,
      source_document_sha256, source_page_start, source_page_end, review_outcome, reviewer_role, reviewed_by
    ) VALUES (
      '39000000-0000-4000-8000-000000000501', '39000000-0000-4000-8000-000000000201', 2025,
      repeat('c', 64), repeat('c', 64), repeat('a', 64), 1, 1, 'reviewer_matches_source', 'tax-reviewer', '39000000-0000-4000-8000-000000000104'
    )$$,
  '42501', NULL, 'authenticated users cannot insert independent reviewer records'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;



