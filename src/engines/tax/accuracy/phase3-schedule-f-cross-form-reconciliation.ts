import { z } from 'zod';
import {
  assessFederalScheduleFLineArithmetic,
  type ScheduleFLineArithmeticStatus,
} from './federal-schedule-f-line-arithmetic';

export const PHASE3_SCHEDULE_F_CROSS_FORM_RECONCILIATION_VERSION = 'phase3-schedule-f-cross-form-reconciliation-v1' as const;

export const SCHEDULE_F_CROSS_FORM_AUTHORITIES = {
  2024: {
    sourceState: 'final_form',
    schedule1FormUrl: 'https://www.irs.gov/pub/irs-prior/f1040s1--2024.pdf',
    schedule1FormSha256: '2fe9bc204a82a037a50b21c6eda9949e266eafa423e604f312bc177fc721b552',
    scheduleSeFormUrl: 'https://www.irs.gov/pub/irs-prior/f1040sse--2024.pdf',
    scheduleSeFormSha256: 'ac8ba97e554b67275d0e888d709e0ecadc9b45634c52cd934fa9bdcfd15179b0',
    scheduleSeInstructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1040sse--2024.pdf',
    scheduleSeInstructionsSha256: '8cc5629c3032491e06b72c968f7dae958e1473d744d7f0a8fd808c71cda7a30b',
  },
  2025: {
    sourceState: 'final_form',
    schedule1FormUrl: 'https://www.irs.gov/pub/irs-prior/f1040s1--2025.pdf',
    schedule1FormSha256: '8dafec719f6a4716c259a2bdaca546d9bb9e262d1eabef885fe116a7327458fa',
    scheduleSeFormUrl: 'https://www.irs.gov/pub/irs-prior/f1040sse--2025.pdf',
    scheduleSeFormSha256: '05bc2b3e1dfca65d8c6fc6d652af4fa3736e953c6575d6e9f82590484677d347',
    scheduleSeInstructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1040sse--2025.pdf',
    scheduleSeInstructionsSha256: 'ea9e3120706f9d5e21ce1c6cbec256b5e2e2bf02c44759773d9236462cf4d800',
  },
  2026: {
    sourceState: 'draft_only',
    schedule1FormUrl: 'https://www.irs.gov/pub/irs-dft/f1040s1--dft.pdf',
    schedule1FormSha256: 'a017a1b717d1c70ff8d831ef8b73c730e5b24f147c394c37f792035a9df22fad',
    scheduleSeFormUrl: 'https://www.irs.gov/pub/irs-dft/f1040sse--dft.pdf',
    scheduleSeFormSha256: 'a59fa5dcf2f0a8a5a71c46aa3837e9e8e605eeecc0a666bcb784a368900d141c',
    scheduleSeInstructionsUrl: 'https://www.irs.gov/pub/irs-dft/i1040sse--dft.pdf',
    scheduleSeInstructionsSha256: '8c6b42b7d5852813bd03030c05afcd7d3126f3271a463ed007918165a0e388d3',
  },
} as const;

const formLineAmountSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), amountDollars: z.number().int().safe() }).strict(),
  z.object({ status: z.literal('blank'), amountDollars: z.null() }).strict(),
  z.object({ status: z.literal('unresolved'), amountDollars: z.null() }).strict(),
]);

const completeScopeAmountSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('complete'), amountDollars: z.number().int().safe() }).strict(),
  z.object({ status: z.literal('unresolved'), amountDollars: z.null() }).strict(),
]);

const crossFormInputSchema = z.object({
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  scheduleFFacts: z.unknown(),
  schedule1Line6: formLineAmountSchema,
  scheduleSeLine1a: formLineAmountSchema,
  scheduleSeLine1b: formLineAmountSchema,
  scheduleSeFarmMethod: z.enum(['regular', 'farm_optional_method', 'unresolved']),
  farmPartnershipLine14ACoverage: completeScopeAmountSchema,
  qualifyingCrpPaymentCoverage: completeScopeAmountSchema,
}).strict();

export type ScheduleFCrossFormAmount = z.infer<typeof formLineAmountSchema>;
export type ScheduleFCrossFormCompleteScopeAmount = z.infer<typeof completeScopeAmountSchema>;

export interface ScheduleFCrossFormLineCheck {
  readonly line: 'Schedule 1 line 6' | 'Schedule SE line 1a' | 'Schedule SE line 1b';
  readonly candidateCents: number | null;
  readonly reportedCents: number | null;
  readonly status: ScheduleFLineArithmeticStatus;
}

export interface ScheduleFCrossFormReconciliationReview {
  readonly status: 'needs_review' | 'invalid';
  readonly version: typeof PHASE3_SCHEDULE_F_CROSS_FORM_RECONCILIATION_VERSION;
  readonly taxYear: 2024 | 2025 | 2026 | null;
  readonly sourceState: 'final_form' | 'draft_only' | null;
  readonly authority: (typeof SCHEDULE_F_CROSS_FORM_AUTHORITIES)[2024 | 2025 | 2026] | null;
  readonly lineChecks: Readonly<Record<string, ScheduleFCrossFormLineCheck>>;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly taxCents: null;
  readonly refundCents: null;
  readonly balanceDueCents: null;
  readonly blockers: readonly string[];
}

const SAFE_CENTS = BigInt(Number.MAX_SAFE_INTEGER);

function invalidReview(blocker: string): ScheduleFCrossFormReconciliationReview {
  return {
    status: 'invalid',
    version: PHASE3_SCHEDULE_F_CROSS_FORM_RECONCILIATION_VERSION,
    taxYear: null,
    sourceState: null,
    authority: null,
    lineChecks: {},
    calculationPermitted: false,
    verifiedFactCount: 0,
    taxCents: null,
    refundCents: null,
    balanceDueCents: null,
    blockers: [blocker],
  };
}

function safeCents(amountDollars: number): number | null {
  const cents = BigInt(amountDollars) * 100n;
  return cents > SAFE_CENTS || cents < -SAFE_CENTS ? null : Number(cents);
}

function amountCents(amount: ScheduleFCrossFormAmount): number | null {
  if (amount.status === 'unresolved') return null;
  if (amount.status === 'blank') return 0;
  return safeCents(amount.amountDollars);
}

function compareAmount(
  line: ScheduleFCrossFormLineCheck['line'],
  candidateCents: number | null,
  reported: ScheduleFCrossFormAmount,
): ScheduleFCrossFormLineCheck {
  const reportedCents = amountCents(reported);
  if (candidateCents === null || reportedCents === null) {
    return { line, candidateCents, reportedCents, status: 'blocked' };
  }
  return {
    line,
    candidateCents,
    reportedCents,
    status: candidateCents === reportedCents ? 'match' : 'mismatch',
  };
}

function compareSkippedLine(
  line: 'Schedule SE line 1a' | 'Schedule SE line 1b',
  reported: ScheduleFCrossFormAmount,
): ScheduleFCrossFormLineCheck {
  if (reported.status === 'unresolved') return { line, candidateCents: null, reportedCents: null, status: 'blocked' };
  const reportedCents = reported.status === 'blank' ? null : safeCents(reported.amountDollars);
  if (reported.status === 'reported' && reportedCents === null) {
    return { line, candidateCents: null, reportedCents: null, status: 'blocked' };
  }
  return {
    line,
    candidateCents: null,
    reportedCents,
    status: reported.status === 'blank' ? 'match' : 'mismatch',
  };
}

/**
 * Compares reported Schedule F line 34 with Schedule 1 line 6 and the
 * Schedule SE farm lines. This is only a form-line reconciliation candidate:
 * it does not decide farm activity, loss allowability, optional-method
 * eligibility, or any return tax amount.
 */
export function assessScheduleFCrossFormReconciliation(input: unknown): ScheduleFCrossFormReconciliationReview {
  const parsed = crossFormInputSchema.safeParse(input);
  if (!parsed.success) return invalidReview('Cross-form facts do not satisfy the strict year-specific amount and scope contract.');

  const facts = parsed.data;
  const scheduleF = assessFederalScheduleFLineArithmetic(facts.scheduleFFacts);
  if (scheduleF.status !== 'needs_review' || scheduleF.taxYear !== facts.taxYear) {
    return invalidReview('Schedule F facts are invalid or belong to a different tax year; cross-form comparison was not evaluated.');
  }

  const line34 = scheduleF.lineChecks['34'];
  const scheduleFLine34IsCurrentArithmetic = line34?.status === 'match' && line34.candidateCents !== null;
  const schedule1Line6 = compareAmount(
    'Schedule 1 line 6',
    scheduleFLine34IsCurrentArithmetic ? line34.candidateCents : null,
    facts.schedule1Line6,
  );
  const lineChecks: Record<string, ScheduleFCrossFormLineCheck> = {
    'schedule1-6': schedule1Line6,
  };
  const blockers = [
    'All comparisons are review-only reported-form arithmetic; they do not establish tax treatment or authorize a Schedule F amount.',
    'Farm K-1 scope, CRP eligibility, and Schedule SE method inputs still require current owner and independent-review persistence; this utility does not authenticate or independently validate those inputs.',
    'At-risk, passive-activity, prior-year passive-loss, excess-business-loss, QBI, and other return limitations are not evaluated, so loss allowability remains unresolved.',
    'Schedule 1 total additional income, Schedule SE net earnings or tax, and Form 1040 remain unreconciled and unreleased.',
    ...(facts.taxYear === 2026 ? ['The 2026 Schedule 1 and Schedule SE forms and instructions are draft-only.'] : []),
    ...(scheduleFLine34IsCurrentArithmetic ? [] : ['Schedule F line 34 did not pass its raw line arithmetic check, so downstream form-line comparisons are blocked.']),
    ...(schedule1Line6.status === 'mismatch' ? ['Reported Schedule 1 line 6 differs from the current Schedule F line 34 arithmetic candidate.'] : []),
    ...(schedule1Line6.status === 'blocked' ? ['Schedule 1 line 6 could not be checked because its form amount or Schedule F line 34 evidence is unresolved.'] : []),
  ];

  if (facts.scheduleSeFarmMethod === 'farm_optional_method') {
    lineChecks['scheduleSe-1a'] = compareSkippedLine('Schedule SE line 1a', facts.scheduleSeLine1a);
    lineChecks['scheduleSe-1b'] = compareSkippedLine('Schedule SE line 1b', facts.scheduleSeLine1b);
    blockers.push('The Schedule SE farm optional method skips lines 1a and 1b; this comparison does not determine whether the taxpayer qualifies for or should elect that method.');
  } else if (facts.scheduleSeFarmMethod === 'unresolved') {
    lineChecks['scheduleSe-1a'] = { line: 'Schedule SE line 1a', candidateCents: null, reportedCents: amountCents(facts.scheduleSeLine1a), status: 'blocked' };
    lineChecks['scheduleSe-1b'] = { line: 'Schedule SE line 1b', candidateCents: null, reportedCents: amountCents(facts.scheduleSeLine1b), status: 'blocked' };
    blockers.push('Schedule SE line 1a and 1b cannot be checked until the Schedule SE farm optional-method treatment is resolved.');
  } else {
    const farmK1AmountCents = facts.farmPartnershipLine14ACoverage.status === 'complete'
      ? safeCents(facts.farmPartnershipLine14ACoverage.amountDollars)
      : null;
    let line1aCandidateCents: number | null = null;
    if (scheduleFLine34IsCurrentArithmetic && farmK1AmountCents !== null && line34.candidateCents !== null) {
      const totalLine1aCents = BigInt(line34.candidateCents) + BigInt(farmK1AmountCents);
      if (totalLine1aCents <= SAFE_CENTS && totalLine1aCents >= -SAFE_CENTS) {
        line1aCandidateCents = Number(totalLine1aCents);
      }
    }
    lineChecks['scheduleSe-1a'] = compareAmount(
      'Schedule SE line 1a',
      line1aCandidateCents,
      facts.scheduleSeLine1a,
    );

    const qualifiedCrpCents = facts.qualifyingCrpPaymentCoverage.status === 'complete'
      ? safeCents(facts.qualifyingCrpPaymentCoverage.amountDollars)
      : null;
    const line1bCandidateCents = qualifiedCrpCents !== null && qualifiedCrpCents >= 0
      ? qualifiedCrpCents === 0 ? 0 : -qualifiedCrpCents
      : null;
    lineChecks['scheduleSe-1b'] = compareAmount(
      'Schedule SE line 1b',
      line1bCandidateCents,
      facts.scheduleSeLine1b,
    );

    if (facts.farmPartnershipLine14ACoverage.status === 'unresolved') {
      blockers.push('Schedule SE line 1a is blocked until every farm-partnership Schedule K-1 box 14 code A amount, including an explicit no-K-1 result, is reconciled.');
    }
    if (facts.qualifyingCrpPaymentCoverage.status === 'unresolved') {
      blockers.push('Schedule SE line 1b is blocked until taxable CRP amounts and Social Security retirement or disability status at each payment date are reconciled across Schedule F and farm K-1 sources.');
    }
    if (facts.qualifyingCrpPaymentCoverage.status === 'complete' && qualifiedCrpCents !== null && qualifiedCrpCents < 0) {
      blockers.push('The reconciled taxable CRP payment amount cannot be negative.');
    }
    if (lineChecks['scheduleSe-1a']?.status === 'mismatch') blockers.push('Reported Schedule SE line 1a differs from Schedule F line 34 plus reconciled farm-partnership K-1 box 14 code A amounts.');
    if (lineChecks['scheduleSe-1b']?.status === 'mismatch') blockers.push('Reported Schedule SE line 1b differs from the negative qualifying taxable CRP amount.');
    if (lineChecks['scheduleSe-1a']?.status === 'blocked') blockers.push('Schedule SE line 1a could not be checked because Schedule F arithmetic, farm K-1 scope, or safe integer precision is unresolved.');
    if (lineChecks['scheduleSe-1b']?.status === 'blocked') blockers.push('Schedule SE line 1b could not be checked because CRP eligibility/source scope or safe integer precision is unresolved.');
  }

  if (facts.scheduleSeFarmMethod === 'farm_optional_method') {
    if (lineChecks['scheduleSe-1a']?.status === 'mismatch') blockers.push('Schedule SE line 1a must be skipped under the reported farm optional method.');
    if (lineChecks['scheduleSe-1b']?.status === 'mismatch') blockers.push('Schedule SE line 1b must be skipped under the reported farm optional method.');
    if (lineChecks['scheduleSe-1a']?.status === 'blocked' || lineChecks['scheduleSe-1b']?.status === 'blocked') {
      blockers.push('The skipped Schedule SE line entries are unresolved and cannot be checked.');
    }
  }

  return {
    status: 'needs_review',
    version: PHASE3_SCHEDULE_F_CROSS_FORM_RECONCILIATION_VERSION,
    taxYear: facts.taxYear,
    sourceState: SCHEDULE_F_CROSS_FORM_AUTHORITIES[facts.taxYear].sourceState,
    authority: SCHEDULE_F_CROSS_FORM_AUTHORITIES[facts.taxYear],
    lineChecks,
    calculationPermitted: false,
    verifiedFactCount: 0,
    taxCents: null,
    refundCents: null,
    balanceDueCents: null,
    blockers: [...new Set(blockers)],
  };
}
