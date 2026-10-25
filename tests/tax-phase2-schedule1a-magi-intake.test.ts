import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  saveSchedule1AMagiFactsSchema,
  schedule1AMagiAddbacksSchema,
} from '@/schemas/federal-schedule1a-magi.schemas';

const repoRoot = path.resolve(__dirname, '..');
const readRepoFile = (...parts: string[]) => readFileSync(path.join(repoRoot, ...parts), 'utf8');
const route = readRepoFile('src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'schedule1a-magi', 'route.ts');
const calculationRoute = readRepoFile('src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'route.ts');
const workspace = readRepoFile('src', 'features', 'dashboard', 'components', 'phase2-schedule1a-magi-workspace.tsx');
const readinessService = readRepoFile('src', 'services', 'tax-engine', 'persisted-federal-return-readiness-service.ts');
const canonicalFactsBuilder = readRepoFile('src', 'engines', 'tax', 'accuracy', 'canonical-federal-return-facts.ts');
const sourceArtifactsRoute = readRepoFile('src', 'app', 'api', 'tax-accuracy', 'federal-return', 'source-artifacts', 'route.ts');
const sourceLinksWorkspace = readRepoFile('src', 'features', 'dashboard', 'components', 'phase2-schedule1a-magi-source-links.tsx');
const migration = readRepoFile('supabase', 'migrations', '20261024043311_phase2_schedule1a_magi_return_facts.sql');
const sourceArtifactsMigration = readRepoFile('supabase', 'migrations', '20261024044307_phase2_schedule1a_magi_source_artifacts.sql');
const serviceRoleReadMigration = readRepoFile('supabase', 'migrations', '20261024045018_phase2_schedule1a_magi_source_validator_read_access.sql');

const validFacts = {
  puertoRicoExcludedIncomeCents: 8_100_000,
  form2555Line45Cents: 0,
  form2555Line50Cents: 0,
  form4563Line15Cents: null,
};

describe('Phase 2 2025 Schedule 1-A Part I MAGI intake', () => {
  it('keeps unresolved values distinct from explicit zero and accepts whole-dollar cents only', () => {
    expect(schedule1AMagiAddbacksSchema.safeParse(validFacts).success).toBe(true);
    expect(schedule1AMagiAddbacksSchema.safeParse({ ...validFacts, form2555Line45Cents: 1 }).success).toBe(false);
    expect(schedule1AMagiAddbacksSchema.safeParse({ ...validFacts, form2555Line45Cents: -100 }).success).toBe(false);
    expect(schedule1AMagiAddbacksSchema.safeParse({ ...validFacts, form2555Line45Cents: Number.MAX_SAFE_INTEGER }).success).toBe(false);
    expect(saveSchedule1AMagiFactsSchema.safeParse({ taxYear: 2025, facts: validFacts }).success).toBe(true);
    expect(saveSchedule1AMagiFactsSchema.safeParse({ taxYear: 2026, facts: validFacts }).success).toBe(true);
    expect(saveSchedule1AMagiFactsSchema.safeParse({ taxYear: 2024, facts: validFacts }).success).toBe(false);
    expect(saveSchedule1AMagiFactsSchema.safeParse({ taxYear: 2025, taxProfileId: 'caller-controlled', facts: validFacts }).success).toBe(false);
  });

  it('derives the profile from the authenticated user and stores review-only return-level facts', () => {
    expect(route).toContain('requireAuth: true');
    expect(route).toContain('loadFullProfile(supabase, req.user.id, payload.taxYear)');
    expect(route).toContain('tax_profile_id: profile.taxProfileId');
    expect(route).toContain("onConflict: 'tax_profile_id'");
    expect(route).toContain("status: 'reported_needs_review'");
    expect(route).toContain('calculationPermitted: false');
    expect(route).not.toContain('service_role');
    expect(route).not.toContain('payload.taxProfileId');
  });

  it('connects complete persisted facts to the 2025 Schedule 1-A calculation and readiness inventory', () => {
    expect(calculationRoute).toContain("from('tax_phase2_schedule1a_magi_facts')");
    expect(calculationRoute).toContain('parseStoredSchedule1AMagiFacts');
    expect(calculationRoute).toContain('schedule1AMagiAddbacks: schedule1AMagi.addbacks');
    expect(calculationRoute).toContain('schedule1AMagi.blockers');
    expect(readinessService).toContain("'tax_phase2_schedule1a_magi_facts'");
    expect(readinessService).toContain('schedule1AMagiFacts: schedule1AMagiRows');
  });

  it('exposes the four 2025 inputs while keeping blanks unresolved and review disabled', () => {
    expect(workspace).toContain('Leave blank if unresolved');
    expect(workspace).toContain('use 0 to report a confirmed zero');
    expect(workspace).toContain('reported facts. They remain unreviewed');
    expect(workspace).toContain('No filing-ready result is released.');
    expect(workspace).toContain('Schedule 1-A Part I lines 2a–2d');
  });

  it('links private source bytes to the saved MAGI row without promoting the values to reviewed facts', () => {
    expect(sourceArtifactsRoute).toContain("'schedule1a_magi'");
    expect(sourceArtifactsRoute).toContain("'tax_phase2_schedule1a_magi_facts'");
    expect(sourceLinksWorkspace).toContain("sourceKind: 'schedule1a_magi'");
    expect(sourceLinksWorkspace).toContain("? 'tax_phase2_schedule1a_magi_facts'");
    expect(sourceLinksWorkspace).toContain("'tax_phase2_schedule1a_2026_magi_facts'");
    expect(sourceLinksWorkspace).toContain('result.calculationPermitted !== false');
    expect(sourceLinksWorkspace).toContain("artifact?.evidence_status !== 'uploaded_needs_review'");
    expect(sourceArtifactsMigration).toContain("'tax_phase2_schedule1a_magi_facts'");
    expect(sourceArtifactsMigration).toContain("'schedule1a_magi'");
    expect(sourceArtifactsMigration).toContain('p.user_id = actor_user_id');
    expect(sourceArtifactsMigration).toContain('NEW.tax_year <> 2025');
  });

  it('restricts persisted values to the profile tax year, whole dollars, RLS, and authenticated owner-scoped access', () => {
    expect(migration).toContain('tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year = 2025)');
    expect(migration).toContain('REFERENCES public.tax_profiles(id) ON DELETE CASCADE');
    expect(migration).toContain('BETWEEN 0 AND 9007199254740991');
    expect(migration).toContain('mod(puerto_rico_excluded_income_cents, 100) = 0');
    expect(migration).toContain('validate_tax_phase2_schedule1a_magi_facts');
    expect(migration).toContain('ENABLE ROW LEVEL SECURITY');
    expect(migration).toContain('GRANT SELECT, INSERT, UPDATE ON TABLE public.tax_phase2_schedule1a_magi_facts TO authenticated;');
    expect(migration).toContain('FOR ALL TO authenticated');
    expect(migration).toContain('public.can_access_tax_profile(tax_profile_id)');
    expect(migration).toMatch(/FROM PUBLIC, anon, service_role;/);
    expect(serviceRoleReadMigration).toContain('GRANT SELECT ON TABLE public.tax_phase2_schedule1a_magi_facts TO service_role;');
    expect(serviceRoleReadMigration).toContain('REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_phase2_schedule1a_magi_facts FROM service_role;');
  });

  it('keeps 2026 draft MAGI facts in an isolated owner/year-scoped table and source-link category', () => {
    const draftMigration = readRepoFile('supabase', 'migrations', '20261024053932_phase2_schedule1a_2026_magi_facts.sql');
    expect(route).toContain("from('tax_phase2_schedule1a_2026_magi_facts')");
    expect(route).toContain('draftOnly: taxYear === 2026');
    expect(sourceArtifactsRoute).toContain("'tax_phase2_schedule1a_2026_magi_facts'");
    expect(sourceLinksWorkspace).toContain("'tax_phase2_schedule1a_2026_magi_facts'");
    expect(draftMigration).toContain('tax_year smallint NOT NULL DEFAULT 2026 CHECK (tax_year = 2026)');
    expect(draftMigration).toContain('profile_tax_year <> 2026 OR NEW.tax_year <> 2026');
    expect(draftMigration).toContain('GRANT SELECT, INSERT, UPDATE ON TABLE public.tax_phase2_schedule1a_2026_magi_facts TO authenticated;');
    expect(draftMigration).toContain('GRANT SELECT ON TABLE public.tax_phase2_schedule1a_2026_magi_facts TO service_role;');
    expect(draftMigration).toContain("NEW.source_record_table = 'tax_phase2_schedule1a_2026_magi_facts'");
    expect(draftMigration).toContain("NEW.source_kind <> 'schedule1a_magi' OR NEW.tax_year <> 2026");
    expect(draftMigration).toMatch(/FROM PUBLIC, anon, authenticated, service_role;/);
    expect(readinessService).toContain("? 'tax_phase2_schedule1a_2026_magi_facts'");
    expect(canonicalFactsBuilder).toContain("'tax_phase2_schedule1a_2026_magi_facts'");
  });
});
