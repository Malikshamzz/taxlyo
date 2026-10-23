import { describe, expect, it } from 'vitest';
import {
  calculateFederalForm8919_2025,
  FEDERAL_FORM_8919_2025_WAGE_BASE_CENTS,
} from '@/engines/tax/accuracy/federal-form-8919-2025';
import {
  FEDERAL_W2_2025_AUTHORITIES,
  FEDERAL_W2_2025_RULE_PACKAGE,
  calculateFederalW2Accuracy,
  type FederalW2Record,
} from '@/engines/tax/accuracy/federal-w2-accuracy';
import {
  federalForm8919RecipientFactsSchema,
  saveFederalForm8919FactsSchema,
} from '@/schemas/federal-form-8919.schemas';
import { PHASE2_2025_FORM8919_SINGLE_GOLDEN_LOCK } from './fixtures/phase2-2025-form8919-independent-golden-locks';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';

function employer(overrides: Record<string, unknown> = {}) {
  return {
    formPage: 1,
    lineNumber: 1,
    firmName: 'Example Firm',
    federalIdentificationNumber: '12-3456789',
    reasonCode: 'G',
    irsCorrespondenceDate: null,
    received1099MiscOrNec: false,
    formSs8FiledByReturnDate: true,
    wagesWithoutFicaWithholdingCents: 2_000_000,
    sourceDocumentReference: 'private-source-reference',
    ...overrides,
  } as const;
}

function recipient(
  who: 'primary' | 'spouse' = 'primary',
  status: 'filed' | 'not_filed' = 'filed',
  employers = status === 'filed' ? [employer()] : [],
) {
  return {
    recipient: who,
    filingStatus: status,
    employers,
    dataSource: 'user_entered' as const,
  };
}

function w2Record(options: {
  id?: string;
  recipient?: 'primary' | 'spouse';
  box1: number;
  box3: number;
  box5: number;
  rrta?: number;
}): FederalW2Record {
  return {
    id: options.id ?? 'w2-1',
    employerId: `${options.id ?? 'w2-1'}-firm`,
    employmentRelationshipId: `${options.id ?? 'w2-1'}-job`,
    recipient: options.recipient ?? 'primary',
    reportingStatus: 'original',
    box1FederalTaxableWagesCents: options.box1,
    box2FederalIncomeTaxWithheldCents: 0,
    box3SocialSecurityWagesCents: options.box3,
    box4SocialSecurityTaxWithheldCents: Math.round(options.box3 * 0.062),
    box5MedicareWagesCents: options.box5,
    box6MedicareTaxWithheldCents: Math.round(options.box5 * 0.0145),
    box7SocialSecurityTipsCents: 0,
    box8AllocatedTipsCents: 0,
    box14RrtaCompensationCents: options.rrta ?? 0,
    box14AdditionalMedicareTaxWithheldCents: 0,
  };
}

describe('2025 Form 8919 source facts and calculation', () => {
  it('locks line 6, wage-base line 8–10, and the 6.2%/1.45% tax arithmetic to retained IRS authority', () => {
    for (const authorityId of ['irs.form-8919.2025', 'irs.schedule-se-form.2025', 'irs.schedule-se-instructions.2025']) {
      const authority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === authorityId);
      expect(authority, authorityId).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }
    expect(FEDERAL_W2_2025_RULE_PACKAGE).toMatchObject({ version: '2025.12.0', status: 'in_review' });
    expect(FEDERAL_FORM_8919_2025_WAGE_BASE_CENTS).toBe(17_610_000);

    const calculation = calculateFederalForm8919_2025({
      requiredRecipients: ['primary'],
      recipients: [recipient()],
      wageBaseByRecipient: [{
        recipient: 'primary',
        socialSecurityWagesAndTipsCents: 16_000_000,
        rrtaCompensationCents: 1_000_000,
        form4137Line10Cents: 1_000_000,
      }],
    });

    expect(calculation.status).toBe('calculated');
    expect(calculation).toMatchObject({
      form8919WagesCents: 2_000_000,
      form8919SocialSecurityTaxCents: 0,
      form8919MedicareTaxCents: 29_000,
      form8919TaxCents: 29_000,
      line10WagesSubjectToSocialSecurityByRecipient: { primary: 0, spouse: 0 },
    });
    expect(calculation.recipients[0]?.worksheet?.lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ line: '1', amountCents: 2_000_000, page: 1, firmName: 'Example Firm', reasonCode: 'G' }),
      { line: '6', amountCents: 2_000_000, note: 'Sum of all firm rows across Form 8919 pages; carries to Form 1040 line 1g and, when required, Form 8959 line 3.' },
      { line: '7', amountCents: 17_610_000 },
      expect.objectContaining({ line: '8', amountCents: 18_000_000 }),
      { line: '9', amountCents: 0 },
      { line: '10', amountCents: 0 },
      { line: '11', amountCents: 0 },
      { line: '12', amountCents: 29_000 },
      { line: '13', amountCents: 29_000, note: 'Carries to 2025 Schedule 2 line 6.' },
    ]));
    expect(calculation.recipients[0]?.worksheet?.sourcePosture).toBe('taxpayer_claimed');
  });

  it('uses separate Social Security wage bases for primary and spouse on a joint return', () => {
    const calculation = calculateFederalForm8919_2025({
      requiredRecipients: ['primary', 'spouse'],
      recipients: [
        recipient('primary', 'filed', [employer({ wagesWithoutFicaWithholdingCents: 1_000_000 })]),
        recipient('spouse', 'filed', [employer({ wagesWithoutFicaWithholdingCents: 2_000_000 })]),
      ],
      wageBaseByRecipient: [
        { recipient: 'primary', socialSecurityWagesAndTipsCents: 17_000_000, rrtaCompensationCents: 0, form4137Line10Cents: 0 },
        { recipient: 'spouse', socialSecurityWagesAndTipsCents: 10_000_000, rrtaCompensationCents: 0, form4137Line10Cents: 0 },
      ],
    });

    expect(calculation.blockers).toEqual([]);
    expect(calculation.recipients).toMatchObject([
      { recipient: 'primary', line10WagesSubjectToSocialSecurityCents: 610_000, socialSecurityTaxCents: 37_820, medicareTaxCents: 14_500 },
      { recipient: 'spouse', line10WagesSubjectToSocialSecurityCents: 2_000_000, socialSecurityTaxCents: 124_000, medicareTaxCents: 29_000 },
    ]);
    expect(calculation.form8919TaxCents).toBe(205_320);
  });

  it('routes Form 8919 line 6 through Form 1040 line 1g, Form 8959 line 3, Additional Medicare, and Schedule 2 line 6', () => {
    const golden = PHASE2_2025_FORM8919_SINGLE_GOLDEN_LOCK;
    const calculation = calculateFederalW2Accuracy({
      taxYear: golden.taxYear,
      filingStatus: 'single',
      primaryHasValidEmploymentSsn: true,
      w2Records: [w2Record({
        box1: golden.w2.box1Cents,
        box3: golden.w2.box3Cents,
        box5: golden.w2.box5Cents,
      })],
      form8919Facts: [golden.facts],
    });

    expect(calculation.status, calculation.blockers.join('; ')).toBe('supported');
    expect(calculation.outputs).toMatchObject({
      form8919WagesCents: golden.expected.form8919.line6WagesCents,
      form8919SocialSecurityTaxCents: golden.expected.form8919.line11SocialSecurityTaxCents,
      form8919MedicareTaxCents: golden.expected.form8919.line12MedicareTaxCents,
      form8919PayrollTaxCents: golden.expected.form8919.line13TotalTaxCents,
      adjustedGrossIncomeCents: golden.w2.box1Cents + golden.expected.form8919.line6WagesCents,
      additionalMedicareWagesCents: golden.expected.form8959.line4CombinedWagesCents - 20_000_000,
      additionalMedicareTaxCents: golden.expected.form8959.line7AdditionalMedicareTaxCents,
    });
    const form8959 = calculation.worksheets.find(({ form }) => form === 'Form 8959');
    expect(form8959?.lines).toEqual(expect.arrayContaining([
      { line: '3', amountCents: golden.expected.form8959.line3WagesCents, note: 'Form 8919 line 6; spouses are combined only on a joint return.' },
      { line: '4', amountCents: golden.expected.form8959.line4CombinedWagesCents },
      { line: '7', amountCents: golden.expected.form8959.line7AdditionalMedicareTaxCents },
    ]));
    const form8919 = calculation.worksheets.find(({ form }) => form === 'Form 8919');
    expect(form8919?.lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ line: '6', amountCents: golden.expected.form8919.line6WagesCents, note: expect.any(String) }),
      { line: '7', amountCents: golden.expected.form8919.line7WageBaseCents },
      expect.objectContaining({ line: '8', amountCents: golden.expected.form8919.line8WagesAndTipsCents }),
      { line: '9', amountCents: golden.expected.form8919.line9RemainingSocialSecurityBaseCents },
      { line: '10', amountCents: golden.expected.scheduleSe.line8cForm8919WagesCents },
      { line: '11', amountCents: golden.expected.form8919.line11SocialSecurityTaxCents },
      { line: '12', amountCents: golden.expected.form8919.line12MedicareTaxCents },
      expect.objectContaining({ line: '13', amountCents: golden.expected.form8919.line13TotalTaxCents, note: expect.any(String) }),
    ]));
    expect(form8919).toMatchObject({
      recipient: 'primary',
      status: 'calculated',
      authorityIds: ['irs.form-8919.2025', 'irs.form-8959.2025', 'irs.form-1040-instructions.2025', 'irs.schedule-se-form.2025'],
    });
    expect(calculation.outputs.returnTaxCents).toBeGreaterThan(golden.expected.form8919.line13TotalTaxCents + golden.expected.form8959.line7AdditionalMedicareTaxCents);
    expect(calculation.outputs.employeePayrollTaxCents).toBeGreaterThanOrEqual(golden.expected.form8919.line13TotalTaxCents);
  });

  it('subtracts Form 8919 line 10 and RRTA compensation from the Schedule SE Social Security base', () => {
    const calculation = calculateFederalW2Accuracy({
      taxYear: 2025,
      filingStatus: 'single',
      primaryHasValidEmploymentSsn: true,
      w2Records: [w2Record({ box1: 16_000_000, box3: 16_000_000, box5: 16_000_000, rrta: 1_000_000 })],
      form8919Facts: [recipient('primary', 'filed', [employer({ wagesWithoutFicaWithholdingCents: 2_000_000 })])],
      scheduleCBusinesses: [{ id: 'business-1', recipient: 'primary', netProfitCents: 1_000_000, qualifiedBusinessIncomeCents: 923_500 }],
    });

    expect(calculation.status).toBe('supported');
    const withoutForm8919 = calculateFederalW2Accuracy({
      taxYear: 2025,
      filingStatus: 'single',
      primaryHasValidEmploymentSsn: true,
      w2Records: [w2Record({ box1: 16_000_000, box3: 16_000_000, box5: 16_000_000, rrta: 1_000_000 })],
      scheduleCBusinesses: [{ id: 'business-1', recipient: 'primary', netProfitCents: 1_000_000, qualifiedBusinessIncomeCents: 923_500 }],
    });
    expect(withoutForm8919.outputs.selfEmploymentTaxCents - calculation.outputs.selfEmploymentTaxCents).toBe(75_640);
  });

  it('requires explicit recipient status and rejects malformed reason-code evidence shapes', () => {
    expect(saveFederalForm8919FactsSchema.safeParse({ taxYear: 2025, records: [recipient()] }).success).toBe(true);
    expect(saveFederalForm8919FactsSchema.safeParse({ taxYear: 2024, records: [recipient()] }).success).toBe(false);
    expect(saveFederalForm8919FactsSchema.safeParse({ taxYear: 2025, records: [] }).success).toBe(false);
    expect(federalForm8919RecipientFactsSchema.safeParse(recipient('primary', 'filed', [employer({ federalIdentificationNumber: '123-45-6789' })])).success).toBe(true);
    expect(federalForm8919RecipientFactsSchema.safeParse(recipient('primary', 'filed', [employer({ federalIdentificationNumber: '123456789' })])).success).toBe(true);
    expect(federalForm8919RecipientFactsSchema.safeParse(recipient('primary', 'filed', [employer({ federalIdentificationNumber: '12-345-6789' })])).success).toBe(false);
    expect(federalForm8919RecipientFactsSchema.safeParse(recipient('primary', 'filed', [
      employer({ reasonCode: 'A', irsCorrespondenceDate: null, formSs8FiledByReturnDate: undefined }),
    ])).success).toBe(false);
    expect(federalForm8919RecipientFactsSchema.safeParse(recipient('primary', 'filed', [
      employer({ reasonCode: 'C', irsCorrespondenceDate: '2025-02-30', formSs8FiledByReturnDate: undefined }),
    ])).success).toBe(false);
    expect(federalForm8919RecipientFactsSchema.safeParse(recipient('primary', 'filed', [
      employer({ reasonCode: 'G', formSs8FiledByReturnDate: false }),
    ])).success).toBe(false);
    expect(federalForm8919RecipientFactsSchema.safeParse(recipient('primary', 'filed', [
      employer({ reasonCode: 'H', received1099MiscOrNec: false, formSs8FiledByReturnDate: undefined }),
    ])).success).toBe(false);
  });

  it('keeps reason-code claims review-only and refuses estimated or out-of-scope 2025 spouse facts', () => {
    const estimated = calculateFederalForm8919_2025({
      requiredRecipients: ['primary'],
      recipients: [{ ...recipient(), dataSource: 'estimated' }],
      wageBaseByRecipient: [{ recipient: 'primary', socialSecurityWagesAndTipsCents: 0, rrtaCompensationCents: 0, form4137Line10Cents: 0 }],
    });
    expect(estimated.status).toBe('needs_review');
    expect(estimated.blockers.join(' ')).toContain('Estimated Form 8919 facts');

    const outOfScopeSpouse = calculateFederalForm8919_2025({
      requiredRecipients: ['primary'],
      recipients: [recipient('primary', 'not_filed'), recipient('spouse', 'not_filed')],
      wageBaseByRecipient: [],
    });
    expect(outOfScopeSpouse.status).toBe('needs_review');
    expect(outOfScopeSpouse.blockers.join(' ')).toContain("outside this return's recipient scope");
  });
});
