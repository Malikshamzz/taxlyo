import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { deriveFederalForm4137EmployerLine1ColumnCCents } from '@/engines/tax/accuracy/federal-form-4137';
import { phase2Form4137Line1CValueDigest } from '@/engines/tax/accuracy/phase2-form4137-line1c-review-contract';

const root = path.resolve(__dirname, '..');
const read = (...parts: string[]) => readFileSync(path.join(root, ...parts), 'utf8');
const migration = read('supabase', 'migrations', '20261024190000_phase2_form4137_line1c_source_reviews.sql');
const route = read('src', 'app', 'api', 'ms-admin', 'tax-reviews', 'phase2-form4137-line1c', 'route.ts');
const reviewerUi = read('src', 'features', 'admin', 'components', 'phase2-form4137-line1c-review.tsx');
const w2Route = read('src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'route.ts');
const adminPage = read('src', 'app', '(admin)', 'ms-admin', 'tax-reviews', 'page.tsx');

function employerFacts(input: Partial<{
  readonly received: readonly number[];
  readonly reported: readonly number[];
  readonly priorDecember: number;
  readonly nextDecember: number;
}> = {}) {
  return {
    employerId: 'employer-1',
    tipsReceivedByMonthCents: input.received ?? Array(12).fill(0),
    tipsReportedByMonthCents: input.reported ?? Array(12).fill(0),
    tipsReportedFromPriorYearDecemberByDeadlineCents: input.priorDecember ?? 0,
    tipsReportedTimelyByFollowingTaxYearDeadlineCents: input.nextDecember ?? 0,
    qualifiedUnreportedTipsCents: 0,
    tippedOccupationIsListed: false,
    tradeOrBusinessIsNotSpecifiedServiceBusiness: false,
    supportingStatementAvailable: true,
    medicareOnlyGovernmentTipsCents: 0,
    adequateRecordsSupportAllocatedTipsBelowBox8: false,
    sourceDocumentReference: null,
  };
}

describe('Phase 2 Form 4137 line 1(c) source reconciliation', () => {
  it('derives line 1(c) including both December timing rules and an explicit zero', () => {
    const received = [...Array(11).fill(1_000), 1_000];
    const reported = [...Array(11).fill(0), 300];
    expect(deriveFederalForm4137EmployerLine1ColumnCCents(employerFacts({
      received, reported, priorDecember: 500, nextDecember: 200,
    }))).toBe(12_300);
    expect(deriveFederalForm4137EmployerLine1ColumnCCents(employerFacts())).toBe(0);
  });

  it('rejects unsafe or internally inconsistent line 1(c) source facts', () => {
    expect(deriveFederalForm4137EmployerLine1ColumnCCents(employerFacts({ received: Array(11).fill(0) }))).toBeNull();
    expect(deriveFederalForm4137EmployerLine1ColumnCCents(employerFacts({ nextDecember: 1 }))).toBeNull();
    expect(deriveFederalForm4137EmployerLine1ColumnCCents(employerFacts({
      received: Array(12).fill(Number.MAX_SAFE_INTEGER),
    }))).toBeNull();
  });

  it('binds comparison digests to profile, year, fact row, recipient, employer, and exact cents', () => {
    const input = {
      taxProfileId: 'profile-1', taxYear: 2024, recipientFactId: 'fact-1',
      recipient: 'primary' as const, employerId: 'employer-1', valueCents: 0,
    };
    expect(phase2Form4137Line1CValueDigest(input)).toMatch(/^[0-9a-f]{64}$/);
    expect(phase2Form4137Line1CValueDigest(input)).not.toBe(phase2Form4137Line1CValueDigest({ ...input, valueCents: 1 }));
    expect(phase2Form4137Line1CValueDigest({ ...input, taxYear: 2023 })).toBeNull();
  });

  it('uses an append-only digest-only ledger and a distinct-reviewer, checksum-bound workflow', () => {
    expect(migration).toContain('tax_phase2_form4137_line1c_independent_reviews');
    expect(migration).toContain("review_outcome = 'reviewer_matches_source'");
    expect(migration).toContain("review_outcome = 'reviewer_conflicts_with_source'");
    expect(migration).toContain("review_outcome = 'reviewer_unable_to_reconcile'");
    expect(migration).toContain('BEFORE UPDATE OR DELETE');
    expect(migration).toContain('app_private.can_access_tax_profile(tax_profile_id)');
    expect(migration).not.toContain('reported_amount_cents');
    expect(migration).not.toContain('observed_amount_cents');
    expect(route).toContain("requireAdminRole(['tax-reviewer'])");
    expect(route).toContain('verifyBytes(admin');
    expect(route).toContain('reviewed_by: actor.actorId');
    expect(route).toContain("source_kind', 'form_4137_employer_identity'");
    expect(route).not.toContain('reportedAmountDollars');
    expect(reviewerUi).toContain('Use 0.00 for an explicit zero.');
    expect(reviewerUi).toContain('calculationPermitted !== false');
    expect(reviewerUi).toContain("setObservedAmountDollars('')");
    expect(reviewerUi).not.toContain('reportedAmountDollars');
    expect(adminPage).toContain('<Phase2Form4137Line1CReview />');
  });

  it('blocks supported 2024/2025 Form 4137 use until every current amount comparison matches', () => {
    expect(w2Route).toContain('loadPersistedPhase2Form4137Line1CReviewSummary');
    expect(w2Route).toContain('form4137Line1CSourceReviewBlockers');
    expect(w2Route).toContain('form4137Line1CSourceReview: form4137Line1CSourceReview.summary');
  });
});
