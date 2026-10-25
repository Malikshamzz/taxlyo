import type { FederalForm8919RecipientFacts } from '@/schemas/federal-form-8919.schemas';
import type { FederalForm8919RecipientWageBaseInput } from '@/engines/tax/accuracy/federal-form-8919-accuracy';

/**
 * Static expected values hand-derived from retained early-release 2026 IRS
 * draft forms. The case is intentionally provisional and cannot release the
 * 2026 payroll package or be used as a filing result.
 */
export const PHASE2_2026_FORM8919_SINGLE_DRAFT_GOLDEN_LOCK = {
  id: 'PH2-GOLD-FORM8919-SINGLE-WAGE-BASE-2026-DRAFT-001',
  taxYear: 2026,
  sourceAuthorityIds: [
    'irs.form-8919.2026-draft',
    'irs.form-8959.2026-draft',
    'irs.form-8959-instructions.2026-draft',
    'irs.form-1040.2026-draft',
    'irs.schedule-se-form.2026-draft',
    'irs.schedule-se-instructions.2026-draft',
  ],
  w2: {
    box1Cents: 24_500_000,
    box3Cents: 18_300_000,
    box5Cents: 24_500_000,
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
    socialSecurityWagesAndTipsCents: 18_300_000,
    rrtaCompensationCents: 0,
    form4137Line10Cents: 0,
  } satisfies FederalForm8919RecipientWageBaseInput,
  expected: {
    form8919: {
      line6WagesCents: 2_000_000,
      line7WageBaseCents: 18_450_000,
      line8WagesAndTipsCents: 18_300_000,
      line9RemainingSocialSecurityBaseCents: 150_000,
      line10SocialSecurityWagesCents: 150_000,
      line11SocialSecurityTaxCents: 9_300,
      line12MedicareTaxCents: 29_000,
      line13TotalTaxCents: 38_300,
    },
    form8959: {
      line3WagesCents: 2_000_000,
      line4CombinedWagesCents: 26_500_000,
      line7AdditionalMedicareTaxCents: 58_500,
    },
    scheduleSe: {
      line8cForm8919WagesCents: 150_000,
    },
  },
} as const;
