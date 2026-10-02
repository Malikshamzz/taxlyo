import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261001151438_phase3_phase4_phase5_fk_indexes.sql',
  ),
  'utf8',
);

describe('Phase 3–5 foreign-key and owner-RLS index migration', () => {
  it('adds profile-leading indexes wherever Phase 3 policies filter by tax_profile_id', () => {
    for (const indexName of [
      'tax_1099_forms_profile_business_idx',
      'tax_business_receipts_profile_business_idx',
      'tax_business_expenses_profile_business_category_idx',
      'tax_business_vehicles_profile_business_idx',
      'tax_business_home_offices_profile_business_idx',
      'tax_business_assets_profile_business_idx',
    ]) {
      expect(migration).toContain(`CREATE INDEX IF NOT EXISTS ${indexName}`);
    }
    expect(migration).toContain('(tax_profile_id, business_id)');
  });

  it('covers unindexed child keys without loosening the data boundary', () => {
    expect(migration).toContain('CREATE INDEX IF NOT EXISTS tax_business_vehicles_business_idx');
    expect(migration).toContain('CREATE INDEX IF NOT EXISTS tax_self_employed_insurance_business_idx');
    expect(migration).toContain('CREATE INDEX IF NOT EXISTS tax_self_employed_retirement_business_idx');
    expect(migration).toContain('ON public.tax_self_employed_insurance (business_id);');
    expect(migration).toContain('ON public.tax_self_employed_retirement (business_id);');
    expect(migration).toContain('CREATE INDEX IF NOT EXISTS simulation_scenarios_created_by_idx');
    expect(migration).not.toMatch(/GRANT\s|REVOKE\s|CREATE\s+POLICY|ALTER\s+TABLE/i);
  });
});
