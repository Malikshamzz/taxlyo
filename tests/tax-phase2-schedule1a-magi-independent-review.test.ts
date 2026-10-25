import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const readRepoFile = (...parts: string[]) => readFileSync(path.join(repoRoot, ...parts), 'utf8');
const route = readRepoFile('src', 'app', 'api', 'ms-admin', 'tax-reviews', 'phase2-schedule1a-magi', 'route.ts');
const activeW2Route = readRepoFile('src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'route.ts');
const reviewService = readRepoFile('src', 'services', 'tax-engine', 'persisted-phase2-schedule1a-magi-independent-review-service.ts');
const candidateService = readRepoFile('src', 'services', 'tax-engine', 'persisted-phase2-schedule1a-tip-candidate-service.ts');
const reviewerUi = readRepoFile('src', 'features', 'admin', 'components', 'phase2-schedule1a-magi-independent-review.tsx');
const reviewerPage = readRepoFile('src', 'app', '(admin)', 'ms-admin', 'tax-reviews', 'page.tsx');
const migration = readRepoFile('supabase', 'migrations', '20261024060425_phase2_schedule1a_magi_independent_reviews.sql');
const databaseTest = readRepoFile('supabase', 'tests', 'phase2_schedule1a_magi_independent_reviews_test.sql');

describe('Phase 2 Schedule 1-A MAGI independent source reviews', () => {
  it('restricts private source review to assigned reviewers using a different account from the taxpayer', () => {
    expect(route).toContain('requireAuth: true');
    expect(route).toContain("requireAdminRole(['tax-reviewer'])");
    expect(route).toContain('owner.user_id === actor.actorId');
    expect(route).toContain('verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)');
    expect(route).toContain(".createSignedUrl(linked.document.storage_path, 300)");
    expect(route).toContain('Cache-Control');
    expect(route).toContain('Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)');
    expect(route).not.toContain('NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY');
  });

  it('records exact source pages and whole-dollar observations without assuming blanks are zero', () => {
    expect(route).toContain('sourcePage: z.number().int().min(1).max(300)');
    expect(route).toContain('cents % 100n === 0n');
    expect(route).toContain('Blank or unresolved source fields cannot be assumed to be zero.');
    expect(route).toContain('observed_value_sha256: observedValueSha256');
    expect(route).not.toContain('observed_value_cents:');
    expect(reviewerUi).toContain('If the source is blank, missing, or unclear, mark it unable to reconcile');
    expect(reviewerUi).toContain('sourcePage: Number(sourcePage)');
  });

  it('keeps review records append-only, digest-only, year/table-bound, and non-authorizing', () => {
    expect(migration).toContain('tax_year smallint NOT NULL CHECK (tax_year IN (2025, 2026))');
    expect(migration).toContain("source_record_table IN (");
    expect(migration).toContain('tax_phase2_schedule1a_magi_facts');
    expect(migration).toContain('tax_phase2_schedule1a_2026_magi_facts');
    expect(migration).toContain('reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT');
    expect(migration).toContain('owner_user_id = NEW.reviewed_by');
    expect(migration).toContain('a.sha256_at_link = NEW.source_document_sha256');
    expect(migration).toContain('BEFORE UPDATE OR DELETE');
    expect(migration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_phase2_schedule1a_magi_independent_reviews TO service_role');
    expect(migration).toContain('GRANT SELECT ON TABLE public.tax_phase2_schedule1a_magi_independent_reviews TO authenticated');
    expect(migration).toContain('calculation readiness');
    expect(databaseTest).toContain('26');
    expect(databaseTest).toContain('a taxpayer cannot independently review their own MAGI source');
    expect(databaseTest).toContain('a reviewer comparison cannot be edited after insertion');
    expect(databaseTest).toContain('the isolated 2026 MAGI facts table accepts separate draft-year comparisons');
  });

  it('revalidates all four current comparisons before 2025 MAGI values enter the active W-2 path', () => {
    expect(activeW2Route).toContain('loadPersistedPhase2Schedule1AMagiIndependentReviewSummary');
    expect(activeW2Route).toContain('!schedule1AMagiSourceReview?.summary.completeCurrentMatchSet');
    expect(activeW2Route).toContain('The saved 2025 Schedule 1-A Part I addbacks are not used');
    expect(activeW2Route).toContain('schedule1AMagiSourceReviewBlockers.length > 0');
  });

  it('requires four current matching MAGI comparisons in 2026 readiness and still releases no candidate or calculation', () => {
    expect(reviewService).toContain('currentArtifact.sha256_at_link');
    expect(reviewService).toContain('review.reported_value_sha256 !== reportedDigest');
    expect(reviewService).toContain('review.reviewed_by !== input.ownerUserId');
    expect(candidateService).toContain('All four 2026 Schedule 1-A Part I MAGI fields require current');
    expect(candidateService).toContain('completeCurrentMatchSet');
    expect(candidateService).toContain('calculationPermitted: false');
    expect(candidateService).toContain('candidateLines: []');
    expect(reviewerPage).toContain('<Phase2Schedule1AMagiIndependentReview />');
    expect(reviewerUi).toContain('2026 Schedule 1-A is an IRS draft and is not for filing');
  });
});
