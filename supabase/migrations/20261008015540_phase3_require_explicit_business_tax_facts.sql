-- Business classifications, Form 1099 attribution, expense treatment, vehicle
-- use, home-office eligibility, and asset-depreciation choices affect tax
-- results. Require each new row to provide these tax facts explicitly instead
-- of silently assigning a classification, recipient, eligibility answer, or
-- zero amount. The documentation_verified flags intentionally retain their
-- separate false default and never authorize calculation.

BEGIN;

ALTER TABLE public.tax_businesses
  ALTER COLUMN entity_type DROP DEFAULT,
  ALTER COLUMN activity_type DROP DEFAULT,
  ALTER COLUMN accounting_method DROP DEFAULT,
  ALTER COLUMN is_specified_service_trade_or_business DROP DEFAULT,
  ALTER COLUMN uses_agricultural_or_horticultural_cooperative DROP DEFAULT;

ALTER TABLE public.tax_1099_forms
  ALTER COLUMN recipient DROP DEFAULT,
  ALTER COLUMN reporting_status DROP DEFAULT,
  ALTER COLUMN nec_box1_nonemployee_compensation_cents DROP DEFAULT,
  ALTER COLUMN nec_box4_federal_income_tax_withheld_cents DROP DEFAULT,
  ALTER COLUMN k_box1a_gross_amount_cents DROP DEFAULT,
  ALTER COLUMN k_box4_federal_income_tax_withheld_cents DROP DEFAULT,
  ALTER COLUMN misc_box1_rents_cents DROP DEFAULT,
  ALTER COLUMN misc_box2_royalties_cents DROP DEFAULT,
  ALTER COLUMN misc_box3_other_income_cents DROP DEFAULT,
  ALTER COLUMN misc_box4_federal_income_tax_withheld_cents DROP DEFAULT,
  ALTER COLUMN payment_processor_fees_cents DROP DEFAULT,
  ALTER COLUMN nominee_amount_cents DROP DEFAULT;

ALTER TABLE public.tax_business_expenses
  ALTER COLUMN business_use_percentage DROP DEFAULT,
  ALTER COLUMN payment_source DROP DEFAULT,
  ALTER COLUMN is_personal_disallowed DROP DEFAULT,
  ALTER COLUMN capitalization_required DROP DEFAULT;

ALTER TABLE public.tax_business_vehicles
  ALTER COLUMN calculation_method DROP DEFAULT,
  ALTER COLUMN business_miles DROP DEFAULT,
  ALTER COLUMN commuting_miles DROP DEFAULT,
  ALTER COLUMN personal_miles DROP DEFAULT,
  ALTER COLUMN actual_fuel_repairs_insurance_cents DROP DEFAULT,
  ALTER COLUMN actual_depreciation_cents DROP DEFAULT,
  ALTER COLUMN sale_proceeds_cents DROP DEFAULT;

ALTER TABLE public.tax_business_home_offices
  ALTER COLUMN calculation_method DROP DEFAULT,
  ALTER COLUMN is_exclusive_use DROP DEFAULT,
  ALTER COLUMN is_regular_use DROP DEFAULT,
  ALTER COLUMN is_principal_place_of_business DROP DEFAULT,
  ALTER COLUMN direct_expenses_cents DROP DEFAULT,
  ALTER COLUMN indirect_utilities_insurance_cents DROP DEFAULT,
  ALTER COLUMN indirect_rent_mortgage_cents DROP DEFAULT,
  ALTER COLUMN prior_year_carryforward_cents DROP DEFAULT;

ALTER TABLE public.tax_business_assets
  ALTER COLUMN business_use_percentage DROP DEFAULT,
  ALTER COLUMN is_de_minimis_safe_harbor DROP DEFAULT,
  ALTER COLUMN section_179_elected_cents DROP DEFAULT,
  ALTER COLUMN bonus_depreciation_claimed DROP DEFAULT,
  ALTER COLUMN bonus_depreciation_rate_percent DROP DEFAULT,
  ALTER COLUMN recovery_period_years DROP DEFAULT,
  ALTER COLUMN depreciation_method DROP DEFAULT,
  ALTER COLUMN prior_depreciation_cents DROP DEFAULT,
  ALTER COLUMN sale_proceeds_cents DROP DEFAULT,
  ALTER COLUMN section_1245_recapture_cents DROP DEFAULT;

NOTIFY pgrst, 'reload schema';

COMMIT;
