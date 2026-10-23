import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20260823144543_phase3_phase4_integrity_and_access_hardening.sql',
  ),
  'utf8',
);
const phase3Migration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20260821200000_phase3_schedule_c_accuracy_backend.sql',
  ),
  'utf8',
);
const phase4Migration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20260821210000_phase4_adjustments_accuracy_backend.sql',
  ),
  'utf8',
);
const phase3CorrectionGraphMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261006005833_phase3_1099_correction_graph_integrity.sql',
  ),
  'utf8',
);
const phase3DocumentationDefaultsMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261008013744_phase3_unverified_documentation_defaults.sql',
  ),
  'utf8',
);
const phase345ExplicitTaxYearMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261008014834_phase345_require_explicit_fact_tax_years.sql',
  ),
  'utf8',
);
const phase3ExplicitReceiptsMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261008015214_phase3_require_explicit_receipts_amounts.sql',
  ),
  'utf8',
);
const phase4ExplicitAdjustmentFactsMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261008015352_phase4_require_explicit_adjustment_facts.sql',
  ),
  'utf8',
);
const phase3ExplicitBusinessFactsMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261008015540_phase3_require_explicit_business_tax_facts.sql',
  ),
  'utf8',
);

describe('Phase 3/4 tax-fact database hardening migration', () => {
  it('closes inherited authenticated direct-DML grants while the fact adapters are unreleased', () => {
    for (const table of [
      'tax_businesses',
      'tax_1099_forms',
      'tax_business_receipts',
      'tax_business_expenses',
      'tax_business_vehicles',
      'tax_business_home_offices',
      'tax_business_assets',
      'tax_ira_contributions',
      'tax_hsa_contributions',
      'tax_student_loan_interest',
      'tax_self_employed_insurance',
      'tax_self_employed_retirement',
      'tax_educator_expenses',
      'tax_other_adjustments',
    ]) {
      expect(migration).toContain(`REVOKE INSERT, UPDATE, DELETE ON TABLE public.${table} FROM authenticated;`);
    }
  });

  it('enforces that Phase 3 child facts and corrected 1099s cannot cross profile or business boundaries', () => {
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.assert_tax_business_child_profile_consistency()');
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.assert_tax_1099_form_consistency()');
    expect(migration).toContain('tr_tax_1099_forms_business_profile_consistency');
    expect(migration).toContain('tax_1099_forms_one_corrected_replacement_per_original_idx');
    expect(migration).toContain("WHERE reporting_status = 'corrected_replacement'");
  });

  it('preserves same-recipient 1099 corrections and prevents ambiguous or cyclic correction graphs', () => {
    expect(phase3CorrectionGraphMigration).toContain('SECURITY INVOKER');
    expect(phase3CorrectionGraphMigration).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(phase3CorrectionGraphMigration).toContain('WITH RECURSIVE correction_chain');
    expect(phase3CorrectionGraphMigration).toContain('replacement.recipient IS DISTINCT FROM NEW.recipient');
    expect(phase3CorrectionGraphMigration).toContain('corrected_recipient IS DISTINCT FROM NEW.recipient');
    expect(phase3CorrectionGraphMigration).toContain('replacement.reporting_status = \'corrected_replacement\'');
    expect(phase3CorrectionGraphMigration).toContain('replacement.corrects_form_id = NEW.id');
    expect(phase3CorrectionGraphMigration).toContain(
      'BEFORE INSERT OR UPDATE OF id, business_id, tax_profile_id, form_type, recipient, reporting_status, corrects_form_id',
    );
    expect(phase3CorrectionGraphMigration).toContain(
      'REVOKE ALL ON FUNCTION public.assert_tax_1099_form_consistency() FROM PUBLIC, anon, authenticated;',
    );
    expect(phase3CorrectionGraphMigration).not.toContain('SECURITY DEFINER');
    expect(phase3CorrectionGraphMigration).not.toContain('CREATE POLICY');
  });

  it('defaults Phase 3 expense and vehicle documentation assertions to false without rewriting legacy values', () => {
    expect(phase3DocumentationDefaultsMigration).toContain(
      'ALTER COLUMN documentation_verified SET DEFAULT false',
    );
    expect(phase3DocumentationDefaultsMigration).toContain(
      'COMMENT ON COLUMN public.tax_business_expenses.documentation_verified',
    );
    expect(phase3DocumentationDefaultsMigration).toContain(
      'COMMENT ON COLUMN public.tax_business_vehicles.documentation_verified',
    );
    expect(phase3DocumentationDefaultsMigration).not.toMatch(/\bUPDATE\s+public\.tax_business_(expenses|vehicles)\b/i);
  });

  it('requires an explicit tax year on every Phase 3/4 row filtered by return year', () => {
    for (const table of [
      'tax_businesses',
      'tax_ira_contributions',
      'tax_hsa_contributions',
      'tax_student_loan_interest',
      'tax_self_employed_insurance',
      'tax_self_employed_retirement',
      'tax_educator_expenses',
      'tax_other_adjustments',
    ]) {
      expect(phase345ExplicitTaxYearMigration).toContain(
        `ALTER TABLE public.${table}\n  ALTER COLUMN tax_year DROP DEFAULT;`,
      );
      expect(phase345ExplicitTaxYearMigration).toContain(
        `COMMENT ON COLUMN public.${table}.tax_year IS`,
      );
    }
    expect(phase345ExplicitTaxYearMigration).toContain("NOTIFY pgrst, 'reload schema';");
    expect(phase345ExplicitTaxYearMigration).not.toMatch(/\bUPDATE\s+public\./i);
  });

  it('requires each new Phase 3 receipt component to be supplied rather than silently defaulted to zero', () => {
    for (const column of [
      'gross_sales_or_receipts_cents',
      'returns_and_allowances_cents',
      'chargebacks_cents',
      'unreported_cash_receipts_cents',
      'payment_platform_gross_cents',
      'payment_platform_fees_deducted_cents',
      'nominee_distributions_cents',
      'cost_of_goods_sold_cents',
      'other_business_income_cents',
    ]) {
      expect(phase3ExplicitReceiptsMigration).toContain(`ALTER COLUMN ${column} DROP DEFAULT`);
    }
    expect(phase3ExplicitReceiptsMigration).toContain('Explicit Phase 3 receipts components');
    expect(phase3ExplicitReceiptsMigration).not.toMatch(/\bUPDATE\s+public\.tax_business_receipts\b/i);
  });

  it('requires explicit Phase 4 recipients, eligibility, coverage, plan, and amounts', () => {
    const tableColumns: Readonly<Record<string, readonly string[]>> = {
      tax_ira_contributions: [
        'recipient', 'contribution_amount_cents', 'is_covered_by_employer_plan',
        'spouse_is_covered_by_employer_plan', 'is_spousal_ira', 'is_recharacterized',
        'nondeductible_basis_cents',
      ],
      tax_hsa_contributions: [
        'recipient', 'coverage_type', 'self_funded_contribution_cents', 'employer_contribution_cents',
        'eligible_months_count', 'is_enrolled_in_medicare', 'has_disqualifying_non_hdhp_coverage',
      ],
      tax_student_loan_interest: [
        'interest_paid_cents', 'is_qualifying_borrower', 'is_qualified_student_loan',
        'paid_by_third_party_non_dependent',
      ],
      tax_self_employed_insurance: [
        'annual_premium_paid_cents', 'eligible_months_count',
        'taxpayer_or_spouse_eligible_for_employer_plan', 'policy_type',
      ],
      tax_self_employed_retirement: [
        'plan_type', 'sep_ira_contribution_cents', 'solo_401k_elective_deferral_cents',
        'solo_401k_employer_profit_sharing_cents',
      ],
      tax_educator_expenses: [
        'recipient', 'qualified_expenses_cents', 'non_qualified_expenses_cents',
        'meets_k12_hours_requirement',
      ],
      tax_other_adjustments: [
        'early_withdrawal_penalty_cents', 'alimony_paid_cents',
        'military_reservist_travel_cents', 'armed_forces_moving_expenses_cents',
      ],
    };

    for (const [table, columns] of Object.entries(tableColumns)) {
      expect(phase4ExplicitAdjustmentFactsMigration).toContain(`ALTER TABLE public.${table}`);
      for (const column of columns) {
        expect(phase4ExplicitAdjustmentFactsMigration).toContain(`ALTER COLUMN ${column} DROP DEFAULT`);
      }
    }
    expect(phase4ExplicitAdjustmentFactsMigration).toContain("NOTIFY pgrst, 'reload schema';");
    expect(phase4ExplicitAdjustmentFactsMigration).not.toMatch(/\bUPDATE\s+public\./i);
  });

  it('requires explicit Phase 3 business, 1099, expense, vehicle, home-office, and asset facts', () => {
    const tableColumns: Readonly<Record<string, readonly string[]>> = {
      tax_businesses: [
        'entity_type', 'activity_type', 'accounting_method',
        'is_specified_service_trade_or_business', 'uses_agricultural_or_horticultural_cooperative',
      ],
      tax_1099_forms: [
        'recipient', 'reporting_status', 'nec_box1_nonemployee_compensation_cents',
        'nec_box4_federal_income_tax_withheld_cents', 'k_box1a_gross_amount_cents',
        'k_box4_federal_income_tax_withheld_cents', 'misc_box1_rents_cents',
        'misc_box2_royalties_cents', 'misc_box3_other_income_cents',
        'misc_box4_federal_income_tax_withheld_cents', 'payment_processor_fees_cents',
        'nominee_amount_cents',
      ],
      tax_business_expenses: [
        'business_use_percentage', 'payment_source', 'is_personal_disallowed', 'capitalization_required',
      ],
      tax_business_vehicles: [
        'calculation_method', 'business_miles', 'commuting_miles', 'personal_miles',
        'actual_fuel_repairs_insurance_cents', 'actual_depreciation_cents', 'sale_proceeds_cents',
      ],
      tax_business_home_offices: [
        'calculation_method', 'is_exclusive_use', 'is_regular_use', 'is_principal_place_of_business',
        'direct_expenses_cents', 'indirect_utilities_insurance_cents',
        'indirect_rent_mortgage_cents', 'prior_year_carryforward_cents',
      ],
      tax_business_assets: [
        'business_use_percentage', 'is_de_minimis_safe_harbor', 'section_179_elected_cents',
        'bonus_depreciation_claimed', 'bonus_depreciation_rate_percent', 'recovery_period_years',
        'depreciation_method', 'prior_depreciation_cents', 'sale_proceeds_cents',
        'section_1245_recapture_cents',
      ],
    };

    for (const [table, columns] of Object.entries(tableColumns)) {
      expect(phase3ExplicitBusinessFactsMigration).toContain(`ALTER TABLE public.${table}`);
      for (const column of columns) {
        expect(phase3ExplicitBusinessFactsMigration).toContain(`ALTER COLUMN ${column} DROP DEFAULT`);
      }
    }
    expect(phase3ExplicitBusinessFactsMigration).toContain('documentation_verified flags intentionally retain');
    expect(phase3ExplicitBusinessFactsMigration).toContain("NOTIFY pgrst, 'reload schema';");
    expect(phase3ExplicitBusinessFactsMigration).not.toMatch(/\bUPDATE\s+public\./i);
  });

  it('enforces profile and tax-year agreement for Phase 4 facts linked to a business', () => {
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.assert_tax_adjustment_business_consistency()');
    expect(migration).toContain('tr_tax_self_employed_insurance_business_consistency');
    expect(migration).toContain('tr_tax_self_employed_retirement_business_consistency');
    expect(migration).toContain('NEW.tax_year IS DISTINCT FROM parent_tax_year');
  });

  it('keeps trigger helpers out of the browser-facing RPC surface', () => {
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.assert_tax_business_child_profile_consistency() FROM PUBLIC;');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.assert_tax_1099_form_consistency() FROM PUBLIC;');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.assert_tax_adjustment_business_consistency() FROM PUBLIC;');
  });

  it('uses a non-public owner resolver and accepts only the engine-supported tax years', () => {
    expect(phase3Migration).toContain('CREATE SCHEMA IF NOT EXISTS app_private;');
    expect(phase3Migration).toContain('REVOKE ALL ON SCHEMA app_private FROM authenticated;');
    expect(phase3Migration).toContain('REVOKE ALL ON FUNCTION app_private.can_access_tax_profile(uuid) FROM PUBLIC;');
    expect(phase3Migration).toContain('REVOKE ALL ON FUNCTION app_private.can_access_tax_profile(uuid) FROM anon;');
    expect(phase3Migration).toContain('GRANT EXECUTE ON FUNCTION app_private.can_access_tax_profile(uuid) TO authenticated;');
    expect(phase3Migration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
    expect(phase4Migration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
    expect(phase3Migration).toContain('tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year BETWEEN 2024 AND 2026)');
    expect(phase4Migration.match(/tax_year smallint NOT NULL DEFAULT 2025 CHECK \(tax_year BETWEEN 2024 AND 2026\)/g)).toHaveLength(7);
    expect(phase3Migration).not.toContain('tax_year BETWEEN 2020 AND 2030');
    expect(phase4Migration).not.toContain('tax_year BETWEEN 2020 AND 2030');
  });
});
