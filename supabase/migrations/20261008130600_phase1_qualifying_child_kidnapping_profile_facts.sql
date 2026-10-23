-- Persist bounded taxpayer-reported kidnapped-child facts only. Independent
-- evidence-review decisions must remain server-side and are not profile input.
ALTER TABLE public.household_members
  ADD COLUMN IF NOT EXISTS qualifying_child_kidnapping_facts jsonb;

CREATE OR REPLACE FUNCTION public.validate_household_member_kidnapping_facts(value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
  kidnapping_date_text text;
  return_date_text text;
  kidnapping_date date;
  return_date date;
  nights_value numeric;
BEGIN
  IF value IS NULL THEN
    RETURN true;
  END IF;
  IF jsonb_typeof(value) <> 'object' OR pg_column_size(value) > 8192 THEN
    RETURN false;
  END IF;
  IF (value - ARRAY[
      'kidnappingDate', 'returnDate', 'lawEnforcementPresumesNonFamilyKidnapping',
      'nightsWithTaxpayerBeforeKidnapping', 'nightsWithTaxpayerAfterReturn'
    ]::text[]) <> '{}'::jsonb THEN
    RETURN false;
  END IF;

  IF (value ? 'kidnappingDate' AND jsonb_typeof(value->'kidnappingDate') NOT IN ('string', 'null'))
    OR (value ? 'returnDate' AND jsonb_typeof(value->'returnDate') NOT IN ('string', 'null'))
    OR (value ? 'lawEnforcementPresumesNonFamilyKidnapping'
      AND jsonb_typeof(value->'lawEnforcementPresumesNonFamilyKidnapping') NOT IN ('boolean', 'null')) THEN
    RETURN false;
  END IF;

  kidnapping_date_text := value->>'kidnappingDate';
  return_date_text := value->>'returnDate';
  IF kidnapping_date_text IS NOT NULL THEN
    IF kidnapping_date_text !~ '^\d{4}-\d{2}-\d{2}$' THEN
      RETURN false;
    END IF;
    kidnapping_date := kidnapping_date_text::date;
    IF to_char(kidnapping_date, 'YYYY-MM-DD') <> kidnapping_date_text THEN
      RETURN false;
    END IF;
  END IF;
  IF return_date_text IS NOT NULL THEN
    IF return_date_text !~ '^\d{4}-\d{2}-\d{2}$' THEN
      RETURN false;
    END IF;
    return_date := return_date_text::date;
    IF to_char(return_date, 'YYYY-MM-DD') <> return_date_text THEN
      RETURN false;
    END IF;
  END IF;
  IF kidnapping_date IS NOT NULL AND return_date IS NOT NULL AND return_date < kidnapping_date THEN
    RETURN false;
  END IF;

  -- Validate each present period count separately. PostgreSQL numeric avoids
  -- accepting overflow or fractional night counts through an integer cast.
  IF value ? 'nightsWithTaxpayerBeforeKidnapping'
    AND jsonb_typeof(value->'nightsWithTaxpayerBeforeKidnapping') <> 'null' THEN
    IF jsonb_typeof(value->'nightsWithTaxpayerBeforeKidnapping') <> 'number' THEN
      RETURN false;
    END IF;
    nights_value := (value->>'nightsWithTaxpayerBeforeKidnapping')::numeric;
    IF nights_value <> trunc(nights_value) OR nights_value < 0 OR nights_value > 366 THEN
      RETURN false;
    END IF;
  END IF;
  IF value ? 'nightsWithTaxpayerAfterReturn'
    AND jsonb_typeof(value->'nightsWithTaxpayerAfterReturn') <> 'null' THEN
    IF jsonb_typeof(value->'nightsWithTaxpayerAfterReturn') <> 'number' THEN
      RETURN false;
    END IF;
    nights_value := (value->>'nightsWithTaxpayerAfterReturn')::numeric;
    IF nights_value <> trunc(nights_value) OR nights_value < 0 OR nights_value > 366 THEN
      RETURN false;
    END IF;
  END IF;

  RETURN true;
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_household_member_kidnapping_facts(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_household_member_kidnapping_facts(jsonb) TO authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'household_members_kidnapping_profile_facts_shape_check'
      AND conrelid = 'public.household_members'::regclass
  ) THEN
    ALTER TABLE public.household_members
      ADD CONSTRAINT household_members_kidnapping_profile_facts_shape_check
      CHECK (public.validate_household_member_kidnapping_facts(qualifying_child_kidnapping_facts));
  END IF;
END;
$$;

COMMENT ON COLUMN public.household_members.qualifying_child_kidnapping_facts IS
  'Bounded taxpayer-reported kidnapped-child dates, law-enforcement assertion, and partial-year nights. It excludes reviewer decisions and does not establish the exception until evidence and source-year rules are reviewed.';

COMMENT ON FUNCTION public.validate_household_member_kidnapping_facts(jsonb) IS
  'Validates bounded kidnapped-child profile JSON, rejects unknown keys including reviewer decisions, and performs no privileged data access.';
