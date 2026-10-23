BEGIN;

-- Preserve existing adjudications as unconfirmed. New reviewer writes must
-- explicitly state whether the linked kidnapping evidence was reviewed.
ALTER TABLE public.tax_phase1_kidnapping_status_reviews
  ADD COLUMN kidnapping_facts_evidence_reviewed boolean NOT NULL DEFAULT false;

ALTER TABLE public.tax_phase1_kidnapping_status_reviews
  ALTER COLUMN kidnapping_facts_evidence_reviewed DROP DEFAULT;

COMMENT ON COLUMN public.tax_phase1_kidnapping_status_reviews.kidnapping_facts_evidence_reviewed IS
  'Separate reviewer attestation that linked source evidence sufficiently supports the reported kidnapping facts for this tax year. False blocks the status finding from the family-status resolver.';

NOTIFY pgrst, 'reload schema';

COMMIT;
