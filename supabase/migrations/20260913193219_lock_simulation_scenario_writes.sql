-- Browser-entered simulation values are useful for exploratory planning, but
-- cannot be allowed to fabricate a completed tax result, shareable artifact,
-- or authoritative tax-profile fact through the Data API.
--
-- Direct mutation is closed for browser roles. The narrowly scoped function
-- below is the only authenticated write path and always creates an
-- owner-scoped, non-shareable, result-free draft.
REVOKE ALL ON TABLE public.simulation_scenarios FROM PUBLIC;
REVOKE ALL ON TABLE public.simulation_scenarios FROM anon;
REVOKE ALL ON TABLE public.simulation_scenarios FROM authenticated;
GRANT SELECT ON TABLE public.simulation_scenarios TO authenticated;

-- This table predates the planning-only boundary and can have differently
-- named owner write policies on an already-deployed database.  Remove every
-- existing policy, rather than assuming the old policy names, before
-- installing the one read-only policy below.  SQL grants above independently
-- deny browser DML, so an unexpected legacy policy cannot re-open it.
DO $$
DECLARE
  v_policy_name text;
BEGIN
  FOR v_policy_name IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'simulation_scenarios'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.simulation_scenarios', v_policy_name);
  END LOOP;
END;
$$;

CREATE POLICY simulation_scenarios_select
  ON public.simulation_scenarios
  FOR SELECT
  TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE OR REPLACE FUNCTION public.save_planning_scenario_draft(
  p_tax_profile_id uuid,
  p_input jsonb
)
RETURNS TABLE (
  id uuid,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_user_id uuid;
  v_profile_tax_year integer;
  v_input_tax_year_numeric numeric;
  v_input_tax_year integer;
  v_normalized_input jsonb;
BEGIN
  v_actor_user_id := auth.uid();

  IF v_actor_user_id IS NULL OR NOT app_private.can_access_tax_profile(p_tax_profile_id) THEN
    RAISE EXCEPTION 'You do not have access to this tax profile.' USING ERRCODE = '42501';
  END IF;

  IF p_input IS NULL OR jsonb_typeof(p_input) <> 'object' THEN
    RAISE EXCEPTION 'Planning draft input must be a JSON object.' USING ERRCODE = '22023';
  END IF;

  IF NOT (p_input ?& ARRAY[
    'taxYear',
    'state',
    'targetState',
    'businessType',
    'filingStatus',
    'annualIncomeDollars',
    'knownDeductionsDollars',
    'growthRatePercent',
    'deductionBoostPercent',
    'retirementContributionDollars',
    'comparisonMode'
  ])
  OR EXISTS (
    SELECT 1
    FROM jsonb_object_keys(p_input) AS supplied(key_name)
    WHERE supplied.key_name NOT IN (
      'taxYear',
      'state',
      'targetState',
      'businessType',
      'filingStatus',
      'annualIncomeDollars',
      'knownDeductionsDollars',
      'growthRatePercent',
      'deductionBoostPercent',
      'retirementContributionDollars',
      'comparisonMode'
    )
  ) THEN
    RAISE EXCEPTION 'Planning draft input has missing or unsupported fields.' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(p_input -> 'taxYear') <> 'number'
    OR jsonb_typeof(p_input -> 'state') <> 'string'
    OR jsonb_typeof(p_input -> 'targetState') <> 'string'
    OR jsonb_typeof(p_input -> 'businessType') <> 'string'
    OR jsonb_typeof(p_input -> 'filingStatus') <> 'string'
    OR jsonb_typeof(p_input -> 'annualIncomeDollars') <> 'number'
    OR jsonb_typeof(p_input -> 'knownDeductionsDollars') <> 'number'
    OR jsonb_typeof(p_input -> 'growthRatePercent') <> 'number'
    OR jsonb_typeof(p_input -> 'deductionBoostPercent') <> 'number'
    OR jsonb_typeof(p_input -> 'retirementContributionDollars') <> 'number'
    OR jsonb_typeof(p_input -> 'comparisonMode') <> 'string' THEN
    RAISE EXCEPTION 'Planning draft field types are invalid.' USING ERRCODE = '22023';
  END IF;

  v_input_tax_year_numeric := (p_input ->> 'taxYear')::numeric;
  IF v_input_tax_year_numeric <> trunc(v_input_tax_year_numeric)
    OR v_input_tax_year_numeric < 2024
    OR v_input_tax_year_numeric > 2026 THEN
    RAISE EXCEPTION 'Planning draft tax year is unsupported.' USING ERRCODE = '22023';
  END IF;
  v_input_tax_year := v_input_tax_year_numeric::integer;

  IF (p_input ->> 'state') !~ '^[A-Za-z]{2}$'
    OR (p_input ->> 'targetState') !~ '^[A-Za-z]{2}$' THEN
    RAISE EXCEPTION 'Planning draft state codes are invalid.' USING ERRCODE = '22023';
  END IF;

  IF (p_input ->> 'businessType') NOT IN (
    'sole_proprietorship', 'llc', 's_corp', 'c_corp', 'partnership', 'other'
  ) OR (p_input ->> 'filingStatus') NOT IN (
    'single', 'married_jointly', 'married_separately', 'head_of_household'
  ) OR (p_input ->> 'comparisonMode') NOT IN (
    'full_matrix', 'relocation', 'entity', 'retirement', 'quarterly'
  ) THEN
    RAISE EXCEPTION 'Planning draft classification is invalid.' USING ERRCODE = '22023';
  END IF;

  IF (p_input ->> 'annualIncomeDollars')::numeric NOT BETWEEN 0 AND 100000000
    OR (p_input ->> 'knownDeductionsDollars')::numeric NOT BETWEEN 0 AND 100000000
    OR (p_input ->> 'growthRatePercent')::numeric NOT BETWEEN -90 AND 1000
    OR (p_input ->> 'deductionBoostPercent')::numeric NOT BETWEEN 0 AND 100
    OR (p_input ->> 'retirementContributionDollars')::numeric NOT BETWEEN 0 AND 100000000 THEN
    RAISE EXCEPTION 'Planning draft amount is outside the supported range.' USING ERRCODE = '22023';
  END IF;

  SELECT tax_year
  INTO v_profile_tax_year
  FROM public.tax_profiles
  WHERE id = p_tax_profile_id
    AND status = 'active';

  IF v_profile_tax_year IS NULL OR v_profile_tax_year <> v_input_tax_year THEN
    RAISE EXCEPTION 'An active tax profile for the requested tax year is required.' USING ERRCODE = '22023';
  END IF;

  v_normalized_input := jsonb_build_object(
    'taxYear', v_input_tax_year,
    'state', upper(p_input ->> 'state'),
    'targetState', upper(p_input ->> 'targetState'),
    'businessType', p_input ->> 'businessType',
    'filingStatus', p_input ->> 'filingStatus',
    'annualIncomeDollars', (p_input ->> 'annualIncomeDollars')::numeric,
    'knownDeductionsDollars', (p_input ->> 'knownDeductionsDollars')::numeric,
    'growthRatePercent', (p_input ->> 'growthRatePercent')::numeric,
    'deductionBoostPercent', (p_input ->> 'deductionBoostPercent')::numeric,
    'retirementContributionDollars', (p_input ->> 'retirementContributionDollars')::numeric,
    'comparisonMode', p_input ->> 'comparisonMode'
  );

  RETURN QUERY
  INSERT INTO public.simulation_scenarios (
    tax_profile_id,
    created_by,
    name,
    scenario_type,
    status,
    input_snapshot,
    result_snapshot,
    is_shareable
  )
  VALUES (
    p_tax_profile_id,
    v_actor_user_id,
    'Unverified planning scenario',
    'custom',
    'draft',
    jsonb_build_object(
      'schemaVersion', 1,
      'source', 'browser_entered_planning_draft',
      'calculationScope', 'planning_only',
      'filingReady', false,
      'notice', 'This draft records user-entered scenario inputs only. It contains no certified tax, deduction, refund, payment, or safe-harbor result.',
      'input', v_normalized_input
    ),
    NULL,
    false
  )
  RETURNING simulation_scenarios.id, simulation_scenarios.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.save_planning_scenario_draft(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_planning_scenario_draft(uuid, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.save_planning_scenario_draft(uuid, jsonb) TO authenticated;

COMMENT ON FUNCTION public.save_planning_scenario_draft(uuid, jsonb) IS
  'Creates only an owner-scoped, unverified planning draft. It cannot write a completed scenario, result snapshot, share token, or authoritative tax fact.';

NOTIFY pgrst, 'reload schema';
