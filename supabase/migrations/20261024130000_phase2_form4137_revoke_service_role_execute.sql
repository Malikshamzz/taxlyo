BEGIN;

REVOKE ALL ON FUNCTION public.save_tax_form_4137_recipient_facts(uuid, jsonb) FROM service_role;

COMMIT;
