-- Keep Form 8919 writes inside the authenticated, owner-checked RPC.
REVOKE ALL ON TABLE public.tax_form_8919_recipient_facts FROM PUBLIC, anon, service_role;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_form_8919_recipient_facts FROM authenticated;
GRANT SELECT ON TABLE public.tax_form_8919_recipient_facts TO authenticated;
