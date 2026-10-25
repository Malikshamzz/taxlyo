import type { FederalW2FilingStatus } from './federal-w2-accuracy';

export interface Phase2Schedule1ABusinessTipCandidateRow {
  readonly businessId: unknown;
  readonly reviewStatus: unknown;
  /** True only after the latest independent adjudication was revalidated against current facts. */
  readonly adjudicationCurrent: unknown;
  readonly reportedQualifiedTipsCents: unknown;
  readonly netIncomeLimitCents: unknown;
}

export interface Phase2Schedule1ACombinedTipCandidateInput {
  readonly taxYear: unknown;
  readonly filingStatus: unknown;
  readonly employeeQualifiedTipsCents: unknown;
  /** True only after the full current activity inventory and its source crosswalk are revalidated. */
  readonly completeBusinessActivityInventory: unknown;
  /** True only when current independent source matches cover all active business and 1099 tip facts. */
  readonly completeCurrentBusinessSourceMatches: unknown;
  /** True only when every potentially tipped activity uses the supported Schedule C calculation path. */
  readonly allPotentialTipActivitiesSupported: unknown;
  readonly businesses: unknown;
  /** Form 1040 line 11b plus Schedule 1-A Part I addbacks; requires a complete return path. */
  readonly schedule1AMagiLine3Cents?: unknown;
  readonly completeSchedule1AMagiSourceSet?: unknown;
}

export type Phase2Schedule1ACombinedTipCandidateLine =
  | { readonly line: '11'; readonly wholeThousands: number }
  | {
      readonly line: '4c' | '5' | '6' | '7' | '8' | '9' | '10' | '12' | '13';
      readonly amountCents: number;
      readonly note?: string;
    };

export interface Phase2Schedule1ACombinedTipCandidateTrace {
  readonly form: 'Schedule 1-A (Form 1040)';
  readonly part: 'II';
  readonly taxYear: number;
  readonly scope: 'source-reviewed-employee-and-business-tip-candidate-only';
  readonly status: 'candidate_only' | 'needs_review' | 'ineligible' | 'draft_only' | 'not_applicable' | 'unsupported';
  readonly authorityIds: readonly string[];
  readonly lines: readonly Phase2Schedule1ACombinedTipCandidateLine[];
  readonly businesses: readonly {
    readonly businessId: string;
    readonly status: 'eligible_candidate' | 'ineligible';
    readonly reportedQualifiedTipsCents: number;
    readonly netIncomeLimitCents: number;
    readonly line5Cents: number;
  }[];
  readonly blockers: readonly string[];
  readonly limitations: readonly string[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly returnTaxCents: null;
  readonly refundCents: null;
  readonly balanceDueCents: null;
}

const AUTHORITIES = [
  'irs.form-1040-instructions.2025',
  'irs.schedule-1-a.additional-deductions.2025',
] as const;

const LIMITATIONS = [
  'This is a candidate worksheet trace only. It never authorizes a tax, refund, balance due, or filing-ready result.',
  'Business amounts require a current independently matched eligibility adjudication for every business with reported tips; unknown rows block the candidate.',
  'This helper supports only Schedule C businesses. Schedule E, Schedule F, partnership, and other tipped activity must be integrated before a complete line 5 can be stated.',
  'Lines 8–13 require a complete Form 1040 line 11b and Schedule 1-A Part I source set. A W-2-only AGI is not accepted as complete MAGI.',
  'Money remains in integer cents; final form-level whole-dollar rounding and return reconciliation are outside this candidate trace.',
] as const;

const VALID_FILING_STATUSES: readonly FederalW2FilingStatus[] = [
  'single', 'married_jointly', 'married_separately', 'head_of_household', 'qualifying_surviving_spouse',
];

function safeCents(value: unknown): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function sumSafe(values: readonly number[]): number | null {
  let total = 0;
  for (const value of values) {
    total += value;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}

function emptyTrace(
  taxYear: number,
  status: Phase2Schedule1ACombinedTipCandidateTrace['status'],
  blockers: readonly string[],
): Phase2Schedule1ACombinedTipCandidateTrace {
  return {
    form: 'Schedule 1-A (Form 1040)',
    part: 'II',
    taxYear,
    scope: 'source-reviewed-employee-and-business-tip-candidate-only',
    status,
    authorityIds: taxYear === 2025 ? AUTHORITIES
      : taxYear === 2026 ? ['irs.schedule-1-a.additional-deductions.2026-draft']
        : [],
    lines: [],
    businesses: [],
    blockers: [...new Set(blockers)],
    limitations: LIMITATIONS,
    calculationPermitted: false,
    verifiedFactCount: 0,
    returnTaxCents: null,
    refundCents: null,
    balanceDueCents: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Replays the 2025 Schedule 1-A Part II combined employee/business-tip arithmetic
 * only after the caller supplies a complete, current evidence set. Positive
 * business tips are counted only for currently eligible-candidate businesses;
 * ineligible businesses contribute zero, and every other state blocks the set.
 */
export function calculatePhase2Schedule1ACombinedTipCandidate(
  input: Phase2Schedule1ACombinedTipCandidateInput,
): Phase2Schedule1ACombinedTipCandidateTrace {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return emptyTrace(0, 'unsupported', ['A structured Schedule 1-A combined-tip candidate input is required.']);
  }
  if (input.taxYear === 2024) {
    return emptyTrace(2024, 'not_applicable', [
      'Schedule 1-A and the section 224 qualified-tip deduction do not apply to tax year 2024.',
    ]);
  }
  if (input.taxYear === 2026) {
    return emptyTrace(2026, 'draft_only', [
      'The 2026 Schedule 1-A and supporting return package remain draft-only; no 2025 arithmetic is promoted to a 2026 result.',
    ]);
  }
  if (input.taxYear !== 2025) {
    const requestedTaxYear = typeof input.taxYear === 'number' && Number.isSafeInteger(input.taxYear) ? input.taxYear : 0;
    return emptyTrace(requestedTaxYear, 'unsupported', ['The combined qualified-tip candidate supports only the 2025 Schedule 1-A package.']);
  }

  const blockers: string[] = [];
  if (!VALID_FILING_STATUSES.includes(input.filingStatus as FederalW2FilingStatus)) {
    blockers.push('A supported 2025 Form 1040 filing status is required.');
  }
  const employeeTipsCents = safeCents(input.employeeQualifiedTipsCents);
  if (employeeTipsCents === null) blockers.push('Schedule 1-A line 4c must be a non-negative safe integer amount in cents.');
  if (input.completeBusinessActivityInventory !== true) {
    blockers.push('The current business activity inventory is incomplete or has not been independently revalidated.');
  }
  if (input.completeCurrentBusinessSourceMatches !== true) {
    blockers.push('Current independent source matches do not cover the complete active business and Form 1099 tip set.');
  }
  if (input.allPotentialTipActivitiesSupported !== true) {
    blockers.push('One or more tipped business activities are outside the current Schedule C-only candidate scope.');
  }
  if (!Array.isArray(input.businesses)) {
    blockers.push('A complete array of current business-tip adjudications is required; an absent list is not a reviewed zero.');
  }

  const businessRows: Phase2Schedule1ACombinedTipCandidateTrace['businesses'][number][] = [];
  const seenBusinessIds = new Set<string>();
  if (Array.isArray(input.businesses)) {
    for (const [index, rawBusiness] of input.businesses.entries()) {
      if (!isRecord(rawBusiness)) {
        blockers.push(`Business adjudication row ${index + 1} is malformed.`);
        continue;
      }
      const id = typeof rawBusiness.businessId === 'string' ? rawBusiness.businessId.trim() : '';
      if (!id || seenBusinessIds.has(id)) {
        blockers.push('A business-tip adjudication has a missing or duplicate business identifier.');
        continue;
      }
      seenBusinessIds.add(id);
      const reportedTipsCents = safeCents(rawBusiness.reportedQualifiedTipsCents);
      const netIncomeLimitCents = safeCents(rawBusiness.netIncomeLimitCents);
      if (reportedTipsCents === null || netIncomeLimitCents === null) {
        blockers.push(`Business ${id} has an invalid reported tip amount or net-income limit.`);
        continue;
      }
      if (rawBusiness.adjudicationCurrent !== true) {
        blockers.push(`Business ${id} does not have a current adjudication bound to its latest source facts.`);
        continue;
      }
      if (rawBusiness.reviewStatus !== 'eligible_candidate' && rawBusiness.reviewStatus !== 'ineligible') {
        blockers.push(`Business ${id} does not have a current eligible or ineligible source-backed adjudication.`);
        continue;
      }
      const line5Cents = rawBusiness.reviewStatus === 'eligible_candidate'
        ? Math.min(reportedTipsCents, netIncomeLimitCents)
        : 0;
      businessRows.push({
        businessId: id,
        status: rawBusiness.reviewStatus,
        reportedQualifiedTipsCents: reportedTipsCents,
        netIncomeLimitCents,
        line5Cents,
      });
    }
  }

  const businessTipsCents = sumSafe(businessRows.map(({ line5Cents }) => line5Cents));
  if (businessTipsCents === null) blockers.push('The Schedule 1-A line 5 sum exceeds safe integer cents.');
  const line6Cents = employeeTipsCents !== null && businessTipsCents !== null
    ? sumSafe([employeeTipsCents, businessTipsCents])
    : null;
  if (employeeTipsCents !== null && businessTipsCents !== null && line6Cents === null) {
    blockers.push('The combined Schedule 1-A line 6 sum exceeds safe integer cents.');
  }

  if (blockers.length > 0 || employeeTipsCents === null || businessTipsCents === null || line6Cents === null) {
    return emptyTrace(2025, 'needs_review', blockers);
  }

  const cappedTipsCents = Math.min(line6Cents, 2_500_000);
  const lines: Phase2Schedule1ACombinedTipCandidateLine[] = [
    { line: '4c', amountCents: employeeTipsCents },
    { line: '5', amountCents: businessTipsCents },
    { line: '6', amountCents: line6Cents },
    { line: '7', amountCents: cappedTipsCents },
  ];

  if (input.filingStatus === 'married_separately') {
    return {
      ...emptyTrace(2025, 'ineligible', [
        'The 2025 Schedule 1-A qualified-tip deduction is unavailable to taxpayers who file married filing separately.',
      ]),
      businesses: businessRows,
      lines,
    };
  }

  const magiLine3Cents = safeCents(input.schedule1AMagiLine3Cents);
  if (input.completeSchedule1AMagiSourceSet !== true || magiLine3Cents === null) {
    const missingMagiBlocker = input.completeSchedule1AMagiSourceSet !== true
      ? 'Schedule 1-A lines 8–13 are withheld until complete Form 1040 line 11b and Part I addback sources are verified.'
      : 'Schedule 1-A MAGI line 3 must be a non-negative safe integer amount in cents.';
    return {
      ...emptyTrace(2025, 'needs_review', [missingMagiBlocker]),
      businesses: businessRows,
      lines,
    };
  }

  const thresholdCents = input.filingStatus === 'married_jointly' ? 30_000_000 : 15_000_000;
  const excessCents = Math.max(0, magiLine3Cents - thresholdCents);
  const phaseoutThousands = Math.floor(excessCents / 100_000);
  const reductionCents = phaseoutThousands * 10_000;
  const deductionCents = Math.max(0, cappedTipsCents - reductionCents);
  lines.push(
    { line: '8', amountCents: magiLine3Cents },
    { line: '9', amountCents: thresholdCents },
    { line: '10', amountCents: excessCents },
    { line: '11', wholeThousands: phaseoutThousands },
    { line: '12', amountCents: reductionCents },
    { line: '13', amountCents: deductionCents },
  );
  return {
    ...emptyTrace(2025, 'candidate_only', []),
    businesses: businessRows,
    lines,
  };
}
