# Supabase Security Advisor Runbook

## Leaked Password Protection

Supabase Auth leaked password protection is a hosted project setting, not a SQL migration. Enable it before production launch:

1. Open Supabase Dashboard.
2. Go to Authentication > Providers > Email.
3. Enable leaked password protection / compromised password protection.
4. Save the provider settings.
5. Re-run Security Advisor and keep the screenshot or export with the release evidence.

Supabase documents that this setting rejects passwords found in the HaveIBeenPwned Pwned Passwords API and is available on Pro Plan and above.

## SECURITY DEFINER RPC Exposure

The `20260531000000_security_advisor_hardening.sql` migration removes browser-facing access to exposed `SECURITY DEFINER` functions:

- Moves the simulation ownership helper to `private.is_simulation_owner(uuid)`.
- Rewrites RLS policies to use the private helper explicitly.
- Drops `public.is_simulation_owner(uuid)`.
- Revokes execution on legacy public RPC functions if they exist in the target database.
- Pins `search_path` on trigger/helper functions to avoid role-mutable resolution.
