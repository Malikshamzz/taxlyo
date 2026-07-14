-- Production onboarding checkpoint architecture.
-- profiles is the permanent source of truth, onboarding_progress is resumable
-- progress state, onboarding_events is analytics/audit, and onboarding_sessions
-- tracks lifecycle/device metadata.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS first_name text,
  ADD COLUMN IF NOT EXISTS last_name text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS filing_status text,
  ADD COLUMN IF NOT EXISTS profile_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS profile_completion numeric(5,2) NOT NULL DEFAULT 0
    CHECK (profile_completion >= 0 AND profile_completion <= 100);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_filing_status_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_filing_status_check
      CHECK (
        filing_status IS NULL OR filing_status IN (
          'single',
          'married_jointly',
          'married_separately',
          'head_of_household',
          'qualifying_surviving_spouse'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_onboarding_completed
  ON public.profiles(onboarding_completed, onboarding_completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_profile_data_gin
  ON public.profiles USING gin(profile_data);

-- Normalize legacy checkpoints before the expanded state-machine constraint is
-- installed. Earlier deployments used `profile` and `completion` for the
-- first and final steps respectively.
UPDATE public.onboarding_progress
SET current_step = CASE current_step
  WHEN 'profile' THEN 'welcome'
  WHEN 'completion' THEN 'complete'
  ELSE current_step
END
WHERE current_step IN ('profile', 'completion');

ALTER TABLE public.onboarding_progress
  ADD COLUMN IF NOT EXISTS completed_steps text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS completion_percentage numeric(5,2) NOT NULL DEFAULT 0
    CHECK (completion_percentage >= 0 AND completion_percentage <= 100),
  ADD COLUMN IF NOT EXISTS last_saved_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS draft_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_completed boolean NOT NULL DEFAULT false;

ALTER TABLE public.onboarding_progress
  DROP CONSTRAINT IF EXISTS onboarding_progress_current_step_check;

ALTER TABLE public.onboarding_progress
  ADD CONSTRAINT onboarding_progress_current_step_check
  CHECK (
    current_step IN (
      'welcome',
      'personal',
      'filing',
      'household',
      'state-residency',
      'income',
      'business',
      'assets-investments',
      'rentals',
      'deductions',
      'special-situations',
      'complete'
    )
  );

CREATE INDEX IF NOT EXISTS idx_onboarding_progress_resume
  ON public.onboarding_progress(user_id, is_completed, current_step);
CREATE INDEX IF NOT EXISTS idx_onboarding_progress_last_saved
  ON public.onboarding_progress(last_saved_at DESC);

-- The first production onboarding schema used a restricted enum. Convert it
-- to text so the checkpoint's broader event vocabulary can be enforced with a
-- forward-compatible check constraint instead.
ALTER TABLE public.onboarding_events
  ALTER COLUMN event_type TYPE text USING event_type::text;

ALTER TABLE public.onboarding_events
  DROP CONSTRAINT IF EXISTS onboarding_events_event_type_check;

ALTER TABLE public.onboarding_events
  ADD CONSTRAINT onboarding_events_event_type_check
  CHECK (
    event_type IN (
      'STEP_STARTED',
      'STEP_COMPLETED',
      'STEP_SKIPPED',
      'FIELD_UPDATED',
      'ONBOARDING_RESUMED',
      'ONBOARDING_FINISHED',
      'AUTO_SAVE',
      'VALIDATION_FAILED',
      'STATE_TRANSITION_BLOCKED',
      'ERROR'
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_onboarding_events_idempotency
  ON public.onboarding_events(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.onboarding_sessions
  ADD COLUMN IF NOT EXISTS login_time timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_activity timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS browser text,
  ADD COLUMN IF NOT EXISTS device text,
  ADD COLUMN IF NOT EXISTS ip_address text,
  ADD COLUMN IF NOT EXISTS completed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS duration_seconds integer
    CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  ADD COLUMN IF NOT EXISTS resume_token uuid NOT NULL DEFAULT gen_random_uuid();

CREATE INDEX IF NOT EXISTS idx_onboarding_sessions_user_activity
  ON public.onboarding_sessions(user_id, last_activity DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_onboarding_sessions_resume_token
  ON public.onboarding_sessions(resume_token);

-- Existing migrations only constrained active profiles. The app assumes one open
-- tax profile per individual user/year, so archive duplicate open drafts before
-- enforcing that invariant going forward.
WITH ranked_tax_profiles AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY user_id, tax_year
      ORDER BY
        CASE status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
        updated_at DESC,
        created_at DESC
    ) AS rn
  FROM public.tax_profiles
  WHERE organization_id IS NULL
    AND status <> 'archived'
)
UPDATE public.tax_profiles tp
SET status = 'archived', updated_at = now()
FROM ranked_tax_profiles ranked
WHERE tp.id = ranked.id
  AND ranked.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tax_profiles_one_open_individual
  ON public.tax_profiles(user_id, tax_year)
  WHERE organization_id IS NULL AND status <> 'archived';

WITH ranked_sessions AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY user_id
      ORDER BY updated_at DESC, started_at DESC
    ) AS rn
  FROM public.onboarding_sessions
  WHERE status IN ('not_started', 'in_progress')
)
UPDATE public.onboarding_sessions os
SET status = 'abandoned', updated_at = now(), last_activity = now()
FROM ranked_sessions ranked
WHERE os.id = ranked.id
  AND ranked.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_onboarding_sessions_one_open_user
  ON public.onboarding_sessions(user_id)
  WHERE status IN ('not_started', 'in_progress');

CREATE OR REPLACE FUNCTION public.save_onboarding_checkpoint(
  p_step text,
  p_completed_steps text[],
  p_completion_percentage numeric,
  p_draft_data jsonb,
  p_profile_patch jsonb,
  p_event_type text,
  p_event_metadata jsonb,
  p_session_id uuid DEFAULT NULL,
  p_is_completed boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
  v_profile_patch jsonb := COALESCE(p_profile_patch, '{}'::jsonb);
  v_draft_data jsonb := COALESCE(p_draft_data, '{}'::jsonb);
  v_completed_steps text[] := COALESCE(p_completed_steps, '{}'::text[]);
  v_completion_percentage numeric(5,2) := LEAST(GREATEST(COALESCE(p_completion_percentage, 0), 0), 100);
  v_first_name text := NULLIF(v_profile_patch #>> '{personal,firstName}', '');
  v_last_name text := NULLIF(v_profile_patch #>> '{personal,lastName}', '');
  v_phone text := NULLIF(v_profile_patch #>> '{personal,phone}', '');
  v_email text := COALESCE(NULLIF(v_profile_patch #>> '{personal,email}', ''), NULLIF(auth.jwt() ->> 'email', ''));
  v_filing_status text := NULLIF(v_profile_patch #>> '{filing,filingStatus}', '');
  v_state text := COALESCE(
    NULLIF(v_profile_patch #>> '{summary,primaryState}', ''),
    NULLIF(v_profile_patch #>> '{state_residency,periods,0,stateCode}', '')
  );
  v_business_type text := NULLIF(v_profile_patch #>> '{business,businesses,0,entityType}', '');
  v_income_range text := NULLIF(v_profile_patch #>> '{summary,incomeRange}', '');
  v_full_name text;
  v_completed_at timestamptz := CASE WHEN p_is_completed THEN v_now ELSE NULL END;
  v_version integer;
  v_session_id uuid;
  v_idempotency_key text := NULLIF(COALESCE(p_event_metadata, '{}'::jsonb) ->> 'idempotencyKey', '');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_user_id::text));

  IF p_step NOT IN (
    'welcome',
    'personal',
    'filing',
    'household',
    'state-residency',
    'income',
    'business',
    'assets-investments',
    'rentals',
    'deductions',
    'special-situations',
    'complete'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid onboarding step';
  END IF;

  IF p_event_type NOT IN (
    'STEP_STARTED',
    'STEP_COMPLETED',
    'STEP_SKIPPED',
    'FIELD_UPDATED',
    'ONBOARDING_RESUMED',
    'ONBOARDING_FINISHED',
    'AUTO_SAVE',
    'VALIDATION_FAILED',
    'STATE_TRANSITION_BLOCKED',
    'ERROR'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid onboarding event type';
  END IF;

  v_full_name := NULLIF(trim(COALESCE(v_first_name, '') || ' ' || COALESCE(v_last_name, '')), '');

  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    first_name,
    last_name,
    phone,
    state,
    business_type,
    income_range,
    filing_status,
    onboarding_status,
    onboarding_completed,
    onboarding_completed_at,
    profile_completion,
    profile_data,
    preferences,
    last_active_at
  )
  VALUES (
    v_user_id,
    COALESCE(v_email, ''),
    v_full_name,
    v_first_name,
    v_last_name,
    v_phone,
    v_state,
    v_business_type,
    v_income_range,
    v_filing_status,
    CASE WHEN p_is_completed THEN 'completed' ELSE 'in_progress' END,
    p_is_completed,
    v_completed_at,
    CASE WHEN p_is_completed THEN 100 ELSE v_completion_percentage END,
    v_profile_patch,
    jsonb_build_object('onboarding', v_profile_patch),
    v_now
  )
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(v_email, public.profiles.email),
    full_name = COALESCE(v_full_name, public.profiles.full_name),
    first_name = COALESCE(v_first_name, public.profiles.first_name),
    last_name = COALESCE(v_last_name, public.profiles.last_name),
    phone = COALESCE(v_phone, public.profiles.phone),
    state = COALESCE(v_state, public.profiles.state),
    business_type = COALESCE(v_business_type, public.profiles.business_type),
    income_range = COALESCE(v_income_range, public.profiles.income_range),
    filing_status = COALESCE(v_filing_status, public.profiles.filing_status),
    onboarding_status = CASE WHEN p_is_completed THEN 'completed' ELSE 'in_progress' END,
    onboarding_completed = public.profiles.onboarding_completed OR p_is_completed,
    onboarding_completed_at = COALESCE(public.profiles.onboarding_completed_at, v_completed_at),
    profile_completion = CASE WHEN p_is_completed THEN 100 ELSE GREATEST(public.profiles.profile_completion, v_completion_percentage) END,
    profile_data = COALESCE(public.profiles.profile_data, '{}'::jsonb) || v_profile_patch,
    preferences = jsonb_set(
      COALESCE(public.profiles.preferences, '{}'::jsonb),
      '{onboarding}',
      COALESCE(public.profiles.preferences -> 'onboarding', '{}'::jsonb) || v_profile_patch,
      true
    ),
    last_active_at = v_now,
    updated_at = v_now;

  INSERT INTO public.onboarding_progress (
    user_id,
    current_step,
    metadata,
    version,
    completed_at,
    completed_steps,
    completion_percentage,
    last_saved_at,
    draft_data,
    is_completed
  )
  VALUES (
    v_user_id,
    p_step,
    jsonb_build_object(
      'completed_steps', to_jsonb(v_completed_steps),
      'draft_data', v_draft_data,
      'profile_patch', v_profile_patch
    ),
    1,
    v_completed_at,
    v_completed_steps,
    CASE WHEN p_is_completed THEN 100 ELSE v_completion_percentage END,
    v_now,
    v_draft_data,
    p_is_completed
  )
  ON CONFLICT (user_id) DO UPDATE SET
    current_step = EXCLUDED.current_step,
    metadata = EXCLUDED.metadata,
    version = public.onboarding_progress.version + 1,
    completed_at = COALESCE(public.onboarding_progress.completed_at, EXCLUDED.completed_at),
    completed_steps = EXCLUDED.completed_steps,
    completion_percentage = EXCLUDED.completion_percentage,
    last_saved_at = EXCLUDED.last_saved_at,
    draft_data = EXCLUDED.draft_data,
    is_completed = public.onboarding_progress.is_completed OR EXCLUDED.is_completed,
    updated_at = v_now
  RETURNING version INTO v_version;

  IF p_session_id IS NOT NULL THEN
    SELECT id INTO v_session_id
    FROM public.onboarding_sessions
    WHERE id = p_session_id
      AND user_id = v_user_id
    LIMIT 1;
  END IF;

  IF v_session_id IS NULL THEN
    SELECT id INTO v_session_id
    FROM public.onboarding_sessions
    WHERE user_id = v_user_id
      AND status IN ('not_started', 'in_progress')
    ORDER BY updated_at DESC, started_at DESC
    LIMIT 1;
  END IF;

  IF v_session_id IS NULL THEN
    INSERT INTO public.onboarding_sessions (
      user_id,
      current_step,
      status,
      version,
      payload,
      started_at,
      updated_at,
      login_time,
      last_activity,
      browser,
      device,
      ip_address,
      completed,
      completed_at,
      duration_seconds
    )
    VALUES (
      v_user_id,
      p_step,
      CASE WHEN p_is_completed THEN 'completed' ELSE 'in_progress' END,
      v_version,
      v_draft_data,
      v_now,
      v_now,
      v_now,
      v_now,
      NULLIF(COALESCE(p_event_metadata, '{}'::jsonb) ->> 'browser', ''),
      NULLIF(COALESCE(p_event_metadata, '{}'::jsonb) ->> 'device', ''),
      NULLIF(COALESCE(p_event_metadata, '{}'::jsonb) ->> 'ip', ''),
      p_is_completed,
      v_completed_at,
      CASE WHEN p_is_completed THEN 0 ELSE NULL END
    )
    RETURNING id INTO v_session_id;
  ELSE
    UPDATE public.onboarding_sessions
    SET
      current_step = p_step,
      status = CASE WHEN p_is_completed THEN 'completed' ELSE 'in_progress' END,
      version = v_version,
      payload = v_draft_data,
      updated_at = v_now,
      last_activity = v_now,
      browser = COALESCE(NULLIF(COALESCE(p_event_metadata, '{}'::jsonb) ->> 'browser', ''), browser),
      device = COALESCE(NULLIF(COALESCE(p_event_metadata, '{}'::jsonb) ->> 'device', ''), device),
      ip_address = COALESCE(NULLIF(COALESCE(p_event_metadata, '{}'::jsonb) ->> 'ip', ''), ip_address),
      completed = completed OR p_is_completed,
      completed_at = COALESCE(completed_at, v_completed_at),
      duration_seconds = CASE
        WHEN p_is_completed THEN GREATEST(0, EXTRACT(EPOCH FROM (v_now - started_at))::integer)
        ELSE duration_seconds
      END
    WHERE id = v_session_id
      AND user_id = v_user_id;
  END IF;

  INSERT INTO public.onboarding_events (
    user_id,
    event_type,
    step,
    metadata,
    idempotency_key
  )
  VALUES (
    v_user_id,
    p_event_type,
    p_step,
    COALESCE(p_event_metadata, '{}'::jsonb) ||
      jsonb_build_object(
        'completed', p_is_completed,
        'completion_percentage', CASE WHEN p_is_completed THEN 100 ELSE v_completion_percentage END,
        'version', v_version
      ),
    v_idempotency_key
  )
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'currentStep', p_step,
    'version', v_version,
    'sessionId', v_session_id,
    'completed', p_is_completed,
    'lastSavedAt', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_onboarding_checkpoint(
  text,
  text[],
  numeric,
  jsonb,
  jsonb,
  text,
  jsonb,
  uuid,
  boolean
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_onboarding_checkpoint(
  text,
  text[],
  numeric,
  jsonb,
  jsonb,
  text,
  jsonb,
  uuid,
  boolean
) TO authenticated;
