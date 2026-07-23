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

CREATE INDEX IF NOT EXISTS idx_admin_notifications_published
  ON public.admin_notifications (status, published_at DESC);

ALTER TABLE public.admin_feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_action_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_notifications_read_published ON public.admin_notifications;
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
ON CONFLICT (key) DO NOTHING;
