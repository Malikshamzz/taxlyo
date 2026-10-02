-- Phase 5 follow-up: return-level Schedule A documentation facts.
--
-- Individual charitable-contribution rows cannot establish whether the return
-- has the required aggregate Form 8283 attachment. Keep this evidence at the
-- taxpayer-return scope, distinct from per-gift substantiation. Direct client
-- writes are deliberately closed until a reviewed, owner-scoped save RPC can
-- validate the evidence and any referenced document linkage.

BEGIN;

CREATE TABLE public.tax_itemized_return_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  noncash_form_8283_verification_status text NOT NULL CHECK (
    noncash_form_8283_verification_status IN (
      'not_required',
      'required_not_verified',
      'verified'
    )
  ),
  noncash_form_8283_verification_reference text,
  standard_deduction_eligibility_status text NOT NULL CHECK (
    standard_deduction_eligibility_status IN ('needs_review', 'verified')
  ),
  standard_deduction_eligibility_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_itemized_return_facts_unique_profile_year UNIQUE (tax_profile_id, tax_year),
  CONSTRAINT tax_itemized_return_facts_verified_form_8283_reference CHECK (
    noncash_form_8283_verification_status <> 'verified'
    OR NULLIF(btrim(noncash_form_8283_verification_reference), '') IS NOT NULL
  ),
  CONSTRAINT tax_itemized_return_facts_verified_standard_deduction_reference CHECK (
    standard_deduction_eligibility_status <> 'verified'
    OR NULLIF(btrim(standard_deduction_eligibility_reference), '') IS NOT NULL
  )
);

ALTER TABLE public.tax_itemized_return_facts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tax_itemized_return_facts FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_itemized_return_facts FROM anon;
REVOKE ALL ON TABLE public.tax_itemized_return_facts FROM authenticated;
GRANT SELECT ON TABLE public.tax_itemized_return_facts TO authenticated;

-- A pre-existing policy means the database did not start from the expected
-- migration state. Fail rather than replacing unknown authorization behavior.
CREATE POLICY tax_itemized_return_facts_select ON public.tax_itemized_return_facts
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE TRIGGER tr_tax_itemized_return_facts_updated_at
  BEFORE UPDATE ON public.tax_itemized_return_facts
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

COMMENT ON TABLE public.tax_itemized_return_facts IS
  'Return-level Phase 5 Schedule A facts. Form 8283 verification is recorded separately from per-gift substantiation because the filing requirement can arise from aggregate qualifying non-cash contributions. No direct client mutation is authorized.';
COMMENT ON COLUMN public.tax_itemized_return_facts.noncash_form_8283_verification_status IS
  'not_required, required_not_verified, or verified. A calculation adapter may map only verified to true; it must independently derive whether the aggregate contribution facts trigger Form 8283.';
COMMENT ON COLUMN public.tax_itemized_return_facts.standard_deduction_eligibility_status IS
  'Return-level Form 1040 standard-deduction eligibility review. A missing record or needs_review status must not be treated as verified.';

NOTIFY pgrst, 'reload schema';

COMMIT;
