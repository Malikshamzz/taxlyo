import { describe, expect, it } from 'vitest';

import {
  calculateFederalForm4137,
  calculateFederalForm4137_2025,
  type FederalForm4137EmployerInput,
  type FederalForm4137RecipientInput,
} from '@/engines/tax/accuracy/federal-form-4137';
import { createDeterministicFingerprint } from '@/engines/tax/accuracy/integrity';
import { form4137DecemberReportingDeadline } from '@/features/dashboard/utils/form4137-deadline';
import {
  assessFederalW2AccuracySupport,
  calculateFederalW2Accuracy,
  FEDERAL_W2_2024_AUTHORITIES,
  FEDERAL_W2_2024_RULE_PACKAGE,
  FEDERAL_W2_2025_AUTHORITIES,
  FEDERAL_W2_2025_RULE_PACKAGE,
  FEDERAL_W2_2026_AUTHORITIES,
  FEDERAL_W2_2026_RULE_PACKAGE,
  type FederalW2AccuracyInput,
  type FederalW2Record,
  type W2CompensationLine,
} from '@/engines/tax/accuracy/federal-w2-accuracy';
import {
  PHASE2_2024_FORM4137_CROSS_YEAR_INDEPENDENT_GOLDEN,
} from './fixtures/phase2-form4137-independent-golden-locks';
import { PHASE2_2026_FORM4137_DRAFT_INDEPENDENT_GOLDEN } from './fixtures/phase2-2026-form4137-draft-independent-golden-locks';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';

function employerFacts(options: {
  readonly employerId: string;
  readonly received?: Readonly<Record<number, number>>;
  readonly reported?: Readonly<Record<number, number>>;
  readonly priorYearDecemberReportedTimely?: number;
  readonly reportedTimelyFollowingYear?: number;
  readonly qualified?: number;
  readonly allocatedBelowBox8?: boolean;
}): FederalForm4137EmployerInput {
  const received = Array<number>(12).fill(0);
  const reported = Array<number>(12).fill(0);
  for (const [month, amount] of Object.entries(options.received ?? {})) received[Number(month)] = amount;
  for (const [month, amount] of Object.entries(options.reported ?? {})) reported[Number(month)] = amount;
  return {
    employerId: options.employerId,
    tipsReceivedByMonthCents: received,
    tipsReportedFromPriorYearDecemberByDeadlineCents: options.priorYearDecemberReportedTimely ?? 0,
    tipsReportedTimelyByFollowingTaxYearDeadlineCents: options.reportedTimelyFollowingYear ?? 0,
    tipsReportedByMonthCents: reported,
    qualifiedUnreportedTipsCents: options.qualified ?? 0,
    tippedOccupationIsListed: (options.qualified ?? 0) > 0,
    tradeOrBusinessIsNotSpecifiedServiceBusiness: (options.qualified ?? 0) > 0,
    supportingStatementAvailable: (options.qualified ?? 0) > 0 || options.allocatedBelowBox8 === true,
    medicareOnlyGovernmentTipsCents: 0,
    adequateRecordsSupportAllocatedTipsBelowBox8: options.allocatedBelowBox8 ?? false,
    ...((options.qualified ?? 0) > 0 || options.allocatedBelowBox8 === true
      ? { sourceDocumentReference: 'taxpayer-statement-ref-01' }
      : {}),
  };
}

function recipientFacts(options: {
  readonly recipient: 'primary' | 'spouse';
  readonly employer: FederalForm4137EmployerInput;
  readonly dataSource?: FederalForm4137RecipientInput['dataSource'];
  readonly rrtaCompensationCents?: number;
}): FederalForm4137RecipientInput {
  return {
    recipient: options.recipient,
    dataSource: options.dataSource ?? 'user_entered',
    rrtaCompensationCents: options.rrtaCompensationCents ?? 0,
    employers: [options.employer],
  };
}

function w2Record(options: {
  readonly id: string;
  readonly employerId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly box1: number;
  readonly box3: number;
  readonly box5: number;
  readonly box6: number;
  readonly box7?: number;
  readonly box8?: number;
  readonly box12CodeTp?: number;
  readonly box14bCodes?: readonly string[];
  readonly box14Rrta?: number;
  readonly box14AdditionalMedicareWithheld?: number;
  readonly compensationLines?: readonly W2CompensationLine[];
}): FederalW2Record {
  const box7 = options.box7 ?? 0;
  return {
    id: options.id,
    employerId: options.employerId,
    employmentRelationshipId: `${options.id}-job`,
    recipient: options.recipient,
    reportingStatus: 'original',
    box1FederalTaxableWagesCents: options.box1,
    box2FederalIncomeTaxWithheldCents: 0,
    box3SocialSecurityWagesCents: options.box3,
    box4SocialSecurityTaxWithheldCents: Math.round((options.box3 + box7) * 62 / 1000),
    box5MedicareWagesCents: options.box5,
    box6MedicareTaxWithheldCents: options.box6,
    box7SocialSecurityTipsCents: box7,
    box8AllocatedTipsCents: options.box8 ?? 0,
    ...(options.box12CodeTp !== undefined ? { box12CodeTpTipsCents: options.box12CodeTp } : {}),
    ...(options.box14bCodes !== undefined ? { box14bTippedOccupationCodes: options.box14bCodes } : {}),
    box14RrtaCompensationCents: options.box14Rrta ?? 0,
    box14AdditionalMedicareTaxWithheldCents: options.box14AdditionalMedicareWithheld ?? 0,
    ...(options.compensationLines ? { compensationLines: options.compensationLines } : {}),
  };
}

describe('2025 Form 4137 and W-2 integration', () => {
  it('matches independently calculated Form 4137, Form 8959, and Schedule 1-A amounts', () => {
    for (const authorityId of ['irs.form-4137.2025', 'irs.form-8959.2025']) {
      const authority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === authorityId);
      expect(authority, authorityId).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    expect(FEDERAL_W2_2025_RULE_PACKAGE).toMatchObject({ version: '2025.15.0', status: 'in_review' });
    const employer = employerFacts({
      employerId: 'hotel-1',
      received: { 0: 1_500, 1: 598_500 },
      reported: { 1: 500_000 },
      qualified: 50_000,
    });
    const form4137Facts = recipientFacts({ recipient: 'primary', employer });
    const input: FederalW2AccuracyInput = {
      taxYear: 2025,
      filingStatus: 'married_jointly',
      primaryHasValidEmploymentSsn: true,
      spouseHasValidEmploymentSsn: true,
      schedule1AMagiAddbacks: {
        puertoRicoExcludedIncomeCents: 0,
        form2555Line45Cents: 0,
        form2555Line50Cents: 0,
        form4563Line15Cents: 0,
      },
      // This isolated fixture covers W-2/Form 4137 employee-tip arithmetic;
      // the production route must establish this out-of-slice zero from review.
      schedule1ABusinessTipFactsReviewedZero: true,
      w2Records: [w2Record({
        id: 'w2-primary-1',
        employerId: 'hotel-1',
        recipient: 'primary',
        box1: 17_500_000,
        box3: 17_000_000,
        box5: 17_500_000,
        box6: 253_750,
        box7: 500_000,
        box8: 100_000,
        compensationLines: [
          { kind: 'salary', amountCents: 17_000_000 },
          {
            kind: 'qualified_tip',
            amountCents: 500_000,
            tippedOccupationIsListed: true,
            supportingStatementAvailable: true,
          },
        ],
      })],
      form4137Facts: [form4137Facts],
    };

    const form4137 = calculateFederalForm4137_2025({
      recipients: [form4137Facts],
      expectedEmployersByRecipient: { primary: ['hotel-1'], spouse: [] },
      socialSecurityWagesByRecipient: { primary: 17_500_000, spouse: 0 },
      allocatedTipsByRecipientEmployer: { 'primary:hotel-1': 100_000 },
    });
    expect(form4137.blockers).toEqual([]);
    expect(form4137.recipients[0]).toMatchObject({
      line2TipsReceivedCents: 600_000,
      line3TipsReportedCents: 500_000,
      line4UnreportedTipsCents: 100_000,
      line5UnderTwentyDollarTipsCents: 1_500,
      line6MedicareTipsCents: 98_500,
      line7SocialSecurityWageBaseCents: 17_610_000,
      line8WagesAndRailroadCompensationCents: 17_500_000,
      line9RemainingSocialSecurityWageBaseCents: 110_000,
      line10SocialSecurityTipsCents: 98_500,
      line11SocialSecurityTaxCents: 6_107,
      line12MedicareTaxCents: 1_428,
      line13Schedule2TaxCents: 7_535,
      qualifiedUnreportedTipsCents: 50_000,
    });

    const calculation = calculateFederalW2Accuracy(input);
    expect(calculation.status).toBe('supported');
    expect(assessFederalW2AccuracySupport(input).band).toBe('limited');
    expect(calculation.outputs.form4137UnreportedTipIncomeCents).toBe(100_000);
    expect(calculation.outputs.form4137MedicareTipsCents).toBe(98_500);
    expect(calculation.outputs.form4137PayrollTaxCents).toBe(7_535);
    expect(calculation.outputs.qualifiedTipIncomeCents).toBe(550_000);
    expect(calculation.outputs.qualifiedTipDeductionCents).toBe(550_000);

    const form8959 = calculation.worksheets.find(({ form }) => form === 'Form 8959');
    expect(form8959).toMatchObject({
      lines: expect.arrayContaining([
        { line: '1', amountCents: 17_500_000 },
        { line: '2', amountCents: 98_500 },
        { line: '4', amountCents: 17_598_500 },
        { line: '20', amountCents: 17_500_000 },
        { line: '21', amountCents: 253_750 },
        { line: '22', amountCents: 0 },
      ]),
    });
    expect(calculation.worksheets.find(({ form }) => form === 'Form 4137')).toMatchObject({
      dataSource: 'user_entered',
      lines: expect.arrayContaining([
        { line: '4', amountCents: 100_000 },
        { line: '5', amountCents: 1_500 },
        { line: '6', amountCents: 98_500 },
        { line: '13', amountCents: 7_535 },
      ]),
      limitations: expect.arrayContaining([
        expect.stringContaining('not an independent evidence review'),
      ]),
    });
    expect(calculation.worksheets.find((worksheet) =>
      worksheet.form === 'Schedule 1-A (Form 1040)' && 'part' in worksheet && worksheet.part === 'II',
    )).toMatchObject({
      scope: 'w2-and-form4137-qualified-tips-slice',
      lines: expect.arrayContaining([
        expect.objectContaining({ line: '4a', amountCents: 500_000 }),
        expect.objectContaining({ line: '4b', amountCents: 550_000 }),
        expect.objectContaining({ line: '4c', amountCents: 550_000 }),
      ]),
    });
  });

  it('keeps multi-employer Form 4137 qualified tips in review until each qualified subset reconciles', () => {
    const hotelA = employerFacts({
      employerId: 'hotel-a',
      received: { 0: 550_000 },
      reported: { 0: 500_000 },
      qualified: 25_000,
    });
    const hotelB = employerFacts({
      employerId: 'hotel-b',
      received: { 0: 550_000 },
      reported: { 0: 500_000 },
      qualified: 25_000,
    });
    const tipsForm = {
      ...recipientFacts({ recipient: 'primary', employer: hotelA }),
      employers: [hotelA, hotelB],
    };
    const calculation = calculateFederalW2Accuracy({
      taxYear: 2025,
      filingStatus: 'single',
      primaryHasValidEmploymentSsn: true,
      w2Records: [hotelA, hotelB].map((employer) => w2Record({
        id: `w2-${employer.employerId}`,
        employerId: employer.employerId,
        recipient: 'primary',
        box1: 6_500_000,
        box3: 6_000_000,
        box5: 6_500_000,
        box6: 94_250,
        box7: 500_000,
        compensationLines: [
          { kind: 'salary', amountCents: 6_000_000 },
          {
            kind: 'qualified_tip',
            amountCents: 500_000,
            tippedOccupationIsListed: true,
            supportingStatementAvailable: true,
          },
        ],
      })),
      form4137Facts: [tipsForm],
    });

    expect(calculation.status).toBe('needs_review');
    expect(calculation.blockers).toContain(
      'Qualified unreported tips from more than one employer remain needs_review until each employer’s qualified subset included in Form 4137 line 1(c) is independently reconciled to the 2025 multiple-employer worksheet.',
    );
    expect(calculation.outputs.returnTaxCents).toBeNull();
    expect(calculation.outputs.refundCents).toBeNull();
    expect(calculation.outputs.balanceDueCents).toBeNull();
  });

  it('applies the Social Security wage base independently to each spouse', () => {
    const primaryEmployer = employerFacts({ employerId: 'primary-employer' });
    const spouseEmployer = employerFacts({ employerId: 'spouse-employer', received: { 0: 100_000 } });
    const calculation = calculateFederalForm4137_2025({
      recipients: [
        recipientFacts({ recipient: 'primary', employer: primaryEmployer }),
        recipientFacts({ recipient: 'spouse', employer: spouseEmployer }),
      ],
      expectedEmployersByRecipient: { primary: ['primary-employer'], spouse: ['spouse-employer'] },
      socialSecurityWagesByRecipient: { primary: 17_610_000, spouse: 10_000_000 },
      allocatedTipsByRecipientEmployer: {
        'primary:primary-employer': 0,
        'spouse:spouse-employer': 0,
      },
    });

    expect(calculation.blockers).toEqual([]);
    expect(calculation.recipients).toMatchObject([
      { recipient: 'primary', line9RemainingSocialSecurityWageBaseCents: 0, line10SocialSecurityTipsCents: 0 },
      { recipient: 'spouse', line9RemainingSocialSecurityWageBaseCents: 7_610_000, line10SocialSecurityTipsCents: 100_000 },
    ]);
  });

  it('applies the under-$20 test separately for each employer and retains Form 4137 income', () => {
    const employerA = employerFacts({ employerId: 'cashier-a', received: { 0: 1_500 } });
    const employerB = employerFacts({ employerId: 'cashier-b', received: { 0: 1_500 } });
    const calculation = calculateFederalForm4137_2025({
      recipients: [{
        ...recipientFacts({ recipient: 'primary', employer: employerA }),
        employers: [employerA, employerB],
      }],
      expectedEmployersByRecipient: { primary: ['cashier-a', 'cashier-b'], spouse: [] },
      socialSecurityWagesByRecipient: { primary: 0, spouse: 0 },
      allocatedTipsByRecipientEmployer: {
        'primary:cashier-a': 0,
        'primary:cashier-b': 0,
      },
    });

    expect(calculation.blockers).toEqual([]);
    expect(calculation.recipients[0]).toMatchObject({
      line2TipsReceivedCents: 3_000,
      line3TipsReportedCents: 0,
      line4UnreportedTipsCents: 3_000,
      line5UnderTwentyDollarTipsCents: 3_000,
      line6MedicareTipsCents: 0,
      line13Schedule2TaxCents: 0,
    });
  });

  it('moves December tips reported timely by January 12 into the following reporting year', () => {
    const employer = employerFacts({
      employerId: 'december-employer',
      received: { 11: 10_000 },
      reportedTimelyFollowingYear: 7_500,
    });
    const calculation = calculateFederalForm4137_2025({
      recipients: [recipientFacts({ recipient: 'primary', employer })],
      expectedEmployersByRecipient: { primary: ['december-employer'], spouse: [] },
      socialSecurityWagesByRecipient: { primary: 0, spouse: 0 },
      allocatedTipsByRecipientEmployer: { 'primary:december-employer': 0 },
    });

    expect(calculation.blockers).toEqual([]);
    expect(calculation.recipients[0]).toMatchObject({
      employers: [{
        totalTipsReceivedCents: 2_500,
        tipsReportedToEmployerCents: 0,
        unreportedTipsCents: 2_500,
        calendarYearTipsReceivedCents: 10_000,
        tipsReportedTimelyByFollowingTaxYearDeadlineCents: 7_500,
      }],
      line2TipsReceivedCents: 2_500,
      line3TipsReportedCents: 0,
      line4UnreportedTipsCents: 2_500,
      line5UnderTwentyDollarTipsCents: 0,
      line6MedicareTipsCents: 2_500,
      line11SocialSecurityTaxCents: 155,
      line12MedicareTaxCents: 36,
      line13Schedule2TaxCents: 191,
    });

    const timelyReportedUnderTwenty = employerFacts({
      employerId: 'december-under-twenty-employer',
      received: { 11: 1_500 },
      reportedTimelyFollowingYear: 1_500,
    });
    const underTwentyCalculation = calculateFederalForm4137_2025({
      recipients: [recipientFacts({ recipient: 'primary', employer: timelyReportedUnderTwenty })],
      expectedEmployersByRecipient: { primary: ['december-under-twenty-employer'], spouse: [] },
      socialSecurityWagesByRecipient: { primary: 0, spouse: 0 },
      allocatedTipsByRecipientEmployer: { 'primary:december-under-twenty-employer': 0 },
    });
    expect(underTwentyCalculation.blockers).toEqual([]);
    expect(underTwentyCalculation.recipients[0]).toMatchObject({
      line2TipsReceivedCents: 0,
      line3TipsReportedCents: 0,
      line4UnreportedTipsCents: 0,
      line5UnderTwentyDollarTipsCents: 0,
      line6MedicareTipsCents: 0,
      line13Schedule2TaxCents: 0,
    });
  });

  it('excludes Medicare-only government tips from line 10 but taxes all line 6 tips at Medicare', () => {
    const employer = {
      ...employerFacts({ employerId: 'government-employer', received: { 0: 2_000 } }),
      medicareOnlyGovernmentTipsCents: 1_000,
      supportingStatementAvailable: true,
      sourceDocumentReference: 'government-pay-statement-01',
    };
    const calculation = calculateFederalForm4137_2025({
      recipients: [recipientFacts({ recipient: 'primary', employer })],
      expectedEmployersByRecipient: { primary: ['government-employer'], spouse: [] },
      socialSecurityWagesByRecipient: { primary: 17_609_000, spouse: 0 },
      allocatedTipsByRecipientEmployer: { 'primary:government-employer': 0 },
    });

    expect(calculation.blockers).toEqual([]);
    expect(calculation.recipients[0]).toMatchObject({
      line6MedicareTipsCents: 2_000,
      line9RemainingSocialSecurityWageBaseCents: 1_000,
      line10SocialSecurityTipsCents: 1_000,
      line11SocialSecurityTaxCents: 62,
      line12MedicareTaxCents: 29,
      line13Schedule2TaxCents: 91,
    });
  });

  it('fails closed for missing employers, invalid monthly reports, and unsupported estimates while retaining RRTA line 8', () => {
    const goodEmployer = employerFacts({ employerId: 'employer-1', received: { 0: 100_000 } });
    const base = {
      expectedEmployersByRecipient: { primary: ['employer-1'], spouse: [] },
      socialSecurityWagesByRecipient: { primary: 0, spouse: 0 },
      allocatedTipsByRecipientEmployer: { 'primary:employer-1': 0 },
    } as const;

    const missing = calculateFederalForm4137_2025({
      ...base,
      recipients: [recipientFacts({ recipient: 'primary', employer: employerFacts({ employerId: 'different-employer' }) })],
    });
    expect(missing.blockers.join(' ')).toContain('does not match a persisted Form W-2 employer');
    expect(missing.blockers.join(' ')).toContain('facts are missing for primary Form W-2 employer');

    const reportedTooHigh = employerFacts({
      employerId: 'employer-1',
      received: { 0: 100_000 },
      reported: { 0: 100_001 },
    });
    const invalidMonthly = calculateFederalForm4137_2025({
      ...base,
      recipients: [recipientFacts({ recipient: 'primary', employer: reportedTooHigh })],
    });
    expect(invalidMonthly.blockers.join(' ')).toContain('reports more tips than were received');

    const decemberOverlap = employerFacts({
      employerId: 'employer-1',
      received: { 11: 100_000 },
      reported: { 11: 60_000 },
      reportedTimelyFollowingYear: 50_000,
    });
    const invalidDecemberOverlap = calculateFederalForm4137_2025({
      ...base,
      recipients: [recipientFacts({ recipient: 'primary', employer: decemberOverlap })],
    });
    expect(invalidDecemberOverlap.blockers.join(' ')).toContain('conflicting December tips reported in 2025 and timely in 2026');

    const estimated = calculateFederalForm4137_2025({
      ...base,
      recipients: [recipientFacts({ recipient: 'primary', employer: goodEmployer, dataSource: 'estimated' })],
    });
    expect(estimated.blockers.join(' ')).toContain('Estimated Form 4137 facts');

    const railroad = calculateFederalForm4137_2025({
      ...base,
      recipients: [{ ...recipientFacts({ recipient: 'primary', employer: goodEmployer }), rrtaCompensationCents: 20_000_000 }],
    });
    expect(railroad.blockers).toEqual([]);
    expect(railroad.recipients[0].line8WagesAndRailroadCompensationCents).toBe(17_610_000);
  });

  it('reconciles Form 4137 RRTA wage-base coordination to Form W-2 box 14 and Form 8959', () => {
    const employer = employerFacts({ employerId: 'railroad-and-tip-employer' });
    const rrtaCents = 30_000_000;
    const rrtaWithheldCents = 90_000;
    const input: FederalW2AccuracyInput = {
      taxYear: 2025,
      filingStatus: 'single',
      primaryHasValidEmploymentSsn: true,
      w2Records: [w2Record({
        id: 'rrta-form4137-w2',
        employerId: 'railroad-and-tip-employer',
        recipient: 'primary',
        box1: rrtaCents,
        box3: 0,
        box5: 0,
        box6: 0,
        box14Rrta: rrtaCents,
        box14AdditionalMedicareWithheld: rrtaWithheldCents,
      })],
      form4137Facts: [recipientFacts({
        recipient: 'primary',
        employer,
        rrtaCompensationCents: rrtaCents,
      })],
    };
    const result = calculateFederalW2Accuracy(input);

    expect(result.status).toBe('supported');
    expect(result.blockers).toEqual([]);
    expect(result.outputs).toMatchObject({
      rrtaCompensationCents: rrtaCents,
      rrtaAdditionalMedicareTaxCents: 90_000,
      rrtaAdditionalMedicareTaxWithheldCents: rrtaWithheldCents,
      additionalMedicareTaxCents: 90_000,
      additionalMedicareTaxWithheldCents: rrtaWithheldCents,
    });
    expect(result.worksheets.find(({ form }) => form === 'Form 4137')).toMatchObject({
      lines: expect.arrayContaining([{ line: '8', amountCents: 17_610_000 }]),
    });
    expect(result.worksheets.find(({ form }) => form === 'Form 8959')).toMatchObject({
      lines: expect.arrayContaining([
        expect.objectContaining({ line: '14', amountCents: rrtaCents }),
        expect.objectContaining({ line: '17', amountCents: 90_000 }),
        expect.objectContaining({ line: '23', amountCents: rrtaWithheldCents }),
        expect.objectContaining({ line: '24', amountCents: rrtaWithheldCents }),
      ]),
    });

    const mismatchedForm4137 = calculateFederalW2Accuracy({
      ...input,
      form4137Facts: [recipientFacts({
        recipient: 'primary',
        employer,
        rrtaCompensationCents: rrtaCents - 1,
      })],
    });
    expect(mismatchedForm4137.status).toBe('needs_review');
    expect(mismatchedForm4137.blockers.join(' ')).toContain('must equal the sum of active Form W-2 box 14 RRTA compensation amounts');
  });
});

describe('2024 Form 4137 cross-year December treatment', () => {
  it('locks the prior-year timely December carry-in, current-year timely carry-out, and 2024 tax-year integration', () => {
    const golden = PHASE2_2024_FORM4137_CROSS_YEAR_INDEPENDENT_GOLDEN;
    const authority = FEDERAL_W2_2024_AUTHORITIES.find(({ id }) => id === 'irs.form-4137.2024');
    expect(authority).toBeDefined();
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: authority!.id,
      sourceEvidenceStatus: authority!.sourceEvidenceStatus,
      contentSha256: authority!.contentSha256,
      immutableSnapshotRef: authority!.immutableSnapshotRef,
    });
    expect(FEDERAL_W2_2024_RULE_PACKAGE.ruleIds).toContain('federal.2024.w2.form-4137-unreported-tip-tax');
    expect(FEDERAL_W2_2024_RULE_PACKAGE).toMatchObject({ version: '2024.8.0', status: 'in_review' });

    const form4137 = calculateFederalForm4137({
      taxYear: 2024,
      recipients: [golden.input],
      expectedEmployersByRecipient: { primary: ['golden-employer-2024'], spouse: [] },
      socialSecurityWagesByRecipient: { primary: 15_012_000, spouse: 0 },
      allocatedTipsByRecipientEmployer: { 'primary:golden-employer-2024': 0 },
    });
    expect(form4137.blockers).toEqual([]);
    expect(form4137.taxYear).toBe(2024);
    expect(form4137.recipients[0]?.employers[0]).toMatchObject(golden.expectedEmployer);
    expect(form4137.recipients[0]).toMatchObject({
      line2TipsReceivedCents: 15_500,
      line3TipsReportedCents: 12_000,
      line4UnreportedTipsCents: 3_500,
      line5UnderTwentyDollarTipsCents: 500,
      line6MedicareTipsCents: 3_000,
      line7SocialSecurityWageBaseCents: 16_860_000,
      line8WagesAndRailroadCompensationCents: 15_012_000,
      line9RemainingSocialSecurityWageBaseCents: 1_848_000,
      line10SocialSecurityTipsCents: 3_000,
      line11SocialSecurityTaxCents: 186,
      line12MedicareTaxCents: 44,
      line13Schedule2TaxCents: 230,
    });
    expect(form4137.recipients[0]?.taxYear).toBe(2024);

    const calculation = calculateFederalW2Accuracy({
      taxYear: 2024,
      filingStatus: 'single',
      primaryHasValidEmploymentSsn: true,
      w2Records: [w2Record({
        id: 'golden-w2-2024',
        employerId: 'golden-employer-2024',
        recipient: 'primary',
        box1: 19_999_000,
        box3: 15_012_000,
        box5: 19_999_000,
        box6: 289_986,
      })],
      form4137Facts: [golden.input],
    });
    expect(calculation.outputs.form4137UnreportedTipIncomeCents).toBe(3_500);
    expect(calculation.outputs.form4137MedicareTipsCents).toBe(3_000);
    expect(calculation.outputs.form4137PayrollTaxCents).toBe(230);
    expect(calculation.outputs.additionalMedicareWagesCents).toBe(2_000);
    expect(calculation.outputs.additionalMedicareTaxCents).toBe(18);
    expect(calculation.worksheets.find(({ form }) => form === 'Form 4137')).toMatchObject({
      taxYear: 2024,
      authorityIds: ['irs.form-4137.2024', 'irs.form-1040-instructions.2024'],
      lines: golden.expectedLines,
    });
    expect(calculation.worksheets.some(({ form }) => form === 'Schedule 1-A (Form 1040)')).toBe(false);
  });
});

describe('2026 draft Form 4137 review slice', () => {
  it('matches a source-bound independent line lock and keeps draft-year tip deductions blocked', () => {
    const golden = PHASE2_2026_FORM4137_DRAFT_INDEPENDENT_GOLDEN;
    const { fixtureFingerprint, ...fingerprintBody } = golden;
    expect(createDeterministicFingerprint(fingerprintBody)).toBe(fixtureFingerprint);
    expect(FEDERAL_W2_2026_RULE_PACKAGE).toMatchObject({ version: '2026.8.0', status: 'in_review' });

    for (const source of golden.sourceAuthorities) {
      const authority = FEDERAL_W2_2026_AUTHORITIES.find(({ id }) => id === source.id);
      expect(authority, source.id).toBeDefined();
      expect(authority).toMatchObject({
        contentSha256: source.sha256,
        immutableSnapshotRef: source.immutableSnapshotRef,
        sourceEvidenceStatus: 'verified_snapshot',
      });
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: source.id,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    const result = calculateFederalForm4137({
      taxYear: 2026,
      recipients: [golden.input],
      expectedEmployersByRecipient: { primary: ['golden-hotel-2026'], spouse: [] },
      socialSecurityWagesByRecipient: { primary: 18_400_000, spouse: 0 },
      allocatedTipsByRecipientEmployer: { 'primary:golden-hotel-2026': 0 },
    });
    expect(result).toMatchObject({ taxYear: 2026, provisional: true, blockers: [] });
    expect(result.recipients[0]).toMatchObject({
      line2TipsReceivedCents: 100_000,
      line3TipsReportedCents: 40_000,
      line4UnreportedTipsCents: 60_000,
      line5UnderTwentyDollarTipsCents: 0,
      line6MedicareTipsCents: 60_000,
      line7SocialSecurityWageBaseCents: 18_450_000,
      line8WagesAndRailroadCompensationCents: 18_400_000,
      line9RemainingSocialSecurityWageBaseCents: 50_000,
      line10SocialSecurityTipsCents: 50_000,
      line11SocialSecurityTaxCents: 3_100,
      line12MedicareTaxCents: 870,
      line13Schedule2TaxCents: 3_970,
    });
    const recipient = result.recipients[0];
    expect([
      { line: '2', amountCents: recipient.line2TipsReceivedCents },
      { line: '3', amountCents: recipient.line3TipsReportedCents },
      { line: '4', amountCents: recipient.line4UnreportedTipsCents },
      { line: '5', amountCents: recipient.line5UnderTwentyDollarTipsCents },
      { line: '6', amountCents: recipient.line6MedicareTipsCents },
      { line: '7', amountCents: recipient.line7SocialSecurityWageBaseCents },
      { line: '8', amountCents: recipient.line8WagesAndRailroadCompensationCents },
      { line: '9', amountCents: recipient.line9RemainingSocialSecurityWageBaseCents },
      { line: '10', amountCents: recipient.line10SocialSecurityTipsCents },
      { line: '11', amountCents: recipient.line11SocialSecurityTaxCents },
      { line: '12', amountCents: recipient.line12MedicareTaxCents },
      { line: '13', amountCents: recipient.line13Schedule2TaxCents },
    ]).toEqual(golden.expectedLines);

    const blocked = calculateFederalW2Accuracy({
      taxYear: 2026,
      filingStatus: 'single',
      primaryHasValidEmploymentSsn: true,
      w2Records: [w2Record({
        id: 'w2-2026-form4137', employerId: 'golden-hotel-2026', recipient: 'primary',
        box1: 18_400_000, box3: 18_400_000, box5: 18_400_000, box6: 266_800,
        box12CodeTp: 0, box14bCodes: [],
      })],
      form4137Facts: [golden.input],
    });
    expect(blocked).toMatchObject({
      status: 'needs_review',
      blockers: expect.arrayContaining([expect.stringContaining('draft Schedule 1-A qualified-tip worksheet')]),
    });
    expect(blocked.outputs.returnTaxCents).toBeNull();
    expect(blocked.outputs.refundCents).toBeNull();
    expect(blocked.outputs.balanceDueCents).toBeNull();
    const schedule1ATipReview = blocked.worksheets.find((worksheet) =>
      worksheet.form === 'Schedule 1-A (Form 1040)' && worksheet.taxYear === 2026,
    );
    expect(schedule1ATipReview).toMatchObject({
      status: 'needs_review',
      scope: 'source-reported-tip-input-review-only',
      sourceRows: [{
        employerId: 'golden-hotel-2026',
        w2Box12CodeTpReportedTipsCents: 0,
        form4137Line1ColumnCReportedTipsCents: 100_000,
      }],
      candidateLines: [],
    });

    const zeroTipFacts = {
      ...golden.input,
      employers: [{
        ...golden.input.employers[0],
        tipsReceivedByMonthCents: Array(12).fill(0),
        tipsReportedByMonthCents: Array(12).fill(0),
      }],
    };
    const preview = calculateFederalW2Accuracy({
      taxYear: 2026,
      filingStatus: 'single',
      primaryHasValidEmploymentSsn: true,
      w2Records: [w2Record({
        id: 'w2-2026-zero-tips', employerId: 'golden-hotel-2026', recipient: 'primary',
        box1: 18_400_000, box3: 18_400_000, box5: 18_400_000, box6: 266_800,
        box12CodeTp: 0, box14bCodes: [],
      })],
      form4137Facts: [zeroTipFacts],
    });
    expect(preview.status).toBe('needs_review');
    expect('worksheets' in preview).toBe(true);
    if ('worksheets' in preview) {
      expect(preview.worksheets.find((worksheet) => worksheet.form === 'Form 4137')).toMatchObject({
        status: 'needs_review',
        authorityIds: expect.arrayContaining([
          'irs.form-4137.2026-draft',
          'irs.form-1040.2026-draft',
          'irs.schedule-1-a.additional-deductions.2026-draft',
        ]),
      });
    }
  });

  it('labels the cross-year December tip-reporting deadlines, including weekend adjustments', () => {
    expect(form4137DecemberReportingDeadline(2023)).toBe('January 10, 2024');
    expect(form4137DecemberReportingDeadline(2024)).toBe('January 10, 2025');
    expect(form4137DecemberReportingDeadline(2025)).toBe('January 12, 2026');
    expect(form4137DecemberReportingDeadline(2026)).toBe('January 11, 2027');
  });
});

describe('Form 4137 source-adjudicated qualified-tip handoff', () => {
  it('requires a revalidated employer key before independent findings can supersede legacy taxpayer attestations', () => {
    const employer = {
      ...employerFacts({
        employerId: 'reviewed-restaurant',
        received: { 2: 100_000 },
        qualified: 10_000,
      }),
      tippedOccupationIsListed: false,
      tradeOrBusinessIsNotSpecifiedServiceBusiness: false,
      supportingStatementAvailable: false,
    };
    const facts = recipientFacts({ recipient: 'primary', employer });
    const input = {
      taxYear: 2025 as const,
      recipients: [facts],
      expectedEmployersByRecipient: { primary: ['reviewed-restaurant'], spouse: [] },
      socialSecurityWagesByRecipient: { primary: 0, spouse: 0 },
      allocatedTipsByRecipientEmployer: { 'primary:reviewed-restaurant': 0 },
    };

    const withoutAdjudication = calculateFederalForm4137(input);
    expect(withoutAdjudication.blockers.join(' ')).toContain('qualified tips require an eligible occupation');

    const withRevalidatedAdjudication = calculateFederalForm4137({
      ...input,
      recipients: [{ ...facts, eligibilityAdjudicatedEmployerIds: ['reviewed-restaurant'] }],
    });
    expect(withRevalidatedAdjudication.blockers).toEqual([]);
    expect(withRevalidatedAdjudication.qualifiedUnreportedTipsCents).toBe(10_000);
  });
});
