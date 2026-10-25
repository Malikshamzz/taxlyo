import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { resolveDashboardTaxYear } from '@/features/dashboard/utils/dashboard-tax-year';
import {
  getEstimatedPaymentDueDates,
  getEstimatedPaymentSourceUrl,
} from '@/features/dashboard/utils/estimated-payment-due-dates';

const repoRoot = path.resolve(__dirname, '..');

describe('dashboard tax-year selection', () => {
  it.each([2024, 2025, 2026] as const)('selects the exact %s year', (taxYear) => {
    expect(resolveDashboardTaxYear(String(taxYear))).toEqual({
      status: 'selected',
      taxYear,
      source: 'query',
    });
  });

  it('keeps 2026 as the no-query default', () => {
    expect(resolveDashboardTaxYear(undefined)).toEqual({
      status: 'selected',
      taxYear: 2026,
      source: 'default',
    });
  });

  it.each([
    ['2023'],
    ['2027'],
    ['2025abc'],
    [' 2025'],
    [['2024', '2025']],
  ])('rejects unsupported, malformed, or repeated year input: %s', (input) => {
    expect(resolveDashboardTaxYear(input as string | string[])).toMatchObject({ status: 'invalid' });
  });
});

describe('IRS calendar-year estimated payment reference dates', () => {
  it.each([
    [2024, ['April 15, 2024', 'June 17, 2024', 'September 16, 2024', 'January 15, 2025']],
    [2025, ['April 15, 2025', 'June 16, 2025', 'September 15, 2025', 'January 15, 2026']],
    [2026, ['April 15, 2026', 'June 15, 2026', 'September 15, 2026', 'January 15, 2027']],
  ] as const)('uses the retained Form 1040-ES dates for tax year %s', (taxYear, expectedDates) => {
    expect(getEstimatedPaymentDueDates(taxYear).map(({ dueDate }) => dueDate)).toEqual(expectedDates);
    expect(getEstimatedPaymentDueDates(taxYear)).toHaveLength(4);
  });

  it('uses the canonical IRS annual Form 1040-ES sources', () => {
    expect(getEstimatedPaymentSourceUrl(2024)).toBe('https://www.irs.gov/pub/irs-prior/f1040es--2024.pdf');
    expect(getEstimatedPaymentSourceUrl(2025)).toBe('https://www.irs.gov/pub/irs-prior/f1040es--2025.pdf');
    expect(getEstimatedPaymentSourceUrl(2026)).toBe('https://www.irs.gov/pub/irs-pdf/f1040es.pdf');
  });

  it('retains and verifies the exact annual IRS Form 1040-ES source bytes', () => {
    const sources = [
      { taxYear: 2024, file: '2024/f1040es--2024.pdf', sha256: '860a291f7e24b2e146b4c164e41cf79f0f0afa9fadde2690b474c2bf21300ee6' },
      { taxYear: 2025, file: '2025/f1040es--2025.pdf', sha256: 'a6e94741c8fc559a668e3d73c5b2680132ad1f54d233782e2af7f2325905cfb7' },
      { taxYear: 2026, file: '2026/f1040es--2026.pdf', sha256: '396ffad25baa737b33a67d27624f7444be3ac4e7245d287aebe5f89864f90b54' },
    ] as const;

    for (const source of sources) {
      const pdf = readFileSync(path.join(repoRoot, 'docs/accuracy-samples/source-snapshots', source.file));
      expect(createHash('sha256').update(pdf).digest('hex')).toBe(source.sha256);
      expect(getEstimatedPaymentSourceUrl(source.taxYear)).toMatch(/^https:\/\/www\.irs\.gov\//);
    }
  });

  it('keeps due dates separate from payment amounts and statuses', () => {
    for (const taxYear of [2024, 2025, 2026] as const) {
      for (const installment of getEstimatedPaymentDueDates(taxYear)) {
        expect(installment).not.toHaveProperty('amount');
        expect(installment).not.toHaveProperty('status');
      }
    }
  });
});

describe('tax-year aware dashboard paths', () => {
  const files = [
    'src/app/(dashboard)/income/page.tsx',
    'src/app/(dashboard)/dashboard/page.tsx',
    'src/app/(dashboard)/assets/page.tsx',
    'src/app/(dashboard)/deductions/page.tsx',
    'src/app/(dashboard)/payments/page.tsx',
    'src/app/(dashboard)/reports/page.tsx',
    'src/app/(dashboard)/state-compare/page.tsx',
    'src/app/(dashboard)/settings/profile/page.tsx',
  ];

  it.each(files)('%s preserves the selected year in its profile path and selector', (file) => {
    const source = readFileSync(path.join(repoRoot, file), 'utf8');
    expect(source).toContain('resolveDashboardTaxYear');
    expect(source).toContain(file === 'src/app/(dashboard)/dashboard/page.tsx' ? 'yearSelection.taxYear' : 'selection.taxYear');
    expect(source).toContain('DashboardTaxYearSelector');
  });

  it('keeps report export year aligned with the displayed report', () => {
    const viewer = readFileSync(path.join(repoRoot, 'src/features/reports/components/report-viewer.tsx'), 'utf8');
    const route = readFileSync(path.join(repoRoot, 'src/app/api/reports/export/route.ts'), 'utf8');
    expect(viewer).toContain('taxYear=${report.compliance.taxYear}');
    expect(route).toContain('taxYear: z.enum(["2024", "2025", "2026"])');
    expect(route).toContain('Number(payload.taxYear)');
  });

  it('preserves the selected year on dashboard load failure and scopes Phase 6 PTC review to 2025', () => {
    const dashboard = readFileSync(path.join(repoRoot, 'src/app/(dashboard)/dashboard/page.tsx'), 'utf8');
    const workspace = readFileSync(path.join(repoRoot, 'src/features/dashboard/components/phase6-ptc-intake-workspace.tsx'), 'utf8');
    const sourceReviewRoute = readFileSync(path.join(repoRoot, 'src/app/api/tax-accuracy/federal-return/phase6-source-reviews/route.ts'), 'utf8');

    expect(dashboard).toContain('createTaxProfileNeedingReview({\n    taxYear,');
    expect(dashboard).toContain('<Phase6PtcIntakeWorkspace key={taxYear} taxYear={taxYear} />');
    expect(workspace).toContain('if (taxYear !== 2025)');
    expect(workspace).toContain('This does not establish whether a claim is eligible.');
    expect(sourceReviewRoute).toContain('taxYear: z.literal(2025)');
  });

  it('resets year-scoped client workspaces when the selected year changes', () => {
    for (const file of [
      'src/app/(dashboard)/state-compare/page.tsx',
      'src/app/(dashboard)/deductions/page.tsx',
      'src/app/(dashboard)/reports/page.tsx',
    ]) {
      const source = readFileSync(path.join(repoRoot, file), 'utf8');
      expect(source).toContain('key={taxYear}');
    }

    const profilePage = readFileSync(path.join(repoRoot, 'src/app/(dashboard)/settings/profile/page.tsx'), 'utf8');
    expect(profilePage).toContain('key={selection.taxYear}');
  });

  it('requires asset mutations to carry and persist the selected supported year', () => {
    const mutations = readFileSync(path.join(repoRoot, 'src/features/assets/server/mutations.ts'), 'utf8');
    expect(mutations).toContain("getString(formData, 'tax_year')");
    expect(mutations).toContain('loadFullProfile(supabase, user.id, taxYear)');
    expect(mutations).toContain("saveModule(supabase, user.id, taxYear, 'assets'");
    expect(mutations).toContain("saveModule(supabase, user.id, taxYear, 'investments'");
  });
});
