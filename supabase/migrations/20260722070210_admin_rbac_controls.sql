-- Privileged control-plane records are only mutated by audited server actions
-- using the service-role client. RLS remains enabled as defense in depth.
CREATE TABLE IF NOT EXISTS public.admin_feature_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z][a-z0-9_]{1,79}$'),
  label text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 120),
  enabled boolean NOT NULL DEFAULT false,
  rollout_pct integer NOT NULL DEFAULT 0 CHECK (rollout_pct BETWEEN 0 AND 100),
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  is_kill_switch boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  type text NOT NULL DEFAULT 'announcement'
    CHECK (type IN ('announcement', 'maintenance', 'security', 'billing', 'product')),
  audience text NOT NULL DEFAULT 'all'
    CHECK (audience IN ('all', 'users', 'admins')),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'archived')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at IS NULL OR published_at IS NULL OR expires_at > published_at)
);

-- This table makes destructive admin-action limits durable across serverless
-- instances. It has no client-facing policies.
CREATE TABLE IF NOT EXISTS public.admin_action_rate_limits (
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action ~ '^[A-Z][A-Z0-9_]{2,99}$'),
  window_started_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  PRIMARY KEY (actor_user_id, action, window_started_at)
);

-- Earlier dashboard work created a smaller, unversioned form of these two
-- tables. Reconcile it in place so existing flags and announcements survive.
ALTER TABLE public.admin_feature_flags
  ADD COLUMN IF NOT EXISTS is_kill_switch boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
UPDATE public.admin_feature_flags
SET enabled = COALESCE(enabled, false), rollout_pct = COALESCE(rollout_pct, 0)
WHERE enabled IS NULL OR rollout_pct IS NULL;
ALTER TABLE public.admin_feature_flags
  ALTER COLUMN enabled SET DEFAULT false,
  ALTER COLUMN enabled SET NOT NULL,
  ALTER COLUMN rollout_pct SET DEFAULT 0,
  ALTER COLUMN rollout_pct SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT now(),
  ALTER COLUMN updated_at SET NOT NULL;

ALTER TABLE public.admin_notifications
  ADD COLUMN IF NOT EXISTS audience text,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
UPDATE public.admin_notifications AS notification
SET audience = CASE to_jsonb(notification)->>'target_role'
  WHEN 'users' THEN 'users'
  WHEN 'admins' THEN 'admins'
  ELSE 'all'
END
WHERE audience IS NULL;
UPDATE public.admin_notifications
SET status = 'published', published_at = COALESCE(published_at, created_at)
WHERE status IS NULL;
UPDATE public.admin_notifications
SET created_at = now()
WHERE created_at IS NULL;
ALTER TABLE public.admin_notifications
  ALTER COLUMN audience SET DEFAULT 'all',
  ALTER COLUMN audience SET NOT NULL,
  ALTER COLUMN status SET DEFAULT 'draft',
  ALTER COLUMN status SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT now(),
  ALTER COLUMN created_at SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_feature_flags_key_format_check') THEN
    ALTER TABLE public.admin_feature_flags ADD CONSTRAINT admin_feature_flags_key_format_check CHECK (key ~ '^[a-z][a-z0-9_]{1,79}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_feature_flags_label_length_check') THEN
    ALTER TABLE public.admin_feature_flags ADD CONSTRAINT admin_feature_flags_label_length_check CHECK (char_length(label) BETWEEN 2 AND 120);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_feature_flags_rollout_pct_check') THEN
    ALTER TABLE public.admin_feature_flags ADD CONSTRAINT admin_feature_flags_rollout_pct_check CHECK (rollout_pct BETWEEN 0 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_feature_flags_description_length_check') THEN
    ALTER TABLE public.admin_feature_flags ADD CONSTRAINT admin_feature_flags_description_length_check CHECK (description IS NULL OR char_length(description) <= 500);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_notifications_title_length_check') THEN
    ALTER TABLE public.admin_notifications ADD CONSTRAINT admin_notifications_title_length_check CHECK (char_length(title) BETWEEN 1 AND 160);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_notifications_body_length_check') THEN
    ALTER TABLE public.admin_notifications ADD CONSTRAINT admin_notifications_body_length_check CHECK (char_length(body) BETWEEN 1 AND 4000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_notifications_type_check') THEN
    ALTER TABLE public.admin_notifications ADD CONSTRAINT admin_notifications_type_check CHECK (type IN ('announcement', 'maintenance', 'security', 'billing', 'product'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_notifications_audience_check') THEN
    ALTER TABLE public.admin_notifications ADD CONSTRAINT admin_notifications_audience_check CHECK (audience IN ('all', 'users', 'admins'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_notifications_status_check') THEN
    ALTER TABLE public.admin_notifications ADD CONSTRAINT admin_notifications_status_check CHECK (status IN ('draft', 'published', 'archived'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_notifications_expiry_check') THEN
    ALTER TABLE public.admin_notifications ADD CONSTRAINT admin_notifications_expiry_check CHECK (expires_at IS NULL OR published_at IS NULL OR expires_at > published_at);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_admin_notifications_published
  ON public.admin_notifications (status, published_at DESC);

ALTER TABLE public.admin_feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_action_rate_limits ENABLE ROW LEVEL SECURITY;

-- Explicit grants keep the control plane off the public Data API.  The only
-- user-facing read is an active announcement intended for all/users.
REVOKE ALL ON TABLE public.admin_feature_flags FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_notifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_action_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_feature_flags TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_notifications TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_action_rate_limits TO service_role;
GRANT SELECT ON TABLE public.admin_notifications TO authenticated;

DROP POLICY IF EXISTS admin_notifications_read_published ON public.admin_notifications;
DROP POLICY IF EXISTS admin_feature_flags_admin_only ON public.admin_feature_flags;
DROP POLICY IF EXISTS admin_notifications_admin_only ON public.admin_notifications;
CREATE POLICY admin_notifications_read_published
ON public.admin_notifications
FOR SELECT
TO authenticated
USING (
  status = 'published'
  AND (audience = 'all' OR audience = 'users')
  AND (expires_at IS NULL OR expires_at > now())
);

CREATE OR REPLACE FUNCTION public.consume_admin_action_rate_limit(
  p_actor_user_id uuid,
  p_action text,
  p_limit integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  affected_count integer;
  current_window timestamptz := date_trunc('hour', now());
BEGIN
  IF p_actor_user_id IS NULL OR p_action !~ '^[A-Z][A-Z0-9_]{2,99}$' OR p_limit < 1 OR p_limit > 100 THEN
    RAISE EXCEPTION 'Invalid administrative rate-limit request';
  END IF;

  INSERT INTO public.admin_action_rate_limits (
    actor_user_id,
    action,
    window_started_at,
    attempts
  )
  VALUES (p_actor_user_id, p_action, current_window, 1)
  ON CONFLICT (actor_user_id, action, window_started_at)
  DO UPDATE SET attempts = public.admin_action_rate_limits.attempts + 1
  WHERE public.admin_action_rate_limits.attempts < p_limit;

  GET DIAGNOSTICS affected_count = ROW_COUNT;
  IF affected_count = 0 THEN
    RAISE EXCEPTION 'Administrative action rate limit exceeded';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_admin_action_rate_limit(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_admin_action_rate_limit(uuid, text, integer) TO service_role;

DROP TRIGGER IF EXISTS tr_admin_feature_flags_updated_at ON public.admin_feature_flags;
CREATE TRIGGER tr_admin_feature_flags_updated_at
BEFORE UPDATE ON public.admin_feature_flags
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_admin_notifications_updated_at ON public.admin_notifications;
CREATE TRIGGER tr_admin_notifications_updated_at
BEFORE UPDATE ON public.admin_notifications
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

INSERT INTO public.admin_feature_flags (key, label, description, is_kill_switch)
VALUES
  ('tax_engine', 'Tax engine', 'Stops new tax-engine calculations when disabled.', true),
  ('ai_assistant', 'AI assistant', 'Stops new AI assistant requests when disabled.', true),
  ('document_ocr', 'Document OCR', 'Stops new document OCR jobs when disabled.', true)
ON CONFLICT (key) DO UPDATE
SET is_kill_switch = true;
