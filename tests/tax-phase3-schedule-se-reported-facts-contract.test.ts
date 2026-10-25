import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assessScheduleSEReportedFacts,
  createScheduleSEUnresolvedFacts,
  PHASE3_SCHEDULE_SE_REPORTED_FACTS_VERSION,
  SCHEDULE_SE_FORM_AUTHORITIES,
  SCHEDULE_SE_REPORTED_LINE_CATALOG,
  scheduleSEReportedFactsDigest,
  scheduleSEReportedFactsSchema,
} from '@/engines/tax/accuracy/phase3-schedule-se-reported-facts-contract';

const profileId = '64000000-0000-4000-8000-000000000001';
const sourceSha = 'a'.repeat(64);

function blankFacts(taxYear: 2024 | 2025 | 2026) {
  const facts = createScheduleSEUnresolvedFacts(taxYear, 'primary');
  return {
    ...facts,
    form4361Exception: 'unchecked' as const,
    farmOptionalMethod: 'not_elected' as const,
    nonfarmOptionalMethod: 'not_elected' as const,
    reportedLineAmounts: Object.fromEntries(SCHEDULE_SE_REPORTED_LINE_CATALOG[taxYear].amountLines.map((line) => [line, {
      status: 'blank' as const,
      amountDollars: null,
    }])),
  };
}

describe('Schedule SE reported-facts contract', () => {
  it.each([2024, 2025, 2026] as const)('binds tax year %i to its retained form and instructions bytes', (taxYear) => {
    const authority = SCHEDULE_SE_FORM_AUTHORITIES[taxYear];
    expect(authority.formSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(authority.instructionsSha256).toMatch(/^[0-9a-f]{64}$/);
    const snapshotYear = taxYear === 2026 ? '2026' : String(taxYear);
    const suffix = taxYear === 2026 ? '--2026-draft.pdf' : `--${taxYear}.pdf`;
    const formBytes = readFileSync(path.resolve(process.cwd(), `docs/accuracy-samples/source-snapshots/${snapshotYear}/f1040sse${suffix}`));
    const instructionBytes = readFileSync(path.resolve(process.cwd(), `docs/accuracy-samples/source-snapshots/${snapshotYear}/i1040sse${suffix}`));
    expect(createHash('sha256').update(formBytes).digest('hex')).toBe(authority.formSha256);
    expect(createHash('sha256').update(instructionBytes).digest('hex')).toBe(authority.instructionsSha256);
    expect(authority.sourceState).toBe(taxYear === 2026 ? 'draft_only' : 'final_form');
    expect(SCHEDULE_SE_REPORTED_LINE_CATALOG[taxYear].amountLines).toContain('1b');
    expect(SCHEDULE_SE_REPORTED_LINE_CATALOG[taxYear].amountLines).toContain('13');
    expect(SCHEDULE_SE_REPORTED_LINE_CATALOG[taxYear].amountLines).toContain('15');
    expect(SCHEDULE_SE_REPORTED_LINE_CATALOG[taxYear].amountLines).toContain('17');
    expect(SCHEDULE_SE_REPORTED_LINE_CATALOG[taxYear].amountLines).not.toContain('7');
    expect(SCHEDULE_SE_REPORTED_LINE_CATALOG[taxYear].amountLines).not.toContain('14');
  });

  it('records the annual printed Social Security and optional-method limits without caller override', () => {
    expect(SCHEDULE_SE_REPORTED_LINE_CATALOG[2024]).toMatchObject({ printedLine7WageBaseDollars: 168_600, printedLine14OptionalMethodLimitDollars: 6_920 });
    expect(SCHEDULE_SE_REPORTED_LINE_CATALOG[2025]).toMatchObject({ printedLine7WageBaseDollars: 176_100, printedLine14OptionalMethodLimitDollars: 7_240 });
    expect(SCHEDULE_SE_REPORTED_LINE_CATALOG[2026]).toMatchObject({ printedLine7WageBaseDollars: 184_500, printedLine14OptionalMethodLimitDollars: 7_560 });
  });

  it.each([2024, 2025, 2026] as const)('requires every retained taxpayer amount line for %i', (taxYear) => {
    const facts = blankFacts(taxYear);
    expect(scheduleSEReportedFactsSchema.safeParse(facts).success).toBe(true);
    const missing = { ...facts, reportedLineAmounts: { ...facts.reportedLineAmounts } };
    delete (missing.reportedLineAmounts as Record<string, unknown>)['1b'];
    expect(scheduleSEReportedFactsSchema.safeParse(missing).success).toBe(false);
    expect(scheduleSEReportedFactsSchema.safeParse({ ...facts, reportedLineAmounts: { ...facts.reportedLineAmounts, '14': { status: 'blank', amountDollars: null } } }).success).toBe(false);
  });

  it('requires farm optional election lines 1a and 1b to be skipped and line 15/4b to be explicit', () => {
    const facts = blankFacts(2025);
    const elected = {
      ...facts,
      farmOptionalMethod: 'elected' as const,
      reportedLineAmounts: {
        ...facts.reportedLineAmounts,
        '1a': { status: 'skipped' as const, amountDollars: null },
        '1b': { status: 'skipped' as const, amountDollars: null },
        '4b': { status: 'reported' as const, amountDollars: 5_000 },
        '15': { status: 'reported' as const, amountDollars: 5_000 },
      },
    };
    expect(scheduleSEReportedFactsSchema.safeParse(elected).success).toBe(true);
    expect(scheduleSEReportedFactsSchema.safeParse({ ...elected, reportedLineAmounts: { ...elected.reportedLineAmounts, '1b': { status: 'blank', amountDollars: null } } }).success).toBe(false);
    expect(scheduleSEReportedFactsSchema.safeParse({ ...elected, reportedLineAmounts: { ...elected.reportedLineAmounts, '4b': { status: 'blank', amountDollars: null } } }).success).toBe(false);
  });

  it('requires nonfarm optional election line 2 to be skipped and lines 17/4b to be explicit', () => {
    const facts = blankFacts(2024);
    const elected = {
      ...facts,
      nonfarmOptionalMethod: 'elected' as const,
      reportedLineAmounts: {
        ...facts.reportedLineAmounts,
        '2': { status: 'skipped' as const, amountDollars: null },
        '4b': { status: 'reported' as const, amountDollars: 2_000 },
        '17': { status: 'reported' as const, amountDollars: 2_000 },
      },
    };
    expect(scheduleSEReportedFactsSchema.safeParse(elected).success).toBe(true);
    expect(scheduleSEReportedFactsSchema.safeParse({ ...elected, reportedLineAmounts: { ...elected.reportedLineAmounts, '2': { status: 'blank', amountDollars: null } } }).success).toBe(false);
    expect(scheduleSEReportedFactsSchema.safeParse({ ...elected, reportedLineAmounts: { ...elected.reportedLineAmounts, '17': { status: 'blank', amountDollars: null } } }).success).toBe(false);
  });

  it('accepts reported losses as signed whole dollars and preserves an unresolved recipient', () => {
    const facts = {
      ...blankFacts(2025),
      recipient: 'unresolved' as const,
      reportedLineAmounts: {
        ...blankFacts(2025).reportedLineAmounts,
        '2': { status: 'reported' as const, amountDollars: -2_345 },
      },
    };
    expect(scheduleSEReportedFactsSchema.parse(facts).reportedLineAmounts['2']).toEqual({ status: 'reported', amountDollars: -2_345 });
  });

  it('keeps all accepted forms and elections review-only without tax outputs', () => {
    const facts = createScheduleSEUnresolvedFacts(2026);
    const assessment = assessScheduleSEReportedFacts(facts);
    expect(assessment).toMatchObject({ status: 'needs_review', sourceState: 'draft_only', calculationPermitted: false, verifiedFactCount: 0, taxCents: null, refundCents: null, balanceDueCents: null });
    expect(assessment.status === 'needs_review' && assessment.authority.formUrl).toBe(SCHEDULE_SE_FORM_AUTHORITIES[2026].formUrl);
    expect(facts.schemaVersion).toBe(PHASE3_SCHEDULE_SE_REPORTED_FACTS_VERSION);
  });

  it('binds the facts digest to the exact owner, document, page range, and facts', () => {
    const facts = createScheduleSEUnresolvedFacts(2024);
    const base = { taxProfileId: profileId, sourceDocumentSha256: sourceSha, sourcePageStart: 1, sourcePageEnd: 2, facts };
    const digest = scheduleSEReportedFactsDigest(base);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(scheduleSEReportedFactsDigest({ ...base, sourcePageEnd: 3 })).not.toBe(digest);
    expect(scheduleSEReportedFactsDigest({ ...base, taxProfileId: '64000000-0000-4000-8000-000000000002' })).not.toBe(digest);
    expect(scheduleSEReportedFactsDigest({ ...base, sourceDocumentSha256: 'b'.repeat(64) })).not.toBe(digest);
  });
});
