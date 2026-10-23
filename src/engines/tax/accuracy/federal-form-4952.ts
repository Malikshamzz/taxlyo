import { deepFreeze } from './integrity';

/**
 * Reported source-form subtotals replayed by the year-specific Form 4952
 * adapters. This contract does not determine whether the underlying amounts
 * or elections qualify.
 */
export interface FederalForm4952ReportedAmounts {
  readonly investmentInterestExpensePaidCents: number;
  readonly priorYearDisallowedInterestExpenseCents: number;
  readonly grossInvestmentPropertyIncomeCents: number;
  readonly qualifiedDividendsIncludedCents: number;
  readonly investmentPropertyNetGainCents: number;
  readonly investmentPropertyNetCapitalGainCents: number;
  readonly electedInvestmentIncomeCents: number;
  /**
   * Form 4952 line 4e dotted-line election used in the Schedule D Tax
   * Worksheet. When omitted, the full Form 4952 line 4e amount is used.
   */
  readonly scheduleDTaxWorksheetLine4eElectionCents?: number;
  readonly investmentExpensesCents: number;
}

export type FederalForm4952Input2024 = FederalForm4952ReportedAmounts & {
  readonly taxYear: 2024;
};

export type FederalForm4952Input2025 = FederalForm4952ReportedAmounts & {
  readonly taxYear: 2025;
};

export type FederalForm4952Input = FederalForm4952Input2024 | FederalForm4952Input2025;

export type FederalForm4952AuthorityId =
  | 'irs.form.4952.investment-interest.2024'
  | 'irs.form.4952.investment-interest.2025';

export type FederalForm4952LineNumber =
  | '1' | '2' | '3' | '4a' | '4b' | '4c' | '4d' | '4e' | '4f' | '4g' | '4h' | '5' | '6' | '7' | '8';

export interface FederalForm4952WorksheetTrace {
  readonly form: 'Form 4952';
  readonly taxYear: 2024 | 2025;
  readonly status: 'calculated';
  readonly authorityIds: readonly FederalForm4952AuthorityId[];
  readonly lines: readonly {
    readonly line: FederalForm4952LineNumber;
    readonly amountCents: number;
  }[];
  readonly scheduleDTaxWorksheetLine3Cents: number;
  readonly scheduleDTaxWorksheetLine4Cents: number;
  readonly limitations: readonly string[];
}

export type FederalForm4952WorksheetTrace2024 = FederalForm4952WorksheetTrace & {
  readonly taxYear: 2024;
  readonly authorityIds: readonly ['irs.form.4952.investment-interest.2024'];
};

export type FederalForm4952WorksheetTrace2025 = FederalForm4952WorksheetTrace & {
  readonly taxYear: 2025;
  readonly authorityIds: readonly ['irs.form.4952.investment-interest.2025'];
};

export type FederalForm4952Calculation =
  | FederalForm4952WorksheetTrace2024
  | FederalForm4952WorksheetTrace2025;

export interface FederalForm4952Result {
  readonly status: 'calculated' | 'invalid_input' | 'unsupported';
  readonly calculation: FederalForm4952Calculation | null;
  readonly blockers: readonly string[];
}

export type FederalForm4952Result2024 = FederalForm4952Result & {
  readonly calculation: FederalForm4952WorksheetTrace2024 | null;
};

export type FederalForm4952Result2025 = FederalForm4952Result & {
  readonly calculation: FederalForm4952WorksheetTrace2025 | null;
};

function isSafeNonNegativeCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function safeAdd(left: number, right: number): number | null {
  const sum = left + right;
  return Number.isSafeInteger(sum) ? sum : null;
}

function unsupportedResult(message: string): FederalForm4952Result {
  return deepFreeze({
    status: 'unsupported',
    calculation: null,
    blockers: [message],
  });
}

/**
 * Replays reported-line arithmetic for the 2024 or 2025 Form 4952.
 *
 * A calculated trace remains research evidence. It does not authenticate the
 * reported lines or establish the legal treatment of the underlying facts.
 */
export function calculateFederalForm4952(
  input: FederalForm4952Input,
): FederalForm4952Result {
  if (!input || typeof input !== 'object' || (input.taxYear !== 2024 && input.taxYear !== 2025)) {
    return unsupportedResult('The Form 4952 worksheet adapter supports tax years 2024 and 2025 only.');
  }

  const amounts = [
    input.investmentInterestExpensePaidCents,
    input.priorYearDisallowedInterestExpenseCents,
    input.grossInvestmentPropertyIncomeCents,
    input.qualifiedDividendsIncludedCents,
    input.investmentPropertyNetGainCents,
    input.investmentPropertyNetCapitalGainCents,
    input.electedInvestmentIncomeCents,
    input.investmentExpensesCents,
  ];
  if (!amounts.every(isSafeNonNegativeCents)
    || (input.scheduleDTaxWorksheetLine4eElectionCents !== undefined
      && !isSafeNonNegativeCents(input.scheduleDTaxWorksheetLine4eElectionCents))) {
    return deepFreeze({
      status: 'invalid_input',
      calculation: null,
      blockers: ['Form 4952 inputs must be safe non-negative integer-cent amounts; omitted required amounts are not treated as zero.'],
    });
  }

  if (input.qualifiedDividendsIncludedCents > input.grossInvestmentPropertyIncomeCents) {
    return deepFreeze({
      status: 'invalid_input',
      calculation: null,
      blockers: ['Form 4952 line 4b cannot exceed line 4a.'],
    });
  }

  const line3Cents = safeAdd(
    input.investmentInterestExpensePaidCents,
    input.priorYearDisallowedInterestExpenseCents,
  );
  const line4eCents = Math.min(
    input.investmentPropertyNetGainCents,
    input.investmentPropertyNetCapitalGainCents,
  );
  const maximumLine4gCents = safeAdd(input.qualifiedDividendsIncludedCents, line4eCents);
  if (line3Cents === null || maximumLine4gCents === null) {
    return deepFreeze({
      status: 'invalid_input',
      calculation: null,
      blockers: ['Form 4952 line arithmetic exceeds the safe integer-cent range.'],
    });
  }

  if (input.electedInvestmentIncomeCents > maximumLine4gCents) {
    return deepFreeze({
      status: 'invalid_input',
      calculation: null,
      blockers: ['Form 4952 line 4g cannot exceed the sum of lines 4b and 4e.'],
    });
  }

  const scheduleDTaxWorksheetLine4Cents = input.scheduleDTaxWorksheetLine4eElectionCents
    ?? line4eCents;
  const minimumLine4eElectionCents = Math.max(
    0,
    input.electedInvestmentIncomeCents - input.qualifiedDividendsIncludedCents,
  );
  const maximumLine4eElectionCents = Math.min(line4eCents, input.electedInvestmentIncomeCents);
  if (scheduleDTaxWorksheetLine4Cents > line4eCents
    || (input.scheduleDTaxWorksheetLine4eElectionCents !== undefined
      && scheduleDTaxWorksheetLine4Cents < minimumLine4eElectionCents)
    || (input.scheduleDTaxWorksheetLine4eElectionCents !== undefined
      && scheduleDTaxWorksheetLine4Cents > maximumLine4eElectionCents)) {
    return deepFreeze({
      status: 'invalid_input',
      calculation: null,
      blockers: ['The Form 4952 dotted-line amount must be within the net-capital-gain amount that can be attributed to the line 4g election.'],
    });
  }

  const line4cCents = input.grossInvestmentPropertyIncomeCents - input.qualifiedDividendsIncludedCents;
  const line4fCents = input.investmentPropertyNetGainCents - line4eCents;
  const line4hPart1Cents = safeAdd(line4cCents, line4fCents);
  const line4hCents = line4hPart1Cents === null
    ? null
    : safeAdd(line4hPart1Cents, input.electedInvestmentIncomeCents);
  if (line4hCents === null) {
    return deepFreeze({
      status: 'invalid_input',
      calculation: null,
      blockers: ['Form 4952 line 4h arithmetic exceeds the safe integer-cent range.'],
    });
  }

  const line6Cents = Math.max(0, line4hCents - input.investmentExpensesCents);
  const line7Cents = Math.max(0, line3Cents - line6Cents);
  const line8Cents = Math.min(line3Cents, line6Cents);
  const lines: FederalForm4952WorksheetTrace['lines'] = [
    { line: '1', amountCents: input.investmentInterestExpensePaidCents },
    { line: '2', amountCents: input.priorYearDisallowedInterestExpenseCents },
    { line: '3', amountCents: line3Cents },
    { line: '4a', amountCents: input.grossInvestmentPropertyIncomeCents },
    { line: '4b', amountCents: input.qualifiedDividendsIncludedCents },
    { line: '4c', amountCents: line4cCents },
    { line: '4d', amountCents: input.investmentPropertyNetGainCents },
    { line: '4e', amountCents: line4eCents },
    { line: '4f', amountCents: line4fCents },
    { line: '4g', amountCents: input.electedInvestmentIncomeCents },
    { line: '4h', amountCents: line4hCents },
    { line: '5', amountCents: input.investmentExpensesCents },
    { line: '6', amountCents: line6Cents },
    { line: '7', amountCents: line7Cents },
    { line: '8', amountCents: line8Cents },
  ];
  const nextTaxYear = input.taxYear + 1;
  const calculationFields = {
    form: 'Form 4952' as const,
    status: 'calculated' as const,
    lines,
    scheduleDTaxWorksheetLine3Cents: input.electedInvestmentIncomeCents,
    scheduleDTaxWorksheetLine4Cents,
    limitations: [
      'The trace calculates arithmetic from reported Form 4952 and investment-property subtotals; it does not determine debt-proceeds allocation, investment-property eligibility, income or expense classification, or source completeness.',
      'The line 4g amount is a reported election. Its validity and any election-revocation history are not adjudicated.',
      `Form 4952 line 7 carryforward to tax year ${nextTaxYear} is not reconciled to a persisted subsequent-year Form 4952.`,
      'The result is research-only and does not establish a Schedule A deduction or filing readiness.',
    ],
  };
  const calculation: FederalForm4952Calculation = input.taxYear === 2024
    ? {
      ...calculationFields,
      taxYear: 2024,
      authorityIds: ['irs.form.4952.investment-interest.2024'],
    }
    : {
      ...calculationFields,
      taxYear: 2025,
      authorityIds: ['irs.form.4952.investment-interest.2025'],
    };

  return deepFreeze({
    status: 'calculated',
    calculation,
    blockers: [],
  });
}

/** Replays Form 4952 line arithmetic against the retained 2024 source. */
export function calculateFederalForm4952_2024(
  input: FederalForm4952Input2024,
): FederalForm4952Result2024 {
  if (!input || input.taxYear !== 2024) {
    return unsupportedResult('The Form 4952 worksheet adapter supports tax year 2024 only.') as FederalForm4952Result2024;
  }
  return calculateFederalForm4952(input) as FederalForm4952Result2024;
}

/** Replays Form 4952 line arithmetic against the retained 2025 source. */
export function calculateFederalForm4952_2025(
  input: FederalForm4952Input2025,
): FederalForm4952Result2025 {
  if (!input || input.taxYear !== 2025) {
    return unsupportedResult('The Form 4952 worksheet adapter supports tax year 2025 only.') as FederalForm4952Result2025;
  }
  return calculateFederalForm4952(input) as FederalForm4952Result2025;
}
