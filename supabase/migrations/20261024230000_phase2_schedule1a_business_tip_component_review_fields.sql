BEGIN;

-- Expand the digest ledger's closed field contract for the four separately
-- reported deduction components. Keep the deprecated combined field allowed
-- for historical ledger rows; reviewer validation no longer permits new
-- comparisons against that ambiguous value.
ALTER TABLE public.tax_phase2_schedule1a_business_tip_independent_reviews
  DROP CONSTRAINT tax_phase2_schedule1a_business_tip_independe_source_field_check,
  ADD CONSTRAINT tax_phase2_schedule1a_business_tip_independe_source_field_check
    CHECK (source_field IN (
      'business_name', 'recipient',
      'phase2_schedule1a_schedule_c_line31_net_profit_cents',
      'phase2_schedule1a_other_allocable_deductions_cents',
      'phase2_schedule1a_deductible_self_employment_tax_cents',
      'phase2_schedule1a_self_employed_retirement_plan_deduction_cents',
      'phase2_schedule1a_se_health_insurance_deduction_cents',
      'phase2_schedule1a_other_allocable_excluding_named_cents',
      'payer_name', 'form_type', 'reporting_status', 'corrects_form_id',
      'nec_box1_nonemployee_compensation_cents', 'misc_box3_other_income_cents',
      'k_box1a_gross_amount_cents', 'phase2_schedule1a_qualified_tips_cents',
      'nec_box1b_qualified_tips_cents', 'misc_box13a_qualified_tips_cents',
      'k_box1c_qualified_tips_cents'
    ));

NOTIFY pgrst, 'reload schema';
COMMIT;
