import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261006071357_taos_return_source_artifacts.sql'),
  'utf8',
);
const route = readFileSync(
  path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-return', 'source-artifacts', 'route.ts'),
  'utf8',
);
const uploadRoute = readFileSync(
  path.join(repoRoot, 'src', 'app', 'api', 'documents', 'upload', 'route.ts'),
  'utf8',
);
const phase1HouseholdSourceLinks = readFileSync(
  path.join(repoRoot, 'src', 'features', 'settings', 'components', 'phase1-household-source-links.tsx'),
  'utf8',
);

describe('TAOS source-artifact persistence boundary', () => {
  it('records SHA-256 only as byte identity and makes an established document hash immutable', () => {
    expect(migration).toContain('ADD COLUMN checksum_sha256 text;');
    expect(migration).toContain("checksum_sha256 ~ '^[0-9a-f]{64}$'");
    expect(migration).toContain('CREATE TRIGGER tr_documents_checksum_immutable');
    expect(migration).toContain('REVOKE UPDATE ON TABLE public.documents FROM authenticated;');
    expect(migration).toContain('OLD.checksum_sha256 IS NOT NULL');
    expect(uploadRoute).toContain("createHash('sha256')");
    expect(uploadRoute).toContain('checksum_sha256: checksumSha256');
  });

  it('keeps artifact links append-only, owner-scoped, year-matched, and permanently unreviewed', () => {
    expect(migration).toContain('CREATE TABLE public.tax_return_source_artifacts');
    expect(migration).toContain("evidence_status = 'uploaded_needs_review'");
    expect(migration).toContain('source_record_table text NOT NULL CHECK (source_record_table IN (');
    expect(migration).toContain('source_record_id uuid NOT NULL');
    expect(migration).toContain('document_owner <> actor_user_id');
    expect(migration).toContain('profile_year <> NEW.tax_year');
    expect(migration).toContain('Source artifact must link to a fact row in the same owner-scoped tax profile and tax year.');
    expect(migration).toContain('document_checksum <> NEW.sha256_at_link');
    expect(migration).toContain('ALTER TABLE public.tax_return_source_artifacts ENABLE ROW LEVEL SECURITY;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_return_source_artifacts FROM PUBLIC;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_return_source_artifacts FROM anon;');
    expect(migration).toContain('GRANT SELECT ON TABLE public.tax_return_source_artifacts TO authenticated;');
    expect(migration).not.toMatch(/GRANT\s+.*\bINSERT\b.*\bTO\s+authenticated/i);
    expect(migration).not.toMatch(/GRANT\s+.*\bUPDATE\b.*\bTO\s+authenticated/i);
    expect(migration).not.toMatch(/GRANT\s+.*\bDELETE\b.*\bTO\s+authenticated/i);
    expect(migration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
    expect(migration).not.toMatch(/FOR\s+INSERT\s+TO\s+authenticated/i);
  });

  it('rehashes storage bytes before linking and returns no calculation authorization', () => {
    expect(route).toContain('requireAuth: true');
    expect(route).toContain('loadFullProfile(supabase, req.user.id, payload.taxYear)');
    expect(route).toContain(".from('documents')");
    expect(route).toContain(".download(document.storage_path)");
    expect(route).toContain("createHash('sha256')");
    expect(route).toContain(".from('tax_return_source_artifacts')");
    expect(route).toContain('createAdminClient()');
    expect(route).toContain('created_by: req.user.id');
    expect(route).toContain('process.env.SUPABASE_SERVICE_ROLE_KEY');
    expect(route).toContain('source_record_table: payload.sourceRecordTable');
    expect(route).toContain('source_record_id: payload.sourceRecordId');
    expect(route).toContain('calculationPermitted: false');
    expect(route).toContain('verifiedFactCount: 0');
    expect(route).not.toContain('calculateFederalCreditAccuracy(');
    expect(route).not.toContain('factStatus: "verified"');
  });

  it('links a Phase 1 household row to private documents without promoting facts', () => {
    expect(route).toContain("'household_members'");
    expect(route).toContain("'other'");
    expect(migration).toContain("'household_members'");
    expect(phase1HouseholdSourceLinks).toContain('/api/documents');
    expect(phase1HouseholdSourceLinks).toContain('/api/tax-accuracy/federal-return/source-artifacts');
    expect(phase1HouseholdSourceLinks).toContain("sourceKind: 'taxpayer_identity'");
    expect(phase1HouseholdSourceLinks).toContain("sourceRecordTable: 'household_members'");
    expect(phase1HouseholdSourceLinks).toContain("artifact?.evidence_status !== 'uploaded_needs_review'");
    expect(phase1HouseholdSourceLinks).toContain('result.calculationPermitted !== false');
    expect(phase1HouseholdSourceLinks).toContain('result.verifiedFactCount !== 0');
    expect(phase1HouseholdSourceLinks).not.toContain('calculationPermitted: true');
  });
});
