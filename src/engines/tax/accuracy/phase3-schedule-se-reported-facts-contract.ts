import { createHash } from 'node:crypto';
import { z } from 'zod';

export const PHASE3_SCHEDULE_SE_REPORTED_FACTS_VERSION = 'schedule-se-reported-facts-v1' as const;

export type ScheduleSETaxYear = 2024 | 2025 | 2026;
export type ScheduleSESourceState = 'final_form' | 'draft_only';

export interface ScheduleSEFormAuthority {
  readonly formUrl: string;
  readonly formSha256: string;
  readonly instructionsUrl: string;
  readonly instructionsSha256: string;
  readonly sourceState: ScheduleSESourceState;
  readonly retrievedAt: string;
}

export const SCHEDULE_SE_FORM_AUTHORITIES: Readonly<Record<ScheduleSETaxYear, ScheduleSEFormAuthority>> = {
  2024: {
    formUrl: 'https://www.irs.gov/pub/irs-prior/f1040sse--2024.pdf',
    formSha256: 'ac8ba97e554b67275d0e888d709e0ecadc9b45634c52cd934fa9bdcfd15179b0',
    instructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1040sse--2024.pdf',
    instructionsSha256: '8cc5629c3032491e06b72c968f7dae958e1473d744d7f0a8fd808c71cda7a30b',
    sourceState: 'final_form',
    retrievedAt: '2026-10-24',
  },
  2025: {
    formUrl: 'https://www.irs.gov/pub/irs-prior/f1040sse--2025.pdf',
    formSha256: '05bc2b3e1dfca65d8c6fc6d652af4fa3736e953c6575d6e9f82590484677d347',
    instructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1040sse--2025.pdf',
    instructionsSha256: 'ea9e3120706f9d5e21ce1c6cbec256b5e2e2bf02c44759773d9236462cf4d800',
    sourceState: 'final_form',
    retrievedAt: '2026-10-24',
  },
  2026: {
    formUrl: 'https://www.irs.gov/pub/irs-dft/f1040sse--dft.pdf',
    formSha256: 'a59fa5dcf2f0a8a5a71c46aa3837e9e8e605eeecc0a666bcb784a368900d141c',
    instructionsUrl: 'https://www.irs.gov/pub/irs-dft/i1040sse--dft.pdf',
    instructionsSha256: '8c6b42b7d5852813bd03030c05afcd7d3126f3271a463ed007918165a0e388d3',
    sourceState: 'draft_only',
    retrievedAt: '2026-10-24',
  },
};

const amountLines = [
  '1a', '1b', '2', '3', '4a', '4b', '4c', '5a', '5b', '6',
  '8a', '8b', '8c', '8d', '9', '10', '11', '12', '13', '15', '16', '17',
] as const;

export const SCHEDULE_SE_REPORTED_LINE_CATALOG: Readonly<Record<ScheduleSETaxYear, {
  readonly sourceState: ScheduleSESourceState;
  readonly amountLines: readonly string[];
  readonly printedLine7WageBaseDollars: number;
  readonly printedLine14OptionalMethodLimitDollars: number;
}>> = {
  2024: {
    sourceState: 'final_form',
    amountLines,
    printedLine7WageBaseDollars: 168_600,
    printedLine14OptionalMethodLimitDollars: 6_920,
  },
  2025: {
    sourceState: 'final_form',
    amountLines,
    printedLine7WageBaseDollars: 176_100,
    printedLine14OptionalMethodLimitDollars: 7_240,
  },
  2026: {
    sourceState: 'draft_only',
    amountLines,
    printedLine7WageBaseDollars: 184_500,
    printedLine14OptionalMethodLimitDollars: 7_560,
  },
};

const lineEntrySchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), amountDollars: z.number().int().safe() }).strict(),
  z.object({ status: z.literal('blank'), amountDollars: z.null() }).strict(),
  z.object({ status: z.literal('skipped'), amountDollars: z.null() }).strict(),
  z.object({ status: z.literal('unresolved'), amountDollars: z.null() }).strict(),
]);

const optionalMethodSchema = z.enum(['elected', 'not_elected', 'unresolved']);

const factsSchema = z.object({
  schemaVersion: z.literal(PHASE3_SCHEDULE_SE_REPORTED_FACTS_VERSION),
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  recipient: z.enum(['primary', 'spouse', 'unresolved']),
  form4361Exception: z.enum(['checked', 'unchecked', 'unresolved']),
  farmOptionalMethod: optionalMethodSchema,
  nonfarmOptionalMethod: optionalMethodSchema,
  reportedLineAmounts: z.record(z.string(), lineEntrySchema),
}).strict();

export const scheduleSEReportedFactsSchema = factsSchema.superRefine((facts, context) => {
  const catalog = SCHEDULE_SE_REPORTED_LINE_CATALOG[facts.taxYear];
  const expected = new Set(catalog.amountLines);
  const actual = Object.keys(facts.reportedLineAmounts);
  for (const line of catalog.amountLines) {
    if (!Object.prototype.hasOwnProperty.call(facts.reportedLineAmounts, line)) {
      context.addIssue({ code: 'custom', path: ['reportedLineAmounts', line], message: 'Every Schedule SE amount line must be reported, blank, skipped by its instructions, or unresolved.' });
    }
  }
  for (const line of actual) {
    if (!expected.has(line as (typeof catalog.amountLines)[number])) {
      context.addIssue({ code: 'custom', path: ['reportedLineAmounts', line], message: `Line ${line} is not a taxpayer-entered amount line on the retained Schedule SE for this year.` });
    }
  }

  const lines = facts.reportedLineAmounts;
  const farmSkipped = lines['1a']?.status === 'skipped' && lines['1b']?.status === 'skipped';
  const nonfarmSkipped = lines['2']?.status === 'skipped';
  if (facts.farmOptionalMethod === 'elected' && !farmSkipped) {
    context.addIssue({ code: 'custom', path: ['reportedLineAmounts', '1a'], message: 'When the farm optional method is reported as elected, Schedule SE lines 1a and 1b must be marked skipped as directed by the form.' });
  }
  if (facts.farmOptionalMethod === 'not_elected' && (lines['1a']?.status === 'skipped' || lines['1b']?.status === 'skipped')) {
    context.addIssue({ code: 'custom', path: ['reportedLineAmounts', '1a'], message: 'Schedule SE lines 1a and 1b cannot be marked skipped when the farm optional method is reported as not elected.' });
  }
  if (facts.nonfarmOptionalMethod === 'elected' && !nonfarmSkipped) {
    context.addIssue({ code: 'custom', path: ['reportedLineAmounts', '2'], message: 'When the nonfarm optional method is reported as elected, Schedule SE line 2 must be marked skipped as directed by the form.' });
  }
  if (facts.nonfarmOptionalMethod === 'not_elected' && nonfarmSkipped) {
    context.addIssue({ code: 'custom', path: ['reportedLineAmounts', '2'], message: 'Schedule SE line 2 cannot be marked skipped when the nonfarm optional method is reported as not elected.' });
  }
  for (const [method, line] of [['farmOptionalMethod', '15'], ['nonfarmOptionalMethod', '17']] as const) {
    const election = facts[method];
    const value = lines[line];
    if (election === 'elected' && value?.status !== 'reported') {
      context.addIssue({ code: 'custom', path: ['reportedLineAmounts', line], message: `Line ${line} must be explicitly reported when ${method === 'farmOptionalMethod' ? 'the farm' : 'the nonfarm'} optional method is reported as elected.` });
    }
    if (election === 'not_elected' && value?.status === 'reported' && value.amountDollars !== null && value.amountDollars > 0) {
      context.addIssue({ code: 'custom', path: ['reportedLineAmounts', line], message: `Line ${line} cannot show positive optional-method earnings when that method is reported as not elected.` });
    }
  }
  if ((facts.farmOptionalMethod === 'elected' || facts.nonfarmOptionalMethod === 'elected')
    && lines['4b']?.status !== 'reported') {
    context.addIssue({ code: 'custom', path: ['reportedLineAmounts', '4b'], message: 'Line 4b must be explicitly reported when either optional method is reported as elected.' });
  }
});

export type ScheduleSEReportedFacts = z.infer<typeof factsSchema>;
export type ScheduleSEReportedLineValue = z.infer<typeof lineEntrySchema>;

export function createScheduleSEUnresolvedFacts(
  taxYear: ScheduleSETaxYear,
  recipient: ScheduleSEReportedFacts['recipient'] = 'unresolved',
): ScheduleSEReportedFacts {
  return {
    schemaVersion: PHASE3_SCHEDULE_SE_REPORTED_FACTS_VERSION,
    taxYear,
    recipient,
    form4361Exception: 'unresolved',
    farmOptionalMethod: 'unresolved',
    nonfarmOptionalMethod: 'unresolved',
    reportedLineAmounts: Object.fromEntries(SCHEDULE_SE_REPORTED_LINE_CATALOG[taxYear].amountLines.map((line) => [line, {
      status: 'unresolved',
      amountDollars: null,
    } satisfies ScheduleSEReportedLineValue])),
  };
}

export type ScheduleSEReportedFactsAssessment = {
  readonly status: 'needs_review';
  readonly taxYear: ScheduleSETaxYear;
  readonly sourceState: ScheduleSESourceState;
  readonly authority: ScheduleSEFormAuthority;
  readonly facts: ScheduleSEReportedFacts;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly taxCents: null;
  readonly refundCents: null;
  readonly balanceDueCents: null;
};

export function assessScheduleSEReportedFacts(input: unknown): ScheduleSEReportedFactsAssessment | {
  readonly status: 'invalid';
  readonly calculationPermitted: false;
  readonly issues: z.ZodIssue[];
} {
  const parsed = scheduleSEReportedFactsSchema.safeParse(input);
  if (!parsed.success) return { status: 'invalid', calculationPermitted: false, issues: parsed.error.issues };
  const facts = parsed.data;
  return {
    status: 'needs_review',
    taxYear: facts.taxYear,
    sourceState: SCHEDULE_SE_REPORTED_LINE_CATALOG[facts.taxYear].sourceState,
    authority: SCHEDULE_SE_FORM_AUTHORITIES[facts.taxYear],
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

export function scheduleSEReportedFactsDigest(input: {
  readonly taxProfileId: string;
  readonly sourceDocumentSha256: string;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly facts: ScheduleSEReportedFacts;
}): string {
  return createHash('sha256').update(canonicalJson({
    contract: PHASE3_SCHEDULE_SE_REPORTED_FACTS_VERSION,
    taxProfileId: input.taxProfileId,
    sourceDocumentSha256: input.sourceDocumentSha256,
    sourcePageStart: input.sourcePageStart,
    sourcePageEnd: input.sourcePageEnd,
    facts: input.facts,
  })).digest('hex');
}
