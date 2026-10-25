BEGIN;

-- 2026-only Form W-2 tip reporting facts. NULL remains unresolved; an
-- explicit zero/empty list means the source form was checked and is blank.
ALTER TABLE public.tax_w2_records
  ADD COLUMN box12_code_tp_tips_cents bigint
    CHECK (box12_code_tp_tips_cents IS NULL OR box12_code_tp_tips_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN box14b_tipped_occupation_codes jsonb;

CREATE OR REPLACE FUNCTION public.is_valid_w2_tipped_occupation_codes(p_codes jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT CASE
    WHEN p_codes IS NULL THEN true
    WHEN jsonb_typeof(p_codes) <> 'array' THEN false
    WHEN jsonb_array_length(p_codes) > 2 THEN false
    ELSE NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_codes) AS entry(value)
        WHERE jsonb_typeof(entry.value) <> 'string'
          OR (entry.value #>> '{}') !~ '^[0-9]{3}$'
      )
      AND (
        SELECT count(*) = count(DISTINCT entry.value #>> '{}')
        FROM jsonb_array_elements(p_codes) AS entry(value)
      )
  END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_w2_tipped_occupation_codes(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.tax_w2_records
  ADD CONSTRAINT tax_w2_records_box14b_tipped_occupation_codes_check
  CHECK (public.is_valid_w2_tipped_occupation_codes(box14b_tipped_occupation_codes));

COMMENT ON COLUMN public.tax_w2_records.box12_code_tp_tips_cents IS
  'Nullable 2026 Form W-2 box 12 code TP total cash tips reported to the employer. NULL is unresolved; zero is an explicit source-confirmed zero. It does not by itself establish qualified-tip eligibility or calculate Schedule 1-A.';
COMMENT ON COLUMN public.tax_w2_records.box14b_tipped_occupation_codes IS
  'Nullable 2026 Form W-2 box 14b Treasury Tipped Occupation Codes. NULL is unresolved; [] is an explicit source-confirmed blank. Codes are source transcriptions only and do not adjudicate qualified-tip eligibility.';

-- Keep W-2 boxes, RRTA facts, and the 2026-only tip-reporting facts atomic.
CREATE OR REPLACE FUNCTION public.save_tax_w2_record_with_2026_tip_reporting(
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
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.tax_w2_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_record public.tax_w2_records;
  v_tax_year integer;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.can_access_tax_profile(p_tax_profile_id) THEN
    RAISE EXCEPTION 'You do not have access to this tax profile.' USING ERRCODE = '42501';
  END IF;

  SELECT tax_year INTO v_tax_year
  FROM public.tax_profiles
  WHERE id = p_tax_profile_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The tax profile does not exist.' USING ERRCODE = 'P0002';
  END IF;

  IF v_tax_year <> 2026
    AND (p_box12_code_tp_tips_cents IS NOT NULL OR p_box14b_tipped_occupation_codes IS NOT NULL) THEN
    RAISE EXCEPTION 'Form W-2 box 12 code TP and box 14b tipped-occupation codes are valid only for tax year 2026.';
  END IF;
  IF p_box12_code_tp_tips_cents IS NOT NULL
    AND p_box12_code_tp_tips_cents NOT BETWEEN 0 AND 9007199254740991 THEN
    RAISE EXCEPTION 'Form W-2 box 12 code TP must be NULL or a non-negative safe-integer cent amount.';
  END IF;
  IF NOT public.is_valid_w2_tipped_occupation_codes(p_box14b_tipped_occupation_codes) THEN
    RAISE EXCEPTION 'Form W-2 box 14b must be NULL or contain zero to two unique three-digit occupation codes.';
  END IF;

  v_record := public.save_tax_w2_record_with_box8_and_rrta(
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
    p_compensation_lines,
    p_supplemental_withholding_method,
    p_data_source,
    p_source_document_reference,
    p_metadata
  );

  UPDATE public.tax_w2_records
  SET box12_code_tp_tips_cents = p_box12_code_tp_tips_cents,
      box14b_tipped_occupation_codes = p_box14b_tipped_occupation_codes
  WHERE id = v_record.id AND tax_profile_id = p_tax_profile_id
  RETURNING * INTO v_record;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Form W-2 record was not found in this tax profile.' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_record;
END;
$$;

REVOKE ALL ON FUNCTION public.save_tax_w2_record_with_2026_tip_reporting(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  bigint, jsonb, jsonb, text, text, text, jsonb
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_tax_w2_record_with_2026_tip_reporting(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  bigint, jsonb, jsonb, text, text, text, jsonb
) FROM service_role;
GRANT EXECUTE ON FUNCTION public.save_tax_w2_record_with_2026_tip_reporting(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  bigint, jsonb, jsonb, text, text, text, jsonb
) TO authenticated;

COMMENT ON FUNCTION public.save_tax_w2_record_with_2026_tip_reporting(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  bigint, jsonb, jsonb, text, text, text, jsonb
) IS
  'Authenticated owner-scoped W-2 writer including 2026 box 12 code TP and box 14b source facts. Those facts remain report-only until the annual Schedule 1-A qualified-tip rules and eligibility evidence are implemented.';

-- The source-review ledger keeps only digests, and these new fields remain
-- review-only. Enforce their 2026 applicability at the database boundary.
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
    'box14b_tipped_occupation_codes'
  ));

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_w2_tip_review_year()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.source_field IN ('box12_code_tp_tips_cents', 'box14b_tipped_occupation_codes')
    AND NEW.tax_year <> 2026 THEN
    RAISE EXCEPTION '2026 W-2 tip-reporting fields can only be reviewed for tax year 2026.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_w2_tip_review_year()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_w2_tip_review_year
  BEFORE INSERT ON public.tax_phase2_w2_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_w2_tip_review_year();

COMMENT ON CONSTRAINT tax_phase2_w2_independent_reviews_source_field_check
  ON public.tax_phase2_w2_independent_reviews IS
  'Only allowlisted W-2 source fields may be compared; box 12 code TP and box 14b occupation codes are 2026-only.';

NOTIFY pgrst, 'reload schema';

COMMIT;
