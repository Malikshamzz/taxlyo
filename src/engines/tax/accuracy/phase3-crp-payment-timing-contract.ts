import { createHash } from 'node:crypto';
import { z } from 'zod';

export const PHASE3_CRP_PAYMENT_TIMING_VERSION = 'phase3-crp-payment-timing-v1' as const;
export type CrpPaymentTimingTaxYear = 2024 | 2025 | 2026;

export const PHASE3_CRP_PAYMENT_TIMING_AUTHORITIES = {
  2024: {
    sourceState: 'final_form',
    scheduleSeFormUrl: 'https://www.irs.gov/pub/irs-prior/f1040sse--2024.pdf',
    scheduleSeInstructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1040sse--2024.pdf',
    scheduleSeInstructionsSha256: '8cc5629c3032491e06b72c968f7dae958e1473d744d7f0a8fd808c71cda7a30b',
    scheduleFInstructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1040sf--2024.pdf',
    k1PartnerInstructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1065sk1--2024.pdf',
  },
  2025: {
    sourceState: 'final_form',
    scheduleSeFormUrl: 'https://www.irs.gov/pub/irs-prior/f1040sse--2025.pdf',
    scheduleSeInstructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1040sse--2025.pdf',
    scheduleSeInstructionsSha256: 'ea9e3120706f9d5e21ce1c6cbec256b5e2e2bf02c44759773d9236462cf4d800',
    scheduleFInstructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1040sf--2025.pdf',
    k1PartnerInstructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1065sk1--2025.pdf',
  },
  2026: {
    sourceState: 'draft_only',
    scheduleSeFormUrl: 'https://www.irs.gov/pub/irs-dft/f1040sse--dft.pdf',
    scheduleSeInstructionsUrl: 'https://www.irs.gov/pub/irs-dft/i1040sse--dft.pdf',
    scheduleSeInstructionsSha256: '8c6b42b7d5852813bd03030c05afcd7d3126f3271a463ed007918165a0e388d3',
    scheduleFInstructionsUrl: 'https://www.irs.gov/pub/irs-dft/i1040sf--dft.pdf',
    k1PartnerInstructionsUrl: null,
  },
} as const;

const sourceInputSchema = z.object({
  documentId: z.uuid(),
  pageStart: z.number().int().min(1).max(300),
  pageEnd: z.number().int().min(1).max(300),
}).strict().superRefine((source, context) => {
  if (source.pageEnd < source.pageStart) {
    context.addIssue({ code: 'custom', path: ['pageEnd'], message: 'Source end page must be at or after the start page.' });
  }
});

const persistedSourceSchema = sourceInputSchema.extend({ documentSha256: z.string().regex(/^[0-9a-f]{64}$/) }).strict();
const paymentDateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), value: z.iso.date() }).strict(),
  z.object({ status: z.literal('unresolved'), value: z.null() }).strict(),
]);
const paymentAmountSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), amountCents: z.number().int().safe().min(0) }).strict(),
  z.object({ status: z.literal('unresolved'), amountCents: z.null() }).strict(),
]);

const inputEventSchema = z.object({
  eventId: z.uuid(),
  sourceKind: z.enum(['schedule_f_line4b', 'k1_box20_code_aq']),
  sourceRecordId: z.uuid(),
  recipient: z.enum(['primary', 'spouse', 'unresolved']),
  dateReceived: paymentDateSchema,
  amount: paymentAmountSchema,
  benefitStatusAtReceipt: z.enum([
    'receiving_retirement',
    'receiving_disability',
    'receiving_both',
    'not_receiving',
    'unresolved',
  ]),
  paymentSource: sourceInputSchema,
  benefitStatusSource: sourceInputSchema.nullable(),
}).strict().superRefine((event, context) => {
  if ((event.dateReceived.status === 'reported' || event.amount.status === 'reported') && !event.paymentSource) {
    context.addIssue({ code: 'custom', path: ['paymentSource'], message: 'Reported payment date or amount requires a linked payment source.' });
  }
  if (event.benefitStatusAtReceipt !== 'unresolved' && event.benefitStatusSource === null) {
    context.addIssue({ code: 'custom', path: ['benefitStatusSource'], message: 'A reported Social Security benefit status requires linked evidence for the payment date.' });
  }
});

const persistedEventSchema = inputEventSchema.safeExtend({
  paymentSource: persistedSourceSchema,
  benefitStatusSource: persistedSourceSchema.nullable(),
}).strict();

const coverageStatusSchema = z.enum(['complete_with_payments', 'complete_no_payments', 'unresolved']);
const inputFieldsSchema = z.object({
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  coverageStatus: coverageStatusSchema,
  coverageSource: sourceInputSchema,
  events: z.array(inputEventSchema).max(500),
}).strict().superRefine(validateCoverage);

const persistedFieldsSchema = z.object({
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  coverageStatus: coverageStatusSchema,
  coverageSource: persistedSourceSchema,
  events: z.array(persistedEventSchema).max(500),
}).strict().superRefine(validateCoverage);

function validateCoverage(
  facts: { readonly coverageStatus: z.infer<typeof coverageStatusSchema>; readonly events: readonly { readonly eventId: string }[] },
  context: z.RefinementCtx,
) {
  if (facts.coverageStatus === 'complete_with_payments' && facts.events.length === 0) {
    context.addIssue({ code: 'custom', path: ['events'], message: 'A complete payment inventory must contain at least one CRP payment event.' });
  }
  if (facts.coverageStatus === 'complete_no_payments' && facts.events.length !== 0) {
    context.addIssue({ code: 'custom', path: ['events'], message: 'A no-payment inventory cannot contain CRP payment events.' });
  }
  const ids = facts.events.map((event) => event.eventId);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: 'custom', path: ['events'], message: 'Each CRP receipt event must have a unique identifier.' });
  }
}

export const crpPaymentTimingInputSchema = z.object({
  schemaVersion: z.literal(PHASE3_CRP_PAYMENT_TIMING_VERSION),
  ...inputFieldsSchema.shape,
}).strict().superRefine((facts, context) => validateCoverage(facts, context));

export const crpPaymentTimingFactsSchema = z.object({
  schemaVersion: z.literal(PHASE3_CRP_PAYMENT_TIMING_VERSION),
  ...persistedFieldsSchema.shape,
}).strict().superRefine((facts, context) => validateCoverage(facts, context));

export type CrpPaymentTimingInput = z.infer<typeof crpPaymentTimingInputSchema>;
export type CrpPaymentTimingFacts = z.infer<typeof crpPaymentTimingFactsSchema>;

export function bindCrpPaymentTimingSources(
  input: CrpPaymentTimingInput,
  documentChecksums: ReadonlyMap<string, string>,
): CrpPaymentTimingFacts {
  const withChecksum = (source: z.infer<typeof sourceInputSchema>) => ({
    ...source,
    documentSha256: documentChecksums.get(source.documentId) ?? '',
  });
  return crpPaymentTimingFactsSchema.parse({
    ...input,
    coverageSource: withChecksum(input.coverageSource),
    events: input.events.map((event) => ({
      ...event,
      paymentSource: withChecksum(event.paymentSource),
      benefitStatusSource: event.benefitStatusSource ? withChecksum(event.benefitStatusSource) : null,
    })),
  });
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const objectValue = value as Record<string, unknown>;
  return `{${Object.keys(objectValue).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(objectValue[key])}`).join(',')}}`;
}

export function crpPaymentTimingDigest(input: {
  readonly taxProfileId: string;
  readonly facts: CrpPaymentTimingFacts;
}): string {
  const normalizedFacts = {
    ...input.facts,
    events: [...input.facts.events].sort((left, right) => left.eventId.localeCompare(right.eventId)),
  };
  return createHash('sha256').update(canonicalJson({
    version: input.facts.schemaVersion,
    taxProfileId: input.taxProfileId,
    facts: normalizedFacts,
  })).digest('hex');
}

export function crpPaymentTimingSources(facts: CrpPaymentTimingFacts) {
  return [
    facts.coverageSource,
    ...facts.events.flatMap((event) => [event.paymentSource, ...(event.benefitStatusSource ? [event.benefitStatusSource] : [])]),
  ];
}

export function crpPaymentTimingInputSources(facts: CrpPaymentTimingInput) {
  return [
    facts.coverageSource,
    ...facts.events.flatMap((event) => [event.paymentSource, ...(event.benefitStatusSource ? [event.benefitStatusSource] : [])]),
  ];
}

export function hasCompleteCrpEventTranscription(facts: CrpPaymentTimingFacts | CrpPaymentTimingInput): boolean {
  return facts.coverageStatus.startsWith('complete_')
    && facts.events.every((event) => event.recipient !== 'unresolved'
      && event.dateReceived.status === 'reported'
      && event.amount.status === 'reported'
      && event.benefitStatusAtReceipt !== 'unresolved'
      && event.benefitStatusSource !== null);
}

export interface CrpPaymentTimingSourceAmounts {
  readonly farmActivityInventoryCurrent: boolean;
  readonly farmActivitySourceAmountsCurrent: boolean;
  readonly farmActivityAmounts: readonly {
    readonly sourceRecordId: string;
    readonly amountStatus: 'reported' | 'blank' | 'unresolved';
    readonly amountDollars: number | null;
  }[];
  readonly farmPartnershipInventoryCurrent: boolean;
  readonly farmPartnershipSourceAmountsCurrent: boolean;
  readonly farmPartnershipAmounts: readonly {
    readonly sourceRecordId: string;
    readonly amountStatus: 'reported' | 'blank' | 'unresolved';
    readonly amountDollars: number | null;
  }[];
}

export interface CrpPaymentTimingAmountReconciliation {
  readonly status: 'pending' | 'incomplete' | 'conflict' | 'within_reported_source_bounds';
  readonly scheduleFStatus: 'unavailable' | 'unresolved' | 'within_line4b_total' | 'exceeds_line4b_total';
  readonly k1Status: 'unavailable' | 'unresolved' | 'matched_box20_code_aq' | 'mismatch_box20_code_aq';
  readonly calculationPermitted: false;
  readonly blockers: readonly string[];
}

function roundReportedWholeDollarCents(amountCents: bigint): bigint {
  return (amountCents + 50n) / 100n;
}

/**
 * Checks event totals against currently reviewed source amounts without
 * deriving Schedule SE line 1b. K-1 box 20 code AQ is an exact CRP total;
 * Schedule F line 4b is only an upper bound because it includes other taxable
 * agricultural program payments.
 */
export function assessCrpPaymentTimingAmountReconciliation(input: {
  readonly facts: CrpPaymentTimingFacts | CrpPaymentTimingInput | null;
  readonly sources: CrpPaymentTimingSourceAmounts;
}): CrpPaymentTimingAmountReconciliation {
  const { facts, sources } = input;
  if (!facts) {
    return {
      status: 'pending',
      scheduleFStatus: 'unavailable',
      k1Status: 'unavailable',
      calculationPermitted: false,
      blockers: ['No complete CRP payment event statement is available for source-amount reconciliation.'],
    };
  }

  const completeEvents = hasCompleteCrpEventTranscription(facts);
  const groupedAmounts = new Map<string, bigint>();
  let unsafeAmount = false;
  for (const event of facts.events) {
    if (event.amount.status !== 'reported') {
      unsafeAmount = true;
      continue;
    }
    const key = `${event.sourceKind}:${event.sourceRecordId}`;
    const total = (groupedAmounts.get(key) ?? 0n) + BigInt(event.amount.amountCents);
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) unsafeAmount = true;
    groupedAmounts.set(key, total);
  }

  const blockers: string[] = [];
  if (!completeEvents || unsafeAmount) blockers.push('CRP event coverage or amounts are incomplete, so event totals cannot be reconciled safely.');

  let scheduleFStatus: CrpPaymentTimingAmountReconciliation['scheduleFStatus'] = 'unavailable';
  if (sources.farmActivityInventoryCurrent) {
    if (!sources.farmActivitySourceAmountsCurrent || !completeEvents || unsafeAmount) {
      scheduleFStatus = 'unresolved';
    } else {
      const scheduleFAmountsById = new Map(sources.farmActivityAmounts.map((activity) => [activity.sourceRecordId, activity]));
      let exceeds = false;
      let unresolved = false;
      for (const event of facts.events.filter((item) => item.sourceKind === 'schedule_f_line4b')) {
        const source = scheduleFAmountsById.get(event.sourceRecordId);
        const eventTotal = groupedAmounts.get(`schedule_f_line4b:${event.sourceRecordId}`);
        if (!source || source.amountStatus !== 'reported' || source.amountDollars === null || eventTotal === undefined) {
          unresolved = true;
          continue;
        }
        if (roundReportedWholeDollarCents(eventTotal) > BigInt(source.amountDollars)) exceeds = true;
      }
      scheduleFStatus = unresolved ? 'unresolved' : exceeds ? 'exceeds_line4b_total' : 'within_line4b_total';
    }
  } else if (facts.events.some((event) => event.sourceKind === 'schedule_f_line4b')) {
    scheduleFStatus = 'unresolved';
  }

  let k1Status: CrpPaymentTimingAmountReconciliation['k1Status'] = 'unavailable';
  if (sources.farmPartnershipInventoryCurrent) {
    if (!sources.farmPartnershipSourceAmountsCurrent || !completeEvents || unsafeAmount) {
      k1Status = 'unresolved';
    } else {
      const k1AmountsById = new Map(sources.farmPartnershipAmounts.map((partnership) => [partnership.sourceRecordId, partnership]));
      let mismatch = false;
      let unresolved = false;
      const eventTotals = new Map<string, bigint>();
      for (const [key, amount] of groupedAmounts) {
        if (key.startsWith('k1_box20_code_aq:')) eventTotals.set(key.slice('k1_box20_code_aq:'.length), amount);
      }
      for (const partnership of sources.farmPartnershipAmounts) {
        const eventTotal = eventTotals.get(partnership.sourceRecordId) ?? 0n;
        if (partnership.amountStatus === 'unresolved' || partnership.amountDollars === null) {
          unresolved = true;
          continue;
        }
        const reportedDollars = partnership.amountStatus === 'blank' ? 0n : BigInt(partnership.amountDollars);
        if (roundReportedWholeDollarCents(eventTotal) !== reportedDollars) mismatch = true;
      }
      for (const event of facts.events.filter((item) => item.sourceKind === 'k1_box20_code_aq')) {
        if (!k1AmountsById.has(event.sourceRecordId)) unresolved = true;
      }
      k1Status = unresolved ? 'unresolved' : mismatch ? 'mismatch_box20_code_aq' : 'matched_box20_code_aq';
    }
  } else if (facts.events.some((event) => event.sourceKind === 'k1_box20_code_aq')) {
    k1Status = 'unresolved';
  }

  if (scheduleFStatus === 'unavailable') blockers.push('Current Schedule F line 4b source amounts are unavailable.');
  if (scheduleFStatus === 'unresolved') blockers.push('Schedule F source coverage or a linked line 4b amount is unresolved.');
  if (scheduleFStatus === 'exceeds_line4b_total') blockers.push('CRP event amounts exceed the linked Schedule F line 4b total.');
  if (scheduleFStatus === 'within_line4b_total') blockers.push('Schedule F line 4b includes other agricultural program payments, so the line 4b comparison is only an upper-bound check and does not confirm the CRP-specific total.');
  if (k1Status === 'unavailable') blockers.push('Current farm partnership K-1 box 20 code AQ source amounts are unavailable.');
  if (k1Status === 'unresolved') blockers.push('Farm partnership K-1 CRP amount coverage or a linked box 20 code AQ amount is unresolved.');
  if (k1Status === 'mismatch_box20_code_aq') blockers.push('The rounded CRP event total does not match a linked farm K-1 box 20 code AQ amount.');
  if (k1Status === 'matched_box20_code_aq') blockers.push('K-1 code AQ totals match after IRS whole-dollar rounding, but payment-period attribution, benefit eligibility, optional-method treatment, and Schedule SE line 1b remain unresolved.');
  if (facts.taxYear === 2026) blockers.push('The 2026 supporting forms and instructions are draft-only; source-amount checks do not authorize a 2026 calculation.');

  const hasConflict = scheduleFStatus === 'exceeds_line4b_total' || k1Status === 'mismatch_box20_code_aq';
  const allSourceChecksAvailable = scheduleFStatus !== 'unavailable' && k1Status !== 'unavailable';
  const allSourceChecksResolved = scheduleFStatus !== 'unresolved' && k1Status !== 'unresolved';
  return {
    status: hasConflict ? 'conflict' : allSourceChecksAvailable && allSourceChecksResolved ? 'within_reported_source_bounds' : 'incomplete',
    scheduleFStatus,
    k1Status,
    calculationPermitted: false,
    blockers: [...new Set(blockers)],
  };
}
