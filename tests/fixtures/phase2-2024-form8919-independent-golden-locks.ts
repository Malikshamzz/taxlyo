import type { FederalForm8919RecipientFacts } from '@/schemas/federal-form-8919.schemas';

/**
 * Static expected amounts hand-derived from the retained 2024 IRS forms.
 * The expected values are fixed independently of the calculator output.
 */
export const PHASE2_2024_FORM8919_SINGLE_GOLDEN_LOCK = {
  id: 'PH2-GOLD-FORM8919-SINGLE-WAGE-BASE-2024-001',
  taxYear: 2024,
  sourceAuthorityIds: [
    'irs.form-8919.2024',
    'irs.form-8959.2024',
    'irs.form-8959-instructions.2024',
    'irs.form-1040-instructions.2024',
    'irs.schedule-se-form.2024',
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
  expected: {
    form8919: {
      line6WagesCents: 2_000_000,
      line7WageBaseCents: 16_860_000,
      line8WagesAndTipsCents: 16_000_000,
      line9RemainingSocialSecurityBaseCents: 860_000,
      line10SocialSecurityWagesCents: 860_000,
      line11SocialSecurityTaxCents: 53_320,
      line12MedicareTaxCents: 29_000,
      line13TotalTaxCents: 82_320,
    },
    form8959: {
      line3WagesCents: 2_000_000,
      line4CombinedWagesCents: 21_000_000,
      line7AdditionalMedicareTaxCents: 9_000,
    },
    scheduleSe: {
      line8cForm8919WagesCents: 860_000,
    },
  },
} as const;
