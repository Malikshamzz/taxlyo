-- The receipts table is a reconciliation record. A database-generated zero
-- cannot establish that a reported source category was reviewed and found to
-- be zero. Require every new reconciliation row to state each component
-- explicitly; values remain review-only until source-form reconciliation is
-- implemented.

BEGIN;

ALTER TABLE public.tax_business_receipts
  ALTER COLUMN gross_sales_or_receipts_cents DROP DEFAULT,
  ALTER COLUMN returns_and_allowances_cents DROP DEFAULT,
  ALTER COLUMN chargebacks_cents DROP DEFAULT,
  ALTER COLUMN unreported_cash_receipts_cents DROP DEFAULT,
  ALTER COLUMN payment_platform_gross_cents DROP DEFAULT,
  ALTER COLUMN payment_platform_fees_deducted_cents DROP DEFAULT,
  ALTER COLUMN nominee_distributions_cents DROP DEFAULT,
  ALTER COLUMN cost_of_goods_sold_cents DROP DEFAULT,
  ALTER COLUMN other_business_income_cents DROP DEFAULT;

COMMENT ON TABLE public.tax_business_receipts IS
  'Explicit Phase 3 receipts components; supplied amounts, including zeroes, remain review-only until reconciled to source documents and Schedule C lines.';

NOTIFY pgrst, 'reload schema';

COMMIT;
