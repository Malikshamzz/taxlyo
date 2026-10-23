BEGIN;

-- Keep direct owner-scoped Data API inserts within a bounded serialized size,
-- even when a caller bypasses the application route. PostgreSQL JSONB text
-- includes formatting spaces, so these database ceilings include fixed
-- headroom over the route's 32,000-byte and 1,000,000-byte UTF-8 limits.
ALTER TABLE public.tax_federal_credit_claim_inventory
  ADD CONSTRAINT tax_federal_credit_claim_inventory_reported_facts_size_check
  CHECK (
    octet_length(reported_facts::text) <= CASE
      WHEN credit_family = 'premium_tax_credit'
        AND reported_facts ? 'form1095AReportedFacts'
        AND reported_facts - 'form1095AReportedFacts' = '{}'::jsonb
        AND jsonb_typeof(reported_facts->'form1095AReportedFacts') = 'object'
      THEN 1100000
      ELSE 40000
    END
  ) NOT VALID;

ALTER TABLE public.tax_federal_credit_claim_inventory
  VALIDATE CONSTRAINT tax_federal_credit_claim_inventory_reported_facts_size_check;

COMMENT ON CONSTRAINT tax_federal_credit_claim_inventory_reported_facts_size_check
  ON public.tax_federal_credit_claim_inventory IS
  'Limits serialized JSONB to 40,000 bytes for ordinary credit claims or 1,100,000 bytes for a single structured Form 1095-A report. Application routes impose the tighter 32,000-byte and 1,000,000-byte UTF-8 limits.';

COMMIT;
