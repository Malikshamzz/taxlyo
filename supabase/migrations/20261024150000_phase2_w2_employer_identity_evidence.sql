BEGIN;

-- Keep the tax return employer identity separately from the local stable key.
-- Existing rows stay unresolved until the W-2 name and EIN are transcribed.
ALTER TABLE public.tax_w2_records
  ADD COLUMN employer_name text,
  ADD COLUMN employer_ein text;

ALTER TABLE public.tax_w2_records
  ADD CONSTRAINT tax_w2_records_employer_name_check
    CHECK (employer_name IS NULL OR (
      employer_name = btrim(employer_name)
      AND char_length(employer_name) BETWEEN 1 AND 200
      AND employer_name !~ '[[:cntrl:]]'
    )),
  ADD CONSTRAINT tax_w2_records_employer_ein_check
    CHECK (employer_ein IS NULL OR employer_ein ~ '^[0-9]{9}$');

COMMENT ON COLUMN public.tax_w2_records.employer_name IS
  'Employer name as printed in Form W-2 box c. NULL means unresolved; employer_id remains only a local stable key.';
COMMENT ON COLUMN public.tax_w2_records.employer_ein IS
  'Nine-digit employer EIN from Form W-2 box b, stored without punctuation. NULL means unresolved.';

-- One owner-authenticated RPC writes employer identity atomically with the
-- W-2 boxes, RRTA and 2026 tip-reporting facts.
CREATE FUNCTION public.save_tax_w2_record_with_employer_identity(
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
  p_box12_code_tp_tips_cents bigint,
  p_box14b_tipped_occupation_codes jsonb,
  p_compensation_lines jsonb,
  p_supplemental_withholding_method text,
  p_data_source text,
  p_source_document_reference text,
  p_metadata jsonb,
  p_employer_name text,
  p_employer_ein text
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

  IF p_employer_name IS NOT NULL AND (
    p_employer_name <> btrim(p_employer_name)
    OR char_length(p_employer_name) NOT BETWEEN 1 AND 200
    OR p_employer_name ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Employer name must be a trimmed value of 1 to 200 printable characters or NULL.';
  END IF;
  IF p_employer_ein IS NOT NULL AND p_employer_ein !~ '^[0-9]{9}$' THEN
    RAISE EXCEPTION 'Employer EIN must contain exactly nine digits or be NULL.';
  END IF;

  v_record := public.save_tax_w2_record_with_2026_tip_reporting(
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
    p_box14_rrta_compensation_cents,
    p_box14_additional_medicare_tax_withheld_cents,
    p_box12_code_tp_tips_cents,
    p_box14b_tipped_occupation_codes,
    p_compensation_lines,
    p_supplemental_withholding_method,
    p_data_source,
    p_source_document_reference,
    p_metadata
  );

  UPDATE public.tax_w2_records
  SET employer_name = p_employer_name,
      employer_ein = p_employer_ein
  WHERE id = v_record.id AND tax_profile_id = p_tax_profile_id
  RETURNING * INTO v_record;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Form W-2 record was not found in this tax profile.' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_record;
END;
$$;

REVOKE ALL ON FUNCTION public.save_tax_w2_record_with_employer_identity(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  bigint, jsonb, jsonb, text, text, text, jsonb, text, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.save_tax_w2_record_with_employer_identity(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  bigint, jsonb, jsonb, text, text, text, jsonb, text, text
) TO authenticated;

COMMENT ON FUNCTION public.save_tax_w2_record_with_employer_identity(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  bigint, jsonb, jsonb, text, text, text, jsonb, text, text
) IS
  'Owner-scoped atomic W-2 writer. Employer name and EIN are source facts, not eligibility findings; 2026 code TP and occupation codes remain report-only.';

-- The independent source ledger can now compare the required Schedule 1-A
-- employer name and EIN as well as W-2 compensation boxes.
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
    'box14_additional_medicare_tax_withheld_cents',
    'box12_code_tp_tips_cents',
    'box14b_tipped_occupation_codes',
    'employer_name',
    'employer_ein'
  ));

COMMENT ON CONSTRAINT tax_phase2_w2_independent_reviews_source_field_check
  ON public.tax_phase2_w2_independent_reviews IS
  'Allowlisted W-2 source fields for document comparisons. 2026 tip-reporting fields remain 2026-only; employer name and EIN apply to all supported W-2 years.';

NOTIFY pgrst, 'reload schema';

COMMIT;
