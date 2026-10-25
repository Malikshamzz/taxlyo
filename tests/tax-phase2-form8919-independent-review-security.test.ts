import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const read = (...parts: string[]) => readFileSync(path.join(root, ...parts), 'utf8');
const migration = read('supabase', 'migrations', '20261024020000_phase2_form8919_source_review.sql');
const sourceArtifactRoute = read('src', 'app', 'api', 'tax-accuracy', 'federal-return', 'source-artifacts', 'route.ts');
const ownerRoute = read('src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'form-8919', 'route.ts');
const reviewerRoute = read('src', 'app', 'api', 'ms-admin', 'tax-reviews', 'phase2-form8919', 'route.ts');
const sourceLinks = read('src', 'features', 'dashboard', 'components', 'phase2-form8919-source-links.tsx');
const intakeWorkspace = read('src', 'features', 'dashboard', 'components', 'phase2-form8919-workspace.tsx');
const reviewerComponent = read('src', 'features', 'admin', 'components', 'phase2-form8919-independent-review.tsx');
const readinessService = read('src', 'services', 'tax-engine', 'persisted-federal-return-readiness-service.ts');
const yearSupportMigration = read('supabase', 'migrations', '20261024100100_phase2_form8919_2024_year_support.sql');
const draftYearSupportMigration = read('supabase', 'migrations', '20261024110000_phase2_form8919_2026_draft_year_support.sql');

describe('Phase 2 Form 8919 source-review boundary', () => {
  it('adds a stable owner/year-scoped 2025 fact identity and permits only filed Form 8919 source links', () => {
    expect(migration).toContain('ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid()');
    expect(migration).toContain('ADD COLUMN tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year = 2025)');
    expect(migration).toContain("NEW.source_kind <> 'form_8919' OR NEW.tax_year <> 2025");
    expect(migration).toContain("r.filing_status = 'filed'");
    expect(migration).toContain("NEW.source_kind = 'form_8919'");
    expect(migration).toContain("'tax_form_8919_recipient_facts'");
    expect(sourceArtifactRoute).toContain("'form_8919'");
    expect(sourceArtifactRoute).toContain("'tax_form_8919_recipient_facts'");
    expect(ownerRoute).toContain('factIdsByRecipient: Object.fromEntries');
    expect(sourceLinks).toContain("sourceKind: 'form_8919'");
    expect(sourceLinks).toContain("sourceRecordTable: 'tax_form_8919_recipient_facts'");
    expect(intakeWorkspace).toContain('<Phase2Form8919SourceLinks recipientFactId=');
  });

  it('keeps Form 8919 reviewer writes append-only, reviewer-separated, checksum-bound, and digest-only', () => {
    expect(migration).toContain('CREATE TABLE public.tax_phase2_form8919_independent_reviews');
    expect(migration).toContain('GENERATED ALWAYS AS IDENTITY');
    expect(migration).toContain("reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer')");
    expect(migration).toContain('owner_user_id = NEW.reviewed_by');
    expect(migration).toContain('d.checksum_sha256 = a.sha256_at_link');
    expect(migration).toContain('CREATE TRIGGER tr_tax_phase2_form8919_reviews_append_only');
    expect(migration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_phase2_form8919_independent_reviews TO service_role;');
    expect(migration).not.toMatch(/GRANT\s+.*\bINSERT\b.*\bTO\s+authenticated/i);
    expect(reviewerRoute).toContain("requireAdminRole(['tax-reviewer'])");
    expect(reviewerRoute).toContain("admin.storage.from('documents').download(path)");
    expect(reviewerRoute).toContain("createHash('sha256')");
    expect(reviewerRoute).toContain('phase2Form8919ReportedValueDigest');
    expect(reviewerRoute).toContain('observed_value_sha256: observedValueSha256');
    expect(reviewerRoute).not.toContain('observed_value: payload.observedValue');
    expect(reviewerRoute).toContain('calculationPermitted: false');
    expect(reviewerRoute).toContain('verifiedFactCount: 0');
    expect(reviewerComponent).toContain('raw observations, including EIN or SSN values, are not retained');
    expect(reviewerComponent).toContain('••••${employer.federalIdentificationNumberLastFour}');
  });

  it('feeds only review counts and blockers into the six-phase readiness path', () => {
    expect(readinessService).toContain('loadPersistedPhase2Form8919IndependentReviewSummary');
    expect(readinessService).toContain('recipientFacts: form8919Rows');
    expect(readinessService).toContain('phase2Form8919IndependentSourceReview: phase2Form8919IndependentSourceReview.summary');
    expect(reviewerComponent).not.toContain('federalIdentificationNumber: employer.');
  });

  it('keeps the 2024–2026 intake, source review, and readiness rows bound to the selected profile year', () => {
    expect(yearSupportMigration).toContain('CHECK (tax_year IN (2024, 2025))');
    expect(yearSupportMigration).toContain('NEW.tax_year NOT IN (2024, 2025)');
    expect(yearSupportMigration).toContain('v_tax_year NOT IN (2024, 2025)');
    expect(draftYearSupportMigration).toContain('CHECK (tax_year IN (2024, 2025, 2026))');
    expect(draftYearSupportMigration).toContain('NEW.tax_year NOT IN (2024, 2025, 2026)');
    expect(draftYearSupportMigration).toContain('v_tax_year NOT IN (2024, 2025, 2026)');
    expect(ownerRoute).toContain(".eq('tax_year', payload.taxYear)");
    expect(reviewerRoute).toContain('record.tax_year !== payload.taxYear');
    expect(reviewerRoute).toContain('tax_year: payload.taxYear');
    expect(sourceLinks).toContain('taxYear=${taxYear}');
    expect(intakeWorkspace).toContain('readWorkspace(taxYear)');
    expect(reviewerComponent).toContain('new URLSearchParams({ taxYear: String(taxYear) })');
    expect(readinessService).toContain('taxYear === 2024 || taxYear === 2025 || taxYear === 2026');
    expect(readinessService).toContain("{ column: 'tax_year', operator: 'eq', value: taxYear }");
  });
});
