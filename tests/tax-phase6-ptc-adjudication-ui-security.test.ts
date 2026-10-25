import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const landingPage = readFileSync(path.join(
  repoRoot,
  'src',
  'app',
  '(admin)',
  'ms-admin',
  'tax-reviews',
  'page.tsx',
), 'utf8');
const adjudicationPage = readFileSync(path.join(
  repoRoot,
  'src',
  'app',
  '(admin)',
  'ms-admin',
  'tax-reviews',
  'phase6-ptc-adjudications',
  'page.tsx',
), 'utf8');
const adjudicationRoute = readFileSync(path.join(
  repoRoot,
  'src',
  'app',
  'api',
  'ms-admin',
  'tax-reviews',
  'phase6-ptc-adjudications',
  'route.ts',
), 'utf8');
const adjudicationUi = readFileSync(path.join(
  repoRoot,
  'src',
  'features',
  'admin',
  'components',
  'phase6-ptc-adjudication.tsx',
), 'utf8');

describe('Phase 6 Form 8962 reviewer UI boundary', () => {
  it('is reachable only from the tax-reviewer area and has its own server role guard', () => {
    expect(landingPage).toContain('/ms-admin/tax-reviews/phase6-ptc-adjudications');
    expect(adjudicationPage).toContain('<Phase6PtcAdjudication />');
    expect(adjudicationPage).toContain("requireAdminRole(['tax-reviewer'])");
  });

  it('selects a current claim without exposing the owner profile identifier to the client', () => {
    expect(adjudicationRoute).toContain('claimId: z.uuid()');
    expect(adjudicationUi).toContain('new URLSearchParams({ claimId, taxYear:');
    expect(adjudicationUi).toContain('claimId: selectedClaimId');
    expect(adjudicationUi).not.toContain('taxProfileId');
    expect(adjudicationUi).not.toContain('sourceReviewDigest');
  });

  it('does not present reviewer facts as calculation permission or a filing result', () => {
    expect(adjudicationUi).toContain('calculationPermitted !== false');
    expect(adjudicationUi).toContain('verifiedFactCount !== 0');
    expect(adjudicationUi).toContain('does not calculate a credit');
    expect(adjudicationUi).toContain('No tax amount was calculated or approved.');
    expect(adjudicationUi).not.toContain('refundAmount');
    expect(adjudicationUi).not.toContain('balanceDue');
  });

  it('captures shared-policy allocations against active reviewed statement keys', () => {
    expect(adjudicationUi).toContain('Does a policy require allocation under Form 8962 Part IV?');
    expect(adjudicationUi).toContain('policyNumberReviewed');
    expect(adjudicationUi).toContain('Add another Part IV allocation');
    expect(adjudicationUi).toContain('other tax family’s SLCSP separately when Situation 3 applies');
    expect(adjudicationUi).toContain('I independently reviewed the applicable Form 8962 situation');
    expect(adjudicationUi).not.toContain('cannot yet bind a shared-policy allocation');
  });
});
