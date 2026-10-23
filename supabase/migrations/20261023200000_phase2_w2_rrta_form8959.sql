BEGIN;

-- Preserve missing historical box 14 facts as unresolved. A confirmed zero
-- means the source W-2 has no RRTA compensation or Additional Medicare
-- withholding entry for the corresponding item.
ALTER TABLE public.tax_w2_records
  ADD COLUMN box14_rrta_compensation_cents bigint
    CHECK (box14_rrta_compensation_cents IS NULL OR box14_rrta_compensation_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN box14_additional_medicare_tax_withheld_cents bigint
    CHECK (box14_additional_medicare_tax_withheld_cents IS NULL OR box14_additional_medicare_tax_withheld_cents BETWEEN 0 AND 9007199254740991);

COMMENT ON COLUMN public.tax_w2_records.box14_rrta_compensation_cents IS
  'Nullable Form W-2 box 14 railroad retirement compensation and tips. NULL is unresolved; zero is an explicit source-confirmed zero. Used only in the retained 2025 Form 8959 RRTA slice.';
COMMENT ON COLUMN public.tax_w2_records.box14_additional_medicare_tax_withheld_cents IS
  'Nullable Form W-2 box 14 Additional Medicare Tax withheld on RRTA compensation. NULL is unresolved; zero is an explicit source-confirmed zero. Used only in the retained 2025 Form 8959 withholding reconciliation.';

-- The original authenticated W-2 writer remains available for existing
-- integrations. This wrapper persists the two source-specific box 14 facts
-- in the same database transaction as the W-2 and income-source summary.
CREATE OR REPLACE FUNCTION public.save_tax_w2_record_with_box8_and_rrta(
  p_tax_profile_id uuid,
  p_record_id uuid,
  p_employer_id text,
  p_employment_relationship_id text,
  p_recipient text,
  p_reporting_status text,
  p_corrects_w2_id uuid,
  p_box1_federal_taxable_wages_cents bigint,
  p_box2_federal_income_tax_withheld_cents bigint,
  p_box3_social_security_wages_cents bigint,
  p_box4_social_security_tax_withheld_cents bigint,
  p_box5_medicare_wages_cents bigint,
  p_box6_medicare_tax_withheld_cents bigint,
  p_box7_social_security_tips_cents bigint,
  p_box8_allocated_tips_cents bigint,
  p_box14_rrta_compensation_cents bigint,
  p_box14_additional_medicare_tax_withheld_cents bigint,
  p_compensation_lines jsonb,
  p_supplemental_withholding_method text,
  p_data_source text,
  p_source_document_reference text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.tax_w2_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_record public.tax_w2_records;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.can_access_tax_profile(p_tax_profile_id) THEN
    RAISE EXCEPTION 'You do not have access to this tax profile.' USING ERRCODE = '42501';
  END IF;

  IF p_box14_rrta_compensation_cents IS NOT NULL
    AND p_box14_rrta_compensation_cents NOT BETWEEN 0 AND 9007199254740991 THEN
    RAISE EXCEPTION 'Form W-2 box 14 RRTA compensation must be NULL or a non-negative safe-integer cent amount.';
  END IF;
  IF p_box14_additional_medicare_tax_withheld_cents IS NOT NULL
    AND p_box14_additional_medicare_tax_withheld_cents NOT BETWEEN 0 AND 9007199254740991 THEN
    RAISE EXCEPTION 'Form W-2 box 14 RRTA Additional Medicare withholding must be NULL or a non-negative safe-integer cent amount.';
  END IF;
  IF p_box14_additional_medicare_tax_withheld_cents > 0 AND p_box14_rrta_compensation_cents IS NULL THEN
    RAISE EXCEPTION 'RRTA Additional Medicare withholding cannot be saved while RRTA compensation is unresolved.';
  END IF;

  v_record := public.save_tax_w2_record_with_box8(
    p_tax_profile_id,
    p_record_id,
    p_employer_id,
    p_employment_relationship_id,
    p_recipient,
    p_reporting_status,
    p_corrects_w2_id,
    p_box1_federal_taxable_wages_cents,
    p_box2_federal_income_tax_withheld_cents,
    p_box3_social_security_wages_cents,
    p_box4_social_security_tax_withheld_cents,
    p_box5_medicare_wages_cents,
    p_box6_medicare_tax_withheld_cents,
    p_box7_social_security_tips_cents,
    p_box8_allocated_tips_cents,
    p_compensation_lines,
    p_supplemental_withholding_method,
    p_data_source,
    p_source_document_reference,
    p_metadata
  );

  UPDATE public.tax_w2_records
  SET box14_rrta_compensation_cents = p_box14_rrta_compensation_cents,
      box14_additional_medicare_tax_withheld_cents = p_box14_additional_medicare_tax_withheld_cents
  WHERE id = v_record.id AND tax_profile_id = p_tax_profile_id
  RETURNING * INTO v_record;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Form W-2 record was not found in this tax profile.' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_record;
END;
$$;

REVOKE ALL ON FUNCTION public.save_tax_w2_record_with_box8_and_rrta(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_tax_w2_record_with_box8_and_rrta(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) FROM service_role;
GRANT EXECUTE ON FUNCTION public.save_tax_w2_record_with_box8_and_rrta(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) TO authenticated;

COMMENT ON FUNCTION public.save_tax_w2_record_with_box8_and_rrta(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) IS
  'Authenticated owner-scoped W-2 writer including nullable Form W-2 box 8 and box 14 RRTA amounts. NULL box 14 values remain unresolved and block a complete 2025 Form 8959 result.';

-- Extend the append-only source comparison ledger to cover both RRTA values.
ALTER TABLE public.tax_phase2_w2_independent_reviews
  DROP CONSTRAINT IF EXISTS tax_phase2_w2_independent_reviews_source_field_check;
ALTER TABLE public.tax_phase2_w2_independent_reviews
  ADD CONSTRAINT tax_phase2_w2_independent_reviews_source_field_check CHECK (source_field IN (
    'box1_federal_taxable_wages_cents',
    'box2_federal_income_tax_withheld_cents',
    'box3_social_security_wages_cents',
    'box4_social_security_tax_withheld_cents',
    'box5_medicare_wages_cents',
    'box6_medicare_tax_withheld_cents',
    'box7_social_security_tips_cents',
    'box8_allocated_tips_cents',
    'box14_rrta_compensation_cents',
    'box14_additional_medicare_tax_withheld_cents'
  ));

COMMENT ON CONSTRAINT tax_phase2_w2_independent_reviews_source_field_check
  ON public.tax_phase2_w2_independent_reviews IS
  'Only W-2 box values, including explicit box 14 RRTA facts, may be compared against the linked source document.';

NOTIFY pgrst, 'reload schema';

COMMIT;
