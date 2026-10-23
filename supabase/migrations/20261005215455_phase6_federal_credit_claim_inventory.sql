BEGIN;

-- Phase 6 stores taxpayer-reported claims for review. These JSON facts are
-- not calculation inputs and cannot mark eligibility or source evidence as
-- verified. A future released adapter must reconcile them to retained forms.
CREATE TABLE public.tax_federal_credit_claim_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_key uuid NOT NULL,
  supersedes_id uuid,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  credit_family text NOT NULL CHECK (credit_family IN (
    'dependent_credits',
    'earned_income_credit',
    'dependent_care',
    'education',
    'savers',
    'premium_tax_credit',
    'energy',
    'other'
  )),
  reported_facts jsonb NOT NULL CHECK (
    jsonb_typeof(reported_facts) = 'object' AND reported_facts <> '{}'::jsonb
  ),
  source_document_reference text CHECK (
    source_document_reference IS NULL OR char_length(source_document_reference) <= 240
  ),
  fact_status text NOT NULL DEFAULT 'reported_needs_review' CHECK (
    fact_status = 'reported_needs_review'
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_federal_credit_claim_inventory_claim_revision_unique
    UNIQUE (tax_profile_id, tax_year, claim_key, credit_family, id),
  CONSTRAINT tax_federal_credit_claim_inventory_claim_revision_fk
    FOREIGN KEY (tax_profile_id, tax_year, claim_key, credit_family, supersedes_id)
    REFERENCES public.tax_federal_credit_claim_inventory
      (tax_profile_id, tax_year, claim_key, credit_family, id)
    ON DELETE RESTRICT
);

CREATE INDEX tax_federal_credit_claim_inventory_profile_year_idx
  ON public.tax_federal_credit_claim_inventory (tax_profile_id, tax_year);
CREATE INDEX tax_federal_credit_claim_inventory_claim_key_idx
  ON public.tax_federal_credit_claim_inventory (tax_profile_id, tax_year, claim_key);
CREATE UNIQUE INDEX tax_federal_credit_claim_inventory_one_root_idx
  ON public.tax_federal_credit_claim_inventory (tax_profile_id, tax_year, claim_key)
  WHERE supersedes_id IS NULL;
CREATE UNIQUE INDEX tax_federal_credit_claim_inventory_one_successor_idx
  ON public.tax_federal_credit_claim_inventory (supersedes_id)
  WHERE supersedes_id IS NOT NULL;

ALTER TABLE public.tax_federal_credit_claim_inventory ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tax_federal_credit_claim_inventory FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_federal_credit_claim_inventory FROM anon;
REVOKE ALL ON TABLE public.tax_federal_credit_claim_inventory FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_federal_credit_claim_inventory TO authenticated;

CREATE POLICY tax_federal_credit_claim_inventory_select
  ON public.tax_federal_credit_claim_inventory
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

CREATE POLICY tax_federal_credit_claim_inventory_insert
  ON public.tax_federal_credit_claim_inventory
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_federal_credit_claim_inventory IS
  'Append-only Phase 6 taxpayer-reported federal credit claim inventory. Revisions preserve prior reports. reported_facts and source_document_reference are unverified review evidence only; neither can release a credit or authorize Form 1040 arithmetic.';
COMMENT ON COLUMN public.tax_federal_credit_claim_inventory.fact_status IS
  'Database-enforced review state. Client writes cannot assert verified or supported evidence.';

NOTIFY pgrst, 'reload schema';

COMMIT;
