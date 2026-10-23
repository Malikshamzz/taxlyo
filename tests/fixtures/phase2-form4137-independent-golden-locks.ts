import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FederalForm4137RecipientInput } from '@/engines/tax/accuracy/federal-form-4137';

export const PHASE2_2024_FORM4137_CROSS_YEAR_INPUT: FederalForm4137RecipientInput = deepFreeze({
  recipient: 'primary',
  dataSource: 'user_entered',
  rrtaCompensationCents: 0,
  employers: [{
    employerId: 'golden-employer-2024',
    tipsReceivedByMonthCents: [10_000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1_500],
    tipsReportedByMonthCents: [7_000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    tipsReportedFromPriorYearDecemberByDeadlineCents: 5_000,
    tipsReportedTimelyByFollowingTaxYearDeadlineCents: 1_000,
    qualifiedUnreportedTipsCents: 0,
    tippedOccupationIsListed: false,
    tradeOrBusinessIsNotSpecifiedServiceBusiness: false,
    supportingStatementAvailable: false,
    medicareOnlyGovernmentTipsCents: 0,
    adequateRecordsSupportAllocatedTipsBelowBox8: false,
  }],
});

export const PHASE2_2024_FORM4137_CROSS_YEAR_INDEPENDENT_GOLDEN = deepFreeze({
  id: 'PH2-GOLD-FORM4137-2024-CROSS-YEAR-001',
  sourceAuthorities: [{
    id: 'irs.form-4137.2024',
    sha256: '38f00f6c85879b5b0656eba1b72e0e9c4fee665c55fce641f5813171334b96fe',
    locator: 'Lines 1–13; Specific Instructions, columns (c)/(d) for timely December 2023 and December 2024 tips; $168,600 line 7 wage base',
  }],
  independentDerivation: 'Prior-year December tips of $50 reported by January 10, 2024 are included in both line 2 and line 3. Current-year January tips are $100 received and $70 reported. December 2024 tips are $15 received, of which $10 reported timely by January 10, 2025 belongs to 2025 and is excluded from 2024. Therefore line 2 is $50 + $100 + $15 − $10 = $155; line 3 is $50 + $70 = $120; line 4 is $35. December tips received were below $20, leaving $5 not required to be reported; line 5 is $5 and line 6 is $30. Line 8 uses $150,120 of Social Security wages; line 9 is $168,600 − $150,120 = $18,480; line 10 is $30. Line 11 is $30 × 6.2% = $1.86; line 12 is $30 × 1.45% = $0.435 rounded to $0.44; line 13 is $2.30.',
  input: PHASE2_2024_FORM4137_CROSS_YEAR_INPUT,
  expectedEmployer: {
    totalTipsReceivedCents: 15_500,
    tipsReportedToEmployerCents: 12_000,
    unreportedTipsCents: 3_500,
    calendarYearTipsReceivedCents: 11_500,
    priorYearDecemberTipsReportedTimelyCents: 5_000,
    tipsReportedTimelyByFollowingTaxYearDeadlineCents: 1_000,
  },
  expectedLines: [
    { line: '2', amountCents: 15_500 },
    { line: '3', amountCents: 12_000 },
    { line: '4', amountCents: 3_500 },
    { line: '5', amountCents: 500 },
    { line: '6', amountCents: 3_000 },
    { line: '7', amountCents: 16_860_000 },
    { line: '8', amountCents: 15_012_000 },
    { line: '9', amountCents: 1_848_000 },
    { line: '10', amountCents: 3_000 },
    { line: '11', amountCents: 186 },
    { line: '12', amountCents: 44 },
    { line: '13', amountCents: 230 },
  ],
});
