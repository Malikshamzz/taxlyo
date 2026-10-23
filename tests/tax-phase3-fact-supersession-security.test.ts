import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  path.join(__dirname, '..', 'supabase', 'migrations', '20261008050602_phase3_fact_supersession_workflow.sql'),
  'utf8',
);
const route = readFileSync(
  path.join(__dirname, '..', 'src', 'app', 'api', 'tax-accuracy', 'federal-return', 'phase3-facts', 'route.ts'),
  'utf8',
);
const sourceArtifactRoute = readFileSync(
  path.join(__dirname, '..', 'src', 'app', 'api', 'tax-accuracy', 'federal-return', 'source-artifacts', 'route.ts'),
  'utf8',
);
const sourceReviewRoute = readFileSync(
  path.join(__dirname, '..', 'src', 'app', 'api', 'tax-accuracy', 'federal-return', 'source-reviews', 'route.ts'),
  'utf8',
);

describe('Phase 3 fact supersession contract', () => {
  it('limits amendments to five owner-business ledgers and preserves append-only fact rows', () => {
    expect(migration).toContain('CREATE UNIQUE INDEX tax_phase3_fact_intake_events_one_successor_idx');
    expect(migration).toContain('supersedes_source_record_table = source_record_table');
    expect(migration).toContain("supersedes_source_record_table IN (");
    expect(migration).toContain("'tax_businesses'");
    expect(migration).toContain('pg_advisory_xact_lock');
    expect(migration).toContain('AND business.tax_year = $3');
    expect(migration).toContain('A business with linked Phase 3 facts cannot be replaced as a new business record');
    expect(migration).toContain('prior_replacement.supersedes_source_record_id = p_supersedes_source_record_id');
    expect(migration).toContain('CREATE TRIGGER tr_tax_1099_forms_current_business');
    expect(migration).toContain('CREATE TRIGGER tr_tax_self_employed_retirement_current_business');
    expect(migration).toContain('CREATE TRIGGER tr_tax_return_source_artifacts_current_fact');
    expect(migration).toContain('CREATE TRIGGER tr_tax_phase3_fact_source_reviews_current_fact');
    expect(migration).toContain('The selected Phase 3 fact has already been replaced');
    expect(migration).toContain('public.insert_reported_phase3_fact(');
    expect(migration).toContain('UPDATE public.tax_phase3_fact_intake_events');
    expect(migration).not.toMatch(/UPDATE\s+public\.tax_business_(receipts|expenses|vehicles|home_offices|assets)/i);
    expect(migration).not.toContain("'tax_1099_forms' THEN");
  });

  it('keeps the amendment RPC server-only and calculation review-only', () => {
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.insert_amended_reported_phase3_fact');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.insert_amended_reported_phase3_fact');
    expect(migration).toMatch(/TO service_role;/);
    expect(route).toContain("'insert_amended_reported_phase3_fact'");
    expect(route).toContain('supersedesSourceRecordId: supersedesSourceRecordId ?? null');
    expect(route).toContain('calculationPermitted: false');
    expect(route).toContain('verifiedFactCount: 0');
    expect(sourceArtifactRoute).toContain("insertError?.code === '23503'");
    expect(sourceReviewRoute).toContain("insertError?.code === '23503'");
  });
});
