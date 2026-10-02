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
