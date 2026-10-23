import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const route = readFileSync(
  path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'route.ts'),
  'utf8',
);

describe('Phase 2 W-2 endpoint Schedule A scope boundary', () => {
  it('derives filing status and age from the Phase 1 household resolver', () => {
    expect(route).toContain('loadPersistedPhase1KidnappingStatusReviewFlags');
    expect(route).toContain('resolveFederalFamilyStatusFromProfile(profile, null, kidnappingStatusReviews)');
    expect(route).toContain("family.resolution.status === 'resolved'");
    expect(route).toContain('family.propagation.engineFilingStatus');
    expect(route).toContain("family.resolution.filingStatus === 'qualifying_surviving_spouse'");
    expect(route).toContain('const phase2Status =');
    expect(route).toContain('family.resolution.taxpayerAge.isAge65OrOlderForTaxYear');
    expect(route).toContain('family.resolution.spouseAge.isAge65OrOlderForTaxYear');
    expect(route).not.toContain("asW2FilingStatus(profile.filing?.filingStatus)");
  });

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

  it('requires an explicit box 8 amount and suppresses the W-2 replay when allocated tips are unresolved', () => {
    expect(route).toContain('box8AllocatedTipsCents: centsSchema.nullable().optional()');
    expect(route).toContain('box14RrtaCompensationCents: centsSchema.nullable().optional()');
    expect(route).toContain('box14AdditionalMedicareTaxWithheldCents: centsSchema.nullable().optional()');
    expect(route).toContain("supabase.rpc('save_tax_w2_record_with_box8_and_rrta'");
    expect(route).toContain('p_box8_allocated_tips_cents: record.box8AllocatedTipsCents ?? null');
    expect(route).toContain('p_box14_rrta_compensation_cents: record.box14RrtaCompensationCents ?? null');
    expect(route).toContain('p_box14_additional_medicare_tax_withheld_cents: record.box14AdditionalMedicareTaxWithheldCents ?? null');
    expect(route).toContain('const activeW2Rows = activeStoredW2Rows(w2Rows);');
    expect(route).toContain('assessFederalW2AllocatedTipScope(activeW2Rows.map');
    expect(route).toContain('allocatedTipScope.blockers.length > 0');
    expect(route).toContain('calculation: null');
    const allocatedTipGateIndex = route.indexOf('if (!filingStatus || allocatedTipScope.blockers.length > 0 || form4137Blockers.length > 0 || form8919Blockers.length > 0 || rrtaBlockers.length > 0)');
    const calculationIndex = route.indexOf('const calculation = calculateFederalW2Accuracy(calculationInput)');
    expect(allocatedTipGateIndex).toBeGreaterThanOrEqual(0);
    expect(allocatedTipGateIndex).toBeLessThan(calculationIndex);
  });
});
