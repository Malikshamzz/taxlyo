-- Taxlyo is a planning product. Keep a compact permanent profile and prevent
-- clients from bypassing the transactional onboarding checkpoint.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT 'US',
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS tax_residency text NOT NULL DEFAULT 'US',
  ADD COLUMN IF NOT EXISTS business_location text;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_country_check,
  DROP CONSTRAINT IF EXISTS profiles_language_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_country_check CHECK (country ~ '^[A-Z]{2}$'),
  ADD CONSTRAINT profiles_language_check CHECK (language ~ '^[a-z]{2}(-[A-Z]{2})?$');

CREATE INDEX IF NOT EXISTS idx_profiles_state_business_location
  ON public.profiles(state, business_location);

-- Remove data that belongs to a future filing product from the active source
-- of truth. The old physical columns remain for migration compatibility and
-- are no longer populated by onboarding or profile settings.
UPDATE public.profiles
SET
  profile_data = jsonb_strip_nulls(
    (COALESCE(profile_data, '{}'::jsonb) - 'household' - 'special_situations') ||
    jsonb_build_object(
      'personal',
      (COALESCE(profile_data -> 'personal', '{}'::jsonb)
        - 'middleName' - 'suffix' - 'dateOfBirth' - 'ssnLast4' - 'itinLast4'
        - 'isBlind' - 'isDisabled' - 'isUsCitizen' - 'isResidentAlien' - 'hasItin'),
      'filing',
      (COALESCE(profile_data -> 'filing', '{}'::jsonb)
        - 'efileConsent' - 'priorYearAgiCents' - 'priorYearPin' - 'identityProtectionPin'
        - 'directDepositRouting' - 'directDepositAccount' - 'directDepositType')
    )
  ),
  preferences = COALESCE(preferences, '{}'::jsonb) - 'onboarding';

-- These tables existed in an earlier profile-model iteration but are not
-- present in every production deployment. Clear the legacy data where the
-- tables exist without blocking the onboarding lifecycle migration elsewhere.
DO $$
BEGIN
  IF to_regclass('public.personal_profiles') IS NOT NULL THEN
    UPDATE public.personal_profiles
    SET
      date_of_birth = NULL,
      ssn_last4 = NULL,
      itin_last4 = NULL,
      has_itin = false,
      is_blind = false,
      is_disabled = false;
  END IF;

  IF to_regclass('public.filing_profiles') IS NOT NULL THEN
    UPDATE public.filing_profiles
    SET
      efile_consent = false,
      prior_year_agi_cents = NULL,
      prior_year_pin = NULL,
      identity_protection_pin = NULL,
      direct_deposit_routing = NULL,
      direct_deposit_account = NULL,
      direct_deposit_type = NULL;
  END IF;

  IF to_regclass('public.household_members') IS NOT NULL THEN
    UPDATE public.household_members SET ssn_last4 = NULL;
  END IF;

  IF to_regclass('public.business_profiles') IS NOT NULL THEN
    UPDATE public.business_profiles SET ein_last4 = NULL;
  END IF;
END $$;

-- The checkpoint function is the only supported writer for these lifecycle
-- tables. Users retain SELECT access for resume and audit visibility.
DROP POLICY IF EXISTS "onboarding_insert" ON public.onboarding_progress;
DROP POLICY IF EXISTS "onboarding_update" ON public.onboarding_progress;
DROP POLICY IF EXISTS "events_insert" ON public.onboarding_events;
DROP POLICY IF EXISTS "onboarding_select" ON public.onboarding_progress;
DROP POLICY IF EXISTS "events_select" ON public.onboarding_events;
DROP POLICY IF EXISTS "onboarding_sessions_select" ON public.onboarding_sessions;
DROP POLICY IF EXISTS "onboarding_sessions_insert" ON public.onboarding_sessions;
DROP POLICY IF EXISTS "onboarding_sessions_update" ON public.onboarding_sessions;

CREATE POLICY "onboarding_select" ON public.onboarding_progress
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "events_select" ON public.onboarding_events
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "onboarding_sessions_select" ON public.onboarding_sessions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON public.onboarding_progress FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.onboarding_events FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.onboarding_sessions FROM authenticated;
GRANT SELECT ON public.onboarding_progress, public.onboarding_events, public.onboarding_sessions TO authenticated;
