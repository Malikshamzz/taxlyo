-- Phase 2: persistent, source-reconciled Form W-2 facts.
--
-- A generic income total cannot replace Form W-2 boxes 1–7: federal wages,
-- Social Security wages/tips, Medicare wages, and withholding are distinct
-- tax facts. This table is scoped to the existing tax_profiles owner model,
-- so an API caller cannot supply another user's filing facts to calculate tax.

CREATE TABLE IF NOT EXISTS public.tax_w2_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  income_source_id uuid NOT NULL UNIQUE REFERENCES public.income_sources(id) ON DELETE RESTRICT,
  employer_id text NOT NULL CHECK (char_length(employer_id) BETWEEN 1 AND 180),
  employment_relationship_id text NOT NULL CHECK (char_length(employment_relationship_id) BETWEEN 1 AND 180),
  recipient text NOT NULL CHECK (recipient IN ('primary', 'spouse')),
  reporting_status text NOT NULL CHECK (reporting_status IN ('original', 'corrected_replacement')),
  corrects_w2_id uuid REFERENCES public.tax_w2_records(id) ON DELETE RESTRICT,
  box1_federal_taxable_wages_cents bigint NOT NULL DEFAULT 0 CHECK (box1_federal_taxable_wages_cents BETWEEN 0 AND 9007199254740991),
  box2_federal_income_tax_withheld_cents bigint NOT NULL DEFAULT 0 CHECK (box2_federal_income_tax_withheld_cents BETWEEN 0 AND 9007199254740991),
  box3_social_security_wages_cents bigint NOT NULL DEFAULT 0 CHECK (box3_social_security_wages_cents BETWEEN 0 AND 9007199254740991),
  box4_social_security_tax_withheld_cents bigint NOT NULL DEFAULT 0 CHECK (box4_social_security_tax_withheld_cents BETWEEN 0 AND 9007199254740991),
  box5_medicare_wages_cents bigint NOT NULL DEFAULT 0 CHECK (box5_medicare_wages_cents BETWEEN 0 AND 9007199254740991),
  box6_medicare_tax_withheld_cents bigint NOT NULL DEFAULT 0 CHECK (box6_medicare_tax_withheld_cents BETWEEN 0 AND 9007199254740991),
  box7_social_security_tips_cents bigint NOT NULL DEFAULT 0 CHECK (box7_social_security_tips_cents BETWEEN 0 AND 9007199254740991),
  compensation_lines jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(compensation_lines) = 'array'),
  supplemental_withholding_method text CHECK (supplemental_withholding_method IS NULL OR supplemental_withholding_method IN ('aggregate', 'flat_rate', 'other')),
  data_source text NOT NULL DEFAULT 'user_entered' CHECK (data_source IN ('user_entered', 'document_extracted', 'estimated', 'imported')),
  source_document_reference text CHECK (source_document_reference IS NULL OR char_length(source_document_reference) <= 240),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_w2_records_correction_shape_check CHECK (
    (reporting_status = 'original' AND corrects_w2_id IS NULL)
    OR (reporting_status = 'corrected_replacement' AND corrects_w2_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS tax_w2_records_one_original_per_employment
  ON public.tax_w2_records (tax_profile_id, recipient, employer_id, employment_relationship_id)
  WHERE reporting_status = 'original';

CREATE UNIQUE INDEX IF NOT EXISTS tax_w2_records_one_replacement_per_original
  ON public.tax_w2_records (corrects_w2_id)
  WHERE corrects_w2_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS tax_w2_records_profile_recipient_idx
  ON public.tax_w2_records (tax_profile_id, recipient, updated_at DESC);

-- A correction is permitted only within the same taxpayer profile. The FK
-- protects referential integrity; this trigger protects the ownership scope.
CREATE OR REPLACE FUNCTION public.validate_tax_w2_record_relationship()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  original_profile_id uuid;
  original_reporting_status text;
  income_source_profile_id uuid;
BEGIN
  SELECT tax_profile_id INTO income_source_profile_id
  FROM public.income_sources
  WHERE id = NEW.income_source_id;

  IF income_source_profile_id IS NULL OR income_source_profile_id <> NEW.tax_profile_id THEN
    RAISE EXCEPTION 'Form W-2 source income must belong to the same tax profile.';
  END IF;

  IF NEW.reporting_status = 'corrected_replacement' THEN
    SELECT tax_profile_id, reporting_status INTO original_profile_id, original_reporting_status
    FROM public.tax_w2_records
    WHERE id = NEW.corrects_w2_id;

    IF original_profile_id IS NULL THEN
      RAISE EXCEPTION 'Corrected Form W-2 must reference an existing original Form W-2.';
    END IF;

    IF original_profile_id <> NEW.tax_profile_id THEN
      RAISE EXCEPTION 'Corrected Form W-2 must remain within the same tax profile.';
    END IF;

    IF original_reporting_status <> 'original' THEN
      RAISE EXCEPTION 'Corrected Form W-2 must reference an original Form W-2.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_tax_w2_records_validate_relationship ON public.tax_w2_records;
CREATE TRIGGER tr_tax_w2_records_validate_relationship
  BEFORE INSERT OR UPDATE OF tax_profile_id, income_source_id, reporting_status, corrects_w2_id
  ON public.tax_w2_records
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_w2_record_relationship();

DROP TRIGGER IF EXISTS tr_tax_w2_records_updated_at ON public.tax_w2_records;
CREATE TRIGGER tr_tax_w2_records_updated_at
  BEFORE UPDATE ON public.tax_w2_records
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.tax_w2_records ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tax_w2_records FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_w2_records FROM authenticated;
GRANT SELECT ON TABLE public.tax_w2_records TO authenticated;

DROP POLICY IF EXISTS tax_w2_records_access ON public.tax_w2_records;
DROP POLICY IF EXISTS tax_w2_records_select ON public.tax_w2_records;
CREATE POLICY tax_w2_records_select
  ON public.tax_w2_records
  FOR SELECT
  TO authenticated
  USING ((SELECT public.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_w2_records IS
  'Phase 2 Form W-2 boxes and compensation-ledger facts. Values are owner-scoped by tax profile and never inferred from a generic income total.';
COMMENT ON COLUMN public.tax_w2_records.compensation_lines IS
  'A JSON array of explicit compensation classifications used only after server-side validation and W-2 box reconciliation.';
COMMENT ON COLUMN public.tax_w2_records.corrects_w2_id IS
  'The original W-2 replaced by this W-2c-equivalent record; the trigger requires the same tax profile.';

-- Keep the existing income module and the detailed W-2 module synchronized in
-- one transaction. This tightly scoped SECURITY DEFINER function is the only
-- write capability: it verifies auth.uid() and profile access before either
-- write occurs, and direct table INSERT/UPDATE/DELETE grants are revoked.
CREATE OR REPLACE FUNCTION public.save_tax_w2_record(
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
  p_compensation_lines jsonb,
  p_supplemental_withholding_method text,
  p_data_source text,
  p_source_document_reference text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.tax_w2_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_income_source_id uuid;
  v_tax_year integer;
  v_record public.tax_w2_records;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.can_access_tax_profile(p_tax_profile_id) THEN
    RAISE EXCEPTION 'You do not have access to this tax profile.' USING ERRCODE = '42501';
  END IF;

  SELECT tax_year INTO v_tax_year
  FROM public.tax_profiles
  WHERE id = p_tax_profile_id;

  IF v_tax_year IS NULL THEN
    RAISE EXCEPTION 'Tax profile does not exist.';
  END IF;

  IF p_record_id IS NULL THEN
    INSERT INTO public.income_sources (
      tax_profile_id, income_type, payer_name, amount_cents,
      federal_tax_withheld_cents, tax_year_earned, description, data_source
    ) VALUES (
      p_tax_profile_id, 'w2', p_employer_id, p_box1_federal_taxable_wages_cents,
      p_box2_federal_income_tax_withheld_cents, v_tax_year, 'Form W-2', p_data_source
    ) RETURNING id INTO v_income_source_id;

    INSERT INTO public.tax_w2_records (
      tax_profile_id, income_source_id, employer_id, employment_relationship_id,
      recipient, reporting_status, corrects_w2_id,
      box1_federal_taxable_wages_cents, box2_federal_income_tax_withheld_cents,
      box3_social_security_wages_cents, box4_social_security_tax_withheld_cents,
      box5_medicare_wages_cents, box6_medicare_tax_withheld_cents,
      box7_social_security_tips_cents, compensation_lines,
      supplemental_withholding_method, data_source, source_document_reference, metadata
    ) VALUES (
      p_tax_profile_id, v_income_source_id, p_employer_id, p_employment_relationship_id,
      p_recipient, p_reporting_status, p_corrects_w2_id,
      p_box1_federal_taxable_wages_cents, p_box2_federal_income_tax_withheld_cents,
      p_box3_social_security_wages_cents, p_box4_social_security_tax_withheld_cents,
      p_box5_medicare_wages_cents, p_box6_medicare_tax_withheld_cents,
      p_box7_social_security_tips_cents, COALESCE(p_compensation_lines, '[]'::jsonb),
      p_supplemental_withholding_method, p_data_source, p_source_document_reference,
      COALESCE(p_metadata, '{}'::jsonb)
    ) RETURNING * INTO v_record;
  ELSE
    SELECT income_source_id INTO v_income_source_id
    FROM public.tax_w2_records
    WHERE id = p_record_id AND tax_profile_id = p_tax_profile_id;

    IF v_income_source_id IS NULL THEN
      RAISE EXCEPTION 'Form W-2 record was not found in this tax profile.' USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.income_sources
    SET payer_name = p_employer_id,
        amount_cents = p_box1_federal_taxable_wages_cents,
        federal_tax_withheld_cents = p_box2_federal_income_tax_withheld_cents,
        tax_year_earned = v_tax_year,
        data_source = p_data_source
    WHERE id = v_income_source_id AND tax_profile_id = p_tax_profile_id;

    UPDATE public.tax_w2_records
    SET employer_id = p_employer_id,
        employment_relationship_id = p_employment_relationship_id,
        recipient = p_recipient,
        reporting_status = p_reporting_status,
        corrects_w2_id = p_corrects_w2_id,
        box1_federal_taxable_wages_cents = p_box1_federal_taxable_wages_cents,
        box2_federal_income_tax_withheld_cents = p_box2_federal_income_tax_withheld_cents,
        box3_social_security_wages_cents = p_box3_social_security_wages_cents,
        box4_social_security_tax_withheld_cents = p_box4_social_security_tax_withheld_cents,
        box5_medicare_wages_cents = p_box5_medicare_wages_cents,
        box6_medicare_tax_withheld_cents = p_box6_medicare_tax_withheld_cents,
        box7_social_security_tips_cents = p_box7_social_security_tips_cents,
        compensation_lines = COALESCE(p_compensation_lines, '[]'::jsonb),
        supplemental_withholding_method = p_supplemental_withholding_method,
        data_source = p_data_source,
        source_document_reference = p_source_document_reference,
        metadata = COALESCE(p_metadata, '{}'::jsonb)
    WHERE id = p_record_id AND tax_profile_id = p_tax_profile_id
    RETURNING * INTO v_record;
  END IF;

  RETURN v_record;
END;
$$;

REVOKE ALL ON FUNCTION public.save_tax_w2_record(uuid, uuid, text, text, text, text, uuid, bigint, bigint, bigint, bigint, bigint, bigint, bigint, jsonb, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_tax_w2_record(uuid, uuid, text, text, text, text, uuid, bigint, bigint, bigint, bigint, bigint, bigint, bigint, jsonb, text, text, text, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
