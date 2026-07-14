-- Completion is terminal. A delayed autosave from another tab or a restored
-- offline queue must never move a completed profile back into onboarding.

CREATE OR REPLACE FUNCTION public.prevent_completed_onboarding_reopen()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.is_completed AND (NOT NEW.is_completed OR NEW.current_step <> 'complete') THEN
    RAISE EXCEPTION USING
      ERRCODE = '55000',
      MESSAGE = 'Completed onboarding cannot be reopened';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_onboarding_progress_completion_terminal ON public.onboarding_progress;
CREATE TRIGGER tr_onboarding_progress_completion_terminal
BEFORE UPDATE ON public.onboarding_progress
FOR EACH ROW EXECUTE FUNCTION public.prevent_completed_onboarding_reopen();
