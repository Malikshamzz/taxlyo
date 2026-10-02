-- Forward-only indexes for the Phase 3/4 owner-scoped fact graph and the
-- planning draft's author FK.  The Phase 3 RLS predicates filter by
-- tax_profile_id, so their profile-leading indexes also prevent a full table
-- scan for an authenticated owner's reads.  The separate vehicle business
-- index covers parent business deletes because the profile-leading index
-- cannot do that efficiently.

BEGIN;

CREATE INDEX IF NOT EXISTS tax_1099_forms_profile_business_idx
  ON public.tax_1099_forms (tax_profile_id, business_id);
CREATE INDEX IF NOT EXISTS tax_business_receipts_profile_business_idx
  ON public.tax_business_receipts (tax_profile_id, business_id);
CREATE INDEX IF NOT EXISTS tax_business_expenses_profile_business_category_idx
  ON public.tax_business_expenses (tax_profile_id, business_id, category);
CREATE INDEX IF NOT EXISTS tax_business_vehicles_business_idx
  ON public.tax_business_vehicles (business_id);
CREATE INDEX IF NOT EXISTS tax_business_vehicles_profile_business_idx
  ON public.tax_business_vehicles (tax_profile_id, business_id);
CREATE INDEX IF NOT EXISTS tax_business_home_offices_profile_business_idx
  ON public.tax_business_home_offices (tax_profile_id, business_id);
CREATE INDEX IF NOT EXISTS tax_business_assets_profile_business_idx
  ON public.tax_business_assets (tax_profile_id, business_id);

CREATE INDEX IF NOT EXISTS tax_self_employed_insurance_business_idx
  ON public.tax_self_employed_insurance (business_id);
CREATE INDEX IF NOT EXISTS tax_self_employed_retirement_business_idx
  ON public.tax_self_employed_retirement (business_id);

CREATE INDEX IF NOT EXISTS simulation_scenarios_created_by_idx
  ON public.simulation_scenarios (created_by);

COMMIT;
