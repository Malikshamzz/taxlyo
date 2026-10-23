BEGIN;

-- NULL means the persisted Form W-2 has not had box 8 explicitly reviewed.
-- Do not backfill old rows to zero: a missing value must block the Phase 2
-- result until the source form is checked.
ALTER TABLE public.tax_w2_records
  ADD COLUMN IF NOT EXISTS box8_allocated_tips_cents bigint
  CHECK (
    box8_allocated_tips_cents IS NULL
    OR box8_allocated_tips_cents BETWEEN 0 AND 9007199254740991
  );

COMMENT ON COLUMN public.tax_w2_records.box8_allocated_tips_cents IS
  'Nullable Form W-2 box 8 allocated tips. NULL is unresolved; explicit zero means the source box is blank or zero. Nonzero values block Phase 2 until Form 4137 and related return lines are supported.';

-- Keep the prior authenticated writer intact for older integrations. The
-- current API calls this explicit writer so box 8 is persisted atomically
-- with the W-2 boxes and the existing income-source summary.
CREATE OR REPLACE FUNCTION public.save_tax_w2_record_with_box8(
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

  IF p_box8_allocated_tips_cents IS NOT NULL
    AND p_box8_allocated_tips_cents NOT BETWEEN 0 AND 9007199254740991 THEN
    RAISE EXCEPTION 'Form W-2 box 8 must be NULL or a non-negative safe-integer cent amount.';
  END IF;

  v_record := public.save_tax_w2_record(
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
    p_compensation_lines,
    p_supplemental_withholding_method,
    p_data_source,
    p_source_document_reference,
    p_metadata
  );

  UPDATE public.tax_w2_records
  SET box8_allocated_tips_cents = p_box8_allocated_tips_cents
  WHERE id = v_record.id
    AND tax_profile_id = p_tax_profile_id
  RETURNING * INTO v_record;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Form W-2 record was not found in this tax profile.' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_record;
END;
$$;

REVOKE ALL ON FUNCTION public.save_tax_w2_record_with_box8(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_tax_w2_record_with_box8(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) FROM anon;
GRANT EXECUTE ON FUNCTION public.save_tax_w2_record_with_box8(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) TO authenticated;

COMMENT ON FUNCTION public.save_tax_w2_record_with_box8(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) IS
  'Authenticated owner-scoped Phase 2 W-2 writer including nullable box 8 allocated-tip status. Missing box 8 remains unresolved and blocks numerical calculation.';

NOTIFY pgrst, 'reload schema';

COMMIT;
