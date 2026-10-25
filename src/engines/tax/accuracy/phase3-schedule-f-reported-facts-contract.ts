import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  SCHEDULE_F_INVENTORY_VALUATION_METHODS,
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1,
} from './phase3-schedule-f-reported-facts-versions';

export {
  SCHEDULE_F_INVENTORY_VALUATION_METHODS,
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1,
  type ScheduleFInventoryValuationMethod,
} from './phase3-schedule-f-reported-facts-versions';

const SCHEDULE_F_COMMON_AMOUNT_LINES = [
  '1a', '1b', '1c', '2', '3a', '3b', '4a', '4b', '5a', '5b', '5c',
  '6a', '6b', '6d', '7', '8', '9',
  '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
  '21a', '21b', '22', '23', '24a', '24b', '25', '26', '27', '28', '29', '30', '31',
  '32a', '32b', '32c', '32d', '32e', '32f', '33', '34',
  '37', '38a', '38b', '39a', '39b', '40a', '40b', '40c', '41', '42', '43', '44', '45', '46', '47', '48', '49', '50',
] as const;

const SCHEDULE_F_2026_AMOUNT_LINES = [
  ...SCHEDULE_F_COMMON_AMOUNT_LINES.slice(0, SCHEDULE_F_COMMON_AMOUNT_LINES.indexOf('21b') + 1),
  '21c',
  ...SCHEDULE_F_COMMON_AMOUNT_LINES.slice(SCHEDULE_F_COMMON_AMOUNT_LINES.indexOf('21b') + 1),
] as const;

const SCHEDULE_F_CASH_METHOD_ONLY_LINES = ['1a', '1b', '1c', '2', '3a', '3b', '4a', '4b', '5a', '5b', '5c', '6a', '6b', '6d', '7', '8'] as const;
const SCHEDULE_F_ACCRUAL_METHOD_ONLY_LINES = ['37', '38a', '38b', '39a', '39b', '40a', '40b', '40c', '41', '42', '43', '44', '45', '46', '47', '48', '49', '50'] as const;

type ScheduleFTaxYear = 2024 | 2025 | 2026;
type ScheduleFSourceState = 'final_form' | 'draft_only';

interface ScheduleFFormAuthority {
  readonly formUrl: string;
  readonly formSha256: string;
  readonly instructionsUrl: string;
  readonly instructionsSha256: string;
  readonly sourceState: ScheduleFSourceState;
  readonly retrievedAt: string;
}

export const SCHEDULE_F_FORM_AUTHORITIES: Readonly<Record<ScheduleFTaxYear, ScheduleFFormAuthority>> = {
  2024: {
    formUrl: 'https://www.irs.gov/pub/irs-prior/f1040sf--2024.pdf',
    formSha256: '4ba210ab59eb6599663d8efe834a3b55240050268ba323c221ba4fec61a0e511',
    instructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1040sf--2024.pdf',
    instructionsSha256: '881a31e220101042a0b2c04a727aec7d246f5ea7404a4d232d3c82f7d978f486',
    sourceState: 'final_form',
    retrievedAt: '2026-10-24',
  },
  2025: {
    formUrl: 'https://www.irs.gov/pub/irs-prior/f1040sf--2025.pdf',
    formSha256: 'c6f7f19e1a4f5729515b2ac4604a06e0c2215043fdf94ad0f914f76396d7ec09',
    instructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1040sf--2025.pdf',
    instructionsSha256: '857bfefc9895a944b2f0094f229a59ab49e8a7395b9fad18ce85387a2e65ece2',
    sourceState: 'final_form',
    retrievedAt: '2026-10-08',
  },
  2026: {
    formUrl: 'https://www.irs.gov/pub/irs-dft/f1040sf--dft.pdf',
    formSha256: 'a8e1d7845b56c8aab175a5b721993569b74f9e850c24874ff6a739174d94bcc7',
    instructionsUrl: 'https://www.irs.gov/pub/irs-dft/i1040sf--dft.pdf',
    instructionsSha256: 'f36a2d5dcc15560c9570531d3af7c6e7101c224a1b2b5c4bf9d34f656c823e0d',
    sourceState: 'draft_only',
    retrievedAt: '2026-10-24',
  },
};

export const SCHEDULE_F_REPORTED_LINE_CATALOG: Readonly<Record<ScheduleFTaxYear, {
  readonly sourceState: ScheduleFSourceState;
  readonly amountLines: readonly string[];
  readonly cashMethodOnlyLines: readonly string[];
  readonly accrualMethodOnlyLines: readonly string[];
  readonly vehicleLoanInterestLine: '21b' | null;
  readonly otherInterestLine: '21b' | '21c';
}>> = {
  2024: {
    sourceState: 'final_form',
    amountLines: SCHEDULE_F_COMMON_AMOUNT_LINES,
    cashMethodOnlyLines: SCHEDULE_F_CASH_METHOD_ONLY_LINES,
    accrualMethodOnlyLines: SCHEDULE_F_ACCRUAL_METHOD_ONLY_LINES,
    vehicleLoanInterestLine: null,
    otherInterestLine: '21b',
  },
  2025: {
    sourceState: 'final_form',
    amountLines: SCHEDULE_F_COMMON_AMOUNT_LINES,
    cashMethodOnlyLines: SCHEDULE_F_CASH_METHOD_ONLY_LINES,
    accrualMethodOnlyLines: SCHEDULE_F_ACCRUAL_METHOD_ONLY_LINES,
    vehicleLoanInterestLine: null,
    otherInterestLine: '21b',
  },
  2026: {
    sourceState: 'draft_only',
    amountLines: SCHEDULE_F_2026_AMOUNT_LINES,
    cashMethodOnlyLines: SCHEDULE_F_CASH_METHOD_ONLY_LINES,
    accrualMethodOnlyLines: SCHEDULE_F_ACCRUAL_METHOD_ONLY_LINES,
    vehicleLoanInterestLine: '21b',
    otherInterestLine: '21c',
  },
};

const lineEntrySchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), amountDollars: z.number().int().safe() }).strict(),
  z.object({ status: z.literal('blank'), amountDollars: z.null() }).strict(),
  z.object({ status: z.literal('not_applicable'), amountDollars: z.null() }).strict(),
  z.object({ status: z.literal('unresolved'), amountDollars: z.null() }).strict(),
]);

const otherExpenseDescriptionSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), description: z.string().trim().min(1).max(255) }).strict(),
  z.object({ status: z.literal('blank'), description: z.null() }).strict(),
  z.object({ status: z.literal('unresolved'), description: z.null() }).strict(),
]);

const line32DescriptionSchema = z.object({
  '32a': otherExpenseDescriptionSchema,
  '32b': otherExpenseDescriptionSchema,
  '32c': otherExpenseDescriptionSchema,
  '32d': otherExpenseDescriptionSchema,
  '32e': otherExpenseDescriptionSchema,
  '32f': otherExpenseDescriptionSchema,
}).strict();

const reportedFactsFieldsSchema = z.object({
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  farmActivityId: z.uuid(),
  farmActivityName: z.string().trim().min(1).max(255),
  recipient: z.enum(['primary', 'spouse', 'unresolved']),
  principalCropOrActivity: z.string().trim().max(255).nullable(),
  principalActivityCode: z.string().regex(/^\d{6}$/).nullable(),
  accountingMethod: z.enum(['cash', 'accrual']),
  materialParticipation: z.enum(['yes', 'no', 'unresolved']),
  required1099Payments: z.enum(['yes', 'no', 'unresolved']),
  required1099Filing: z.enum(['yes', 'no', 'not_applicable', 'unresolved']),
  cropInsuranceDeferralElection: z.enum(['checked', 'unchecked', 'not_applicable', 'unresolved']),
  investmentAtRisk: z.enum(['all', 'some', 'blank', 'unresolved']),
  reportedLineAmounts: z.record(z.string(), lineEntrySchema),
  line32Descriptions: line32DescriptionSchema,
}).strict();

const legacyReportedFactsSchema = reportedFactsFieldsSchema.extend({
  schemaVersion: z.literal(SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1),
}).strict();

const currentReportedFactsSchema = reportedFactsFieldsSchema.extend({
  schemaVersion: z.literal(SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION),
  inventoryValuationMethod: z.enum(SCHEDULE_F_INVENTORY_VALUATION_METHODS),
}).strict();

export const scheduleFReportedFactsSchema = z.union([legacyReportedFactsSchema, currentReportedFactsSchema]).superRefine((facts, context) => {
  const catalog = SCHEDULE_F_REPORTED_LINE_CATALOG[facts.taxYear];
  const expected = new Set(catalog.amountLines);
  const actual = Object.keys(facts.reportedLineAmounts);
  for (const line of catalog.amountLines) {
    if (!Object.prototype.hasOwnProperty.call(facts.reportedLineAmounts, line)) {
      context.addIssue({ code: 'custom', path: ['reportedLineAmounts', line], message: 'Every Schedule F amount line must be recorded as reported, blank, not applicable, or unresolved.' });
    }
  }
  for (const line of actual) {
    if (!expected.has(line as (typeof catalog.amountLines)[number])) {
      context.addIssue({ code: 'custom', path: ['reportedLineAmounts', line], message: `Line ${line} is not part of the retained Schedule F form for this tax year.` });
    }
  }

  const methodOnlyLines = facts.accountingMethod === 'cash'
    ? catalog.accrualMethodOnlyLines
    : catalog.cashMethodOnlyLines;
  const methodOnlyLineSet = new Set(methodOnlyLines);
  for (const line of methodOnlyLines) {
    if (facts.reportedLineAmounts[line]?.status !== 'not_applicable') {
      context.addIssue({ code: 'custom', path: ['reportedLineAmounts', line], message: `Schedule F line ${line} must be explicitly marked not applicable for the selected accounting method.` });
    }
  }
  for (const line of catalog.amountLines) {
    if (!methodOnlyLineSet.has(line) && facts.reportedLineAmounts[line]?.status === 'not_applicable') {
      context.addIssue({ code: 'custom', path: ['reportedLineAmounts', line], message: `Schedule F line ${line} is part of the selected accounting method and cannot be marked not applicable.` });
    }
  }

  const deferralStatus = facts.accountingMethod === 'cash'
    ? ['checked', 'unchecked', 'unresolved'].includes(facts.cropInsuranceDeferralElection)
    : facts.cropInsuranceDeferralElection === 'not_applicable';
  if (!deferralStatus) {
    context.addIssue({ code: 'custom', path: ['cropInsuranceDeferralElection'], message: 'The crop-insurance deferral checkbox must match the cash or accrual form section.' });
  }

  if (facts.schemaVersion === SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION) {
    if (facts.accountingMethod === 'cash' && facts.inventoryValuationMethod !== 'not_applicable') {
      context.addIssue({ code: 'custom', path: ['inventoryValuationMethod'], message: 'Inventory valuation is not applicable to the cash-method Schedule F.' });
    }
    if (facts.accountingMethod === 'accrual' && facts.inventoryValuationMethod === 'not_applicable') {
      context.addIssue({ code: 'custom', path: ['inventoryValuationMethod'], message: 'Accrual Schedule F must identify the inventory method or preserve it as unresolved.' });
    }
  }
});

export type CurrentScheduleFReportedFacts = z.infer<typeof currentReportedFactsSchema>;
export type LegacyScheduleFReportedFacts = z.infer<typeof legacyReportedFactsSchema>;
export type ScheduleFReportedFacts = CurrentScheduleFReportedFacts | LegacyScheduleFReportedFacts;

export type ScheduleFReportedFactsReview = {
  readonly status: 'needs_review';
  readonly taxYear: ScheduleFTaxYear;
  readonly sourceState: ScheduleFSourceState;
  readonly authority: ScheduleFFormAuthority;
  readonly facts: ScheduleFReportedFacts;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly taxCents: null;
  readonly refundCents: null;
  readonly balanceDueCents: null;
};

export function assessScheduleFReportedFacts(input: unknown): ScheduleFReportedFactsReview | {
  readonly status: 'invalid';
  readonly calculationPermitted: false;
  readonly issues: z.ZodIssue[];
} {
  const parsed = scheduleFReportedFactsSchema.safeParse(input);
  if (!parsed.success) {
    return { status: 'invalid', calculationPermitted: false, issues: parsed.error.issues };
  }

  const facts = parsed.data;
  return {
    status: 'needs_review',
    taxYear: facts.taxYear,
    sourceState: SCHEDULE_F_REPORTED_LINE_CATALOG[facts.taxYear].sourceState,
    authority: SCHEDULE_F_FORM_AUTHORITIES[facts.taxYear],
    facts,
    calculationPermitted: false,
    verifiedFactCount: 0,
    taxCents: null,
    refundCents: null,
    balanceDueCents: null,
  };
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const objectValue = value as Record<string, unknown>;
  return `{${Object.keys(objectValue).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(objectValue[key])}`).join(',')}}`;
}

export function scheduleFReportedFactsDigest(input: {
  readonly taxProfileId: string;
  readonly sourceDocumentSha256: string;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly facts: ScheduleFReportedFacts;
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
