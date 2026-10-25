import { describe, expect, it } from 'vitest';
import {
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
  SCHEDULE_F_REPORTED_LINE_CATALOG,
  type CurrentScheduleFReportedFacts,
  type ScheduleFReportedFacts,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';
import { assessFederalScheduleFLineArithmetic } from '@/engines/tax/accuracy/federal-schedule-f-line-arithmetic';

function factsFor(taxYear: 2024 | 2025 | 2026, accountingMethod: 'cash' | 'accrual' = 'cash'): CurrentScheduleFReportedFacts {
  const catalog = SCHEDULE_F_REPORTED_LINE_CATALOG[taxYear];
  const methodOnlyLines = accountingMethod === 'cash'
    ? catalog.accrualMethodOnlyLines
    : catalog.cashMethodOnlyLines;
  const reportedLineAmounts = Object.fromEntries(catalog.amountLines.map((line) => [line, methodOnlyLines.includes(line as never)
    ? { status: 'not_applicable', amountDollars: null }
    : { status: 'reported', amountDollars: 0 }]));
  return {
    schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
    taxYear,
    farmActivityId: '00000000-0000-4000-8000-000000000001',
    farmActivityName: 'North Farm',
    recipient: 'primary',
    principalCropOrActivity: 'Grain farming',
    principalActivityCode: '111100',
    accountingMethod,
    inventoryValuationMethod: accountingMethod === 'cash' ? 'not_applicable' : 'cost',
    materialParticipation: 'yes',
    required1099Payments: 'no',
    required1099Filing: 'not_applicable',
    cropInsuranceDeferralElection: accountingMethod === 'cash' ? 'unchecked' : 'not_applicable',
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

function withReportedLines(base: CurrentScheduleFReportedFacts, values: Readonly<Record<string, number>>): CurrentScheduleFReportedFacts {
  return {
    ...base,
    reportedLineAmounts: {
      ...base.reportedLineAmounts,
      ...Object.fromEntries(Object.entries(values).map(([line, amountDollars]) => [line, { status: 'reported', amountDollars }])),
    },
  } as CurrentScheduleFReportedFacts;
}

describe('year-versioned Schedule F arithmetic candidate', () => {
  it('recomputes 2024 cash-method line 1c, gross income, expenses, and raw line 34 from fixed expected amounts', () => {
    const facts = withReportedLines(factsFor(2024), {
      '1a': 2500, '1b': 500, '1c': 2000,
      '2': 10000, '3b': 100, '4b': 200, '5a': 300, '5c': 400,
      '6b': 500, '6d': 600, '7': 700, '8': 800, '9': 15600,
      '10': 100, '11': 50, '21a': 20, '21b': 30, '32f': -10, '33': 190, '34': 15410,
    });

    const result = assessFederalScheduleFLineArithmetic(facts);

    expect(result).toMatchObject({
      status: 'needs_review',
      taxYear: 2024,
      sourceState: 'final_form',
      rawLine34CandidateCents: 1_541_000,
      calculationPermitted: false,
      verifiedFactCount: 0,
      taxCents: null,
      refundCents: null,
      balanceDueCents: null,
    });
    expect(result.lineChecks).toMatchObject({
      '1c': { candidateCents: 200_000, reportedCents: 200_000, status: 'match' },
      '9': { candidateCents: 1_560_000, reportedCents: 1_560_000, status: 'match' },
      '33': { candidateCents: 19_000, reportedCents: 19_000, status: 'match' },
      '34': { candidateCents: 1_541_000, reportedCents: 1_541_000, status: 'match' },
    });
  });

  it('recomputes the 2025 accrual lines 44, 47, 49, 50, 9, 33, and raw line 34', () => {
    const facts = withReportedLines(factsFor(2025, 'accrual'), {
      '37': 12000, '38b': 100, '39b': 200, '40a': 300, '40c': 400,
      '41': 500, '42': 600, '43': 700, '44': 14800,
      '45': 1000, '46': 400, '47': 1400, '48': 900, '49': 500, '50': 14300, '9': 14300,
      '10': 300, '32f': -20, '33': 280, '34': 14020,
    });

    const result = assessFederalScheduleFLineArithmetic(facts);

    expect(result.lineChecks).toMatchObject({
      '44': { candidateCents: 1_480_000, reportedCents: 1_480_000, status: 'match' },
      '47': { candidateCents: 140_000, reportedCents: 140_000, status: 'match' },
      '49': { candidateCents: 50_000, reportedCents: 50_000, status: 'match' },
      '50': { candidateCents: 1_430_000, reportedCents: 1_430_000, status: 'match' },
      '9': { candidateCents: 1_430_000, reportedCents: 1_430_000, status: 'match' },
      '33': { candidateCents: 28_000, reportedCents: 28_000, status: 'match' },
      '34': { candidateCents: 1_402_000, reportedCents: 1_402_000, status: 'match' },
    });
    expect(result.calculationPermitted).toBe(false);
  });

  it('includes the distinct 2026 draft vehicle-loan and other-interest lines in total expenses', () => {
    const facts = withReportedLines(factsFor(2026), {
      '1a': 1000, '1b': 0, '1c': 1000, '9': 1000,
      '21a': 0, '21b': 200, '21c': 300, '32f': -50, '33': 450, '34': 550,
    });

    const result = assessFederalScheduleFLineArithmetic(facts);

    expect(result).toMatchObject({ taxYear: 2026, sourceState: 'draft_only', rawLine34CandidateCents: 55_000 });
    expect(result.lineChecks['33']).toMatchObject({ candidateCents: 45_000, status: 'match' });
    expect(result.blockers.join(' ')).toContain('draft-only');
    expect(result.calculationPermitted).toBe(false);
  });

  it('treats blank form entries as zero only for the arithmetic trace and keeps the blank list explicit', () => {
    const base = factsFor(2025);
    const facts = {
      ...base,
      reportedLineAmounts: {
        ...base.reportedLineAmounts,
        '1a': { status: 'blank', amountDollars: null },
        '1b': { status: 'blank', amountDollars: null },
        '1c': { status: 'blank', amountDollars: null },
        '9': { status: 'blank', amountDollars: null },
        '33': { status: 'blank', amountDollars: null },
        '34': { status: 'blank', amountDollars: null },
      },
    } as ScheduleFReportedFacts;

    const result = assessFederalScheduleFLineArithmetic(facts);

    expect(result.lineChecks['9']).toMatchObject({ candidateCents: 0, reportedCents: 0, status: 'match' });
    expect(result.lineChecks['33']).toMatchObject({ candidateCents: 0, reportedCents: 0, status: 'match' });
    expect(result.lineChecks['34']).toMatchObject({ candidateCents: 0, reportedCents: 0, status: 'match' });
    expect(result.blankLinesTreatedAsZero).toEqual(expect.arrayContaining(['1a', '1b', '1c', '9', '33', '34']));
  });

  it.each([2024, 2025, 2026] as const)('uses the retained Schedule F line 49 method branch for tax year %i', (taxYear) => {
    const methodExpectations = [
      { method: 'cost', expectedLine49Dollars: -50 },
      { method: 'lower_of_cost_or_market', expectedLine49Dollars: -50 },
      { method: 'other', expectedLine49Dollars: -50 },
      { method: 'farm_price', expectedLine49Dollars: 50 },
      { method: 'unit_livestock_price', expectedLine49Dollars: 50 },
    ] as const;
    for (const { method, expectedLine49Dollars } of methodExpectations) {
      const base = factsFor(taxYear, 'accrual');
      const facts = withReportedLines({ ...base, inventoryValuationMethod: method }, {
        '37': 1000, '44': 1000, '45': 100, '46': 50, '47': 150, '48': 200,
        '49': expectedLine49Dollars, '50': 1050, '9': 1050,
      });
      const result = assessFederalScheduleFLineArithmetic(facts);

      expect(result.lineChecks).toMatchObject({
        '47': { candidateCents: 15_000, status: 'match' },
        '49': { candidateCents: expectedLine49Dollars * 100, reportedCents: expectedLine49Dollars * 100, status: 'match' },
        '50': { candidateCents: 105_000, reportedCents: 105_000, status: 'match' },
        '9': { candidateCents: 105_000, reportedCents: 105_000, status: 'match' },
      });
      expect(result.calculationPermitted).toBe(false);
    }
  });

  it('blocks only line 49 when the unresolved method could select the special branch, while retaining the line 50 arithmetic', () => {
    const cash = factsFor(2025);
    const unresolvedCash = {
      ...cash,
      reportedLineAmounts: { ...cash.reportedLineAmounts, '10': { status: 'unresolved', amountDollars: null } },
    } as ScheduleFReportedFacts;
    const blockedCash = assessFederalScheduleFLineArithmetic(unresolvedCash);
    expect(blockedCash.lineChecks['33']?.status).toBe('blocked');
    expect(blockedCash.lineChecks['34']?.status).toBe('blocked');

    const accrual = withReportedLines({ ...factsFor(2025, 'accrual'), inventoryValuationMethod: 'unresolved' }, {
      '44': 0, '45': 500, '46': 500, '48': 1500, '50': 500, '9': 500, '33': 0, '34': 500,
    });
    const blockedAccrual = assessFederalScheduleFLineArithmetic(accrual);
    expect(blockedAccrual.lineChecks).toMatchObject({
      '49': { candidateCents: null, status: 'blocked' },
      '50': { candidateCents: 50_000, reportedCents: 50_000, status: 'match' },
      '9': { candidateCents: 50_000, reportedCents: 50_000, status: 'match' },
      '34': { candidateCents: 50_000, reportedCents: 50_000, status: 'match' },
    });
    expect(blockedAccrual.blockers.join(' ')).toContain('inventory method is unresolved');
  });

  it('blocks dollar-to-cent overflow before producing arithmetic candidates', () => {
    const facts = withReportedLines(factsFor(2024), { '2': Number.MAX_SAFE_INTEGER });
    const result = assessFederalScheduleFLineArithmetic(facts);

    expect(result.lineChecks['9']).toMatchObject({ candidateCents: null, status: 'blocked' });
    expect(result.lineChecks['34']).toMatchObject({ candidateCents: null, status: 'blocked' });
    expect(result.calculationPermitted).toBe(false);
  });

  it('keeps a reported loss as raw arithmetic only and never releases tax outputs', () => {
    const facts = withReportedLines(factsFor(2024), { '2': 100, '9': 100, '10': 150, '33': 150, '34': -50 });

    const result = assessFederalScheduleFLineArithmetic(facts);

    expect(result.lineChecks['34']).toMatchObject({ candidateCents: -5_000, reportedCents: -5_000, status: 'match' });
    expect(result.blockers.join(' ')).toContain('prior-year passive-loss');
    expect(result).toMatchObject({ calculationPermitted: false, verifiedFactCount: 0, taxCents: null });
  });
});
