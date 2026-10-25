BEGIN;

-- Repair the column name if the first review-only eligibility migration was
-- already applied locally before replacing a reviewer-entered amount with the
-- deterministic per-business Schedule 1-A worksheet result.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'tax_phase2_schedule1a_business_tip_eligibility_adjudications'
       AND column_name = 'reviewed_net_income_limit_cents'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'tax_phase2_schedule1a_business_tip_eligibility_adjudications'
       AND column_name = 'net_income_limit_cents'
  ) THEN
    ALTER TABLE public.tax_phase2_schedule1a_business_tip_eligibility_adjudications
      RENAME COLUMN reviewed_net_income_limit_cents TO net_income_limit_cents;
  END IF;
END;
$$;

COMMENT ON COLUMN public.tax_phase2_schedule1a_business_tip_eligibility_adjudications.net_income_limit_cents IS
  'Per-business review-only worksheet result calculated from independently source-matched Schedule C line 31 and typed allocable deductions; 2026 remains draft-only and this result never authorizes tax calculation.';

NOTIFY pgrst, 'reload schema';
COMMIT;
