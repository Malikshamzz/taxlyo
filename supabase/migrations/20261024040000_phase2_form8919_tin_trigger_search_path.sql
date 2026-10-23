-- Pin this trigger function to trusted built-ins so runtime search_path changes
-- cannot shadow the JSON and text functions used to validate Form 8919 TINs.
ALTER FUNCTION public.validate_tax_form_8919_recipient_tin_shape()
  SET search_path = pg_catalog;
