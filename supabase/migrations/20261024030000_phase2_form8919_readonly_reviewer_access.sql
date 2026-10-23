-- The authenticated reviewer queue reads these rows only after its server-side
-- tax-reviewer authorization and owner checks. Keep taxpayer writes restricted
-- to the owner-checked authenticated RPC.
GRANT SELECT ON TABLE public.tax_form_8919_recipient_facts TO service_role;
