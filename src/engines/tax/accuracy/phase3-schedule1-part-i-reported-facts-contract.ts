import { createHash } from 'node:crypto';
import { z } from 'zod';

export const PHASE3_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION = 'schedule1-part-i-reported-facts-v4' as const;
const LEGACY_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION = 'schedule1-part-i-reported-facts-v1' as const;
const LEGACY_SCHEDULE1_PART_I_REPORTED_FACTS_V2_VERSION = 'schedule1-part-i-reported-facts-v2' as const;
const LEGACY_SCHEDULE1_PART_I_REPORTED_FACTS_V3_VERSION = 'schedule1-part-i-reported-facts-v3' as const;

export type Schedule1TaxYear = 2024 | 2025 | 2026;
export type Schedule1SourceState = 'final_form' | 'draft_only';

export interface Schedule1FormAuthority {
  readonly formUrl: string;
  readonly formSha256: string;
  readonly sourceState: Schedule1SourceState;
  readonly retrievedAt: string;
}

export const SCHEDULE1_FORM_AUTHORITIES: Readonly<Record<Schedule1TaxYear, Schedule1FormAuthority>> = {
  2024: {
    formUrl: 'https://www.irs.gov/pub/irs-prior/f1040s1--2024.pdf',
    formSha256: '2fe9bc204a82a037a50b21c6eda9949e266eafa423e604f312bc177fc721b552',
    sourceState: 'final_form',
    retrievedAt: '2026-10-25',
  },
  2025: {
    formUrl: 'https://www.irs.gov/pub/irs-prior/f1040s1--2025.pdf',
    formSha256: '8dafec719f6a4716c259a2bdaca546d9bb9e262d1eabef885fe116a7327458fa',
    sourceState: 'final_form',
    retrievedAt: '2026-10-25',
  },
  2026: {
    formUrl: 'https://www.irs.gov/pub/irs-dft/f1040s1--dft.pdf',
    formSha256: 'a017a1b717d1c70ff8d831ef8b73c730e5b24f147c394c37f792035a9df22fad',
    sourceState: 'draft_only',
    retrievedAt: '2026-10-25',
  },
};

const otherIncomeLines = [
  '8a','8b','8c','8d','8e','8f','8g','8h','8i','8j','8k','8l','8m','8n','8o','8p','8q','8r','8s','8t','8u','8v','8z',
] as const;
const amountLines = ['1','2a','3','4','5','6','7', ...otherIncomeLines, '9','10'] as const;
const adjustmentAmountLines = [
  '11','12','13','14','15','16','17','18','19a','20','21','23',
  '24a','24b','24c','24d','24e','24f','24g','24h','24i','24j','24k','24z','25','26',
] as const;

export const SCHEDULE1_PART_I_REPORTED_LINE_CATALOG: Readonly<Record<Schedule1TaxYear, {
  readonly sourceState: Schedule1SourceState;
  readonly amountLines: readonly string[];
  readonly amountLineCount: number;
  readonly adjustmentLines: readonly string[];
  readonly adjustmentLineCount: number;
}>> = {
  2024: { sourceState: 'final_form', amountLines, amountLineCount: amountLines.length, adjustmentLines: adjustmentAmountLines, adjustmentLineCount: adjustmentAmountLines.length },
  2025: { sourceState: 'final_form', amountLines, amountLineCount: amountLines.length, adjustmentLines: adjustmentAmountLines, adjustmentLineCount: adjustmentAmountLines.length },
  2026: { sourceState: 'draft_only', amountLines, amountLineCount: amountLines.length, adjustmentLines: adjustmentAmountLines, adjustmentLineCount: adjustmentAmountLines.length },
};

const lineEntrySchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), amountDollars: z.number().int().safe() }).strict(),
  z.object({ status: z.literal('blank'), amountDollars: z.null() }).strict(),
  z.object({ status: z.literal('unresolved'), amountDollars: z.null() }).strict(),
]);

const reportedLineAmountsSchema = z.record(z.string(), lineEntrySchema);
const recipientSchema = z.enum(['primary', 'spouse', 'unresolved']);

const legacyV1FactsSchema = z.object({
  schemaVersion: z.literal(LEGACY_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION),
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  recipient: recipientSchema,
  reportedLineAmounts: reportedLineAmountsSchema,
}).strict();

function addAmountLineCatalogRefinement<T extends { readonly taxYear: Schedule1TaxYear; readonly reportedLineAmounts: Record<string, unknown> }>(schema: z.ZodType<T>) {
  return schema.superRefine((facts, context) => {
  const catalog = SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[facts.taxYear];
  const expected = new Set(catalog.amountLines);
  const actual = Object.keys(facts.reportedLineAmounts);
  for (const line of catalog.amountLines) {
    if (!Object.prototype.hasOwnProperty.call(facts.reportedLineAmounts, line)) {
      context.addIssue({ code: 'custom', path: ['reportedLineAmounts', line], message: 'Every Schedule 1 Part I amount line must be reported, blank, or unresolved.' });
    }
  }
  for (const line of actual) {
    if (!expected.has(line as (typeof catalog.amountLines)[number])) {
      context.addIssue({ code: 'custom', path: ['reportedLineAmounts', line], message: `Line ${line} is not a taxpayer-entered amount line on the retained Schedule 1 Part I for this year.` });
    }
  }
  });
}

const agreementDateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict().superRefine((entry, context) => {
    const [year, month, day] = entry.date.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      context.addIssue({ code: 'custom', path: ['date'], message: 'Enter a valid original agreement calendar date.' });
    }
  }),
  z.object({ status: z.literal('blank'), date: z.null() }).strict(),
  z.object({ status: z.literal('unresolved'), date: z.null() }).strict(),
]);

const formIndicatorSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('observed'), checked: z.boolean() }).strict(),
  z.object({ status: z.literal('unresolved') }).strict(),
]);

const line4IndicatorsSchema = z.discriminatedUnion('formLayout', [
  z.object({ formLayout: z.literal('no_form_check_boxes_2024') }).strict(),
  z.object({
    formLayout: z.literal('form_check_boxes_2025_2026'),
    form4797: formIndicatorSchema,
    form4684: formIndicatorSchema,
  }).strict(),
]);

const line8zDescriptionEntrySchema = z.object({
  description: z.string().trim().min(1).max(240),
  amountDollars: z.number().int().safe(),
}).strict();

const line8zDescriptionsSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), entries: z.array(line8zDescriptionEntrySchema).min(1).max(50) }).strict(),
  z.object({ status: z.literal('blank'), entries: z.array(z.never()).length(0) }).strict(),
  z.object({ status: z.literal('unresolved'), entries: z.array(z.never()).length(0) }).strict(),
]);

const legacyV2FactsSchema = z.object({
  schemaVersion: z.literal(LEGACY_SCHEDULE1_PART_I_REPORTED_FACTS_V2_VERSION),
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  recipient: recipientSchema,
  reportedLineAmounts: reportedLineAmountsSchema,
  line2bAgreementDate: z.discriminatedUnion('status', [
    z.object({ status: z.literal('reported'), date: z.string() }).strict(),
    z.object({ status: z.literal('blank'), date: z.null() }).strict(),
    z.object({ status: z.literal('unresolved'), date: z.null() }).strict(),
  ]),
  line4FormIndicators: z.discriminatedUnion('formLayout', [
    z.object({ formLayout: z.literal('no_form_check_boxes_2024') }).strict(),
    z.object({ formLayout: z.literal('form_check_boxes_2025_2026'), form4797: formIndicatorSchema, form4684: formIndicatorSchema }).strict(),
  ]),
  line8zDescriptions: line8zDescriptionsSchema,
}).strict();

const line24zDescriptionsSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), entries: z.array(line8zDescriptionEntrySchema).min(1).max(50) }).strict(),
  z.object({ status: z.literal('blank'), entries: z.array(z.never()).length(0) }).strict(),
  z.object({ status: z.literal('unresolved'), entries: z.array(z.never()).length(0) }).strict(),
]);

const line14StorageOnlySchema = z.discriminatedUnion('formLayout', [
  z.object({ formLayout: z.literal('no_storage_only_checkbox_2024') }).strict(),
  z.object({ formLayout: z.literal('storage_only_checkbox_2025'), storageOnly: formIndicatorSchema }).strict(),
  z.object({ formLayout: z.literal('storage_only_checkbox_2026_draft'), storageOnly: formIndicatorSchema }).strict(),
]);

const legacyV3Line14StorageOnlySchema = z.discriminatedUnion('formLayout', [
  z.object({ formLayout: z.literal('no_storage_only_checkbox_2024') }).strict(),
  z.object({ formLayout: z.literal('storage_only_checkbox_2025_2026'), storageOnly: formIndicatorSchema }).strict(),
]);

const line7UnemploymentRepaymentSchema = z.discriminatedUnion('formLayout', [
  z.object({ formLayout: z.literal('no_repaid_overpayment_checkbox_2024') }).strict(),
  z.object({ formLayout: z.literal('repaid_overpayment_checkbox_2025'), repaidOverpayment: formIndicatorSchema }).strict(),
  z.object({ formLayout: z.literal('repaid_overpayment_checkbox_2026_draft'), repaidOverpayment: formIndicatorSchema }).strict(),
]);

const line20MfsSchema = z.discriminatedUnion('formLayout', [
  z.object({ formLayout: z.literal('no_mfs_lived_apart_checkbox_2024') }).strict(),
  z.object({ formLayout: z.literal('mfs_lived_apart_checkbox_2025_2026'), livedApartAllYear: formIndicatorSchema }).strict(),
]);

const line19bRecipientSsnStatusSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported') }).strict(),
  z.object({ status: z.literal('blank') }).strict(),
  z.object({ status: z.literal('unresolved') }).strict(),
]);

const form1099KErrorOrPersonalLossAmountSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), amountDollars: z.number().int().nonnegative().safe() }).strict(),
  z.object({ status: z.literal('blank'), amountDollars: z.null() }).strict(),
  z.object({ status: z.literal('unresolved'), amountDollars: z.null() }).strict(),
]);

const legacyV3FactsSchema = addAmountLineCatalogRefinement(z.object({
  schemaVersion: z.literal(LEGACY_SCHEDULE1_PART_I_REPORTED_FACTS_V3_VERSION),
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  recipient: recipientSchema,
  reportedLineAmounts: reportedLineAmountsSchema,
  reportedLineAdjustments: reportedLineAmountsSchema,
  line2bAgreementDate: agreementDateSchema,
  line4FormIndicators: line4IndicatorsSchema,
  line8zDescriptions: line8zDescriptionsSchema,
  line14MovingExpenseIndicator: legacyV3Line14StorageOnlySchema,
  line19bRecipientSsnStatus: line19bRecipientSsnStatusSchema,
  line19cAgreementDate: agreementDateSchema,
  line20MfsLivedApartIndicator: line20MfsSchema,
  line24zDescriptions: line24zDescriptionsSchema,
}).strict().superRefine((facts, context) => {
  if (facts.taxYear === 2024 && facts.line4FormIndicators.formLayout !== 'no_form_check_boxes_2024') {
    context.addIssue({ code: 'custom', path: ['line4FormIndicators', 'formLayout'], message: 'The 2024 Schedule 1 does not print Form 4797 or Form 4684 check boxes on line 4.' });
  }
  if ((facts.taxYear === 2025 || facts.taxYear === 2026) && facts.line4FormIndicators.formLayout !== 'form_check_boxes_2025_2026') {
    context.addIssue({ code: 'custom', path: ['line4FormIndicators', 'formLayout'], message: 'The retained 2025/2026 Schedule 1 form prints Form 4797 and Form 4684 check boxes on line 4.' });
  }
  const expectedAdjustments = new Set(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[facts.taxYear].adjustmentLines);
  const actualAdjustments = Object.keys(facts.reportedLineAdjustments);
  for (const line of expectedAdjustments) {
    if (!Object.prototype.hasOwnProperty.call(facts.reportedLineAdjustments, line)) {
      context.addIssue({ code: 'custom', path: ['reportedLineAdjustments', line], message: 'Every Schedule 1 Part II amount line must be reported, blank, or unresolved.' });
    }
  }
  for (const line of actualAdjustments) {
    if (!expectedAdjustments.has(line)) {
      context.addIssue({ code: 'custom', path: ['reportedLineAdjustments', line], message: `Line ${line} is not a taxpayer-entered amount line on the retained Schedule 1 Part II for this year.` });
    }
  }
  if (facts.taxYear === 2024 && facts.line14MovingExpenseIndicator.formLayout !== 'no_storage_only_checkbox_2024') {
    context.addIssue({ code: 'custom', path: ['line14MovingExpenseIndicator', 'formLayout'], message: 'The 2024 Schedule 1 line 14 does not print the storage-only checkbox.' });
  }
  if ((facts.taxYear === 2025 || facts.taxYear === 2026) && facts.line14MovingExpenseIndicator.formLayout !== 'storage_only_checkbox_2025_2026') {
    context.addIssue({ code: 'custom', path: ['line14MovingExpenseIndicator', 'formLayout'], message: 'The retained 2025/2026 Schedule 1 line 14 prints the storage-only checkbox.' });
  }
  if (facts.taxYear === 2024 && facts.line20MfsLivedApartIndicator.formLayout !== 'no_mfs_lived_apart_checkbox_2024') {
    context.addIssue({ code: 'custom', path: ['line20MfsLivedApartIndicator', 'formLayout'], message: 'The 2024 Schedule 1 line 20 does not print the MFS lived-apart checkbox.' });
  }
  if ((facts.taxYear === 2025 || facts.taxYear === 2026) && facts.line20MfsLivedApartIndicator.formLayout !== 'mfs_lived_apart_checkbox_2025_2026') {
    context.addIssue({ code: 'custom', path: ['line20MfsLivedApartIndicator', 'formLayout'], message: 'The retained 2025/2026 Schedule 1 line 20 prints the MFS lived-apart checkbox.' });
  }
  const line8z = facts.reportedLineAmounts['8z'];
  if (facts.line8zDescriptions.status === 'blank' && line8z?.status === 'reported' && line8z.amountDollars !== 0) {
    context.addIssue({ code: 'custom', path: ['line8zDescriptions'], message: 'A reported nonzero Schedule 1 line 8z amount requires one or more transcribed type-and-amount descriptions.' });
  }
  if (facts.line8zDescriptions.status === 'reported' && line8z?.status !== 'reported') {
    context.addIssue({ code: 'custom', path: ['line8zDescriptions'], message: 'Schedule 1 line 8z descriptions require the line 8z amount to be reported.' });
  }
  if (facts.line8zDescriptions.status === 'reported' && line8z?.status === 'reported') {
    const detailTotal = facts.line8zDescriptions.entries.reduce((sum, entry) => sum + BigInt(entry.amountDollars), 0n);
    if (detailTotal !== BigInt(line8z.amountDollars)) {
      context.addIssue({ code: 'custom', path: ['line8zDescriptions'], message: 'The transcribed Schedule 1 line 8z descriptions must add to the reported line 8z amount.' });
    }
  }
  const line24z = facts.reportedLineAdjustments['24z'];
  if (facts.line24zDescriptions.status === 'blank' && line24z?.status === 'reported' && line24z.amountDollars !== 0) {
    context.addIssue({ code: 'custom', path: ['line24zDescriptions'], message: 'A reported nonzero Schedule 1 line 24z amount requires one or more transcribed adjustment type-and-amount descriptions.' });
  }
  if (facts.line24zDescriptions.status === 'reported' && line24z?.status !== 'reported') {
    context.addIssue({ code: 'custom', path: ['line24zDescriptions'], message: 'Schedule 1 line 24z descriptions require the line 24z amount to be reported.' });
  }
  if (facts.line24zDescriptions.status === 'reported' && line24z?.status === 'reported') {
    const detailTotal = facts.line24zDescriptions.entries.reduce((sum, entry) => sum + BigInt(entry.amountDollars), 0n);
    if (detailTotal !== BigInt(line24z.amountDollars)) {
      context.addIssue({ code: 'custom', path: ['line24zDescriptions'], message: 'The transcribed Schedule 1 line 24z descriptions must add to the reported line 24z amount.' });
    }
  }
}));

const currentFactsSchema = z.object({
  schemaVersion: z.literal(PHASE3_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION),
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  recipient: recipientSchema,
  reportedLineAmounts: reportedLineAmountsSchema,
  reportedLineAdjustments: reportedLineAmountsSchema,
  form1099KErrorOrPersonalLossAmount: form1099KErrorOrPersonalLossAmountSchema,
  line2bAgreementDate: agreementDateSchema,
  line4FormIndicators: line4IndicatorsSchema,
  line7UnemploymentRepaymentIndicator: line7UnemploymentRepaymentSchema,
  line8zDescriptions: line8zDescriptionsSchema,
  line14MovingExpenseIndicator: line14StorageOnlySchema,
  line19bRecipientSsnStatus: line19bRecipientSsnStatusSchema,
  line19cAgreementDate: agreementDateSchema,
  line20MfsLivedApartIndicator: line20MfsSchema,
  line24zDescriptions: line24zDescriptionsSchema,
}).strict().superRefine((facts, context) => {
  const legacyFacts: Record<string, unknown> = { ...facts, schemaVersion: LEGACY_SCHEDULE1_PART_I_REPORTED_FACTS_V3_VERSION };
  delete legacyFacts.form1099KErrorOrPersonalLossAmount;
  delete legacyFacts.line7UnemploymentRepaymentIndicator;
  if (facts.taxYear === 2024) {
    legacyFacts.line14MovingExpenseIndicator = { formLayout: 'no_storage_only_checkbox_2024' };
  } else {
    const line14 = facts.line14MovingExpenseIndicator;
    legacyFacts.line14MovingExpenseIndicator = {
      formLayout: 'storage_only_checkbox_2025_2026',
      storageOnly: 'storageOnly' in line14 ? line14.storageOnly : { status: 'unresolved' },
    };
  }
  const legacyResult = legacyV3FactsSchema.safeParse(legacyFacts);
  if (!legacyResult.success) {
    for (const issue of legacyResult.error.issues) {
      context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
  }

  const expectedLine14Layout = facts.taxYear === 2024 ? 'no_storage_only_checkbox_2024'
    : facts.taxYear === 2025 ? 'storage_only_checkbox_2025' : 'storage_only_checkbox_2026_draft';
  if (facts.line14MovingExpenseIndicator.formLayout !== expectedLine14Layout) {
    context.addIssue({ code: 'custom', path: ['line14MovingExpenseIndicator', 'formLayout'], message: `The retained ${facts.taxYear} Schedule 1 line 14 form layout does not match its storage-only checkbox and eligible mover text.` });
  }

  const expectedLine7Layout = facts.taxYear === 2024 ? 'no_repaid_overpayment_checkbox_2024'
    : facts.taxYear === 2025 ? 'repaid_overpayment_checkbox_2025' : 'repaid_overpayment_checkbox_2026_draft';
  if (facts.line7UnemploymentRepaymentIndicator.formLayout !== expectedLine7Layout) {
    context.addIssue({ code: 'custom', path: ['line7UnemploymentRepaymentIndicator', 'formLayout'], message: `The retained ${facts.taxYear} Schedule 1 line 7 form layout does not match its unemployment overpayment checkbox.` });
  }
  if (facts.line7UnemploymentRepaymentIndicator.formLayout !== 'no_repaid_overpayment_checkbox_2024'
    && facts.line7UnemploymentRepaymentIndicator.repaidOverpayment.status === 'observed'
    && facts.line7UnemploymentRepaymentIndicator.repaidOverpayment.checked
    && facts.reportedLineAmounts['7']?.status !== 'reported') {
    context.addIssue({ code: 'custom', path: ['line7UnemploymentRepaymentIndicator'], message: 'A checked Schedule 1 line 7 unemployment-repayment checkbox requires its associated line 7 amount to be reported.' });
  }
});

export const schedule1PartIReportedFactsSchema = addAmountLineCatalogRefinement(currentFactsSchema);
export const schedule1PartILegacyReportedFactsSchema = addAmountLineCatalogRefinement(legacyV1FactsSchema);
export const schedule1PartIPersistedReportedFactsSchema = z.union([
  schedule1PartIReportedFactsSchema,
  legacyV3FactsSchema,
  legacyV2FactsSchema,
  schedule1PartILegacyReportedFactsSchema,
]);

export type Schedule1PartIReportedFacts = z.infer<typeof currentFactsSchema>;
export type StoredSchedule1PartIReportedFacts = z.infer<typeof schedule1PartIPersistedReportedFactsSchema>;
export type Schedule1PartILineValue = z.infer<typeof lineEntrySchema>;

export function createSchedule1PartIUnresolvedFacts(
  taxYear: Schedule1TaxYear,
  recipient: Schedule1PartIReportedFacts['recipient'] = 'unresolved',
): Schedule1PartIReportedFacts {
  return {
    schemaVersion: PHASE3_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION,
    taxYear,
    recipient,
    reportedLineAmounts: Object.fromEntries(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear].amountLines.map((line) => [line, {
      status: 'unresolved',
      amountDollars: null,
    } satisfies Schedule1PartILineValue])),
    form1099KErrorOrPersonalLossAmount: { status: 'unresolved', amountDollars: null },
    reportedLineAdjustments: Object.fromEntries(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[taxYear].adjustmentLines.map((line) => [line, {
      status: 'unresolved',
      amountDollars: null,
    } satisfies Schedule1PartILineValue])),
    line2bAgreementDate: { status: 'unresolved', date: null },
    line4FormIndicators: taxYear === 2024
      ? { formLayout: 'no_form_check_boxes_2024' }
      : { formLayout: 'form_check_boxes_2025_2026', form4797: { status: 'unresolved' }, form4684: { status: 'unresolved' } },
    line7UnemploymentRepaymentIndicator: taxYear === 2024
      ? { formLayout: 'no_repaid_overpayment_checkbox_2024' }
      : taxYear === 2025
        ? { formLayout: 'repaid_overpayment_checkbox_2025', repaidOverpayment: { status: 'unresolved' } }
        : { formLayout: 'repaid_overpayment_checkbox_2026_draft', repaidOverpayment: { status: 'unresolved' } },
    line8zDescriptions: { status: 'unresolved', entries: [] },
    line14MovingExpenseIndicator: taxYear === 2024
      ? { formLayout: 'no_storage_only_checkbox_2024' }
      : taxYear === 2025
        ? { formLayout: 'storage_only_checkbox_2025', storageOnly: { status: 'unresolved' } }
        : { formLayout: 'storage_only_checkbox_2026_draft', storageOnly: { status: 'unresolved' } },
    line19bRecipientSsnStatus: { status: 'unresolved' },
    line19cAgreementDate: { status: 'unresolved', date: null },
    line20MfsLivedApartIndicator: taxYear === 2024
      ? { formLayout: 'no_mfs_lived_apart_checkbox_2024' }
      : { formLayout: 'mfs_lived_apart_checkbox_2025_2026', livedApartAllYear: { status: 'unresolved' } },
    line24zDescriptions: { status: 'unresolved', entries: [] },
  };
}

export function upgradeSchedule1PartIStoredFacts(facts: StoredSchedule1PartIReportedFacts): Schedule1PartIReportedFacts {
  if (facts.schemaVersion === PHASE3_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION) return facts;
  const v1 = facts.schemaVersion === LEGACY_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION;
  const legacyV3Facts = facts.schemaVersion === LEGACY_SCHEDULE1_PART_I_REPORTED_FACTS_V3_VERSION ? facts : null;
  const legacyV3StorageOnly = legacyV3Facts?.line14MovingExpenseIndicator.formLayout === 'storage_only_checkbox_2025_2026'
    ? legacyV3Facts.line14MovingExpenseIndicator.storageOnly
    : { status: 'unresolved' as const };
  const partIFacts = v1 ? {
    line2bAgreementDate: { status: 'unresolved' as const, date: null },
    line4FormIndicators: facts.taxYear === 2024
      ? { formLayout: 'no_form_check_boxes_2024' as const }
      : { formLayout: 'form_check_boxes_2025_2026' as const, form4797: { status: 'unresolved' as const }, form4684: { status: 'unresolved' as const } },
    line8zDescriptions: { status: 'unresolved' as const, entries: [] as never[] },
  } : {
    line2bAgreementDate: facts.line2bAgreementDate,
    line4FormIndicators: facts.line4FormIndicators,
    line8zDescriptions: facts.line8zDescriptions,
  };
  return {
    schemaVersion: PHASE3_SCHEDULE1_PART_I_REPORTED_FACTS_VERSION,
    taxYear: facts.taxYear,
    recipient: facts.recipient,
    reportedLineAmounts: facts.reportedLineAmounts,
    form1099KErrorOrPersonalLossAmount: { status: 'unresolved', amountDollars: null },
    ...partIFacts,
    reportedLineAdjustments: legacyV3Facts
      ? legacyV3Facts.reportedLineAdjustments
      : Object.fromEntries(SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[facts.taxYear].adjustmentLines.map((line) => [line, { status: 'unresolved', amountDollars: null }])),
    line7UnemploymentRepaymentIndicator: facts.taxYear === 2024
      ? { formLayout: 'no_repaid_overpayment_checkbox_2024' }
      : facts.taxYear === 2025
        ? { formLayout: 'repaid_overpayment_checkbox_2025', repaidOverpayment: { status: 'unresolved' } }
        : { formLayout: 'repaid_overpayment_checkbox_2026_draft', repaidOverpayment: { status: 'unresolved' } },
    line14MovingExpenseIndicator: facts.taxYear === 2024
      ? { formLayout: 'no_storage_only_checkbox_2024' }
      : facts.taxYear === 2025
        ? { formLayout: 'storage_only_checkbox_2025', storageOnly: legacyV3StorageOnly }
        : { formLayout: 'storage_only_checkbox_2026_draft', storageOnly: legacyV3StorageOnly },
    line19bRecipientSsnStatus: legacyV3Facts ? legacyV3Facts.line19bRecipientSsnStatus : { status: 'unresolved' },
    line19cAgreementDate: legacyV3Facts ? legacyV3Facts.line19cAgreementDate : { status: 'unresolved', date: null },
    line20MfsLivedApartIndicator: legacyV3Facts ? legacyV3Facts.line20MfsLivedApartIndicator : facts.taxYear === 2024
      ? { formLayout: 'no_mfs_lived_apart_checkbox_2024' }
      : { formLayout: 'mfs_lived_apart_checkbox_2025_2026', livedApartAllYear: { status: 'unresolved' } },
    line24zDescriptions: legacyV3Facts ? legacyV3Facts.line24zDescriptions : { status: 'unresolved', entries: [] },
  };
}

export type Schedule1PartIReportedFactsAssessment = {
  readonly status: 'needs_review';
  readonly taxYear: Schedule1TaxYear;
  readonly sourceState: Schedule1SourceState;
  readonly authority: Schedule1FormAuthority;
  readonly facts: Schedule1PartIReportedFacts;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly additionalIncomeCents: null;
  readonly adjustedGrossIncomeCents: null;
};

export function assessSchedule1PartIReportedFacts(input: unknown): Schedule1PartIReportedFactsAssessment | {
  readonly status: 'invalid';
  readonly calculationPermitted: false;
  readonly issues: z.ZodIssue[];
} {
  const parsed = schedule1PartIReportedFactsSchema.safeParse(input);
  if (!parsed.success) return { status: 'invalid', calculationPermitted: false, issues: parsed.error.issues };
  const facts = parsed.data;
  return {
    status: 'needs_review',
    taxYear: facts.taxYear,
    sourceState: SCHEDULE1_PART_I_REPORTED_LINE_CATALOG[facts.taxYear].sourceState,
    authority: SCHEDULE1_FORM_AUTHORITIES[facts.taxYear],
    facts,
    calculationPermitted: false,
    verifiedFactCount: 0,
    additionalIncomeCents: null,
    adjustedGrossIncomeCents: null,
  };
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const objectValue = value as Record<string, unknown>;
  return `{${Object.keys(objectValue).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(objectValue[key])}`).join(',')}}`;
}

export function schedule1PartIReportedFactsDigest(input: {
  readonly taxProfileId: string;
  readonly sourceDocumentSha256: string;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly facts: StoredSchedule1PartIReportedFacts;
}): string {
  return createHash('sha256').update(canonicalJson({
    contract: input.facts.schemaVersion,
    taxProfileId: input.taxProfileId,
    sourceDocumentSha256: input.sourceDocumentSha256,
    sourcePageStart: input.sourcePageStart,
    sourcePageEnd: input.sourcePageEnd,
    facts: input.facts,
  })).digest('hex');
}
