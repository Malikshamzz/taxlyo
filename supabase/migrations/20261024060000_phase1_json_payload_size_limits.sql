-- Bound Phase 1 JSON facts by deterministic serialized UTF-8 size.
-- pg_column_size depends on PostgreSQL storage representation and is STABLE.

ALTER TABLE public.household_members
  DROP CONSTRAINT IF EXISTS household_members_section152e_profile_facts_shape_check;
ALTER TABLE public.household_members
  ADD CONSTRAINT household_members_section152e_profile_facts_shape_check
    CHECK (
      qualifying_child_section152e_facts IS NULL
      OR CASE
        WHEN jsonb_typeof(qualifying_child_section152e_facts) <> 'object' THEN false
        WHEN octet_length(qualifying_child_section152e_facts::text) > 16384 THEN false
        WHEN (qualifying_child_section152e_facts - ARRAY[
          'separationBasis', 'parent1', 'parent2', 'currentTaxpayerParent',
          'currentReturnIncludesBothParents', 'totalChildSupportCents',
          'supportProvidedByOneOrBothParentsCents', 'multipleSupportAgreementApplies',
          'custody', 'release'
        ]::text[]) <> '{}'::jsonb THEN false
        WHEN CASE
          WHEN qualifying_child_section152e_facts->'parent1' IS NULL
            OR qualifying_child_section152e_facts->'parent1' = 'null'::jsonb THEN true
          WHEN jsonb_typeof(qualifying_child_section152e_facts->'parent1') <> 'object' THEN false
          ELSE ((qualifying_child_section152e_facts->'parent1') - ARRAY[
            'isBiologicalOrAdoptiveParent', 'adjustedGrossIncomeDollars'
          ]::text[]) = '{}'::jsonb
        END IS FALSE THEN false
        WHEN CASE
          WHEN qualifying_child_section152e_facts->'parent2' IS NULL
            OR qualifying_child_section152e_facts->'parent2' = 'null'::jsonb THEN true
          WHEN jsonb_typeof(qualifying_child_section152e_facts->'parent2') <> 'object' THEN false
          ELSE ((qualifying_child_section152e_facts->'parent2') - ARRAY[
            'isBiologicalOrAdoptiveParent', 'adjustedGrossIncomeDollars'
          ]::text[]) = '{}'::jsonb
        END IS FALSE THEN false
        WHEN CASE
          WHEN qualifying_child_section152e_facts->'custody' IS NULL
            OR qualifying_child_section152e_facts->'custody' = 'null'::jsonb THEN true
          WHEN jsonb_typeof(qualifying_child_section152e_facts->'custody') <> 'object' THEN false
          ELSE ((qualifying_child_section152e_facts->'custody') - ARRAY[
            'nightsWithParent1', 'nightsWithParent2', 'nightsInCustodyOfEitherParent',
            'separationOccurredDuringTaxYear', 'childLivedWithBothParentsBeforeSeparation',
            'postSeparationPeriodNights', 'postSeparationNightsWithParent1',
            'postSeparationNightsWithParent2', 'temporaryAbsencesAllocated',
            'nightWorkScheduleAffectsCustodialParent', 'childEmancipatedDuringTaxYear',
            'nightsExcludeTimeAfterEmancipation'
          ]::text[]) = '{}'::jsonb
        END IS FALSE THEN false
        WHEN CASE
          WHEN qualifying_child_section152e_facts->'release' IS NULL
            OR qualifying_child_section152e_facts->'release' = 'null'::jsonb THEN true
          WHEN jsonb_typeof(qualifying_child_section152e_facts->'release') <> 'object' THEN false
          ELSE ((qualifying_child_section152e_facts->'release') - ARRAY[
            'method', 'releaseTaxYears', 'releaseAllFutureYears', 'releaseSignedYear',
            'releaseIdentifiesThisChild', 'releaseContainsRequiredFormInformation',
            'releaseOnlyPurposeIsClaimRelease', 'signedByCustodialParent',
            'releaseIsUnconditional', 'attachedToCurrentReturn', 'decreeEffectiveYear',
            'decreeStatesNoncustodialParentMayClaim', 'decreeStatesCustodialParentWillNotClaim',
            'decreePagesAndSignatureAttached', 'decreeChangedAfter1984ToDisallowClaim',
            'noncustodialParentSupportCents', 'revocationStatusReviewed', 'revocationPresent',
            'revocationTaxYears', 'revocationNoticeYear',
            'revocationNoticeProvidedOrReasonablyAttempted'
          ]::text[]) = '{}'::jsonb
        END IS FALSE THEN false
        WHEN CASE
          WHEN qualifying_child_section152e_facts->'release'->'releaseTaxYears' IS NULL
            OR qualifying_child_section152e_facts->'release'->'releaseTaxYears' = 'null'::jsonb THEN true
          WHEN jsonb_typeof(qualifying_child_section152e_facts->'release'->'releaseTaxYears') = 'array'
            THEN jsonb_array_length(qualifying_child_section152e_facts->'release'->'releaseTaxYears') <= 100
          ELSE false
        END IS FALSE THEN false
        WHEN CASE
          WHEN qualifying_child_section152e_facts->'release'->'revocationTaxYears' IS NULL
            OR qualifying_child_section152e_facts->'release'->'revocationTaxYears' = 'null'::jsonb THEN true
          WHEN jsonb_typeof(qualifying_child_section152e_facts->'release'->'revocationTaxYears') = 'array'
            THEN jsonb_array_length(qualifying_child_section152e_facts->'release'->'revocationTaxYears') <= 100
          ELSE false
        END IS FALSE THEN false
        ELSE true
      END
    );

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
  IF jsonb_typeof(value) <> 'array' OR octet_length(value::text) > 16384 THEN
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

    first_night := make_date(substring(first_night_text FROM 1 FOR 4)::integer, substring(first_night_text FROM 6 FOR 2)::integer, substring(first_night_text FROM 9 FOR 2)::integer);
    last_night := make_date(substring(last_night_text FROM 1 FOR 4)::integer, substring(last_night_text FROM 6 FOR 2)::integer, substring(last_night_text FROM 9 FOR 2)::integer);
    IF last_night < first_night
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
  IF jsonb_typeof(value) <> 'object' OR octet_length(value::text) > 8192 THEN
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
    kidnapping_date := make_date(substring(kidnapping_date_text FROM 1 FOR 4)::integer, substring(kidnapping_date_text FROM 6 FOR 2)::integer, substring(kidnapping_date_text FROM 9 FOR 2)::integer);

  END IF;
  IF return_date_text IS NOT NULL THEN
    IF return_date_text !~ '^\d{4}-\d{2}-\d{2}$' THEN
      RETURN false;
    END IF;
    return_date := make_date(substring(return_date_text FROM 1 FOR 4)::integer, substring(return_date_text FROM 6 FOR 2)::integer, substring(return_date_text FROM 9 FOR 2)::integer);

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
