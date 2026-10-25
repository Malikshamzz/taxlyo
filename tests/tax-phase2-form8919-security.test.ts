import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { saveFederalForm8919FactsSchema } from '@/schemas/federal-form-8919.schemas';

const repoRoot = path.resolve(__dirname, '..');
const route = readFileSync(path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'form-8919', 'route.ts'), 'utf8');
const w2Route = readFileSync(path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'route.ts'), 'utf8');
const coverageContract = readFileSync(path.join(repoRoot, 'src', 'engines', 'tax', 'accuracy', 'phase2-form8919-coverage.ts'), 'utf8');
const workspace = readFileSync(path.join(repoRoot, 'src', 'features', 'dashboard', 'components', 'phase2-form8919-workspace.tsx'), 'utf8');
const incomePage = readFileSync(path.join(repoRoot, 'src', 'app', '(dashboard)', 'income', 'page.tsx'), 'utf8');
const migration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261023210000_phase2_form8919_recipient_facts.sql'), 'utf8');
const reviewerReadMigration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261024030000_phase2_form8919_readonly_reviewer_access.sql'), 'utf8');
const reviewerRoute = readFileSync(path.join(repoRoot, 'src', 'app', 'api', 'ms-admin', 'tax-reviews', 'phase2-form8919', 'route.ts'), 'utf8');
const tinMigration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261023230000_phase2_form8919_tin_shape.sql'), 'utf8');
const tinTriggerCorrectionMigration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261023240000_phase2_form8919_tin_trigger_path.sql'), 'utf8');
const tinTriggerSearchPathMigration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261024040000_phase2_form8919_tin_trigger_search_path.sql'), 'utf8');
const yearSupportMigration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261024100100_phase2_form8919_2024_year_support.sql'), 'utf8');
const draftYearSupportMigration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261024110000_phase2_form8919_2026_draft_year_support.sql'), 'utf8');
const adminReviewer = readFileSync(path.join(repoRoot, 'src', 'features', 'admin', 'components', 'phase2-form8919-independent-review.tsx'), 'utf8');

function validRecord() {
  return {
    recipient: 'primary' as const,
    filingStatus: 'not_filed' as const,
    employers: [],
    dataSource: 'user_entered' as const,
  };
}

describe('Phase 2 Form 8919 intake, persistence, and calculation gate', () => {
  it('requires owner-authenticated 2024–2026 save/read requests and a scoped RPC', () => {
    expect(route).toContain('requireAuth: true');
    expect(route).toContain('loadFullProfile(supabase, req.user.id, payload.taxYear)');
    expect(route).toContain(".eq('tax_profile_id', profile.taxProfileId)");
    expect(route).toContain("supabase.rpc('save_tax_form_8919_recipient_facts'");
    expect(route).toContain('p_tax_profile_id: profile.taxProfileId');
    expect(route).toContain('saveFederalForm8919FactsSchema');
    expect(route).toContain('value === 2024 || value === 2025 || value === 2026');
    expect(route).toContain(".eq('tax_year', payload.taxYear)");
    expect(route).not.toContain('service_role');
  });

  it('locks the facts table to owner-scoped reads and an authenticated-only validated writer', () => {
    expect(migration).toContain('ENABLE ROW LEVEL SECURITY');
    expect(migration).toContain('USING ((SELECT public.can_access_tax_profile(tax_profile_id)))');
    expect(migration).toContain('GRANT SELECT ON TABLE public.tax_form_8919_recipient_facts TO authenticated;');
    expect(migration).toContain('REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_form_8919_recipient_facts FROM authenticated;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_form_8919_recipient_facts FROM PUBLIC, anon, service_role;');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.save_tax_form_8919_recipient_facts(uuid, jsonb) FROM PUBLIC;');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.save_tax_form_8919_recipient_facts(uuid, jsonb) FROM anon, service_role;');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.save_tax_form_8919_recipient_facts(uuid, jsonb) TO authenticated;');
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain('SET search_path = public, auth, pg_temp');
    expect(migration).toContain('public.can_access_tax_profile(p_tax_profile_id)');
    expect(migration).toContain('This Form 8919 fact contract is limited to tax year 2025.');
    expect(migration).toContain('formSs8FiledByReturnDate');
    expect(migration).toContain('wagesWithoutFicaWithholdingCents');
    expect(migration).toContain('Complete all five firm lines on a Form 8919 page before adding another page.');
    expect(migration).toContain('DELETE FROM public.tax_form_8919_recipient_facts');
    expect(yearSupportMigration).toContain('CHECK (tax_year IN (2024, 2025))');
    expect(draftYearSupportMigration).toContain('CHECK (tax_year IN (2024, 2025, 2026))');
    expect(draftYearSupportMigration).toContain('limited to tax years 2024, 2025, or 2026');
    expect(draftYearSupportMigration).toContain('2024, 2025, or 2026 Form 8919 source category');
    expect(yearSupportMigration).toContain('v_tax_year::smallint');
    expect(yearSupportMigration).toContain('tax_year = EXCLUDED.tax_year');
    expect(tinMigration).toContain('BEFORE INSERT OR UPDATE OF employers');
    expect(tinMigration).toContain('[0-9]{2}-[0-9]{7}');
    expect(tinMigration).toContain('[0-9]{3}-[0-9]{2}-[0-9]{4}');
    expect(tinMigration).toContain("REVOKE ALL ON FUNCTION public.validate_tax_form_8919_recipient_tin_shape() FROM PUBLIC, anon, authenticated, service_role;");
    expect(tinTriggerCorrectionMigration).toContain('FROM jsonb_array_elements(NEW.employers) AS employer_fact(value)');
    expect(tinTriggerCorrectionMigration).not.toContain("employer_fact.value->'employers'");
    expect(tinTriggerSearchPathMigration).toContain('ALTER FUNCTION public.validate_tax_form_8919_recipient_tin_shape()');
    expect(tinTriggerSearchPathMigration).toContain('SET search_path = pg_catalog;');
  });

  it('grants only trusted server-side read access for independent review', () => {
    expect(reviewerRoute).toContain('const actor = await authorizeTaxReviewer();');
    expect(reviewerRoute).toContain("admin.from('tax_form_8919_recipient_facts').select('*')");
    expect(reviewerReadMigration).toContain('GRANT SELECT ON TABLE public.tax_form_8919_recipient_facts TO service_role;');
    const grantStatements = reviewerReadMigration.match(/^\s*GRANT\b[^;]+;/gim) ?? [];
    expect(grantStatements).toEqual([
      'GRANT SELECT ON TABLE public.tax_form_8919_recipient_facts TO service_role;',
    ]);
    expect(reviewerReadMigration).not.toMatch(/\bGRANT\s+(?:INSERT|UPDATE|DELETE)\b/i);
  });

  it('requires an explicit primary filed/not-filed status and rejects a missing primary record', () => {
    expect(saveFederalForm8919FactsSchema.safeParse({ taxYear: 2025, records: [validRecord()] }).success).toBe(true);
    expect(saveFederalForm8919FactsSchema.safeParse({ taxYear: 2025, records: [] }).success).toBe(false);
    expect(saveFederalForm8919FactsSchema.safeParse({ taxYear: 2025, records: [{ ...validRecord(), recipient: 'spouse' }] }).success).toBe(false);
    expect(saveFederalForm8919FactsSchema.safeParse({ taxYear: 2024, records: [validRecord()] }).success).toBe(true);
    expect(saveFederalForm8919FactsSchema.safeParse({ taxYear: 2026, records: [validRecord()] }).success).toBe(true);
  });

  it('requires explicit Form 8919 status before supported-year W-2 results and passes only applicable recipient facts', () => {
    expect(w2Route).toContain('form8919CoverageBlockers(parsedForm8919Facts');
    expect(w2Route).toContain("import { form8919CoverageBlockers }");
    expect(coverageContract).toContain('Persisted ${taxYear} Form 8919 filed/not-filed status is unresolved');
    expect(coverageContract).toContain('A non-joint federal return cannot include spouse Form 8919 wages');
    expect(w2Route).toContain('form8919Blockers.length > 0');
    expect(w2Route).toContain('form8919Facts: parsedForm8919Facts.filter');
    const coverageGateIndex = w2Route.indexOf('form8919Blockers.length > 0');
    const calculationIndex = w2Route.indexOf('const calculation = calculateFederalW2Accuracy(calculationInput)');
    expect(coverageGateIndex).toBeGreaterThanOrEqual(0);
    expect(coverageGateIndex).toBeLessThan(calculationIndex);
  });

  it('shows 2024–2026 Form 8919 claim fields and keeps draft-year status visible', () => {
    expect(incomePage).toContain('<Phase2Form8919Workspace key={taxYear} taxYear={taxYear} />');
    expect(workspace).toContain('Did this person file Form 8919 for {taxYear}?');
    expect(workspace).toContain('safeParse({ taxYear, records })');
    expect(workspace).toContain('A — IRS SS-8 determination');
    expect(workspace).toContain('C — Other IRS correspondence');
    expect(workspace).toContain('G — Form SS-8 filed, no reply');
    expect(workspace).toContain('H — W-2 and 1099 from the same firm');
    expect(workspace).toContain('federal identification number (EIN or SSN)');
    expect(workspace).toContain('IRS determination or correspondence date');
    expect(workspace).toContain('Wages with no Social Security or Medicare withholding and not reported on Form W-2');
    expect(workspace).toContain('This does not verify the source documents or determine worker status.');
    expect(workspace).toContain('I reviewed these facts against my records and understand they remain my claims.');
    expect(workspace).toContain('The retained 2026 IRS forms are drafts');
    expect(adminReviewer).toContain('<option value={2026}>2026 (draft)</option>');
    expect(adminReviewer).toContain('2026 findings remain provisional');
  });
});
