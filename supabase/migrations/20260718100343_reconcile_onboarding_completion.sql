-- Earlier deployments could persist the terminal `complete` step without
-- updating the explicit completion flags. Reconcile those legacy rows so every
-- dashboard and redirect guard observes the same lifecycle state.
UPDATE public.onboarding_progress
SET
  is_completed = true,
  completed_at = COALESCE(completed_at, last_saved_at, updated_at, now())
WHERE current_step = 'complete'
  AND NOT is_completed;

UPDATE public.profiles
SET
  onboarding_completed = true,
  onboarding_completed_at = COALESCE(onboarding_completed_at, updated_at, now()),
  profile_completion = 100
WHERE onboarding_status = 'completed'
  AND NOT onboarding_completed;

UPDATE public.profiles p
SET
  onboarding_status = 'completed',
  onboarding_completed = true,
  onboarding_completed_at = COALESCE(
    p.onboarding_completed_at,
    progress.completed_at,
    progress.last_saved_at,
    p.updated_at,
    now()
  ),
  profile_completion = 100
FROM public.onboarding_progress progress
WHERE progress.user_id = p.id
  AND progress.is_completed
  AND (
    p.onboarding_status <> 'completed'
    OR NOT p.onboarding_completed
    OR p.profile_completion < 100
  );
