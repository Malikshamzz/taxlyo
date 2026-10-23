import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261008022109_phase3_field_source_review_contract.sql'),
  'utf8',
);
const route = readFileSync(
  path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-return', 'source-reviews', 'route.ts'),
  'utf8',
);
const phase345Service = readFileSync(
  path.join(repoRoot, 'src', 'services', 'tax-engine', 'persisted-phase345-review-service.ts'),
  'utf8',
);
const workspace = readFileSync(
  path.join(repoRoot, 'src', 'features', 'dashboard', 'components', 'phase3-source-review-workspace.tsx'),
  'utf8',
);
const dashboardPage = readFileSync(
  path.join(repoRoot, 'src', 'app', '(dashboard)', 'dashboard', 'page.tsx'),
  'utf8',
);

describe('Phase 3 field-level source-review security', () => {
  it('binds reviews to an allowlisted field, current owner/year fact, and matching uploaded artifact', () => {
    expect(migration).toContain('CREATE TABLE public.tax_phase3_fact_source_reviews');
    expect(migration).toContain('review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL');
    expect(migration).toContain('source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE');
    expect(migration).toContain("source_record_table = 'tax_business_assets' AND source_field IN (");
    expect(migration).toContain("fact_value_sha256 text NOT NULL CHECK (fact_value_sha256 ~ '^[0-9a-f]{64}$')");
    expect(migration).toContain('profile_owner_id <> NEW.reviewed_by');
    expect(migration).toContain('artifact_matches');
    expect(migration).toContain("a.evidence_status = 'uploaded_needs_review'");
    expect(migration).toContain('to_jsonb(r) ? NEW.source_field');
    expect(migration).toContain('taxpayer_conflicts_with_source');
    expect(migration).toContain('taxpayer_unable_to_reconcile');
    expect(migration).not.toMatch(/SECURITY\s+DEFINER/i);
  });

  it('keeps writes server-only and authenticated reads profile-scoped', () => {
    expect(migration).toContain('ALTER TABLE public.tax_phase3_fact_source_reviews ENABLE ROW LEVEL SECURITY;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_phase3_fact_source_reviews FROM PUBLIC;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_phase3_fact_source_reviews FROM anon;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_phase3_fact_source_reviews FROM authenticated;');
    expect(migration).toContain('GRANT SELECT ON TABLE public.tax_phase3_fact_source_reviews TO authenticated;');
    expect(migration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_phase3_fact_source_reviews TO service_role;');
    expect(migration).not.toMatch(/GRANT\s+.*\bUPDATE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(migration).not.toMatch(/GRANT\s+.*\bDELETE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(migration).toContain('CREATE POLICY tax_phase3_fact_source_reviews_select');
    expect(migration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
  });

  it('records only the selected field digest and taxpayer outcome; it never enables calculation', () => {
    expect(route).toContain('requireAuth: true');
    expect(route).toContain('loadFullProfile(supabase, req.user.id, payload.taxYear)');
    expect(route).toContain('createPhase3FactValueDigest');
    expect(route).toContain('reviewed_by: req.user.id');
    expect(route).toContain('source_artifact_id: payload.sourceArtifactId');
    expect(route).toContain('fact_value_sha256: factValueSha256');
    expect(route).toContain(".download(storagePath)");
    expect(route).toContain("? ['id', 'tax_profile_id', 'tax_year', payload.sourceField]");
    expect(route).toContain("'id', 'tax_profile_id', 'business_id', payload.sourceField");
    expect(route).toContain('calculationPermitted: false');
    expect(route).toContain('verifiedFactCount: 0');
    expect(phase345Service).toContain("'tax_phase3_fact_source_reviews'");
    expect(phase345Service).toContain('evaluatePhase3SourceReviews');
    expect(phase345Service).toContain('sourceReviewEvaluation.blockers');
  });

  it('connects an owner comparison form to the protected artifact and review endpoints', () => {
    expect(route).toContain('sourceRecordTable: phase3TableSchema,');
    expect(route).toContain('candidateRecords: candidatePage');
    expect(route).toContain('verifiedFactCount: 0');
    expect(workspace).toContain("'/api/tax-accuracy/federal-return/source-reviews'");
    expect(workspace).toContain("'/api/tax-accuracy/federal-return/source-artifacts'");
    expect(workspace).toContain("'/api/documents/signed-download'");
    expect(workspace).toContain('Your comparison was saved as a taxpayer claim');
    expect(workspace).toContain('does not verify the fact or enable a calculation');
    expect(dashboardPage).toContain('<Phase3SourceReviewWorkspace taxYear={taxYear} />');
  });
});
