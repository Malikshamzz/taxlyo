export type Phase2Schedule1ABusinessTipWorksheetYear = 2024 | 2025 | 2026;
export type Phase2Schedule1ABusinessTipFormType = '1099_nec' | '1099_misc' | '1099_k';

export interface Phase2Schedule1ABusinessTipWorksheet1099Input {
  readonly formId: unknown;
  readonly formType: unknown;
  readonly reportedGrossCents: unknown;
  readonly reportedQualifiedTipsCents: unknown;
}

export interface Phase2Schedule1ABusinessTipWorksheetBusinessInput {
  readonly businessId: unknown;
  readonly recipient: unknown;
  readonly businessSchedule: unknown;
  readonly scheduleCLine31NetProfitCents: unknown;
  readonly allocableDeductions: {
    readonly deductibleSelfEmploymentTaxCents: unknown;
    readonly selfEmployedRetirementPlanCents: unknown;
    readonly selfEmployedHealthInsuranceCents: unknown;
    readonly otherAllocableExcludingNamedCents: unknown;
  } | null;
  readonly forms1099: readonly Phase2Schedule1ABusinessTipWorksheet1099Input[];
}

export interface Phase2Schedule1ABusinessTipWorksheetInput {
  readonly taxYear: unknown;
  readonly businesses: readonly Phase2Schedule1ABusinessTipWorksheetBusinessInput[];
}

export interface Phase2Schedule1ABusinessTipWorksheetBusinessTrace {
  readonly businessId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly netProfitCents: number;
  readonly allocableDeductionsCents: number;
  readonly netIncomeLimitCents: number;
  readonly form1099TipAmounts: readonly {
    readonly formId: string;
    readonly formType: Phase2Schedule1ABusinessTipFormType;
    readonly reportedGrossCents: number;
    readonly reportedQualifiedTipsCents: number;
  }[];
  readonly totalReportedQualifiedTipsCents: number;
  readonly limitedBusinessTipAmountCents: number;
  readonly formWorksheetLines: Readonly<Record<string, number>>;
}

export interface Phase2Schedule1ABusinessTipWorksheetResult {
  readonly taxYear: number | null;
  readonly status: 'not_applicable' | 'unsupported' | 'needs_review' | 'calculated';
  readonly yearSupport: 'not_applicable' | 'unsupported' | '2025_in_review' | '2026_draft_only';
  readonly worksheet: 'not_applicable' | 'unsupported' | '2025_multiple_businesses' | '2026_draft_schedule_1_a';
  readonly destinationLine: '5' | '7' | null;
  readonly businesses: readonly Phase2Schedule1ABusinessTipWorksheetBusinessTrace[];
  readonly candidateAmountCents: number | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly returnTaxCents: null;
  readonly refundCents: null;
  readonly balanceDueCents: null;
  readonly blockers: readonly string[];
}

const REVIEW_ONLY_BLOCKERS = [
  'This trace calculates only the per-business net-income limit and business-tip worksheet subtotal; it does not determine qualified-tip eligibility, deduction allocation, or business-inventory completeness.',
  'Independent source matches are transcription evidence only and are not consumed by this arithmetic helper.',
  'The calculation does not apply the combined $25,000 limit, MAGI phaseout, filing-status/SSN requirements, or other Schedule 1-A rules.',
  'The result is not reconciled to the remaining schedules or Form 1040, is not rounded for final form presentation, and cannot authorize a tax, refund, or balance amount.',
] as const;

interface ParsedBusiness {
  readonly businessId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly netProfitCents: number;
  readonly deductionsCents: number;
  readonly forms: Phase2Schedule1ABusinessTipWorksheetBusinessTrace['form1099TipAmounts'];
  readonly totalQualifiedTipsCents: number;
}

function invalidResult(
  taxYear: number | null,
  status: Phase2Schedule1ABusinessTipWorksheetResult['status'],
  yearSupport: Phase2Schedule1ABusinessTipWorksheetResult['yearSupport'],
  worksheet: Phase2Schedule1ABusinessTipWorksheetResult['worksheet'],
  blockers: readonly string[],
): Phase2Schedule1ABusinessTipWorksheetResult {
  return {
    taxYear,
    status,
    yearSupport,
    worksheet,
    destinationLine: null,
    businesses: [],
    candidateAmountCents: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    returnTaxCents: null,
    refundCents: null,
    balanceDueCents: null,
    blockers: [...blockers],
  };
}

function safeCents(value: unknown, allowNegative = false): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^-?\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(parsed) && (allowNegative || parsed >= 0) ? parsed : null;
}

function sumSafe(values: readonly number[]): number | null {
  let total = 0;
  for (const value of values) {
    total += value;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseBusiness(
  rawBusiness: unknown,
  taxYear: number,
  seenBusinessIds: Set<string>,
  seenFormIds: Set<string>,
  blockers: string[],
): ParsedBusiness | null {
  if (!isRecord(rawBusiness)) {
    blockers.push('A business worksheet row is missing or malformed.');
    return null;
  }
  const business = rawBusiness as unknown as Phase2Schedule1ABusinessTipWorksheetBusinessInput;
  const businessId = typeof business.businessId === 'string' ? business.businessId.trim() : '';
  const recipient = business.recipient === 'primary' || business.recipient === 'spouse'
    ? business.recipient
    : null;
  if (!businessId || seenBusinessIds.has(businessId) || !recipient) {
    blockers.push('A business row has a missing or duplicate identifier, or an unresolved recipient.');
    return null;
  }
  seenBusinessIds.add(businessId);

  if (business.businessSchedule !== 'schedule_c') {
    blockers.push(`Business ${businessId} is outside the current Schedule C-only worksheet adapter.`);
    return null;
  }
  if (!isRecord(business.allocableDeductions)) {
    blockers.push(`Business ${businessId} is missing its separate allocable-deduction components.`);
    return null;
  }

  const netProfitCents = safeCents(business.scheduleCLine31NetProfitCents, true);
  const deductionParts = [
    safeCents(business.allocableDeductions.deductibleSelfEmploymentTaxCents),
    safeCents(business.allocableDeductions.selfEmployedRetirementPlanCents),
    safeCents(business.allocableDeductions.selfEmployedHealthInsuranceCents),
    safeCents(business.allocableDeductions.otherAllocableExcludingNamedCents),
  ];
  const deductionsCents = deductionParts.some((amount) => amount === null)
    ? null
    : sumSafe(deductionParts as number[]);
  if (netProfitCents === null || deductionsCents === null) {
    blockers.push(`Business ${businessId} has a missing, malformed, unsafe, or overflowing net-profit/deduction amount.`);
    return null;
  }

  if (!Array.isArray(business.forms1099) || business.forms1099.length === 0) {
    blockers.push(`Business ${businessId} has no explicit Form 1099 source amount; absence is not a reviewed zero.`);
    return null;
  }
  if (taxYear === 2026 && business.forms1099.length > 3) {
    blockers.push(`Business ${businessId} has more than the three Form 1099 amount slots shown on the 2026 draft Schedule 1-A; overflow treatment is not supported.`);
    return null;
  }

  const forms: Phase2Schedule1ABusinessTipWorksheetBusinessTrace['form1099TipAmounts'][number][] = [];
  for (const rawForm of business.forms1099 as readonly unknown[]) {
    if (!isRecord(rawForm)) {
      blockers.push(`Business ${businessId} has a malformed Form 1099 source row.`);
      return null;
    }
    const form = rawForm as unknown as Phase2Schedule1ABusinessTipWorksheet1099Input;
    const formId = typeof form.formId === 'string' ? form.formId.trim() : '';
    const formType = form.formType;
    const grossCents = safeCents(form.reportedGrossCents);
    const tipsCents = safeCents(form.reportedQualifiedTipsCents);
    if (!formId || seenFormIds.has(formId)
      || (formType !== '1099_nec' && formType !== '1099_misc' && formType !== '1099_k')
      || grossCents === null || tipsCents === null || tipsCents > grossCents) {
      blockers.push(`Business ${businessId} has a malformed, duplicate, unsupported, or gross-exceeding Form 1099 tip amount.`);
      return null;
    }
    seenFormIds.add(formId);
    forms.push({
      formId,
      formType,
      reportedGrossCents: grossCents,
      reportedQualifiedTipsCents: tipsCents,
    });
  }
  const totalQualifiedTipsCents = sumSafe(forms.map(({ reportedQualifiedTipsCents }) => reportedQualifiedTipsCents));
  if (totalQualifiedTipsCents === null) {
    blockers.push(`Business ${businessId} has a Form 1099 qualified-tip total that exceeds safe integer cents.`);
    return null;
  }

  return {
    businessId,
    recipient,
    netProfitCents,
    deductionsCents,
    forms,
    totalQualifiedTipsCents,
  };
}

/**
 * Calculates only the per-business worksheet arithmetic. Tax-year 2025 is
 * tied to the final 2025 Form 1040 instructions; 2026 mirrors the current
 * draft Schedule 1-A form and is always draft-only. No source, eligibility,
 * completeness, annual limit, phaseout, or Form 1040 decision is made here.
 */
export function calculatePhase2Schedule1ABusinessTipWorksheet(
  input: unknown,
): Phase2Schedule1ABusinessTipWorksheetResult {
  const inputRecord = isRecord(input) ? input : {};
  const taxYear = typeof inputRecord.taxYear === 'number' && Number.isSafeInteger(inputRecord.taxYear)
    ? inputRecord.taxYear
    : null;
  if (taxYear === 2024) {
    return invalidResult(2024, 'not_applicable', 'not_applicable', 'not_applicable', [
      'Schedule 1-A and the section 224 qualified-tip deduction do not apply to tax year 2024.',
    ]);
  }
  if (taxYear === null) {
    return invalidResult(null, 'unsupported', 'unsupported', 'unsupported', [
      'A valid integer tax year is required for the business-tip worksheet.',
    ]);
  }
  if (taxYear !== 2025 && taxYear !== 2026) {
    return invalidResult(taxYear, 'unsupported', 'unsupported', 'unsupported', [
      'The business-tip worksheet supports only tax years 2025 and 2026 draft arithmetic.',
    ]);
  }
  if (!Array.isArray(inputRecord.businesses) || inputRecord.businesses.length === 0) {
    return invalidResult(
      taxYear,
      'needs_review',
      taxYear === 2025 ? '2025_in_review' : '2026_draft_only',
      taxYear === 2025 ? '2025_multiple_businesses' : '2026_draft_schedule_1_a',
      ['No business worksheet rows are supplied; an empty business inventory is not an explicit zero.'],
    );
  }

  const blockers: string[] = [];
  const seenBusinessIds = new Set<string>();
  const seenFormIds = new Set<string>();
  const parsedBusinesses = inputRecord.businesses.flatMap((business: unknown) => {
    const parsed = parseBusiness(business, taxYear, seenBusinessIds, seenFormIds, blockers);
    return parsed ? [parsed] : [];
  });
  if (parsedBusinesses.length !== inputRecord.businesses.length) {
    return invalidResult(
      taxYear,
      'needs_review',
      taxYear === 2025 ? '2025_in_review' : '2026_draft_only',
      taxYear === 2025 ? '2025_multiple_businesses' : '2026_draft_schedule_1_a',
      blockers,
    );
  }

  const traces: Phase2Schedule1ABusinessTipWorksheetBusinessTrace[] = [];
  for (const business of parsedBusinesses) {
    const netAfterDeductions = business.netProfitCents - business.deductionsCents;
    if (!Number.isSafeInteger(netAfterDeductions)) {
      blockers.push(`Business ${business.businessId} net income exceeds safe integer cents.`);
      continue;
    }
    const netIncomeLimitCents = Math.max(0, netAfterDeductions);
    const limitedBusinessTipAmountCents = Math.min(netIncomeLimitCents, business.totalQualifiedTipsCents);
    const formWorksheetLines: Readonly<Record<string, number>> = taxYear === 2025
      ? {
        '1b-net-profit-from-Schedule-C-line-31': business.netProfitCents,
        '1c-other-allocable-deductions': business.deductionsCents,
        '1d-net-income-limit-zero-floored': netIncomeLimitCents,
        '1i-qualified-tips-total': business.totalQualifiedTipsCents,
        '1j-lesser-of-net-income-limit-or-tips': limitedBusinessTipAmountCents,
      }
      : {
        '6-iii-net-profit': business.netProfitCents,
        '6-iv-other-allocable-deductions': business.deductionsCents,
        '6-v-net-income-limit-zero-floored': netIncomeLimitCents,
        '6-xii-qualified-tips-total': business.totalQualifiedTipsCents,
        '6-xiii-lesser-of-net-income-limit-or-tips': limitedBusinessTipAmountCents,
      };
    traces.push({
      businessId: business.businessId,
      recipient: business.recipient,
      netProfitCents: business.netProfitCents,
      allocableDeductionsCents: business.deductionsCents,
      netIncomeLimitCents,
      form1099TipAmounts: business.forms,
      totalReportedQualifiedTipsCents: business.totalQualifiedTipsCents,
      limitedBusinessTipAmountCents,
      formWorksheetLines,
    });
  }
  const candidateAmountCents = sumSafe(traces.map(({ limitedBusinessTipAmountCents }) => limitedBusinessTipAmountCents));
  if (traces.length !== parsedBusinesses.length || candidateAmountCents === null) {
    return invalidResult(
      taxYear,
      'needs_review',
      taxYear === 2025 ? '2025_in_review' : '2026_draft_only',
      taxYear === 2025 ? '2025_multiple_businesses' : '2026_draft_schedule_1_a',
      [...blockers, 'The combined business-tip worksheet subtotal exceeds safe integer cents.'],
    );
  }

  return {
    taxYear,
    status: 'calculated',
    yearSupport: taxYear === 2025 ? '2025_in_review' : '2026_draft_only',
    worksheet: taxYear === 2025 ? '2025_multiple_businesses' : '2026_draft_schedule_1_a',
    destinationLine: taxYear === 2025 ? '5' : '7',
    businesses: traces,
    candidateAmountCents,
    calculationPermitted: false,
    verifiedFactCount: 0,
    returnTaxCents: null,
    refundCents: null,
    balanceDueCents: null,
    blockers: [...REVIEW_ONLY_BLOCKERS],
  };
}
