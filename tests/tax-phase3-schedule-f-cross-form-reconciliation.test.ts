import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
  SCHEDULE_F_REPORTED_LINE_CATALOG,
  type CurrentScheduleFReportedFacts,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';
import {
  assessScheduleFCrossFormReconciliation,
  SCHEDULE_F_CROSS_FORM_AUTHORITIES,
} from '@/engines/tax/accuracy/phase3-schedule-f-cross-form-reconciliation';

const repoRoot = path.resolve(__dirname, '..');

function scheduleFFacts(taxYear: 2024 | 2025 | 2026, values: Readonly<Record<string, number>> = {}): CurrentScheduleFReportedFacts {
  const catalog = SCHEDULE_F_REPORTED_LINE_CATALOG[taxYear];
  const reportedLineAmounts = Object.fromEntries(catalog.amountLines.map((line) => [line,
    catalog.accrualMethodOnlyLines.includes(line as never)
      ? { status: 'not_applicable', amountDollars: null }
      : { status: 'reported', amountDollars: values[line] ?? 0 },
  ]));
  return {
    schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
    taxYear,
    farmActivityId: '00000000-0000-4000-8000-000000000001',
    farmActivityName: 'North Farm',
    recipient: 'primary',
    principalCropOrActivity: 'Grain farming',
    principalActivityCode: '111100',
    accountingMethod: 'cash',
    inventoryValuationMethod: 'not_applicable',
    materialParticipation: 'yes',
    required1099Payments: 'no',
    required1099Filing: 'not_applicable',
    cropInsuranceDeferralElection: 'unchecked',
    investmentAtRisk: 'all',
    reportedLineAmounts,
    line32Descriptions: {
      '32a': { status: 'blank', description: null },
      '32b': { status: 'blank', description: null },
      '32c': { status: 'blank', description: null },
      '32d': { status: 'blank', description: null },
      '32e': { status: 'blank', description: null },
      '32f': { status: 'blank', description: null },
    },
  } as CurrentScheduleFReportedFacts;
}

function regularMethodInput(taxYear: 2024 | 2025 | 2026) {
  return {
    taxYear,
    scheduleFFacts: scheduleFFacts(taxYear, { '1a': 1000, '1c': 1000, '9': 1000, '34': 1000 }),
    schedule1Line6: { status: 'reported' as const, amountDollars: 1000 },
    scheduleSeLine1a: { status: 'reported' as const, amountDollars: 1100 },
    scheduleSeLine1b: { status: 'reported' as const, amountDollars: -50 },
    scheduleSeFarmMethod: 'regular' as const,
    farmPartnershipLine14ACoverage: { status: 'complete' as const, amountDollars: 100 },
    qualifyingCrpPaymentCoverage: { status: 'complete' as const, amountDollars: 50 },
  };
}

describe('Schedule F cross-form reconciliation candidate', () => {
  it.each([2024, 2025, 2026] as const)('reconciles the direct farm lines for tax year %i without releasing a return amount', (taxYear) => {
    const result = assessScheduleFCrossFormReconciliation(regularMethodInput(taxYear));

    expect(result).toMatchObject({
      status: 'needs_review',
      taxYear,
      sourceState: taxYear === 2026 ? 'draft_only' : 'final_form',
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
      lineChecks: {
        'schedule1-6': { candidateCents: 100_000, reportedCents: 100_000, status: 'match' },
        'scheduleSe-1a': { candidateCents: 110_000, reportedCents: 110_000, status: 'match' },
        'scheduleSe-1b': { candidateCents: -5_000, reportedCents: -5_000, status: 'match' },
      },
    });
    if (taxYear === 2026) expect(result.blockers.join(' ')).toContain('draft-only');
    expect(result.blockers.join(' ')).toContain('do not establish tax treatment');
  });

  it('checks the Schedule 1 farm carry while honoring Schedule SE farm optional-method skipped lines', () => {
    const regular = regularMethodInput(2025);
    const result = assessScheduleFCrossFormReconciliation({
      ...regular,
      scheduleSeLine1a: { status: 'blank', amountDollars: null },
      scheduleSeLine1b: { status: 'blank', amountDollars: null },
      scheduleSeFarmMethod: 'farm_optional_method',
      farmPartnershipLine14ACoverage: { status: 'unresolved', amountDollars: null },
      qualifyingCrpPaymentCoverage: { status: 'unresolved', amountDollars: null },
    });

    expect(result.lineChecks).toMatchObject({
      'schedule1-6': { candidateCents: 100_000, reportedCents: 100_000, status: 'match' },
      'scheduleSe-1a': { candidateCents: null, reportedCents: null, status: 'match' },
      'scheduleSe-1b': { candidateCents: null, reportedCents: null, status: 'match' },
    });
    expect(result.blockers.join(' ')).toContain('does not determine whether the taxpayer qualifies');
    expect(result.calculationPermitted).toBe(false);
  });

  it('blocks dollar-to-cent overflow on a line that should be skipped', () => {
    const input = regularMethodInput(2024);
    const result = assessScheduleFCrossFormReconciliation({
      ...input,
      scheduleSeFarmMethod: 'farm_optional_method',
      scheduleSeLine1a: { status: 'reported', amountDollars: Number.MAX_SAFE_INTEGER },
      scheduleSeLine1b: { status: 'blank', amountDollars: null },
    });

    expect(result.lineChecks['scheduleSe-1a']).toMatchObject({ candidateCents: null, reportedCents: null, status: 'blocked' });
  });

  it('blocks Schedule SE checks when farm K-1 or payment-date CRP scope is unresolved', () => {
    const input = regularMethodInput(2024);
    const result = assessScheduleFCrossFormReconciliation({
      ...input,
      farmPartnershipLine14ACoverage: { status: 'unresolved', amountDollars: null },
      qualifyingCrpPaymentCoverage: { status: 'unresolved', amountDollars: null },
    });

    expect(result.lineChecks).toMatchObject({
      'schedule1-6': { status: 'match' },
      'scheduleSe-1a': { candidateCents: null, reportedCents: 110_000, status: 'blocked' },
      'scheduleSe-1b': { candidateCents: null, reportedCents: -5_000, status: 'blocked' },
    });
    expect(result.blockers.join(' ')).toContain('every farm-partnership Schedule K-1');
    expect(result.blockers.join(' ')).toContain('Social Security retirement or disability status at each payment date');
  });

  it('preserves a Schedule F loss and reports form-line mismatches without treating them as allowable loss', () => {
    const result = assessScheduleFCrossFormReconciliation({
      ...regularMethodInput(2025),
      scheduleFFacts: scheduleFFacts(2025, { '9': 0, '10': 100, '33': 100, '34': -100 }),
      schedule1Line6: { status: 'reported', amountDollars: -90 },
      scheduleSeLine1a: { status: 'reported', amountDollars: -125 },
      scheduleSeLine1b: { status: 'blank', amountDollars: null },
      farmPartnershipLine14ACoverage: { status: 'complete', amountDollars: -25 },
      qualifyingCrpPaymentCoverage: { status: 'complete', amountDollars: 0 },
    });

    expect(result.lineChecks).toMatchObject({
      'schedule1-6': { candidateCents: -10_000, reportedCents: -9_000, status: 'mismatch' },
      'scheduleSe-1a': { candidateCents: -12_500, reportedCents: -12_500, status: 'match' },
      'scheduleSe-1b': { candidateCents: 0, reportedCents: 0, status: 'match' },
    });
    expect(result.blockers.join(' ')).toContain('Reported Schedule 1 line 6 differs');
    expect(result.blockers.join(' ')).toContain('loss allowability');
  });

  it('rejects tax-year mismatches and locks retained annual source bytes', () => {
    expect(assessScheduleFCrossFormReconciliation({
      ...regularMethodInput(2024),
      scheduleFFacts: scheduleFFacts(2025, { '9': 1000, '34': 1000 }),
    })).toMatchObject({ status: 'invalid', taxYear: null, calculationPermitted: false });

    const annualFiles = {
      2024: ['f1040s1--2024.pdf', 'f1040sse--2024.pdf', 'i1040sse--2024.pdf'],
      2025: ['f1040s1--2025.pdf', 'f1040sse--2025.pdf', 'i1040sse--2025.pdf'],
      2026: ['f1040s1--2026-draft.pdf', 'f1040sse--2026-draft.pdf', 'i1040sse--2026-draft.pdf'],
    } as const;
    for (const taxYear of [2024, 2025, 2026] as const) {
      const authority = SCHEDULE_F_CROSS_FORM_AUTHORITIES[taxYear];
      const [schedule1, scheduleSe, scheduleSeInstructions] = annualFiles[taxYear];
      for (const [file, expected] of [
        [schedule1, authority.schedule1FormSha256],
        [scheduleSe, authority.scheduleSeFormSha256],
        [scheduleSeInstructions, authority.scheduleSeInstructionsSha256],
      ] as const) {
        const bytes = readFileSync(path.join(repoRoot, 'docs', 'accuracy-samples', 'source-snapshots', String(taxYear), file));
        expect(createHash('sha256').update(bytes).digest('hex')).toBe(expected);
      }
    }
  });
});
