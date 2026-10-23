import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(path.join(
  repoRoot,
  'supabase',
  'migrations',
  '20261014235900_phase1_independent_household_source_review.sql',
), 'utf8');
const nestedReviewMigration = readFileSync(path.join(
  repoRoot,
  'supabase',
  'migrations',
  '20261023190000_phase1_review_nested_household_packages.sql',
), 'utf8');
const kidnappingStatusReviewMigration = readFileSync(path.join(
  repoRoot,
  'supabase',
  'migrations',
  '20261024090000_phase1_kidnapping_status_adjudication.sql',
), 'utf8');
const kidnappingEvidenceAttestationMigration = readFileSync(path.join(
  repoRoot,
  'supabase',
  'migrations',
  '20261024100000_phase1_kidnapping_evidence_attestation.sql',
), 'utf8');
const route = readFileSync(path.join(
  repoRoot,
  'src',
  'app',
  'api',
  'ms-admin',
  'tax-reviews',
  'phase1-household',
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
  'phase1-household-independent-review.tsx',
), 'utf8');
const kidnappingStatusRoute = readFileSync(path.join(
  repoRoot,
  'src',
  'app',
  'api',
  'ms-admin',
  'tax-reviews',
  'phase1-kidnapping-status',
  'route.ts',
), 'utf8');
const kidnappingStatusService = readFileSync(path.join(
  repoRoot,
  'src',
  'services',
  'tax-engine',
  'persisted-phase1-kidnapping-status-review-service.ts',
), 'utf8');
const familyStatusAdapter = readFileSync(path.join(
  repoRoot,
  'src',
  'engines',
  'tax',
  'accuracy',
  'family-profile-adapter.ts',
), 'utf8');
const federalFamilyRoute = readFileSync(path.join(
  repoRoot,
  'src',
  'app',
  'api',
  'tax-accuracy',
  'federal-family',
  'route.ts',
), 'utf8');
const federalW2Route = readFileSync(path.join(
  repoRoot,
  'src',
  'app',
  'api',
  'tax-accuracy',
  'federal-w2',
  'route.ts',
), 'utf8');
const federalReadinessService = readFileSync(path.join(
  repoRoot,
  'src',
  'services',
  'tax-engine',
  'persisted-federal-return-readiness-service.ts',
), 'utf8');

describe('Phase 1 independent household reviewer boundary', () => {
  it('binds immutable comparison history to the owner-year household row and its linked private source', () => {
    expect(migration).toContain('CREATE TABLE public.tax_phase1_household_independent_reviews');
    expect(migration).toContain('member_profile_id IS DISTINCT FROM NEW.tax_profile_id');
    expect(migration).toContain('profile_owner_id = NEW.reviewed_by');
    expect(migration).toContain("reviewer_metadata->>'role', '') <> 'tax-reviewer'");
    expect(migration).toContain("a.source_record_table = 'household_members'");
    expect(migration).toContain("a.source_kind IN ('taxpayer_identity', 'other')");
    expect(migration).toContain("a.evidence_status = 'uploaded_needs_review'");
    expect(migration).toContain('d.checksum_sha256 = a.sha256_at_link');
    expect(migration).toContain('a.sha256_at_link = NEW.source_document_sha256');
    expect(migration).toContain('reported_value_sha256 text NOT NULL');
    expect(migration).toContain('observed_value_sha256 text');
    expect(migration).toContain('source_document_sha256 text NOT NULL');
  });

  it('uses a fixed search path and grants no update or delete path', () => {
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain('SET search_path = public, pg_temp');
    expect(migration).toContain('FROM auth.users');
    expect(migration).toContain('ALTER TABLE public.tax_phase1_household_independent_reviews ENABLE ROW LEVEL SECURITY;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_phase1_household_independent_reviews FROM authenticated;');
    expect(migration).toContain('GRANT SELECT ON TABLE public.tax_phase1_household_independent_reviews TO authenticated;');
    expect(migration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_phase1_household_independent_reviews TO service_role;');
    expect(migration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
    expect(migration).not.toMatch(/GRANT\s+.*\bUPDATE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(migration).not.toMatch(/GRANT\s+.*\bDELETE\b.*\bTO\s+(authenticated|service_role)/i);
  });

  it('requires the assigned reviewer role, rehashes source bytes, and never authorizes calculations', () => {
    expect(route).toContain("requireAdminRole(['tax-reviewer'])");
    expect(route).toContain('.download(path)');
    expect(route).toContain('.createSignedUrl(linked.document.storage_path, 300)');
    expect(route).toContain('ownerProfile.user_id === actor.actorId');
    expect(route).toContain("'reviewer_matches_source'");
    expect(route).toContain('phase1ReportedValueDigest');
    expect(route).toContain('reviewer_role: actor.role');
    expect(route).toContain('reviewed_by: actor.actorId');
    expect(route).toContain('calculationPermitted: false');
    expect(route).toContain('verifiedFactCount: 0');
    expect(route).not.toContain("factStatus: 'verified'");
  });

  it('places the queue behind tax-reviewer authorization and adds bounded nested comparisons without promoting facts', () => {
    expect(page).toContain("requireAdminRole(['tax-reviewer'])");
    expect(page).toContain('<Phase1HouseholdIndependentReview />');
    expect(reviewerUi).toContain('§152(e)');
    expect(reviewerUi).toContain('cannot enable tax calculation');
    expect(reviewerUi).toContain('could not reconcile this field');
    expect(reviewerUi).toContain('Structured source values use JSON');
    expect(reviewerUi).toContain('claimant row IDs are redacted');
    expect(nestedReviewMigration).toContain("'qualifying_child_temporary_absence_periods'");
    expect(nestedReviewMigration).toContain("'qualifying_child_kidnapping_facts'");
    expect(nestedReviewMigration).toContain("'qualifying_child_other_claimants'");
    expect(nestedReviewMigration).toContain("'qualifying_child_section152e_facts'");
    expect(route).toContain('phase1ReviewValueForPresentation');
    expect(route).toContain('verifiedFactCount: 0');
    expect(route).toContain('calculationPermitted: false');
  });

  it('keeps status adjudication separate from source transcription and binds it to current facts', () => {
    expect(kidnappingStatusRoute).toContain("requireAdminRole(['tax-reviewer'])");
    expect(kidnappingStatusRoute).toContain('.download(path)');
    expect(kidnappingStatusRoute).toContain('selected.profile.user_id === actor.actorId');
    expect(kidnappingStatusRoute).toContain('phase1KidnappingStatusReviewFactsDigest');
    expect(kidnappingStatusRoute).toContain('source_document_sha256: linked.artifact.sha256_at_link');
    expect(kidnappingStatusRoute).toContain('kidnapping_facts_evidence_reviewed: payload.kidnappingEvidenceReviewed');
    expect(kidnappingStatusRoute).toContain('calculationPermitted: false');
    expect(kidnappingStatusRoute).toContain('verifiedFactCount: 0');
    expect(kidnappingStatusReviewMigration).toContain("status_kind IN ('head_of_household', 'qualifying_surviving_spouse')");
    expect(kidnappingStatusReviewMigration).toContain('GRANT SELECT ON TABLE public.tax_phase1_kidnapping_status_reviews TO authenticated;');
    expect(kidnappingEvidenceAttestationMigration).toContain('kidnapping_facts_evidence_reviewed boolean NOT NULL DEFAULT false');
    expect(kidnappingStatusService).toContain('row.facts_sha256 === currentFactsDigest');
    expect(kidnappingStatusService).toContain('member.qualifying_child_residency_exception === \'kidnapping\'');
    expect(reviewerUi).toContain('Separate kidnapped-child status adjudication');
    expect(reviewerUi).toContain('This judgment is separate from source transcription');
    expect(reviewerUi).toContain('I independently reviewed the linked evidence and affirm');
    expect(kidnappingStatusService).toContain("typeof row.kidnapping_facts_evidence_reviewed === 'boolean'");
    expect(reviewerUi).toContain("setKidnappingStatusKind(event.target.value as KidnappingStatusKind);\n                    setKidnappingStatusFinding('');");
    expect(reviewerUi.match(/setKidnappingStatusFinding\(''\)/g)?.length).toBeGreaterThanOrEqual(5);
    expect(familyStatusAdapter).toContain('qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed: kidnappingStatusReview?.headOfHouseholdEligibilityReviewed');
    expect(familyStatusAdapter).toContain('qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed: kidnappingStatusReview?.survivingSpouseEligibilityReviewed');
    expect(familyStatusAdapter).toContain('qualifyingChildKidnappingEvidenceReviewed: kidnappingStatusReview?.kidnappingEvidenceReviewed ?? null');
    expect(federalFamilyRoute).toContain('loadPersistedPhase1KidnappingStatusReviewFlags');
    expect(federalW2Route).toContain('loadPersistedPhase1KidnappingStatusReviewFlags');
    expect(federalReadinessService).toContain('loadPersistedPhase1KidnappingStatusReviewFlags');
  });
});
