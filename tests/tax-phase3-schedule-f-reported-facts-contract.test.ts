import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assessScheduleFReportedFacts,
  SCHEDULE_F_FORM_AUTHORITIES,
  SCHEDULE_F_REPORTED_LINE_CATALOG,
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
  scheduleFReportedFactsDigest,
  type CurrentScheduleFReportedFacts,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';

const CASH_ONLY_LINES = ['1a', '1b', '1c', '2', '3a', '3b', '4a', '4b', '5a', '5b', '5c', '6a', '6b', '6d', '7', '8'];
const ACCRUAL_ONLY_LINES = ['37', '38a', '38b', '39a', '39b', '40a', '40b', '40c', '41', '42', '43', '44', '45', '46', '47', '48', '49', '50'];
const OTHER_EXPENSE_LINES = ['32a', '32b', '32c', '32d', '32e', '32f'] as const;

function buildFacts(taxYear: 2024 | 2025 | 2026, accountingMethod: 'cash' | 'accrual' = 'cash'): CurrentScheduleFReportedFacts {
  const catalog = SCHEDULE_F_REPORTED_LINE_CATALOG[taxYear];
  const notApplicableLines = accountingMethod === 'cash' ? ACCRUAL_ONLY_LINES : CASH_ONLY_LINES;
  const reportedLineAmounts = Object.fromEntries(catalog.amountLines.map((line) => [
    line,
    notApplicableLines.includes(line)
      ? { status: 'not_applicable', amountDollars: null }
      : { status: 'blank', amountDollars: null },
  ]));

  return {
    schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
    taxYear,
    farmActivityId: '49832b1a-a189-4242-8404-72e9a13a8fe2',
    farmActivityName: 'North Field Farm',
    recipient: 'primary',
    principalCropOrActivity: 'Beef cattle',
    principalActivityCode: '112111',
    accountingMethod,
    inventoryValuationMethod: accountingMethod === 'cash' ? 'not_applicable' : 'cost',
    materialParticipation: 'yes',
    required1099Payments: 'no',
    required1099Filing: 'not_applicable',
    cropInsuranceDeferralElection: accountingMethod === 'cash' ? 'unchecked' : 'not_applicable',
    investmentAtRisk: 'blank',
    reportedLineAmounts,
    line32Descriptions: Object.fromEntries(OTHER_EXPENSE_LINES.map((line) => [line, { status: 'blank', description: null }])),
  } as CurrentScheduleFReportedFacts;
}

describe('Schedule F reported-facts contract', () => {
  it.each([2024, 2025, 2026] as const)('binds tax year %i to the retained IRS form and instructions bytes', (taxYear) => {
    const authority = SCHEDULE_F_FORM_AUTHORITIES[taxYear];
    const formRelativePath = taxYear === 2026
      ? 'docs/accuracy-samples/source-snapshots/2026/f1040sf--2026-draft.pdf'
      : `docs/accuracy-samples/source-snapshots/${taxYear}/f1040sf--${taxYear}.pdf`;
    const instructionsRelativePath = taxYear === 2026
      ? 'docs/accuracy-samples/source-snapshots/2026/i1040sf--2026-draft.pdf'
      : `docs/accuracy-samples/source-snapshots/${taxYear}/i1040sf--${taxYear}.pdf`;
    const hashFile = (relativePath: string) => createHash('sha256')
      .update(readFileSync(path.join(process.cwd(), relativePath)))
      .digest('hex');

    expect(hashFile(formRelativePath)).toBe(authority.formSha256);
    expect(hashFile(instructionsRelativePath)).toBe(authority.instructionsSha256);
    expect(authority.formUrl).toMatch(/^https:\/\/www\.irs\.gov\//);
    expect(authority.instructionsUrl).toMatch(/^https:\/\/www\.irs\.gov\//);
  });

  it('uses matching 2024/2025 line sets while distinguishing the draft 2026 vehicle-loan interest line', () => {
    expect(SCHEDULE_F_REPORTED_LINE_CATALOG[2024].amountLines).toEqual(SCHEDULE_F_REPORTED_LINE_CATALOG[2025].amountLines);
    expect(SCHEDULE_F_REPORTED_LINE_CATALOG[2024].amountLines).not.toContain('21c');
    expect(SCHEDULE_F_REPORTED_LINE_CATALOG[2026].amountLines).toContain('21c');
    expect(SCHEDULE_F_REPORTED_LINE_CATALOG[2026].vehicleLoanInterestLine).toBe('21b');
    expect(SCHEDULE_F_REPORTED_LINE_CATALOG[2026].otherInterestLine).toBe('21c');
    expect(SCHEDULE_F_REPORTED_LINE_CATALOG[2026].sourceState).toBe('draft_only');
  });

  it.each([2024, 2025, 2026] as const)('preserves zero, blank, and unresolved as distinct tax-year %i reported states without calculating', (taxYear) => {
    const facts = buildFacts(taxYear);
    facts.reportedLineAmounts['9'] = { status: 'reported', amountDollars: 0 };
    facts.reportedLineAmounts['34'] = { status: 'unresolved', amountDollars: null };

    const assessment = assessScheduleFReportedFacts(facts);
    expect(assessment.status).toBe('needs_review');
    if (assessment.status !== 'needs_review') throw new Error('Expected a validated review-only fact set.');
    expect(assessment.facts.reportedLineAmounts['9']).toEqual({ status: 'reported', amountDollars: 0 });
    expect(assessment.facts.reportedLineAmounts['10']).toEqual({ status: 'blank', amountDollars: null });
    expect(assessment.facts.reportedLineAmounts['34']).toEqual({ status: 'unresolved', amountDollars: null });
    expect(assessment.calculationPermitted).toBe(false);
    expect(assessment.verifiedFactCount).toBe(0);
    expect(assessment.taxCents).toBeNull();
    expect(assessment.refundCents).toBeNull();
    expect(assessment.balanceDueCents).toBeNull();
    expect(assessment.sourceState).toBe(taxYear === 2026 ? 'draft_only' : 'final_form');
  });

  it('supports cash and accrual line applicability as separate explicit states', () => {
    const cash = buildFacts(2025, 'cash');
    expect(assessScheduleFReportedFacts(cash).status).toBe('needs_review');

    const accrual = buildFacts(2025, 'accrual');
    expect(assessScheduleFReportedFacts(accrual).status).toBe('needs_review');
    accrual.reportedLineAmounts['37'] = { status: 'reported', amountDollars: 125_000 };
    const assessedAccrual = assessScheduleFReportedFacts(accrual);
    expect(assessedAccrual.status).toBe('needs_review');
  });

  it('reads immutable v1 statements while requiring v2 to record the accrual inventory method', () => {
    const current = buildFacts(2025, 'accrual');
    expect(assessScheduleFReportedFacts(current).status).toBe('needs_review');

    const legacyBase = Object.fromEntries(Object.entries(current).filter(([key]) => key !== 'inventoryValuationMethod'));
    const legacy = { ...legacyBase, schemaVersion: 'schedule-f-reported-facts-v1' as const };
    expect(assessScheduleFReportedFacts(legacy).status).toBe('needs_review');

    const unresolved = { ...current, inventoryValuationMethod: 'unresolved' as const };
    expect(assessScheduleFReportedFacts(unresolved).status).toBe('needs_review');
    const invalidCashMethod = { ...buildFacts(2025), inventoryValuationMethod: 'cost' as const };
    expect(assessScheduleFReportedFacts(invalidCashMethod).status).toBe('invalid');
    const invalidAccrualMethod = { ...current, inventoryValuationMethod: 'not_applicable' as const };
    expect(assessScheduleFReportedFacts(invalidAccrualMethod).status).toBe('invalid');
  });

  it('rejects omitted or cross-year amount lines and inconsistent method-only status', () => {
    const missingLine = buildFacts(2025);
    delete missingLine.reportedLineAmounts['34'];
    expect(assessScheduleFReportedFacts(missingLine).status).toBe('invalid');

    const wrongYearLine = buildFacts(2025);
    wrongYearLine.reportedLineAmounts['21c'] = { status: 'reported', amountDollars: 100 };
    expect(assessScheduleFReportedFacts(wrongYearLine).status).toBe('invalid');

    const methodMismatch = buildFacts(2025);
    methodMismatch.reportedLineAmounts['37'] = { status: 'blank', amountDollars: null };
    expect(assessScheduleFReportedFacts(methodMismatch).status).toBe('invalid');

    const misclassifiedLine = buildFacts(2025);
    misclassifiedLine.reportedLineAmounts['9'] = { status: 'not_applicable', amountDollars: null };
    expect(assessScheduleFReportedFacts(misclassifiedLine).status).toBe('invalid');
  });

  it('preserves negative reported Schedule F amounts without turning them into an approved result', () => {
    const facts = buildFacts(2026);
    facts.reportedLineAmounts['32f'] = { status: 'reported', amountDollars: -250 };
    facts.reportedLineAmounts['34'] = { status: 'reported', amountDollars: -12_000 };
    const assessment = assessScheduleFReportedFacts(facts);

    expect(assessment.status).toBe('needs_review');
    if (assessment.status !== 'needs_review') throw new Error('Expected a review-only result.');
    expect(assessment.facts.reportedLineAmounts['32f']).toEqual({ status: 'reported', amountDollars: -250 });
    expect(assessment.facts.reportedLineAmounts['34']).toEqual({ status: 'reported', amountDollars: -12_000 });
    expect(assessment.calculationPermitted).toBe(false);
  });

  it('fingerprints the exact taxpayer, source checksum, page range, and normalized facts', () => {
    const facts = buildFacts(2025);
    const sourceDigest = 'a'.repeat(64);
    const base = { taxProfileId: '49832b1a-a189-4242-8404-72e9a13a8fe2', sourceDocumentSha256: sourceDigest, sourcePageStart: 2, sourcePageEnd: 4, facts };
    const expected = scheduleFReportedFactsDigest(base);
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
    expect(scheduleFReportedFactsDigest({ ...base, facts: { ...facts, reportedLineAmounts: { ...facts.reportedLineAmounts } } })).toBe(expected);
    expect(scheduleFReportedFactsDigest({ ...base, sourcePageEnd: 5 })).not.toBe(expected);
    expect(scheduleFReportedFactsDigest({ ...base, sourceDocumentSha256: 'b'.repeat(64) })).not.toBe(expected);
    expect(scheduleFReportedFactsDigest({ ...base, taxProfileId: '09832b1a-a189-4242-8404-72e9a13a8fe2' })).not.toBe(expected);
    const changedAmount = { ...facts, reportedLineAmounts: { ...facts.reportedLineAmounts, '9': { status: 'reported', amountDollars: 1 } as const } };
    expect(scheduleFReportedFactsDigest({ ...base, facts: changedAmount })).not.toBe(expected);
  });
});
