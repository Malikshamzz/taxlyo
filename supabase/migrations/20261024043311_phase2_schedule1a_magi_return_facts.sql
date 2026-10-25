BEGIN;

-- Schedule 1-A Part I MAGI inputs are return-level facts for the 2025 return,
-- not W-2 facts. NULL means unresolved; an explicit zero is a reported zero.
CREATE TABLE public.tax_phase2_schedule1a_magi_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL UNIQUE REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year = 2025),
  puerto_rico_excluded_income_cents bigint,
  form2555_line45_cents bigint,
  form2555_line50_cents bigint,
  form4563_line15_cents bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase2_schedule1a_magi_pr_cents_check CHECK (
    puerto_rico_excluded_income_cents IS NULL OR
    (puerto_rico_excluded_income_cents BETWEEN 0 AND 9007199254740991
      AND mod(puerto_rico_excluded_income_cents, 100) = 0)
  ),
  CONSTRAINT tax_phase2_schedule1a_magi_2555_45_cents_check CHECK (
    form2555_line45_cents IS NULL OR
    (form2555_line45_cents BETWEEN 0 AND 9007199254740991
      AND mod(form2555_line45_cents, 100) = 0)
  ),
  CONSTRAINT tax_phase2_schedule1a_magi_2555_50_cents_check CHECK (
    form2555_line50_cents IS NULL OR
    (form2555_line50_cents BETWEEN 0 AND 9007199254740991
      AND mod(form2555_line50_cents, 100) = 0)
  ),
  CONSTRAINT tax_phase2_schedule1a_magi_4563_15_cents_check CHECK (
    form4563_line15_cents IS NULL OR
    (form4563_line15_cents BETWEEN 0 AND 9007199254740991
      AND mod(form4563_line15_cents, 100) = 0)
  )
);

COMMENT ON TABLE public.tax_phase2_schedule1a_magi_facts IS
  'Owner-scoped, taxpayer-reported 2025 Schedule 1-A Part I MAGI addbacks. NULL is unresolved and zero is an explicit reported zero; these facts are not independently reviewed or filing-approved.';

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_schedule1a_magi_facts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  profile_tax_year integer;
BEGIN
  SELECT tax_year INTO profile_tax_year
  FROM public.tax_profiles
  WHERE id = NEW.tax_profile_id;
  IF NOT FOUND OR profile_tax_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Schedule 1-A MAGI tax year must match its tax profile.';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_schedule1a_magi_facts()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_schedule1a_magi_facts_validate
  BEFORE INSERT OR UPDATE ON public.tax_phase2_schedule1a_magi_facts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_schedule1a_magi_facts();

ALTER TABLE public.tax_phase2_schedule1a_magi_facts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_schedule1a_magi_facts
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON TABLE public.tax_phase2_schedule1a_magi_facts FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tax_phase2_schedule1a_magi_facts TO authenticated;

CREATE POLICY tax_phase2_schedule1a_magi_owner_access
  ON public.tax_phase2_schedule1a_magi_facts
  FOR ALL TO authenticated
  USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

COMMIT;

NOTIFY pgrst, 'reload schema';
