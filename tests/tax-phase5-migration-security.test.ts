import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20260829150000_phase5_itemized_deductions_accuracy_backend.sql',
  ),
  'utf8',
);

describe('Phase 5 itemized deductions database backend migration', () => {
  const PHASE5_TABLES = [
    'tax_medical_expenses',
    'tax_salt_facts',
    'tax_mortgage_interest',
    'tax_charitable_contributions',
    'tax_casualty_losses',
    'tax_investment_interest',
    'tax_other_itemized_deductions',
  ];

  it('creates all Phase 5 itemized deduction tables with RLS enabled and fails on schema drift', () => {
    for (const table of PHASE5_TABLES) {
      expect(migration).toContain(`CREATE TABLE public.${table}`);
      expect(migration).not.toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
      expect(migration).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
      expect(migration).toContain(`CREATE INDEX ${table}_profile_idx`);
      expect(migration).not.toContain(`CREATE INDEX IF NOT EXISTS ${table}_profile_idx`);
    }
    expect(migration).not.toMatch(/DROP POLICY IF EXISTS|DROP TRIGGER IF EXISTS/);
  });

  it('closes PUBLIC and anon access and grants authenticated users only RLS-filtered SELECT', () => {
    for (const table of PHASE5_TABLES) {
      expect(migration).toContain(`REVOKE ALL ON TABLE public.${table} FROM PUBLIC;`);
      expect(migration).toContain(`REVOKE ALL ON TABLE public.${table} FROM anon;`);
      expect(migration).toContain(`REVOKE ALL ON TABLE public.${table} FROM authenticated;`);
      expect(migration).toContain(`GRANT SELECT ON TABLE public.${table} TO authenticated;`);
    }
  });

  it('does not create an unaudited write surface before owner-scoped save RPCs exist', () => {
    expect(migration).not.toMatch(/GRANT\s+(?:INSERT|UPDATE|DELETE|ALL)\s+ON\s+TABLE/i);
    expect(migration).not.toMatch(/FOR\s+(?:INSERT|UPDATE|DELETE|ALL)\s+TO\s+authenticated/i);
    expect(migration).not.toMatch(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION/i);
  });

  it('configures owner-scoped SELECT RLS policies with the private access helper', () => {
    for (const table of PHASE5_TABLES) {
      expect(migration).toContain(`CREATE POLICY ${table}_select ON public.${table}`);
      expect(migration).toContain(`(SELECT app_private.can_access_tax_profile(tax_profile_id))`);
    }
  });

  it('attaches handle_updated_at triggers to all Phase 5 tables', () => {
    for (const table of PHASE5_TABLES) {
      expect(migration).toContain(`CREATE TRIGGER tr_${table}_updated_at BEFORE UPDATE ON public.${table}`);
      expect(migration).toContain('EXECUTE FUNCTION public.handle_updated_at();');
    }
  });

  it('requires tax-determinative facts rather than silently defaulting them', () => {
    expect(migration).toContain('tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026)');
    expect(migration).not.toMatch(/tax_year smallint NOT NULL DEFAULT/);
    // Medical
    expect(migration).toContain("CHECK (recipient IN ('primary', 'spouse', 'dependent'))");
    expect(migration).toContain('qualified_expenses_cents bigint NOT NULL CHECK');
    expect(migration).toContain('amount_already_deducted_or_excluded_cents bigint NOT NULL CHECK');
    expect(migration).toContain('CONSTRAINT tax_medical_expenses_no_double_counted_amount CHECK');
    expect(migration).toContain('is_qualified_expense boolean NOT NULL,');
    expect(migration).toContain('recipient_eligibility_verified boolean NOT NULL,');
    expect(migration).toContain('payment_and_reimbursement_timing_verified boolean NOT NULL,');
    // SALT
    expect(migration).toContain('itemized_eligibility_verified boolean NOT NULL,');
    expect(migration).toContain('using_sales_tax_election boolean NOT NULL,');
    expect(migration).toContain('modified_adjusted_gross_income_cents bigint CHECK');
    expect(migration).toContain('CONSTRAINT tax_salt_facts_unique_profile_year UNIQUE (tax_profile_id, tax_year)');
    // Mortgage
    expect(migration).toContain("CHECK (debt_classification IN ('acquisition_post_tcja', 'acquisition_pre_tcja', 'grandfathered_requires_worksheet', 'refinance_requires_worksheet', 'home_equity_non_qualifying'))");
    expect(migration).toContain('is_qualified_home boolean NOT NULL,');
    // Charity
    expect(migration).toContain("CHECK (contribution_type IN ('cash', 'ordinary_income_property', 'capital_gain_property', 'non_cash_other'))");
    expect(migration).toContain("CHECK (recipient_type IN ('qualified_50pct_org', 'qualified_30pct_org', 'non_qualifying'))");
    expect(migration).toContain('has_written_acknowledgment boolean NOT NULL,');
    expect(migration).toContain('non_cash_valuation_and_condition_verified boolean NOT NULL,');
    expect(migration).toContain('contribution_timing_verified boolean NOT NULL,');
    expect(migration).toContain('reported_prior_year_carryover_cents bigint NOT NULL CHECK');
    // Casualty
    expect(migration).toContain('loss_computation_verified boolean NOT NULL,');
    expect(migration).toContain('reimbursement_recovery_facts_verified boolean NOT NULL,');
    expect(migration).toContain('is_federally_declared_disaster_area boolean NOT NULL,');
    expect(migration).toContain('is_state_declared_disaster_area boolean NOT NULL,');
    expect(migration).toContain('is_qualified_disaster boolean NOT NULL,');
    expect(migration).toContain('CONSTRAINT tax_casualty_losses_declared_disaster_reference CHECK');
    expect(migration).toContain("NULLIF(btrim(disaster_declaration_number), '') IS NOT NULL");
    expect(migration).toContain('CONSTRAINT tax_casualty_losses_state_declaration_tax_year CHECK');
    expect(migration).toContain('CONSTRAINT tax_casualty_losses_qualified_disaster_requires_federal_declaration CHECK');
    // Investment Interest
    expect(migration).toContain('form_4952_computation_verified boolean NOT NULL,');
    expect(migration).toContain('CONSTRAINT tax_investment_interest_unique_profile_year UNIQUE (tax_profile_id, tax_year)');
    // Other itemized exclusion ledger
    expect(migration).toContain("CHECK (category IN (");
    expect(migration).toContain("'gambling_loss_requires_winnings_worksheet'");
    expect(migration).toContain("'net_qualified_disaster_loss_requires_form_4684'");
    expect(migration).toContain("'income_producing_property_casualty_or_theft_loss_requires_form_4684_or_4797'");
    expect(migration).toContain("'federal_estate_tax_on_income_in_respect_of_decedent'");
    expect(migration).toContain("'amortizable_bond_premium'");
    expect(migration).toContain("'ordinary_loss_contingent_or_inflation_indexed_debt'");
    expect(migration).toContain("'claim_of_right_repayment_over_3000'");
    expect(migration).toContain("'unrecovered_investment_in_pension'");
    expect(migration).toContain("'impairment_related_work_expense_disabled_person'");
    expect(migration).toContain('documentation_verified boolean NOT NULL,');
    expect(migration).toContain("NOTIFY pgrst, 'reload schema';");
  });
});
