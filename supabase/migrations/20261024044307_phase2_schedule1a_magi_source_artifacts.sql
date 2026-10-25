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
      'tax_phase2_schedule1a_magi_facts'
    )),
  ADD CONSTRAINT tax_return_source_artifacts_source_kind_check
    CHECK (source_kind IN (
      'taxpayer_identity', 'w2', '1099', 'schedule_c', 'adjustment',
      'itemized_deduction', 'federal_credit', 'form_8919', 'schedule1a_magi', 'other'
    ));

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_schedule1a_magi_source_artifact()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_user_id uuid;
  source_row_matches boolean := false;
BEGIN
  actor_user_id := CASE
    WHEN auth.role() = 'service_role' THEN NEW.created_by
    ELSE auth.uid()
  END;

  IF NEW.source_record_table = 'tax_phase2_schedule1a_magi_facts' THEN
    IF NEW.source_kind <> 'schedule1a_magi' OR NEW.tax_year <> 2025 THEN
      RAISE EXCEPTION 'Schedule 1-A MAGI evidence must use the 2025 Schedule 1-A MAGI source category.';
    END IF;
    SELECT EXISTS (
      SELECT 1
      FROM public.tax_phase2_schedule1a_magi_facts r
      JOIN public.tax_profiles p ON p.id = r.tax_profile_id
      WHERE r.id = NEW.source_record_id
        AND r.tax_profile_id = NEW.tax_profile_id
        AND r.tax_year = NEW.tax_year
        AND p.tax_year = NEW.tax_year
        AND p.user_id = actor_user_id
    ) INTO source_row_matches;
    IF NOT source_row_matches THEN
      RAISE EXCEPTION 'Schedule 1-A MAGI evidence must link to the authenticated owner’s 2025 fact row.';
    END IF;
  ELSIF NEW.source_kind = 'schedule1a_magi' THEN
    RAISE EXCEPTION 'Schedule 1-A MAGI evidence must link to a Schedule 1-A MAGI fact row.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_schedule1a_magi_source_artifact()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_return_source_artifacts_schedule1a_magi_validate
  BEFORE INSERT ON public.tax_return_source_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_schedule1a_magi_source_artifact();

COMMIT;
