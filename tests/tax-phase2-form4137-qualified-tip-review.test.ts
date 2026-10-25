import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const read = (...parts: string[]) => readFileSync(path.join(root, ...parts), 'utf8');
const migration = read('supabase', 'migrations', '20261024062659_phase2_form4137_qualified_tip_independent_reviews.sql');
const sourceGuardMigration = read('supabase', 'migrations', '20261024063243_phase2_form4137_single_source_guard.sql');
const sourceRoute = read('src', 'app', 'api', 'tax-accuracy', 'federal-return', 'source-artifacts', 'route.ts');
const reviewRoute = read('src', 'app', 'api', 'ms-admin', 'tax-reviews', 'phase2-form4137-qualified-tips', 'route.ts');
const reviewerUi = read('src', 'features', 'admin', 'components', 'phase2-form4137-qualified-tip-review.tsx');
const taxpayerUi = read('src', 'features', 'dashboard', 'components', 'phase2-form4137-source-links.tsx');
const federalW2Route = read('src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'route.ts');
const eligibilityGate = read('src', 'engines', 'tax', 'accuracy', 'phase2-qualified-tip-calculation-gate.ts');
const candidateService = read('src', 'services', 'tax-engine', 'persisted-phase2-schedule1a-tip-candidate-service.ts');
const reviewerPage = read('src', 'app', '(admin)', 'ms-admin', 'tax-reviews', 'page.tsx');

describe('Phase 2 Form 4137 qualified-tip source comparisons', () => {
  it('stores digest-only, append-only comparisons bound to the owner, exact year, employer, and checksum-linked source', () => {
    expect(migration).toContain('tax_phase2_form4137_qualified_tip_independent_reviews');
    expect(migration).toContain('reported_value_sha256');
    expect(migration).toContain('observed_value_sha256');
    expect(migration).toContain('source_document_sha256');
    expect(migration).not.toContain('reported_value_cents');
    expect(migration).toContain('tax_year smallint NOT NULL CHECK (tax_year IN (2025, 2026))');
    expect(migration).toContain("AND p.user_id = actor_user_id");
    expect(migration).toContain('owner_user_id = NEW.reviewed_by');
    expect(migration).toContain("employer.value->>'qualifiedUnreportedTipsCents'");
    expect(migration).toContain("a.source_kind = 'form_4137_qualified_tip'");
    expect(migration).toContain("a.sha256_at_link = NEW.source_document_sha256");
    expect(migration).toContain('BEFORE UPDATE OR DELETE');
    expect(migration).toContain('ENABLE ROW LEVEL SECURITY');
    expect(migration).toContain('app_private.can_access_tax_profile(tax_profile_id)');
    expect(sourceGuardMigration).toContain('CREATE UNIQUE INDEX tax_form4137_qualified_tip_single_source_per_fact_idx');
  });

  it('connects private source links and a reviewer-only queue without granting calculation permission', () => {
    expect(sourceRoute).toContain("'form_4137_qualified_tip'");
    expect(sourceRoute).toContain("'tax_form_4137_recipient_facts'");
    expect(sourceRoute).toContain("createHash('sha256')");
    expect(taxpayerUi).toContain("const sourceKind = purpose === 'employer-identity' ? 'form_4137_employer_identity' : 'form_4137_qualified_tip'");
    expect(taxpayerUi).toContain("sourceRecordTable: 'tax_form_4137_recipient_facts'");
    expect(taxpayerUi).toContain('including an explicit zero');
    expect(taxpayerUi).toContain('result.calculationPermitted !== false');
    expect(taxpayerUi).toContain('result.verifiedFactCount !== 0');
    expect(reviewRoute).toContain("requireAdminRole(['tax-reviewer'])");
    expect(reviewRoute).toContain('owner.user_id === actor.actorId');
    expect(reviewRoute).toContain('verifyBytes(admin');
    expect(reviewRoute).toContain('reviewed_by: actor.actorId');
    expect(reviewRoute).toContain('calculationPermitted: false');
    expect(reviewRoute).toContain('verifiedFactCount: 0');
    expect(reviewRoute).toContain('hasPositiveTipClaim: employer.qualifiedUnreportedTipsCents > 0');
    expect(reviewRoute).not.toContain('qualifiedTipsDollars: formatDollars');
    expect(reviewRoute).toContain('An explicit zero requires amount source review only.');
    expect(reviewRoute).not.toContain('Only a positive saved qualified-tip employer amount can be independently compared.');
    expect(reviewerUi).toContain('Schedule 1-A uses only a qualified subset');
    expect(reviewerUi).toContain('Record an explicit source comparison for zero');
    expect(reviewerUi).not.toContain('taxpayer reported $');
    expect(reviewerUi).toContain('Unable to reconcile from this source');
    expect(reviewerPage).toContain('<Phase2Form4137QualifiedTipReview />');
  });

  it('blocks positive 2025 qualified-tip amounts without current matches and keeps 2026 draft-only', () => {
    expect(federalW2Route).toContain('loadPersistedPhase2Form4137QualifiedTipReviewSummary');
    expect(federalW2Route).toContain('qualifiedTipEligibilityBlockers');
    expect(eligibilityGate).toContain('Positive W-2 qualified-tip amounts require a current independent source match and eligibility adjudication for each exact W-2 row');
    expect(federalW2Route).toContain('!form4137QualifiedTipSourceReview?.summary.completeCurrentMatchSet');
    expect(eligibilityGate).toContain('!input.eligibilityReview?.completeCurrentEligibleSet');
    expect(federalW2Route).toContain('loadPersistedPhase2Form4137TipEligibilitySummary');
    expect(candidateService).toContain('Every positive 2026 Form 4137 qualified-tip subset requires a current checksum-bound independent source comparison');
    expect(candidateService).toContain('candidateLines: []');
    expect(candidateService).toContain('calculationPermitted: false');
    expect(candidateService).toContain('The 2026 Form 1040 and Schedule 1-A evidence is draft-only');
  });
});
