-- Persist taxpayer-reported IRC § 152(e) claim facts only. Reviewer decisions
-- are not accepted here and cannot be supplied through the profile API.
ALTER TABLE public.household_members
  ADD COLUMN IF NOT EXISTS qualifying_child_section152e_facts jsonb;

ALTER TABLE public.household_members
  ADD CONSTRAINT household_members_section152e_profile_facts_shape_check
    CHECK (
      qualifying_child_section152e_facts IS NULL
      OR CASE
        WHEN jsonb_typeof(qualifying_child_section152e_facts) <> 'object' THEN false
        WHEN pg_column_size(qualifying_child_section152e_facts) > 16384 THEN false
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

COMMENT ON COLUMN public.household_members.qualifying_child_section152e_facts IS
  'Nullable taxpayer-reported IRC § 152(e) facts. This JSON must not contain reviewer decisions, names, or taxpayer-identification numbers; source and release evidence remain unverified until a separate server-side review resolves them.';
