BEGIN;

-- New records for every supported year must bind to current activity
-- inventory. Preserve pre-existing 2024 rows without a binding as historical
-- data; the application readiness service marks those rows stale.
ALTER TABLE public.tax_phase3_schedule_f_reported_facts
  DROP CONSTRAINT tax_phase3_schedule_f_inventory_binding_ck,
  ADD CONSTRAINT tax_phase3_schedule_f_inventory_binding_ck CHECK (
    (tax_year = 2024 AND inventory_attestation_id IS NULL AND inventory_sha256 IS NULL)
    OR (tax_year IN (2024, 2025, 2026)
      AND inventory_attestation_id IS NOT NULL AND inventory_sha256 IS NOT NULL)
  );

ALTER TABLE public.tax_phase3_schedule_f_independent_reviews
  DROP CONSTRAINT tax_phase3_schedule_f_review_inventory_ck,
  ADD CONSTRAINT tax_phase3_schedule_f_review_inventory_ck CHECK (
    (tax_year = 2024 AND inventory_attestation_id IS NULL AND inventory_sha256 IS NULL)
    OR (tax_year IN (2024, 2025, 2026)
      AND inventory_attestation_id IS NOT NULL AND inventory_sha256 IS NOT NULL)
  );

COMMENT ON CONSTRAINT tax_phase3_schedule_f_inventory_binding_ck
  ON public.tax_phase3_schedule_f_reported_facts IS
  'Current statements for 2024–2026 bind to activity inventory; legacy 2024 unbound rows remain readable and are treated as stale.';

COMMENT ON CONSTRAINT tax_phase3_schedule_f_review_inventory_ck
  ON public.tax_phase3_schedule_f_independent_reviews IS
  'Current reviews for 2024–2026 bind to activity inventory; legacy 2024 unbound rows remain readable and are treated as stale.';

NOTIFY pgrst, 'reload schema';
COMMIT;
