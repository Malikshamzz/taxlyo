import type { W2Recipient } from './federal-w2-accuracy';

export interface FederalForm4137EmployerInput {
  /** Stable employer key shared with the corresponding persisted Form W-2 rows. */
  readonly employerId: string;
  /** Raw calendar-month cash and charge tips received, in cents, for January through December. */
  readonly tipsReceivedByMonthCents: readonly number[];
  /** Of each month's tips, amounts included in this tax year's Form 4137 reported-tip total. */
  readonly tipsReportedByMonthCents: readonly number[];
  /** Prior-year December tips reported timely by the deadline in this tax year. */
  readonly tipsReportedFromPriorYearDecemberByDeadlineCents: number;
  /**
   * Current-year December tips reported timely by the following-year deadline.
   * IRS instructions place these timely reports in the following reporting
   * year, so they are excluded from this year's Form 4137 lines 2 through 6.
   * Late reports after that deadline stay in the current-year amount above.
   */
  readonly tipsReportedTimelyByFollowingTaxYearDeadlineCents: number;
  /** Qualified tips included in this employer's Form 4137 line 4. */
  readonly qualifiedUnreportedTipsCents: number;
  readonly tippedOccupationIsListed: boolean;
  readonly tradeOrBusinessIsNotSpecifiedServiceBusiness: boolean;
  readonly supportingStatementAvailable: boolean;
  /** Tips taxed only at 1.45% Medicare because government pay was not Social Security-taxable. */
  readonly medicareOnlyGovernmentTipsCents: number;
  /** Set only when adequate records establish unreported tips below W-2 box 8. */
  readonly adequateRecordsSupportAllocatedTipsBelowBox8: boolean;
  readonly sourceDocumentReference?: string | null;
}

export type FederalForm4137DataSource = 'user_entered' | 'document_extracted' | 'estimated' | 'imported';

export interface FederalForm4137RecipientInput {
  readonly recipient: W2Recipient;
  readonly dataSource: FederalForm4137DataSource;
  /** Form 4137 line 8 includes the recipient's RRTA compensation. */
  readonly rrtaCompensationCents: number;
  readonly employers: readonly FederalForm4137EmployerInput[];
  /** Trusted server-side fact-row keys whose current eligibility review was revalidated. */
  readonly eligibilityAdjudicatedEmployerIds?: readonly string[];
}

export interface FederalForm4137EmployerLine1Trace {
  readonly employerId: string;
  /** Form 4137 line 1 column (c), after both cross-year timing rules. */
  readonly totalTipsReceivedCents: number;
  readonly tipsReportedToEmployerCents: number;
  readonly unreportedTipsCents: number;
  readonly calendarYearTipsReceivedCents: number;
  readonly priorYearDecemberTipsReportedTimelyCents: number;
  readonly tipsReportedTimelyByFollowingTaxYearDeadlineCents: number;
}

export interface FederalForm4137WorksheetLineTrace {
  readonly line: '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13';
  readonly amountCents: number;
}

export interface FederalForm4137RecipientCalculation {
  readonly taxYear: 2024 | 2025 | 2026;
  readonly recipient: W2Recipient;
  readonly dataSource: FederalForm4137DataSource;
  readonly employers: readonly FederalForm4137EmployerLine1Trace[];
  readonly line2TipsReceivedCents: number;
  readonly line3TipsReportedCents: number;
  readonly line4UnreportedTipsCents: number;
  readonly line5UnderTwentyDollarTipsCents: number;
  readonly line6MedicareTipsCents: number;
  readonly line7SocialSecurityWageBaseCents: number;
  readonly line8WagesAndRailroadCompensationCents: number;
  readonly line9RemainingSocialSecurityWageBaseCents: number;
  readonly line10SocialSecurityTipsCents: number;
  readonly line11SocialSecurityTaxCents: number;
  readonly line12MedicareTaxCents: number;
  readonly line13Schedule2TaxCents: number;
  readonly qualifiedUnreportedTipsCents: number;
  readonly rrtaCompensationCents: number;
}

export interface FederalForm4137Calculation {
  readonly taxYear: 2024 | 2025 | 2026;
  /** True for 2026 because the retained IRS Form 4137 is an early-release draft. */
  readonly provisional: boolean;
  readonly recipients: readonly FederalForm4137RecipientCalculation[];
  readonly line4UnreportedTipsCents: number;
  readonly line6MedicareTipsCents: number;
  readonly line13Schedule2TaxCents: number;
  readonly qualifiedUnreportedTipsCents: number;
  readonly blockers: readonly string[];
}

export const FORM_4137_SOCIAL_SECURITY_WAGE_BASE_CENTS_BY_YEAR = {
  2024: 16_860_000,
  2025: 17_610_000,
  2026: 18_450_000,
} as const;
export const FORM_4137_2024_SOCIAL_SECURITY_WAGE_BASE_CENTS = FORM_4137_SOCIAL_SECURITY_WAGE_BASE_CENTS_BY_YEAR[2024];
export const FORM_4137_2025_SOCIAL_SECURITY_WAGE_BASE_CENTS = FORM_4137_SOCIAL_SECURITY_WAGE_BASE_CENTS_BY_YEAR[2025];
export const FORM_4137_2026_SOCIAL_SECURITY_WAGE_BASE_CENTS = FORM_4137_SOCIAL_SECURITY_WAGE_BASE_CENTS_BY_YEAR[2026];

function isCents(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === 'number' && value >= 0;
}

function checkedSum(values: readonly number[]): number | undefined {
  let total = 0n;
  for (const value of values) {
    if (!isCents(value)) return undefined;
    total += BigInt(value);
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) return undefined;
  }
  return Number(total);
}

/** Derives Form 4137 line 1(c) from the saved employer month facts. */
export function deriveFederalForm4137EmployerLine1ColumnCCents(
  employer: Pick<FederalForm4137EmployerInput,
    | 'tipsReceivedByMonthCents'
    | 'tipsReportedByMonthCents'
    | 'tipsReportedFromPriorYearDecemberByDeadlineCents'
    | 'tipsReportedTimelyByFollowingTaxYearDeadlineCents'>,
): number | null {
  if (!Array.isArray(employer.tipsReceivedByMonthCents)
    || employer.tipsReceivedByMonthCents.length !== 12
    || !Array.isArray(employer.tipsReportedByMonthCents)
    || employer.tipsReportedByMonthCents.length !== 12) return null;
  const received = checkedSum(employer.tipsReceivedByMonthCents);
  const reported = checkedSum(employer.tipsReportedByMonthCents);
  const timelyNextYearTips = employer.tipsReportedTimelyByFollowingTaxYearDeadlineCents;
  const priorYearDecemberTimelyTips = employer.tipsReportedFromPriorYearDecemberByDeadlineCents;
  const decemberReceived = employer.tipsReceivedByMonthCents[11];
  const decemberReported = employer.tipsReportedByMonthCents[11];
  if (received === undefined || reported === undefined
    || !isCents(timelyNextYearTips) || !isCents(priorYearDecemberTimelyTips)
    || employer.tipsReportedByMonthCents.some((amount, month) =>
      !isCents(amount) || amount > employer.tipsReceivedByMonthCents[month])
    || timelyNextYearTips > decemberReceived
    || BigInt(decemberReported) + BigInt(timelyNextYearTips) > BigInt(decemberReceived)) return null;
  const currentYearLine1C = received - timelyNextYearTips;
  if (reported > currentYearLine1C) return null;
  return checkedSum([currentYearLine1C, priorYearDecemberTimelyTips]) ?? null;
}

function multiplyAndRoundCents(amountCents: number, numerator: bigint, denominator: bigint): number {
  const product = BigInt(amountCents) * numerator;
  return Number((product + denominator / 2n) / denominator);
}

/**
 * Calculates 2024–2026 Form 4137 lines from month-level source facts. The 2026
 * worksheet is provisional because it uses an early-release IRS draft. It does
 * not accept already-computed Form 4137 line 10 as a substitute for the
 * employer, under-$20-month, allocated-tip, and wage-base facts.
 */
export function calculateFederalForm4137(input: {
  readonly taxYear: 2024 | 2025 | 2026;
  readonly recipients: readonly FederalForm4137RecipientInput[];
  readonly expectedEmployersByRecipient: Readonly<Record<W2Recipient, readonly string[]>>;
  readonly socialSecurityWagesByRecipient: Readonly<Record<W2Recipient, number>>;
  readonly allocatedTipsByRecipientEmployer: Readonly<Record<string, number>>;
}): FederalForm4137Calculation {
  const blockers: string[] = [];
  const socialSecurityWageBaseCents = FORM_4137_SOCIAL_SECURITY_WAGE_BASE_CENTS_BY_YEAR[input.taxYear];
  const seenRecipients = new Set<W2Recipient>();
  const recipientResults: FederalForm4137RecipientCalculation[] = [];

  for (const recipientInput of input.recipients) {
    const recipient = recipientInput.recipient;
    if (recipient !== 'primary' && recipient !== 'spouse') {
      blockers.push('Form 4137 recipient must be primary or spouse.');
      continue;
    }
    if (seenRecipients.has(recipient)) {
      blockers.push(`Form 4137 has duplicate recipient input for ${recipient}.`);
      continue;
    }
    seenRecipients.add(recipient);

    if (!['user_entered', 'document_extracted', 'estimated', 'imported'].includes(recipientInput.dataSource)) {
      blockers.push(`Form 4137 data source for ${recipient} is invalid.`);
    } else if (recipientInput.dataSource === 'estimated') {
      blockers.push(`Estimated Form 4137 facts for ${recipient} cannot determine tip income or employment taxes.`);
    }

    if (!isCents(recipientInput.rrtaCompensationCents)) {
      blockers.push(`Form 4137 RRTA compensation for ${recipient} must be explicitly resolved as non-negative integer cents.`);
    }

    const expectedEmployerRows = input.expectedEmployersByRecipient[recipient];
    if (!Array.isArray(expectedEmployerRows)) {
      blockers.push(`Form 4137 expected employer coverage is unavailable for ${recipient}.`);
      continue;
    }
    const expectedEmployers = new Set(expectedEmployerRows);
    const seenEmployers = new Set<string>();
    const employerLines: FederalForm4137EmployerLine1Trace[] = [];
    const employerLine4: number[] = [];
    const employerLine5: number[] = [];
    const employerLine6: number[] = [];
    const employerQualifiedTips: number[] = [];
    const employerMedicareOnlyTips: number[] = [];
    const line2Parts: number[] = [];
    const line3Parts: number[] = [];

    for (const employer of recipientInput.employers) {
      if (!employer.employerId || seenEmployers.has(employer.employerId)) {
        blockers.push(`Form 4137 has a missing or duplicate employer row for ${recipient}.`);
        continue;
      }
      seenEmployers.add(employer.employerId);
      if (!expectedEmployers.has(employer.employerId)) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} does not match a persisted Form W-2 employer.`);
      }

      if (!Array.isArray(employer.tipsReceivedByMonthCents)
        || employer.tipsReceivedByMonthCents.length !== 12
        || !Array.isArray(employer.tipsReportedByMonthCents)
        || employer.tipsReportedByMonthCents.length !== 12) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} requires 12 monthly received-tip and reported-tip amounts.`);
        continue;
      }
      const received = checkedSum(employer.tipsReceivedByMonthCents);
      const reported = checkedSum(employer.tipsReportedByMonthCents);
      if (received === undefined || reported === undefined) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} has an invalid or unsafe monthly amount.`);
        continue;
      }
      const invalidMonthlyReport = employer.tipsReportedByMonthCents.some((amount, month) =>
        !isCents(amount) || amount > employer.tipsReceivedByMonthCents[month],
      );
      if (invalidMonthlyReport) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} reports more tips than were received in at least one month.`);
        continue;
      }

      if (!isCents(employer.tipsReportedTimelyByFollowingTaxYearDeadlineCents)) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} needs an explicit amount of December tips reported timely by the following-year deadline.`);
        continue;
      }
      if (!isCents(employer.tipsReportedFromPriorYearDecemberByDeadlineCents)) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} needs an explicit amount of prior-year December tips reported timely by this-year's deadline.`);
        continue;
      }
      const priorYearDecemberTimelyTips = employer.tipsReportedFromPriorYearDecemberByDeadlineCents;
      const timelyNextYearTips = employer.tipsReportedTimelyByFollowingTaxYearDeadlineCents;
      const decemberReceived = employer.tipsReceivedByMonthCents[11];
      const decemberReportedForCurrentYear = employer.tipsReportedByMonthCents[11];
      if (timelyNextYearTips > decemberReceived
        || BigInt(decemberReportedForCurrentYear) + BigInt(timelyNextYearTips) > BigInt(decemberReceived)) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} has conflicting December tips reported in ${input.taxYear} and timely in ${input.taxYear + 1}.`);
        continue;
      }
      const currentYearLine2 = received - timelyNextYearTips;
      if (reported > currentYearLine2) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} reported tips cannot exceed current-year tips after timely following-year reports.`);
        continue;
      }
      const line2Employer = deriveFederalForm4137EmployerLine1ColumnCCents(employer);
      const line3Employer = checkedSum([reported, priorYearDecemberTimelyTips]);
      if (line2Employer === null || line3Employer === undefined) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} cross-year tip totals exceed safe integer cents.`);
        continue;
      }
      const unreported = line2Employer - line3Employer;
      let underTwentyUnreported = 0n;
      for (let month = 0; month < 12; month += 1) {
        const monthReceived = employer.tipsReceivedByMonthCents[month];
        const monthReported = employer.tipsReportedByMonthCents[month];
        const nextYearReported = month === 11 ? timelyNextYearTips : 0;
        if (monthReceived < 2_000) {
          underTwentyUnreported += BigInt(monthReceived - monthReported - nextYearReported);
        }
      }
      if (underTwentyUnreported > BigInt(Number.MAX_SAFE_INTEGER)) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} has an unsafe under-$20 amount.`);
        continue;
      }
      const line5 = Number(underTwentyUnreported);
      const line6 = unreported - line5;
      if (!isCents(employer.qualifiedUnreportedTipsCents)
        || employer.qualifiedUnreportedTipsCents > unreported) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} qualified tips must be within that employer's unreported-tip amount.`);
        continue;
      }
      if (input.taxYear === 2024 && employer.qualifiedUnreportedTipsCents > 0) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} cannot claim a Schedule 1-A qualified-tip deduction for tax year 2024.`);
      }
      const eligibilityAdjudicated = recipientInput.eligibilityAdjudicatedEmployerIds?.includes(employer.employerId) === true;
      if (typeof employer.adequateRecordsSupportAllocatedTipsBelowBox8 !== 'boolean'
        || (!eligibilityAdjudicated && (typeof employer.tippedOccupationIsListed !== 'boolean'
          || typeof employer.tradeOrBusinessIsNotSpecifiedServiceBusiness !== 'boolean'
          || typeof employer.supportingStatementAvailable !== 'boolean'))) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} requires explicit qualified-tip, records, and allocated-tip findings.`);
        continue;
      }
      if (employer.qualifiedUnreportedTipsCents > 0 && !eligibilityAdjudicated) {
        if (!employer.tippedOccupationIsListed
          || !employer.tradeOrBusinessIsNotSpecifiedServiceBusiness
          || !employer.supportingStatementAvailable
          || !employer.sourceDocumentReference?.trim()) {
          blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} qualified tips require an eligible occupation, a non-specified-service business, and supporting records.`);
        }
      }
      if (!isCents(employer.medicareOnlyGovernmentTipsCents)
        || employer.medicareOnlyGovernmentTipsCents > line6) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} Medicare-only government tips must not exceed line 6 tips.`);
        continue;
      }
      if (employer.medicareOnlyGovernmentTipsCents > 0
        && (!employer.supportingStatementAvailable || !employer.sourceDocumentReference?.trim())) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} Medicare-only government tips require supporting records.`);
        continue;
      }
      const allocatedKey = `${recipient}:${employer.employerId}`;
      const allocatedTips = input.allocatedTipsByRecipientEmployer[allocatedKey];
      if (!isCents(allocatedTips)) {
        blockers.push(`Form W-2 box 8 allocated tips for ${recipient} employer ${employer.employerId} must be explicitly resolved.`);
        continue;
      }
      if (unreported < allocatedTips
        && (!employer.adequateRecordsSupportAllocatedTipsBelowBox8
          || !employer.supportingStatementAvailable
          || !employer.sourceDocumentReference?.trim())) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} reports tips below W-2 box 8 without an adequate-record source reference.`);
        continue;
      }
      if (employer.adequateRecordsSupportAllocatedTipsBelowBox8
        && (!employer.supportingStatementAvailable || !employer.sourceDocumentReference?.trim())) {
        blockers.push(`Form 4137 employer ${employer.employerId} for ${recipient} claims lower allocated tips without a supporting source reference.`);
        continue;
      }

      employerLines.push({
        employerId: employer.employerId,
        totalTipsReceivedCents: line2Employer,
        tipsReportedToEmployerCents: line3Employer,
        unreportedTipsCents: unreported,
        calendarYearTipsReceivedCents: received,
        priorYearDecemberTipsReportedTimelyCents: priorYearDecemberTimelyTips,
        tipsReportedTimelyByFollowingTaxYearDeadlineCents: timelyNextYearTips,
      });
      line2Parts.push(line2Employer);
      line3Parts.push(line3Employer);
      employerLine4.push(unreported);
      employerLine5.push(line5);
      employerLine6.push(line6);
      employerQualifiedTips.push(employer.qualifiedUnreportedTipsCents);
      employerMedicareOnlyTips.push(employer.medicareOnlyGovernmentTipsCents);
    }

    for (const expectedEmployer of expectedEmployers) {
      if (!seenEmployers.has(expectedEmployer)) {
        blockers.push(`Form 4137 employer facts are missing for ${recipient} Form W-2 employer ${expectedEmployer}; enter explicit monthly zeroes when there were no unreported tips.`);
      }
    }

    const line2 = checkedSum(line2Parts);
    const line3 = checkedSum(line3Parts);
    const line4 = checkedSum(employerLine4);
    const line5 = checkedSum(employerLine5);
    const line6 = line4 !== undefined && line5 !== undefined ? line4 - line5 : undefined;
    const qualifiedTips = checkedSum(employerQualifiedTips);
    const medicareOnlyTips = checkedSum(employerMedicareOnlyTips);
    const rrta = isCents(recipientInput.rrtaCompensationCents) ? recipientInput.rrtaCompensationCents : 0;
    const recipientSocialSecurityWages = input.socialSecurityWagesByRecipient[recipient];
    const rrtaForSocialSecurityWageBase = Math.min(rrta, socialSecurityWageBaseCents);
    const line8 = isCents(recipientSocialSecurityWages)
      ? checkedSum([recipientSocialSecurityWages, rrtaForSocialSecurityWageBase])
      : undefined;
    if (line8 === undefined) blockers.push(`Form 4137 line 8 wages and RRTA compensation for ${recipient} are invalid or unsafe.`);
    if (line2 === undefined || line3 === undefined || line4 === undefined || line5 === undefined
      || line6 === undefined || qualifiedTips === undefined || medicareOnlyTips === undefined || line8 === undefined) {
      continue;
    }
    if (line4 !== line2 - line3) {
      blockers.push(`Form 4137 lines 2 through 4 do not reconcile for ${recipient}.`);
      continue;
    }
    const line7 = socialSecurityWageBaseCents;
    const line9 = Math.max(0, line7 - line8);
    const line10 = Math.min(Math.max(0, line6 - medicareOnlyTips), line9);
    const line11 = multiplyAndRoundCents(line10, 62n, 1_000n);
    const line12 = multiplyAndRoundCents(line6, 145n, 10_000n);
    const line13 = line11 + line12;
    recipientResults.push({
      taxYear: input.taxYear,
      recipient,
      dataSource: recipientInput.dataSource,
      employers: employerLines,
      line2TipsReceivedCents: line2,
      line3TipsReportedCents: line3,
      line4UnreportedTipsCents: line4,
      line5UnderTwentyDollarTipsCents: line5,
      line6MedicareTipsCents: line6,
      line7SocialSecurityWageBaseCents: line7,
      line8WagesAndRailroadCompensationCents: line8,
      line9RemainingSocialSecurityWageBaseCents: line9,
      line10SocialSecurityTipsCents: line10,
      line11SocialSecurityTaxCents: line11,
      line12MedicareTaxCents: line12,
      line13Schedule2TaxCents: line13,
      qualifiedUnreportedTipsCents: qualifiedTips,
      rrtaCompensationCents: rrta,
    });
  }

  for (const recipient of ['primary', 'spouse'] as const) {
    if (input.expectedEmployersByRecipient[recipient].length > 0 && !seenRecipients.has(recipient)) {
      blockers.push(`Form 4137 recipient facts are missing for ${recipient}; each W-2 recipient needs explicit employer coverage.`);
    }
  }

  const totals = {
    line4UnreportedTipsCents: checkedSum(recipientResults.map((row) => row.line4UnreportedTipsCents)) ?? 0,
    line6MedicareTipsCents: checkedSum(recipientResults.map((row) => row.line6MedicareTipsCents)) ?? 0,
    line13Schedule2TaxCents: checkedSum(recipientResults.map((row) => row.line13Schedule2TaxCents)) ?? 0,
    qualifiedUnreportedTipsCents: checkedSum(recipientResults.map((row) => row.qualifiedUnreportedTipsCents)) ?? 0,
  };
  if (blockers.length > 0) {
    return { taxYear: input.taxYear, provisional: input.taxYear === 2026, recipients: recipientResults, ...totals, blockers };
  }
  return { taxYear: input.taxYear, provisional: input.taxYear === 2026, recipients: recipientResults, ...totals, blockers: [] };
}

/** Backward-compatible entry point for existing 2025 callers. */
export function calculateFederalForm4137_2025(input: {
  readonly recipients: readonly FederalForm4137RecipientInput[];
  readonly expectedEmployersByRecipient: Readonly<Record<W2Recipient, readonly string[]>>;
  readonly socialSecurityWagesByRecipient: Readonly<Record<W2Recipient, number>>;
  readonly allocatedTipsByRecipientEmployer: Readonly<Record<string, number>>;
}): FederalForm4137Calculation {
  return calculateFederalForm4137({ taxYear: 2025, ...input });
}
