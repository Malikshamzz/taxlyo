import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migrationPath = path.join(
  repoRoot,
  'supabase',
  'migrations',
  '20261013204616_phase6_claim_source_review_contract.sql',
);
const routePath = path.join(
  repoRoot,
  'src',
  'app',
  'api',
  'tax-accuracy',
  'federal-return',
  'phase6-source-reviews',
  'route.ts',
);
const migration = readFileSync(migrationPath, 'utf8');
const route = readFileSync(routePath, 'utf8');

describe('Phase 6 Form 1095-A source-review boundary', () => {
  it('binds an append-only comparison to a same-owner 2025 PTC claim and its exact uploaded artifact', () => {
    expect(migration).toContain('CREATE TABLE public.tax_phase6_claim_source_reviews');
    expect(migration).toContain('tax_year = 2025');
    expect(migration).toContain("credit_family = 'premium_tax_credit'");
    expect(migration).toContain("a.source_record_table = 'tax_federal_credit_claim_inventory'");
    expect(migration).toContain("a.source_kind = 'federal_credit'");
    expect(migration).toContain("a.evidence_status = 'uploaded_needs_review'");
    expect(migration).toContain('profile_owner_id <> NEW.reviewed_by');
    expect(migration).toContain('d.checksum_sha256 = a.sha256_at_link');
    expect(migration).toContain('tax_phase6_claim_source_reviews_month_contract');
    expect(migration).toContain('reported_value_sha256 text NOT NULL');
  });

  it('exposes only scoped reads and server-side inserts, with RLS enabled', () => {
    expect(migration).toContain('ALTER TABLE public.tax_phase6_claim_source_reviews ENABLE ROW LEVEL SECURITY;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_phase6_claim_source_reviews FROM PUBLIC;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_phase6_claim_source_reviews FROM anon;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_phase6_claim_source_reviews FROM authenticated;');
    expect(migration).toContain('GRANT SELECT ON TABLE public.tax_phase6_claim_source_reviews TO authenticated;');
    expect(migration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_phase6_claim_source_reviews TO service_role;');
    expect(migration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
    expect(migration).not.toMatch(/GRANT\s+.*\bUPDATE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(migration).not.toMatch(/GRANT\s+.*\bDELETE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(migration).not.toMatch(/SECURITY\s+DEFINER/i);
  });

  it('rehashes the linked source and hashes only the selected reported field identity before appending the owner claim', () => {
    expect(route).toContain('requireAuth: true');
    expect(route).toContain('loadFullProfile(supabase, req.user.id, payload.taxYear)');
    expect(route).toContain(".from('tax_federal_credit_claim_inventory')");
    expect(route).toContain("'tax_return_source_artifacts',");
    expect(route).toContain(".download(storagePath)");
    expect(route).toContain("createHash('sha256')");
    expect(route).toContain(".from('tax_phase6_claim_source_reviews')");
    expect(route).toContain('reviewed_by: req.user.id');
    expect(route).toContain('calculationPermitted: false');
    expect(route).toContain('verifiedFactCount: 0');
    expect(route).not.toContain('calculateFederalCreditAccuracy(');
    expect(route).not.toContain("factStatus: 'verified'");
  });
});

