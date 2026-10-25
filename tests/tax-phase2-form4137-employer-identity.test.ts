import { describe, expect, it } from 'vitest';
import { phase2Form4137EmployerIdentityEinDigest } from '@/engines/tax/accuracy/phase2-form4137-employer-identity-contract';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const migration = readFileSync(path.join(root, 'supabase', 'migrations', '20261024180000_phase2_form4137_employer_identity_reconciliation.sql'), 'utf8');
const reviewRoute = readFileSync(path.join(root, 'src', 'app', 'api', 'ms-admin', 'tax-reviews', 'phase2-form4137-employer-identities', 'route.ts'), 'utf8');
const sourceRoute = readFileSync(path.join(root, 'src', 'app', 'api', 'tax-accuracy', 'federal-return', 'source-artifacts', 'route.ts'), 'utf8');
const taxpayerLinks = readFileSync(path.join(root, 'src', 'features', 'dashboard', 'components', 'phase2-form4137-source-links.tsx'), 'utf8');
const workspace = readFileSync(path.join(root, 'src', 'features', 'dashboard', 'components', 'phase2-form4137-workspace.tsx'), 'utf8');
const federalW2Route = readFileSync(path.join(root, 'src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'route.ts'), 'utf8');

describe('Form 4137/W-2 employer EIN reconciliation contract and integration', () => {
  it('normalizes and privately digests an EIN bound to exact profile, year, Form 4137, employer, and W-2 identities', () => {
    const input = {
      taxProfileId: 'profile-1', taxYear: 2025, recipientFactId: 'fact-1',
      recipient: 'primary' as const, employerId: 'employer-1', w2RecordId: 'w2-1', ein: '12-3456789',
    };
    const digest = phase2Form4137EmployerIdentityEinDigest(input);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(phase2Form4137EmployerIdentityEinDigest({ ...input, ein: '123456789' }));
    expect(digest).not.toContain('123456789');
    expect(phase2Form4137EmployerIdentityEinDigest({ ...input, taxYear: 2024 })).not.toBe(digest);
    expect(phase2Form4137EmployerIdentityEinDigest({ ...input, w2RecordId: 'w2-2' })).not.toBe(digest);
    expect(phase2Form4137EmployerIdentityEinDigest({ ...input, ein: null })).toBeNull();
    expect(phase2Form4137EmployerIdentityEinDigest({ ...input, ein: '1234' })).toBeNull();
  });

  it('requires a separate identity source category, both source artifacts, and independently reviewed matching EINs', () => {
    expect(sourceRoute).toContain("'form_4137_employer_identity'");
    expect(taxpayerLinks).toContain("'form_4137_employer_identity'");
    expect(workspace).toContain('purpose="employer-identity"');
    expect(reviewRoute).toContain("requireAdminRole(['tax-reviewer'])");
    expect(reviewRoute).toContain('verifyBytes(admin, sources.formDocument');
    expect(reviewRoute).toContain('verifyBytes(admin, sources.w2Document');
    expect(reviewRoute).toContain('observedForm4137Ein');
    expect(reviewRoute).toContain('observedW2Ein');
    expect(reviewRoute).toContain('reviewed_by: actor.actorId');
    expect(reviewRoute).toContain('calculationPermitted: false');
    expect(reviewRoute).toContain('verifiedFactCount: 0');
    expect(federalW2Route).toContain('loadPersistedPhase2Form4137EmployerIdentitySummary');
    expect(federalW2Route).toContain('form4137EmployerIdentityReview.blockers');
  });

  it('uses digest-only append-only rows with owner, year, active W-2, paired source, and RLS constraints', () => {
    expect(migration).toContain('tax_phase2_form4137_employer_identity_reviews');
    expect(migration).toContain('reported_w2_ein_sha256');
    expect(migration).toContain('observed_form4137_ein_sha256');
    expect(migration).toContain('form4137_source_document_sha256');
    expect(migration).toContain('w2_source_document_sha256');
    expect(migration).toContain('tax_year IN (2024, 2025, 2026)');
    expect(migration).toContain('owner_user_id = NEW.reviewed_by');
    expect(migration).toContain('AND w.employer_ein ~');
    expect(migration).toContain("a.source_kind = 'form_4137_employer_identity'");
    expect(migration).toContain('BEFORE UPDATE OR DELETE');
    expect(migration).toContain('ENABLE ROW LEVEL SECURITY');
    expect(migration).toContain('app_private.can_access_tax_profile(tax_profile_id)');
    expect(migration).not.toMatch(/reported_ein text|observed_ein text/i);
  });
});
