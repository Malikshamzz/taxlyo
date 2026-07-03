# Supabase Security Runbook

## Hosted Auth Controls

Some Supabase Auth hardening settings are hosted project toggles and cannot be represented in SQL migrations.

Enable leaked password protection in the Supabase dashboard:

1. Open the production Supabase project.
2. Go to Authentication > Security.
3. Enable leaked password protection.
4. Confirm the HaveIBeenPwned password breach check is active.
5. Verify the project is on a Pro Plan or another plan that supports this control.

## Verification

After enabling the toggle, record the date, project ref, reviewer, and screenshot location in the security change log.

SQL migrations still own database hardening such as RLS, function privileges, and pinned `search_path`; hosted Auth controls must be checked separately during launch review.
