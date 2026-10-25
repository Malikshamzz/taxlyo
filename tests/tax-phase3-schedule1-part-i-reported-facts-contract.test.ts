import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assessSchedule1PartIReportedFacts,
  createSchedule1PartIUnresolvedFacts,
  PHASE3_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION,
  SCHEDULE1_FORM_AUTHORITIES,
  SCHEDULE1_PART_I_REPORTED_LINE_CATALOG,
  schedule1PartIReportedFactsDigest,
  schedule1PartIReportedFactsSchema,
  schedule1PartILegacyReportedFactsSchema,
  schedule1PartIPersistedReportedFactsSchema,
  upgradeSchedule1PartIStoredFacts,
} from '@/engines/tax/accuracy/phase3-schedule1-part-i-reported-facts-contract';

const profileId = '66000000-0000-4000-8000-000000000001';
const sourceSha = 'a'.repeat(64);
const expectedLines = [
  '1','2a','3','4','5','6','7',
  '8a','8b','8c','8d','8e','8f','8g','8h','8i','8j','8k','8l','8m','8n','8o','8p','8q','8r','8s','8t','8u','8v','8z',
  '9','10',
];

function blankFacts(taxYear: 2024 | 2025 | 2026) {
  const facts = createSchedule1PartIUnresolvedFacts(taxYear, 'primary');
  return {
    ...facts,
    reportedLineAmounts: Object.fromEntries(expectedLines.map((line) => [line, { status: 'blank' as const, amountDollars: null }])),
    form1099KErrorOrPersonalLossAmount: { status: 'blank' as const, amountDollars: null },
    line2bAgreementDate: { status: 'blank' as const, date: null },
    line4FormIndicators: taxYear === 2024
      ? { formLayout: 'no_form_check_boxes_2024' as const }
      : { formLayout: 'form_check_boxes_2025_2026' as const, form4797: { status: 'observed' as const, checked: false }, form4684: { status: 'observed' as const, checked: false } },
    line7UnemploymentRepaymentIndicator: taxYear === 2024
      ? { formLayout: 'no_repaid_overpayment_checkbox_2024' as const }
      : taxYear === 2025
        ? { formLayout: 'repaid_overpayment_checkbox_2025' as const, repaidOverpayment: { status: 'observed' as const, checked: false } }
        : { formLayout: 'repaid_overpayment_checkbox_2026_draft' as const, repaidOverpayment: { status: 'observed' as const, checked: false } },
    line8zDescriptions: { status: 'blank' as const, entries: [] as never[] },
  };
}

describe('Schedule 1 Part I reported-facts contract', () => {
  it.each([2024, 2025, 2026] as const)('binds %i to the retained Schedule 1 PDF and exact amount-line inventory', (taxYear) => {
    const authority = SCHEDULE1_FORM_AUTHORITIES[taxYear];
    expect(authority.formSha256).toMatch(/^[0-9a-f]{64}$/);
    const snapshotYear = taxYear === 2026 ? '2026' : String(taxYear);
    const suffix = taxYear === 2026 ? '--2026-draft.pdf' : `--${taxYear}.pdf`;
    const formBytes = readFileSync(path.resolve(process.cwd(), `docs/accuracy-samples/source-snapshots/${snapshotYear}/f1040s1${suffix}`));
    expect(createHash('sha256').update(formBytes).digest('hex')).toBe(authority.formSha256);
    expect(authority.sourceState).toBe(taxYear === 2026 ? 'draft_only' : 'final_form');
    expect(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear].amountLines).toEqual(expectedLines);
    expect(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear].amountLineCount).toBe(32);
    expect(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear].adjustmentLineCount).toBe(26);
    expect(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear].adjustmentLines).toEqual([
      '11','12','13','14','15','16','17','18','19a','20','21','23',
      '24a','24b','24c','24d','24e','24f','24g','24h','24i','24j','24k','24z','25','26',
    ]);
    expect(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear].amountLines).not.toContain('2b');
    expect(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear].amountLines).not.toContain('8w');
  });

  it.each([2024, 2025, 2026] as const)('requires each retained Part I amount line for %i', (taxYear) => {
    const facts = blankFacts(taxYear);
    expect(schedule1PartIReportedFactsSchema.safeParse(facts).success).toBe(true);
    const missing = { ...facts, reportedLineAmounts: { ...facts.reportedLineAmounts } };
    delete (missing.reportedLineAmounts as Record<string, unknown>)['6'];
    expect(schedule1PartIReportedFactsSchema.safeParse(missing).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...facts, reportedLineAmounts: { ...facts.reportedLineAmounts, '8w': { status: 'blank', amountDollars: null } } }).success).toBe(false);
  });

  it.each([2024, 2025, 2026] as const)('requires each retained Part II adjustment amount line for %i', (taxYear) => {
    const facts = blankFacts(taxYear);
    expect(schedule1PartIReportedFactsSchema.safeParse(facts).success).toBe(true);
    const missing = { ...facts, reportedLineAdjustments: { ...facts.reportedLineAdjustments } };
    delete (missing.reportedLineAdjustments as Record<string, unknown>)['12'];
    expect(schedule1PartIReportedFactsSchema.safeParse(missing).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({
      ...facts,
      reportedLineAdjustments: { ...facts.reportedLineAdjustments, '22': { status: 'blank', amountDollars: null } },
    }).success).toBe(false);
  });

  it('preserves whole-dollar losses and distinguishes unresolved amounts from explicit blanks', () => {
    const facts = blankFacts(2025);
    const parsed = schedule1PartIReportedFactsSchema.parse({
      ...facts,
      reportedLineAmounts: {
        ...facts.reportedLineAmounts,
        '6': { status: 'reported', amountDollars: -12_345 },
        '10': { status: 'unresolved', amountDollars: null },
      },
    });
    expect(parsed.reportedLineAmounts['6']).toEqual({ status: 'reported', amountDollars: -12_345 });
    expect(parsed.reportedLineAmounts['10']).toEqual({ status: 'unresolved', amountDollars: null });
    expect(schedule1PartIReportedFactsSchema.safeParse({
      ...facts,
      reportedLineAmounts: { ...facts.reportedLineAmounts, '6': { status: 'reported', amountDollars: 1.5 } },
    }).success).toBe(false);
  });

  it('keeps draft 2026 amount facts review-only and all calculation outputs null', () => {
    const assessment = assessSchedule1PartIReportedFacts(createSchedule1PartIUnresolvedFacts(2026));
    expect(assessment).toMatchObject({ status: 'needs_review', sourceState: 'draft_only', calculationPermitted: false, verifiedFactCount: 0, additionalIncomeCents: null, adjustedGrossIncomeCents: null });
    expect(assessment.status === 'needs_review' && assessment.authority.formUrl).toBe(SCHEDULE1_FORM_AUTHORITIES[2026].formUrl);
    expect(PHASE3_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION).toBe('schedule1-part-i-reported-facts-v4');
  });

  it('captures the agreement date, year-specific line 4 indicators, and line 8z details as reported facts', () => {
    const facts = blankFacts(2025);
    const complete = {
      ...facts,
      line2bAgreementDate: { status: 'reported' as const, date: '2018-12-31' },
      line4FormIndicators: { formLayout: 'form_check_boxes_2025_2026' as const, form4797: { status: 'observed' as const, checked: true }, form4684: { status: 'observed' as const, checked: false } },
      reportedLineAmounts: { ...facts.reportedLineAmounts, '8z': { status: 'reported' as const, amountDollars: 400 } },
      line8zDescriptions: { status: 'reported' as const, entries: [{ description: 'Other taxable income as entered', amountDollars: 400 }] },
    };
    expect(schedule1PartIReportedFactsSchema.safeParse(complete).success).toBe(true);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...complete, line2bAgreementDate: { status: 'reported', date: '2019-02-30' } }).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...complete, taxYear: 2024 }).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...complete, line8zDescriptions: { status: 'blank', entries: [] } }).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...complete, line8zDescriptions: { status: 'reported', entries: [{ description: '   ', amountDollars: 1 }] } }).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...complete, line8zDescriptions: { status: 'reported', entries: [{ description: 'Other taxable income as entered', amountDollars: 399 }] } }).success).toBe(false);
  });

  it.each([2024, 2025, 2026] as const)('retains the 1099-K header amount and exact annual Schedule 1 checkbox layouts for %i', (taxYear) => {
    const facts = blankFacts(taxYear);
    const expectedLine7Layout = taxYear === 2024 ? 'no_repaid_overpayment_checkbox_2024'
      : taxYear === 2025 ? 'repaid_overpayment_checkbox_2025' : 'repaid_overpayment_checkbox_2026_draft';
    const expectedLine14Layout = taxYear === 2024 ? 'no_storage_only_checkbox_2024'
      : taxYear === 2025 ? 'storage_only_checkbox_2025' : 'storage_only_checkbox_2026_draft';
    expect(facts.line7UnemploymentRepaymentIndicator.formLayout).toBe(expectedLine7Layout);
    expect(facts.line14MovingExpenseIndicator.formLayout).toBe(expectedLine14Layout);
    expect(schedule1PartIReportedFactsSchema.safeParse(facts).success).toBe(true);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...facts, form1099KErrorOrPersonalLossAmount: { status: 'reported', amountDollars: -1 } }).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...facts, form1099KErrorOrPersonalLossAmount: { status: 'reported', amountDollars: 12.5 } }).success).toBe(false);
    if (taxYear !== 2024) {
      expect(schedule1PartIReportedFactsSchema.safeParse({
        ...facts,
        reportedLineAmounts: { ...facts.reportedLineAmounts, '7': { status: 'blank', amountDollars: null } },
        line7UnemploymentRepaymentIndicator: { ...facts.line7UnemploymentRepaymentIndicator, repaidOverpayment: { status: 'observed', checked: true } },
      }).success).toBe(false);
    }
  });

  it('keeps legacy v1 statements digest-readable but upgrades their new fields to unresolved', () => {
    const legacy = {
      schemaVersion: 'schedule1-part-i-reported-facts-v1',
      taxYear: 2025,
      recipient: 'primary',
      reportedLineAmounts: Object.fromEntries(expectedLines.map((line) => [line, { status: 'blank', amountDollars: null }])),
    };
    expect(schedule1PartIReportedFactsSchema.safeParse(legacy).success).toBe(false);
    const parsed = schedule1PartIPersistedReportedFactsSchema.parse(legacy);
    expect(schedule1PartILegacyReportedFactsSchema.safeParse(legacy).success).toBe(true);
    expect(schedule1PartIReportedFactsDigest({ taxProfileId: profileId, sourceDocumentSha256: sourceSha, sourcePageStart: 1, sourcePageEnd: 2, facts: parsed })).toMatch(/^[0-9a-f]{64}$/);
    expect(upgradeSchedule1PartIStoredFacts(parsed)).toMatchObject({
      schemaVersion: 'schedule1-part-i-reported-facts-v4',
      form1099KErrorOrPersonalLossAmount: { status: 'unresolved', amountDollars: null },
      line2bAgreementDate: { status: 'unresolved', date: null },
      line4FormIndicators: { formLayout: 'form_check_boxes_2025_2026', form4797: { status: 'unresolved' }, form4684: { status: 'unresolved' } },
      line8zDescriptions: { status: 'unresolved', entries: [] },
      reportedLineAdjustments: { '11': { status: 'unresolved', amountDollars: null }, '26': { status: 'unresolved', amountDollars: null } },
      line7UnemploymentRepaymentIndicator: { formLayout: 'repaid_overpayment_checkbox_2025', repaidOverpayment: { status: 'unresolved' } },
      line14MovingExpenseIndicator: { formLayout: 'storage_only_checkbox_2025', storageOnly: { status: 'unresolved' } },
      line19bRecipientSsnStatus: { status: 'unresolved' },
      line19cAgreementDate: { status: 'unresolved', date: null },
      line20MfsLivedApartIndicator: { formLayout: 'mfs_lived_apart_checkbox_2025_2026', livedApartAllYear: { status: 'unresolved' } },
      line24zDescriptions: { status: 'unresolved', entries: [] },
    });
  });

  it('upgrades legacy v3 statements without losing old amounts or reviewer facts and leaves v4 additions unresolved', () => {
    const current = blankFacts(2025);
    const legacyRecord = {
      ...current,
      schemaVersion: 'schedule1-part-i-reported-facts-v3' as const,
      line14MovingExpenseIndicator: { formLayout: 'storage_only_checkbox_2025_2026' as const, storageOnly: { status: 'observed' as const, checked: true } },
      line19bRecipientSsnStatus: { status: 'blank' as const },
    } as unknown as Record<string, unknown>;
    delete legacyRecord.form1099KErrorOrPersonalLossAmount;
    delete legacyRecord.line7UnemploymentRepaymentIndicator;
    const parsed = schedule1PartIPersistedReportedFactsSchema.parse(legacyRecord);
    const upgraded = upgradeSchedule1PartIStoredFacts(parsed);
    expect(upgraded).toMatchObject({
      schemaVersion: 'schedule1-part-i-reported-facts-v4',
      form1099KErrorOrPersonalLossAmount: { status: 'unresolved', amountDollars: null },
      line7UnemploymentRepaymentIndicator: { formLayout: 'repaid_overpayment_checkbox_2025', repaidOverpayment: { status: 'unresolved' } },
      line14MovingExpenseIndicator: { formLayout: 'storage_only_checkbox_2025', storageOnly: { status: 'observed', checked: true } },
      line19bRecipientSsnStatus: { status: 'blank' },
    });
    expect(upgraded.reportedLineAmounts).toEqual(current.reportedLineAmounts);
    expect(upgraded.reportedLineAdjustments).toEqual(current.reportedLineAdjustments);
  });

  it('captures Part II checkboxes, line 19 identity-field state, and line 24z details by exact-year form shape', () => {
    const facts = blankFacts(2025);
    const complete = {
      ...facts,
      reportedLineAdjustments: {
        ...facts.reportedLineAdjustments,
        '24z': { status: 'reported' as const, amountDollars: 125 },
      },
      line14MovingExpenseIndicator: { formLayout: 'storage_only_checkbox_2025' as const, storageOnly: { status: 'observed' as const, checked: true } },
      line19bRecipientSsnStatus: { status: 'reported' as const },
      line19cAgreementDate: { status: 'reported' as const, date: '2017-05-20' },
      line20MfsLivedApartIndicator: { formLayout: 'mfs_lived_apart_checkbox_2025_2026' as const, livedApartAllYear: { status: 'observed' as const, checked: false } },
      line24zDescriptions: { status: 'reported' as const, entries: [{ description: 'Other adjustment as entered', amountDollars: 125 }] },
    };
    expect(schedule1PartIReportedFactsSchema.safeParse(complete).success).toBe(true);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...complete, line24zDescriptions: { status: 'reported', entries: [{ description: 'Other adjustment as entered', amountDollars: 124 }] } }).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({
      ...complete,
      reportedLineAdjustments: { ...complete.reportedLineAdjustments, '24z': { status: 'unresolved', amountDollars: null } },
    }).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...complete, line14MovingExpenseIndicator: { formLayout: 'no_storage_only_checkbox_2024' } }).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...complete, line20MfsLivedApartIndicator: { formLayout: 'no_mfs_lived_apart_checkbox_2024' } }).success).toBe(false);
    expect(schedule1PartIReportedFactsSchema.safeParse({ ...complete, line19bRecipientSsnStatus: { status: 'reported', value: '123-45-6789' } }).success).toBe(false);
  });

  it('binds the statement digest to exact owner, source bytes, page range, and facts', () => {
    const facts = createSchedule1PartIUnresolvedFacts(2024);
    const base = { taxProfileId: profileId, sourceDocumentSha256: sourceSha, sourcePageStart: 1, sourcePageEnd: 2, facts };
    const digest = schedule1PartIReportedFactsDigest(base);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(schedule1PartIReportedFactsDigest({ ...base, sourcePageEnd: 3 })).not.toBe(digest);
    expect(schedule1PartIReportedFactsDigest({ ...base, taxProfileId: '66000000-0000-4000-8000-000000000002' })).not.toBe(digest);
    expect(schedule1PartIReportedFactsDigest({ ...base, sourceDocumentSha256: 'b'.repeat(64) })).not.toBe(digest);
  });
});
