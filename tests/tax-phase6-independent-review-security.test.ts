import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(path.join(
  repoRoot,
  'supabase',
  'migrations',
  '20261014223000_phase6_independent_source_review.sql',
), 'utf8');
const partIIMigration = readFileSync(path.join(
  repoRoot,
  'supabase',
  'migrations',
  '20261023130000_phase6_part_ii_coverage_review.sql',
), 'utf8');
const partIIHardeningMigration = readFileSync(path.join(
  repoRoot,
  'supabase',
  'migrations',
  '20261023140000_phase6_part_ii_claim_shape_hardening.sql',
), 'utf8');
const v4Migration = readFileSync(path.join(
  repoRoot,
  'supabase',
  'migrations',
  '20261023170000_phase6_v4_complete_form1095a_report.sql',
), 'utf8');
const v4FamilyMigration = readFileSync(path.join(
  repoRoot,
  'supabase',
  'migrations',
  '20261023180000_phase6_v4_restrict_credit_family.sql',
), 'utf8');
const route = readFileSync(path.join(
  repoRoot,
  'src',
  'app',
  'api',
  'ms-admin',
  'tax-reviews',
  'phase6-ptc',
  'route.ts',
), 'utf8');
const page = readFileSync(path.join(
  repoRoot,
  'src',
  'app',
  '(admin)',
  'ms-admin',
  'tax-reviews',
  'page.tsx',
), 'utf8');
const reviewerUi = readFileSync(path.join(
  repoRoot,
  'src',
  'features',
  'admin',
  'components',
  'phase6-independent-review.tsx',
), 'utf8');

describe('Phase 6 independent reviewer source boundary', () => {
  it('database-enforces V4 line-level identity, continuation, privacy, and PTC-only claim boundaries', () => {
    expect(v4Migration).toContain('phase6_validate_v4_identity');
    expect(v4Migration).toContain('phase6_validate_v4_partii_page');
    expect(v4Migration).toContain('phase6_is_valid_iso_date');
    expect(v4Migration).toContain("'part_i_recipient_date_of_birth_status'");
    expect(v4Migration).toContain("'part_i_street_address_status'");
    expect(v4Migration).toContain('ssn_status|date_of_birth_status');
    expect(v4Migration).toContain('Each additional Part II page must contain at least one reported identity or coverage field.');
    expect(v4Migration).toContain('tax_phase6_claim_independent_reviews_source_field_check_v4');
    expect(v4Migration).toContain('tax_phase6_claim_source_reviews_source_field_check_v4');
    expect(v4FamilyMigration).toContain('Form 1095-A V4 can only be attached to a premium-tax-credit claim.');
    expect(v4FamilyMigration).toContain("WHEN (NEW.reported_facts->'form1095AReportedFacts'->>'schemaVersion' = 'phase6-form-1095-a-reported-v4')");
  });

  it('limits V2 covered-person references to the same profile and allowlists only privacy-minimized Part II values', () => {
    expect(partIIMigration).toContain("'phase6-form-1095-a-reported-v2'");
    expect(partIIMigration).toContain('NEW.tax_profile_id');
    expect(partIIMigration).toContain('hm.tax_profile_id = NEW.tax_profile_id');
    expect(partIIMigration).toContain('p.tax_profile_id = NEW.tax_profile_id');
    expect(partIIMigration).toContain('Part II identity link kind is invalid.');
    expect(partIIMigration).toContain('privacy-minimized field contract');
    expect(partIIMigration).toContain('tax_phase6_claim_independent_reviews_source_field_check_v2');
    expect(partIIMigration).toContain("NEW.source_field LIKE 'part_ii_person_reference_%'");
    expect(partIIMigration).toContain('source_field LIKE');
    expect(partIIMigration).toContain('calculation');
  });

  it('uses executable PostgreSQL JSON checks and rejects null or malformed Part II contract fields', () => {
    expect(partIIHardeningMigration).toContain('jsonb_object_keys');
    expect(partIIHardeningMigration).not.toMatch(/jsonb_object_length\s*\(/);
    expect(partIIHardeningMigration).toContain("jsonb_typeof(individual_row->'lineNumber') IS DISTINCT FROM 'number'");
    expect(partIIHardeningMigration).toContain("jsonb_typeof(individual_row->'lineStatus') IS DISTINCT FROM 'string'");
    expect(partIIHardeningMigration).toContain("jsonb_typeof(report) IS DISTINCT FROM 'object'");
    expect(partIIHardeningMigration).toContain("NEW.source_field LIKE 'part_ii_person_reference_%'");
  });

  it('binds append-only comparisons to an exact 2025 claim, owner artifact, source digest, and separate tax-reviewer account', () => {
    expect(migration).toContain('CREATE TABLE public.tax_phase6_claim_independent_reviews');
    expect(migration).toContain('tax_year = 2025');
    expect(migration).toContain("credit_family = 'premium_tax_credit'");
    expect(migration).toContain('profile_owner_id = NEW.reviewed_by');
    expect(migration).toContain("reviewer_metadata->>'role', '') <> 'tax-reviewer'");
    expect(migration).toContain("a.source_record_table = 'tax_federal_credit_claim_inventory'");
    expect(migration).toContain("a.source_kind = 'federal_credit'");
    expect(migration).toContain("a.evidence_status = 'uploaded_needs_review'");
    expect(migration).toContain('d.checksum_sha256 = a.sha256_at_link');
    expect(migration).toContain('a.sha256_at_link = NEW.source_document_sha256');
    expect(migration).toContain('successor.supersedes_id = NEW.claim_id');
    expect(migration).toContain('reported_value_sha256 text NOT NULL');
    expect(migration).toContain('observed_value_sha256 text');
    expect(migration).toContain('source_document_sha256 text NOT NULL');
  });

  it('uses a fixed safe search path for its role-checking trigger and grants no user update/delete', () => {
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain('SET search_path = public, pg_temp');
    expect(migration).toContain('FROM auth.users');
    expect(migration).toContain('ALTER TABLE public.tax_phase6_claim_independent_reviews ENABLE ROW LEVEL SECURITY;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_phase6_claim_independent_reviews FROM anon;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_phase6_claim_independent_reviews FROM authenticated;');
    expect(migration).toContain('GRANT SELECT ON TABLE public.tax_phase6_claim_independent_reviews TO authenticated;');
    expect(migration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_phase6_claim_independent_reviews TO service_role;');
    expect(migration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
    expect(migration).not.toMatch(/GRANT\s+.*\bUPDATE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(migration).not.toMatch(/GRANT\s+.*\bDELETE\b.*\bTO\s+(authenticated|service_role)/i);
  });

  it('requires the separate reviewer role, rehashes bytes, computes outcomes server-side, and always keeps calculation blocked', () => {
    expect(route).toContain("requireAdminRole(['tax-reviewer'])");
    expect(route).toContain('.download(path)');
    expect(route).toContain(".createSignedUrl(linked.document.storage_path, 300)");
    expect(route).toContain('ownerProfile.user_id === actor.actorId');
    expect(route).toContain('reviewer_matches_source');
    expect(route).toContain('phase6ReportedValuesEqual(reportedValue, normalizedObservedValue)');
    expect(route).toContain("payload.sourceField === 'part_i_policy_number_sha256'");
    expect(route).toContain(".update(payload.observedValue.trim().toUpperCase())");
    expect(route).not.toContain('observed_policy_number: payload.observedValue');
    expect(route).toContain('reviewer_role: actor.role');
    expect(route).toContain('reviewed_by: actor.actorId');
    expect(route).toContain('calculationPermitted: false');
    expect(route).toContain('verifiedFactCount: 0');
    expect(route).not.toContain('calculateFederalCreditAccuracy(');
    expect(route).not.toContain("factStatus: 'verified'");
  });

  it('places the reviewer queue behind its explicit role guard and labels results as comparisons only', () => {
    expect(page).toContain("requireAdminRole(['tax-reviewer'])");
    expect(page).toContain('<Phase6IndependentReview />');
    expect(reviewerUi).toContain('calculation engine');
    expect(reviewerUi).toContain('No fact was promoted into calculation.');
    expect(reviewerUi).toContain('The source field is blank');
  });
});
