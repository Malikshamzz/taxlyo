-- Persist only taxpayer-reported temporary-absence periods. Evidence-review
-- decisions are internal and must never be accepted through household profile
-- JSON.
ALTER TABLE public.household_members
  ADD COLUMN IF NOT EXISTS qualifying_child_temporary_absence_periods jsonb;

CREATE OR REPLACE FUNCTION public.validate_household_member_temp_absence_periods(value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
  period jsonb;
  first_night_text text;
  last_night_text text;
  absent_person_text text;
  reason_text text;
  first_night date;
  last_night date;
  previous_last_night date := NULL;
  period_count integer;
BEGIN
  IF value IS NULL THEN
    RETURN true;
  END IF;
  IF jsonb_typeof(value) <> 'array' OR pg_column_size(value) > 16384 THEN
    RETURN false;
  END IF;

  period_count := jsonb_array_length(value);
  IF period_count > 32 THEN
    RETURN false;
  END IF;

  FOR period IN SELECT entry.value FROM jsonb_array_elements(value) AS entry(value)
  LOOP
    IF jsonb_typeof(period) <> 'object' THEN
      RETURN false;
    END IF;
    IF (period - ARRAY[
        'firstNight', 'lastNight', 'absentPerson', 'reason', 'returnExpected', 'homeMaintained'
      ]::text[]) <> '{}'::jsonb
      OR NOT (period ? 'firstNight')
      OR NOT (period ? 'lastNight')
      OR NOT (period ? 'absentPerson')
      OR NOT (period ? 'reason') THEN
      RETURN false;
    END IF;

    IF (period ? 'returnExpected' AND jsonb_typeof(period->'returnExpected') NOT IN ('boolean', 'null'))
      OR (period ? 'homeMaintained' AND jsonb_typeof(period->'homeMaintained') NOT IN ('boolean', 'null')) THEN
      RETURN false;
    END IF;

    first_night_text := period->>'firstNight';
    last_night_text := period->>'lastNight';
    absent_person_text := period->>'absentPerson';
    reason_text := period->>'reason';
    IF jsonb_typeof(period->'firstNight') <> 'string'
      OR jsonb_typeof(period->'lastNight') <> 'string'
      OR jsonb_typeof(period->'absentPerson') <> 'string'
      OR jsonb_typeof(period->'reason') <> 'string'
      OR absent_person_text NOT IN ('taxpayer', 'dependent', 'both')
      OR first_night_text !~ '^\d{4}-\d{2}-\d{2}$'
      OR last_night_text !~ '^\d{4}-\d{2}-\d{2}$'
      OR reason_text NOT IN ('illness', 'education', 'business', 'vacation', 'military_service', 'juvenile_facility') THEN
      RETURN false;
    END IF;

    first_night := first_night_text::date;
    last_night := last_night_text::date;
    IF to_char(first_night, 'YYYY-MM-DD') <> first_night_text
      OR to_char(last_night, 'YYYY-MM-DD') <> last_night_text
      OR last_night < first_night
      OR (previous_last_night IS NOT NULL AND first_night <= previous_last_night) THEN
      RETURN false;
    END IF;
    previous_last_night := last_night;
  END LOOP;

  RETURN true;
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_household_member_temp_absence_periods(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_household_member_temp_absence_periods(jsonb) TO authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'household_members_temp_absence_periods_shape_check'
      AND conrelid = 'public.household_members'::regclass
  ) THEN
    ALTER TABLE public.household_members
      ADD CONSTRAINT household_members_temp_absence_periods_shape_check
      CHECK (public.validate_household_member_temp_absence_periods(qualifying_child_temporary_absence_periods));
  END IF;
END;
$$;

COMMENT ON COLUMN public.household_members.qualifying_child_temporary_absence_periods IS
  'Bounded taxpayer-reported qualifying-child temporary-absence periods. Profile data does not establish that the absence is eligible or evidence-reviewed.';

COMMENT ON FUNCTION public.validate_household_member_temp_absence_periods(jsonb) IS
  'Validates bounded temporary-absence profile JSON and rejects unknown keys, including reviewer decisions; performs no privileged data access.';
