import {
  SCHEDULE_F_FORM_AUTHORITIES,
  scheduleFReportedFactsSchema,
  type ScheduleFReportedFacts,
} from './phase3-schedule-f-reported-facts-contract';

export const FEDERAL_SCHEDULE_F_LINE_ARITHMETIC_VERSION = 'federal-schedule-f-line-arithmetic-v1' as const;

export type ScheduleFLineArithmeticStatus = 'match' | 'mismatch' | 'blocked';

export interface ScheduleFLineArithmeticCheck {
  readonly line: string;
  readonly candidateCents: number | null;
  readonly reportedCents: number | null;
  readonly status: ScheduleFLineArithmeticStatus;
}

export interface FederalScheduleFLineArithmeticReview {
  readonly status: 'needs_review' | 'invalid';
  readonly version: typeof FEDERAL_SCHEDULE_F_LINE_ARITHMETIC_VERSION;
  readonly taxYear: 2024 | 2025 | 2026 | null;
  readonly sourceState: 'final_form' | 'draft_only' | null;
  readonly authority: (typeof SCHEDULE_F_FORM_AUTHORITIES)[2024 | 2025 | 2026] | null;
  readonly accountingMethod: 'cash' | 'accrual' | null;
  readonly lineChecks: Readonly<Record<string, ScheduleFLineArithmeticCheck>>;
  readonly rawLine34CandidateCents: number | null;
  readonly blankLinesTreatedAsZero: readonly string[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly taxCents: null;
  readonly refundCents: null;
  readonly balanceDueCents: null;
  readonly blockers: readonly string[];
}

type SupportedYear = 2024 | 2025 | 2026;
type ParsedFacts = ScheduleFReportedFacts;
type LineEntry = ParsedFacts['reportedLineAmounts'][string];

const CASH_GROSS_INCOME_LINES = ['2', '3b', '4b', '5a', '5c', '6b', '6d', '7', '8'] as const;
const ACCRUAL_GROSS_INCOME_LINES = ['37', '38b', '39b', '40a', '40c', '41', '42', '43'] as const;
const COMMON_EXPENSE_LINES = [
  '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
  '21a', '21b', '22', '23', '24a', '24b', '25', '26', '27', '28', '29', '30', '31',
  '32a', '32b', '32c', '32d', '32e', '32f',
] as const;

const SAFE_CENTS = BigInt(Number.MAX_SAFE_INTEGER);

function blankReview(message: string): FederalScheduleFLineArithmeticReview {
  return {
    status: 'invalid',
    version: FEDERAL_SCHEDULE_F_LINE_ARITHMETIC_VERSION,
    taxYear: null,
    sourceState: null,
    authority: null,
    accountingMethod: null,
    lineChecks: {},
    rawLine34CandidateCents: null,
    blankLinesTreatedAsZero: [],
    calculationPermitted: false,
    verifiedFactCount: 0,
    taxCents: null,
    refundCents: null,
    balanceDueCents: null,
    blockers: [message],
  };
}

function toSafeCents(dollars: bigint): number | null {
  const cents = dollars * 100n;
  return cents > SAFE_CENTS || cents < -SAFE_CENTS ? null : Number(cents);
}

function readLineCents(facts: ParsedFacts, line: string, blankLines: Set<string>): bigint | null {
  const entry = facts.reportedLineAmounts[line] as LineEntry | undefined;
  if (!entry) return null;
  if (entry.status === 'blank') {
    blankLines.add(line);
    return 0n;
  }
  if (entry.status !== 'reported') return null;
  return BigInt(entry.amountDollars) * 100n;
}

function makeLineCheck(
  facts: ParsedFacts,
  line: string,
  candidateCents: number | null,
  blankLines: Set<string>,
): ScheduleFLineArithmeticCheck {
  const entry = facts.reportedLineAmounts[line] as LineEntry | undefined;
  if (entry?.status === 'blank') blankLines.add(line);
  if (candidateCents === null || !entry || (entry.status !== 'reported' && entry.status !== 'blank')) {
    return { line, candidateCents, reportedCents: null, status: 'blocked' };
  }
  const reportedCents = entry.status === 'blank' ? 0 : toSafeCents(BigInt(entry.amountDollars));
  if (reportedCents === null) return { line, candidateCents, reportedCents: null, status: 'blocked' };
  return {
    line,
    candidateCents,
    reportedCents,
    status: candidateCents === reportedCents ? 'match' : 'mismatch',
  };
}

function addLines(facts: ParsedFacts, lines: readonly string[], blankLines: Set<string>): bigint | null {
  let total = 0n;
  for (const line of lines) {
    const amount = readLineCents(facts, line, blankLines);
    if (amount === null) return null;
    total += amount;
  }
  return total;
}

function activeExpenseLines(taxYear: SupportedYear): readonly string[] {
  return taxYear === 2026
    ? [...COMMON_EXPENSE_LINES.slice(0, COMMON_EXPENSE_LINES.indexOf('22')), '21c', ...COMMON_EXPENSE_LINES.slice(COMMON_EXPENSE_LINES.indexOf('22'))]
    : COMMON_EXPENSE_LINES;
}

/**
 * Recomputes only Schedule F form arithmetic from source-reviewed transcription
 * facts. It is a review candidate, not a tax result: line 34 limitations and
 * all downstream return calculations remain explicitly unsupported.
 */
export function assessFederalScheduleFLineArithmetic(input: unknown): FederalScheduleFLineArithmeticReview {
  const parsed = scheduleFReportedFactsSchema.safeParse(input);
  if (!parsed.success) {
    return blankReview('The Schedule F facts do not satisfy the retained year-specific form contract; arithmetic was not evaluated.');
  }

  const facts = parsed.data;
  const taxYear = facts.taxYear;
  const blankLines = new Set<string>();
  const checks: Record<string, ScheduleFLineArithmeticCheck> = {};
  const blockers = [
    'These line amounts are arithmetic candidates from reported form facts only; they are not verified tax amounts and cannot enter the return calculation.',
    'Schedule F line 34 may require prior-year passive-loss, passive-activity, at-risk, and excess-business-loss adjustments that are not represented by this contract.',
    ...(taxYear === 2026 ? ['The 2026 Schedule F form and instructions are draft-only and cannot support filing calculations.'] : []),
  ];

  let line9CandidateCents: number | null = null;
  if (facts.accountingMethod === 'cash') {
    const line1a = readLineCents(facts, '1a', blankLines);
    const line1b = readLineCents(facts, '1b', blankLines);
    const line1cDollars = line1a !== null && line1b !== null ? (line1a - line1b) / 100n : null;
    const line1cCandidateCents = line1cDollars === null ? null : toSafeCents(line1cDollars);
    checks['1c'] = makeLineCheck(facts, '1c', line1cCandidateCents, blankLines);
    const otherIncome = addLines(facts, CASH_GROSS_INCOME_LINES, blankLines);
    const grossIncomeCents = line1cCandidateCents === null || otherIncome === null
      ? null
      : BigInt(line1cCandidateCents) + otherIncome;
    line9CandidateCents = grossIncomeCents === null || grossIncomeCents > SAFE_CENTS || grossIncomeCents < -SAFE_CENTS
      ? null
      : Number(grossIncomeCents);
  } else {
    const partIIIIncome = addLines(facts, ACCRUAL_GROSS_INCOME_LINES, blankLines);
    const beginningInventory = readLineCents(facts, '45', blankLines);
    const purchases = readLineCents(facts, '46', blankLines);
    const endingInventory = readLineCents(facts, '48', blankLines);
    const line44Candidate = partIIIIncome === null ? null : toSafeCents(partIIIIncome / 100n);
    const inventoryTotal = beginningInventory === null || purchases === null ? null : beginningInventory + purchases;
    const line47Candidate = inventoryTotal === null ? null : toSafeCents(inventoryTotal / 100n);
    checks['44'] = makeLineCheck(facts, '44', line44Candidate, blankLines);
    checks['47'] = makeLineCheck(facts, '47', line47Candidate, blankLines);
    if (line44Candidate === null || line47Candidate === null || inventoryTotal === null || endingInventory === null) {
      checks['49'] = makeLineCheck(facts, '49', null, blankLines);
      checks['50'] = makeLineCheck(facts, '50', null, blankLines);
      blockers.push('Accrual Schedule F line 44 or inventory lines 45, 46, and 48 contain unresolved values or exceed safe integer precision.');
    } else {
      const inventoryDifference = inventoryTotal - endingInventory;
      const endingInventoryExceedsBeginningPlusPurchases = inventoryDifference < 0n;
      const inventoryValuationMethod = facts.schemaVersion === 'schedule-f-reported-facts-v2'
        ? facts.inventoryValuationMethod
        : 'unresolved';
      const usesScheduleFSpecialInventoryMethod = inventoryValuationMethod === 'farm_price'
        || inventoryValuationMethod === 'unit_livestock_price';
      const line49NeedsUnresolvedMethod = endingInventoryExceedsBeginningPlusPurchases
        && inventoryValuationMethod === 'unresolved';
      const line49Cents = endingInventoryExceedsBeginningPlusPurchases && usesScheduleFSpecialInventoryMethod
        ? -inventoryDifference
        : inventoryDifference;
      const line49Candidate = line49NeedsUnresolvedMethod || line49Cents > SAFE_CENTS || line49Cents < -SAFE_CENTS
        ? null
        : Number(line49Cents);
      // Both Schedule F line 50 branches simplify to line 44 - line 47 + line 48.
      // When the method is unresolved and line 48 exceeds line 47, line 49 is
      // still blocked, but line 50 has the same result under either form branch.
      const line50Cents = BigInt(line44Candidate) - inventoryTotal + endingInventory;
      const line50Candidate = line50Cents === null || line50Cents > SAFE_CENTS || line50Cents < -SAFE_CENTS
        ? null
        : Number(line50Cents);
      checks['49'] = makeLineCheck(facts, '49', line49Candidate, blankLines);
      checks['50'] = makeLineCheck(facts, '50', line50Candidate, blankLines);
      line9CandidateCents = line50Candidate;
      if (line49NeedsUnresolvedMethod) {
        blockers.push('Accrual line 48 exceeds line 47, but the recorded inventory method is unresolved. Schedule F line 49 sign cannot be independently checked until it is known whether the farm-price or unit-livestock-price method applies.');
      }
    }
  }

  checks['9'] = makeLineCheck(facts, '9', line9CandidateCents, blankLines);
  const expenseLines = activeExpenseLines(taxYear);
  const expenseTotal = addLines(facts, expenseLines, blankLines);
  const line33CandidateCents = expenseTotal === null ? null : toSafeCents(expenseTotal / 100n);
  checks['33'] = makeLineCheck(facts, '33', line33CandidateCents, blankLines);
  const rawLine34Cents = line9CandidateCents === null || line33CandidateCents === null
    ? null
    : BigInt(line9CandidateCents) - BigInt(line33CandidateCents);
  const rawLine34CandidateCents = rawLine34Cents === null || rawLine34Cents > SAFE_CENTS || rawLine34Cents < -SAFE_CENTS
    ? null
    : Number(rawLine34Cents);
  checks['34'] = makeLineCheck(facts, '34', rawLine34CandidateCents, blankLines);

  for (const [line, check] of Object.entries(checks)) {
    if (check.status === 'mismatch') {
      blockers.push(`Reported Schedule F line ${line} differs from the raw arithmetic candidate; review the source, worksheet, and any applicable tax limitations before drawing a conclusion.`);
    } else if (check.status === 'blocked') {
      blockers.push(`Schedule F line ${line} arithmetic could not be checked because a required input is unresolved, unavailable under the current fact contract, or outside safe integer precision.`);
    }
  }

  return {
    status: 'needs_review',
    version: FEDERAL_SCHEDULE_F_LINE_ARITHMETIC_VERSION,
    taxYear,
    sourceState: SCHEDULE_F_FORM_AUTHORITIES[taxYear].sourceState,
    authority: SCHEDULE_F_FORM_AUTHORITIES[taxYear],
    accountingMethod: facts.accountingMethod,
    lineChecks: checks,
    rawLine34CandidateCents,
    blankLinesTreatedAsZero: [...blankLines].sort(),
    calculationPermitted: false,
    verifiedFactCount: 0,
    taxCents: null,
    refundCents: null,
    balanceDueCents: null,
    blockers: [...new Set(blockers)],
  };
}
