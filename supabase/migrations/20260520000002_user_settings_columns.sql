-- Migration: user_settings_columns
-- Description: Alters user_settings table to introduce structured columns for settings

ALTER TABLE public.user_settings
ADD COLUMN IF NOT EXISTS theme text DEFAULT 'system',
ADD COLUMN IF NOT EXISTS notifications jsonb DEFAULT '{"email": true, "push": false}'::jsonb,
ADD COLUMN IF NOT EXISTS preferred_state text,
ADD COLUMN IF NOT EXISTS currency text DEFAULT 'USD';

ALTER TABLE public.user_settings DROP COLUMN IF EXISTS settings;
