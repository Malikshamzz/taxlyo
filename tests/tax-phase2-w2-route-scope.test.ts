import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const route = readFileSync(
  path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'route.ts'),
  'utf8',
);

describe('Phase 2 W-2 endpoint Schedule A scope boundary', () => {
  it('does not convert aggregate profile preferences into a purported Schedule A deduction', () => {
    expect(route).toContain('const candidateScheduleAFields = [');
    expect(route).toContain('deductions.stateLocalTaxesCents, deductions.propertyTaxesCents,');
    expect(route).toContain('The Phase 5 Schedule A package is not release-approved');
    expect(route).not.toContain('function supportedItemizedDeductions(');
    expect(route).not.toContain('itemizedDeductions: supportedItemizedDeductions(profile)');
  });

  it('marks the nested W-2 calculation as needs_review when profile scope blockers exist', () => {
    expect(route).toContain("status: 'needs_review' as const, blockers: combinedBlockers");
    expect(route).toContain('calculation: calculationForResponse,');
  });
});
