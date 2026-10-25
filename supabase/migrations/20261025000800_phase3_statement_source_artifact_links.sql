BEGIN;

ALTER TABLE public.tax_return_source_artifacts
  DROP CONSTRAINT tax_return_source_artifacts_source_record_table_check,
  DROP CONSTRAINT tax_return_source_artifacts_source_kind_check,
  ADD CONSTRAINT tax_return_source_artifacts_source_record_table_check
    CHECK (source_record_table IN (
      'personal_profiles', 'filing_profiles', 'household_members', 'income_sources',
      'business_profiles', 'asset_records', 'investment_accounts', 'rental_properties',
      'deduction_preferences', 'special_tax_situations', 'tax_w2_records', 'tax_businesses',
      'tax_1099_forms', 'tax_business_receipts', 'tax_business_expenses', 'tax_business_vehicles',
      'tax_business_home_offices', 'tax_business_assets', 'tax_ira_contributions',
      'tax_hsa_contributions', 'tax_student_loan_interest', 'tax_self_employed_insurance',
      'tax_self_employed_retirement', 'tax_educator_expenses', 'tax_other_adjustments',
      'tax_medical_expenses', 'tax_salt_facts', 'tax_mortgage_interest',
      'tax_charitable_contributions', 'tax_casualty_losses', 'tax_investment_interest',
      'tax_other_itemized_deductions', 'tax_itemized_return_facts',
      'tax_federal_credit_claim_inventory', 'tax_form_8919_recipient_facts',
      'tax_form_4137_recipient_facts', 'tax_phase2_schedule1a_magi_facts',
      'tax_phase2_schedule1a_2026_magi_facts', 'tax_phase3_schedule_f_reported_facts',
      'tax_phase3_schedule_se_reported_facts', 'tax_phase3_schedule1_part_i_reported_facts',
      'tax_phase3_schedule_se_optional_method_history'
    )),
  ADD CONSTRAINT tax_return_source_artifacts_source_kind_check
    CHECK (source_kind IN (
      'taxpayer_identity', 'w2', 'w2_qualified_tip', '1099', 'schedule_c', 'adjustment',
      'itemized_deduction', 'federal_credit', 'form_8919', 'form_4137_qualified_tip',
      'form_4137_employer_identity', 'schedule1a_magi', 'schedule1a_business_tips',
      'schedule_f', 'schedule_se', 'schedule1_part_i',
      'schedule_se_optional_method_history', 'other'
    ));

CREATE OR REPLACE FUNCTION public.validate_tax_return_phase3_statement_source_artifact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  expected_kind text;
  source_row_matches boolean := false;
BEGIN
  expected_kind := CASE NEW.source_record_table
    WHEN 'tax_phase3_schedule_f_reported_facts' THEN 'schedule_f'
    WHEN 'tax_phase3_schedule_se_reported_facts' THEN 'schedule_se'
    WHEN 'tax_phase3_schedule1_part_i_reported_facts' THEN 'schedule1_part_i'
    WHEN 'tax_phase3_schedule_se_optional_method_history' THEN 'schedule_se_optional_method_history'
    ELSE NULL
  END;

  IF expected_kind IS NULL THEN
    IF NEW.source_kind IN (
      'schedule_f', 'schedule_se', 'schedule1_part_i', 'schedule_se_optional_method_history'
    ) THEN
      RAISE EXCEPTION 'Phase 3 statement evidence must link to the exact supported reported-statement table.';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.source_kind IS DISTINCT FROM expected_kind THEN
    RAISE EXCEPTION 'Phase 3 statement source category does not match its reported-statement table.';
  END IF;
  IF NEW.tax_year NOT IN (2024, 2025, 2026) THEN
    RAISE EXCEPTION 'Phase 3 statement source links support tax years 2024 through 2026.';
  END IF;

  EXECUTE format(
    'SELECT EXISTS (
       SELECT 1
       FROM public.%I r
       JOIN public.tax_profiles p ON p.id = r.tax_profile_id
       WHERE r.id = $1
         AND r.tax_profile_id = $2
         AND r.tax_year = $3
         AND p.user_id = $4
         AND p.tax_year = $3
         AND r.source_document_id = $5
         AND r.source_document_sha256 = $6
     )',
    NEW.source_record_table
  ) INTO source_row_matches
  USING NEW.source_record_id, NEW.tax_profile_id, NEW.tax_year,
    NEW.created_by, NEW.document_id, NEW.sha256_at_link;

  IF NOT COALESCE(source_row_matches, false) THEN
    RAISE EXCEPTION 'Phase 3 source artifact must bind to the exact owner-year statement and its recorded source document checksum.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_return_phase3_statement_source_artifact()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_return_source_artifacts_phase3_statement_validate
  BEFORE INSERT ON public.tax_return_source_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_return_phase3_statement_source_artifact();

CREATE UNIQUE INDEX tax_phase3_source_artifact_single_link_per_statement_idx
  ON public.tax_return_source_artifacts (tax_profile_id, tax_year, source_record_table, source_record_id)
  WHERE source_record_table IN (
    'tax_phase3_schedule_f_reported_facts',
    'tax_phase3_schedule_se_reported_facts',
    'tax_phase3_schedule1_part_i_reported_facts',
    'tax_phase3_schedule_se_optional_method_history'
  );

COMMENT ON FUNCTION public.validate_tax_return_phase3_statement_source_artifact() IS
  'Validates append-only links to Phase 3 reported statements for 2024–2026; binds each artifact to the exact owner-year statement, source document ID, and immutable checksum without promoting tax facts or enabling calculations.';

NOTIFY pgrst, 'reload schema';
COMMIT;
