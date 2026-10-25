import type { FederalForm8919RecipientFacts } from '@/schemas/federal-form-8919.schemas';
import type { FederalForm8919RecipientWageBaseInput } from '@/engines/tax/accuracy/federal-form-8919-accuracy';

/**
 * Static expected amounts hand-derived from the cited 2025 IRS form lines.
 * These values are independent of the W-2/Form 8919 engine implementation.
 */
export const PHASE2_2025_FORM8919_SINGLE_GOLDEN_LOCK = {
  id: 'PH2-GOLD-FORM8919-SINGLE-WAGE-BASE-001',
  taxYear: 2025,
  sourceAuthorityIds: [
    'irs.form-8919.2025',
    'irs.form-8959-instructions.2025',
    'irs.schedule-se-form.2025',
  ],
  w2: {
    box1Cents: 19_000_000,
    box3Cents: 16_000_000,
    box5Cents: 19_000_000,
  },
  facts: {
    recipient: 'primary',
    filingStatus: 'filed',
    dataSource: 'user_entered',
    employers: [{
      formPage: 1,
      lineNumber: 1,
      firmName: 'Example Firm',
      federalIdentificationNumber: '12-3456789',
      reasonCode: 'G',
      received1099MiscOrNec: false,
      formSs8FiledByReturnDate: true,
      wagesWithoutFicaWithholdingCents: 2_000_000,
      sourceDocumentReference: 'private-source-reference',
    }],
  } satisfies FederalForm8919RecipientFacts,
  line8Inputs: {
    recipient: 'primary',
    socialSecurityWagesAndTipsCents: 16_000_000,
    rrtaCompensationCents: 0,
    form4137Line10Cents: 0,
  } satisfies FederalForm8919RecipientWageBaseInput,
  expected: {
    form8919: {
      line6WagesCents: 2_000_000,
      line7WageBaseCents: 17_610_000,
      line8WagesAndTipsCents: 16_000_000,
      line9RemainingSocialSecurityBaseCents: 1_610_000,
      line10SocialSecurityWagesCents: 1_610_000,
      line11SocialSecurityTaxCents: 99_820,
      line12MedicareTaxCents: 29_000,
      line13TotalTaxCents: 128_820,
    },
    form8959: {
      line3WagesCents: 2_000_000,
      line4CombinedWagesCents: 21_000_000,
      line7AdditionalMedicareTaxCents: 9_000,
    },
    scheduleSe: {
      line8cForm8919WagesCents: 1_610_000,
    },
  },
} as const;
