import {
  federalForm8919RecipientFactsSchema,
  type FederalForm8919RecipientFacts,
} from '@/schemas/federal-form-8919.schemas';

export type FederalForm8919SupportedTaxYear = 2024 | 2025 | 2026;

export const FEDERAL_FORM_8919_2024_WAGE_BASE_CENTS = 16_860_000;
export const FEDERAL_FORM_8919_2025_WAGE_BASE_CENTS = 17_610_000;
export const FEDERAL_FORM_8919_2026_WAGE_BASE_CENTS = 18_450_000;
export const FEDERAL_FORM_8919_SOCIAL_SECURITY_RATE_BPS = 620;
export const FEDERAL_FORM_8919_MEDICARE_RATE_BPS = 145;

const FORM_8919_ANNUAL_RULES: Readonly<Record<FederalForm8919SupportedTaxYear, {
  readonly wageBaseCents: number;
}>> = {
  2024: { wageBaseCents: FEDERAL_FORM_8919_2024_WAGE_BASE_CENTS },
  2025: { wageBaseCents: FEDERAL_FORM_8919_2025_WAGE_BASE_CENTS },
  2026: { wageBaseCents: FEDERAL_FORM_8919_2026_WAGE_BASE_CENTS },
};

export interface FederalForm8919RecipientWageBaseInput {
  readonly recipient: 'primary' | 'spouse';
  /** Active W-2 box 3 plus box 7 amounts for this recipient. */
  readonly socialSecurityWagesAndTipsCents: number;
  /** Active W-2 box 14 RRTA compensation; line 8 is capped at the annual wage base. */
  readonly rrtaCompensationCents: number;
  /** Completed Form 4137 line 10 for this recipient. */
  readonly form4137Line10Cents: number;
}

export interface FederalForm8919WorksheetLine {
  readonly line: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13';
  readonly amountCents: number;
  readonly page?: number;
  readonly firmName?: string;
  readonly reasonCode?: 'A' | 'C' | 'G' | 'H';
  readonly note?: string;
}

export interface FederalForm8919WorksheetTrace {
  readonly form: 'Form 8919';
  readonly taxYear: FederalForm8919SupportedTaxYear;
  readonly recipient: 'primary' | 'spouse';
  readonly status: 'calculated' | 'provisional';
  readonly dataSource: FederalForm8919RecipientFacts['dataSource'];
  readonly sourcePosture: 'taxpayer_claimed';
  readonly lines: readonly FederalForm8919WorksheetLine[];
  readonly limitations: readonly string[];
}

export interface FederalForm8919RecipientCalculation {
  readonly recipient: 'primary' | 'spouse';
  readonly filingStatus: 'filed' | 'not_filed';
  readonly wagesCents: number;
  readonly socialSecurityTaxCents: number;
  readonly medicareTaxCents: number;
  readonly taxCents: number;
  readonly line10WagesSubjectToSocialSecurityCents: number;
  readonly worksheet?: FederalForm8919WorksheetTrace;
}

export interface FederalForm8919Calculation {
  readonly status: 'calculated' | 'needs_review';
  readonly taxYear: FederalForm8919SupportedTaxYear;
  readonly form8919WagesCents: number;
  readonly form8919SocialSecurityTaxCents: number;
  readonly form8919MedicareTaxCents: number;
  readonly form8919TaxCents: number;
  readonly line10WagesSubjectToSocialSecurityByRecipient: Readonly<Record<'primary' | 'spouse', number>>;
  readonly recipients: readonly FederalForm8919RecipientCalculation[];
  readonly blockers: readonly string[];
  readonly warnings: readonly string[];
}

function safeCents(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function sumCents(values: readonly number[]): number | undefined {
  let total = 0;
  for (const value of values) {
    total += value;
    if (!safeCents(total)) return undefined;
  }
  return total;
}

function percentOf(amountCents: number, rateBasisPoints: number): number {
  const numerator = BigInt(amountCents) * BigInt(rateBasisPoints);
  return Number((numerator + 5_000n) / 10_000n);
}

function emptyCalculation(
  taxYear: FederalForm8919SupportedTaxYear,
  blockers: readonly string[],
): FederalForm8919Calculation {
  return {
    status: 'needs_review',
    taxYear,
    form8919WagesCents: 0,
    form8919SocialSecurityTaxCents: 0,
    form8919MedicareTaxCents: 0,
    form8919TaxCents: 0,
    line10WagesSubjectToSocialSecurityByRecipient: { primary: 0, spouse: 0 },
    recipients: [],
    blockers,
    warnings: [],
  };
}

export interface FederalForm8919Input {
  readonly taxYear: FederalForm8919SupportedTaxYear;
  readonly recipients: readonly FederalForm8919RecipientFacts[];
  readonly requiredRecipients: readonly ('primary' | 'spouse')[];
  readonly wageBaseByRecipient: readonly FederalForm8919RecipientWageBaseInput[];
}

export function calculateFederalForm8919(input: FederalForm8919Input): FederalForm8919Calculation {
  const annualRules = FORM_8919_ANNUAL_RULES[input.taxYear];
  const blockers: string[] = [];
  const recipientFacts = new Map<string, FederalForm8919RecipientFacts>();
  for (const record of input.recipients) {
    if (recipientFacts.has(record.recipient)) blockers.push(`Form 8919 facts for ${record.recipient} are duplicated.`);
    if (!federalForm8919RecipientFactsSchema.safeParse(record).success) {
      blockers.push(`Form 8919 facts for ${record.recipient} do not satisfy the saved fact contract.`);
    }
    if (record.dataSource === 'estimated') blockers.push(`Estimated Form 8919 facts for ${record.recipient} cannot support a wage or payroll-tax calculation.`);
    recipientFacts.set(record.recipient, record);
  }
  const wageBaseFacts = new Map<string, FederalForm8919RecipientWageBaseInput>();
  for (const record of input.wageBaseByRecipient) {
    if (wageBaseFacts.has(record.recipient)) blockers.push(`Form 8919 wage-base facts for ${record.recipient} are duplicated.`);
    if (!safeCents(record.socialSecurityWagesAndTipsCents)
      || !safeCents(record.rrtaCompensationCents)
      || !safeCents(record.form4137Line10Cents)) {
      blockers.push(`Form 8919 line 8 source values for ${record.recipient} must be non-negative safe-integer cents.`);
    }
    wageBaseFacts.set(record.recipient, record);
  }
  const requiredRecipients = new Set(input.requiredRecipients);
  if (requiredRecipients.size !== input.requiredRecipients.length
    || requiredRecipients.size === 0
    || !requiredRecipients.has('primary')) {
    blockers.push('Form 8919 calculation requires unique return recipients and always includes the primary taxpayer.');
  }
  for (const recipient of recipientFacts.keys()) {
    if (!requiredRecipients.has(recipient as 'primary' | 'spouse')) {
      blockers.push(`Form 8919 facts for ${recipient} are outside this return's recipient scope.`);
    }
  }
  for (const recipient of requiredRecipients) {
    if (!recipientFacts.has(recipient)) blockers.push(`Form 8919 filed/not-filed status is unresolved for ${recipient}.`);
    if (recipientFacts.get(recipient)?.filingStatus === 'filed' && !wageBaseFacts.has(recipient)) {
      blockers.push(`Form 8919 line 8 wage-base facts are missing for ${recipient}.`);
    }
  }
  if (blockers.length > 0) return emptyCalculation(input.taxYear, blockers);

  const recipientResults: FederalForm8919RecipientCalculation[] = [];
  const line10ByRecipient: Record<'primary' | 'spouse', number> = { primary: 0, spouse: 0 };
  for (const recipient of input.requiredRecipients) {
    const facts = recipientFacts.get(recipient)!;
    if (facts.filingStatus === 'not_filed') {
      recipientResults.push({
        recipient,
        filingStatus: 'not_filed',
        wagesCents: 0,
        socialSecurityTaxCents: 0,
        medicareTaxCents: 0,
        taxCents: 0,
        line10WagesSubjectToSocialSecurityCents: 0,
      });
      continue;
    }

    const wageBase = wageBaseFacts.get(recipient)!;
    const wagesCents = sumCents(facts.employers.map((employer) => employer.wagesWithoutFicaWithholdingCents));
    const line8Cents = sumCents([
      wageBase.socialSecurityWagesAndTipsCents,
      Math.min(wageBase.rrtaCompensationCents, annualRules.wageBaseCents),
      wageBase.form4137Line10Cents,
    ]);
    if (wagesCents === undefined || line8Cents === undefined) {
      return emptyCalculation(input.taxYear, [`Form 8919 totals exceed safe-integer cent amounts for ${recipient}.`]);
    }
    const line9Cents = Math.max(0, annualRules.wageBaseCents - line8Cents);
    const line10Cents = Math.min(wagesCents, line9Cents);
    const line11Cents = percentOf(line10Cents, FEDERAL_FORM_8919_SOCIAL_SECURITY_RATE_BPS);
    const line12Cents = percentOf(wagesCents, FEDERAL_FORM_8919_MEDICARE_RATE_BPS);
    const taxCents = line11Cents + line12Cents;
    if (!safeCents(taxCents)) return emptyCalculation(input.taxYear, [`Form 8919 tax exceeds safe-integer cents for ${recipient}.`]);
    line10ByRecipient[recipient] = line10Cents;
    recipientResults.push({
      recipient,
      filingStatus: 'filed',
      wagesCents,
      socialSecurityTaxCents: line11Cents,
      medicareTaxCents: line12Cents,
      taxCents,
      line10WagesSubjectToSocialSecurityCents: line10Cents,
      worksheet: {
        form: 'Form 8919',
        taxYear: input.taxYear,
        recipient,
        status: input.taxYear === 2026 ? 'provisional' : 'calculated',
        dataSource: facts.dataSource,
        sourcePosture: 'taxpayer_claimed',
        lines: [
          ...facts.employers
            .slice()
            .sort((left, right) => left.formPage - right.formPage || left.lineNumber - right.lineNumber)
            .map((employer) => ({
              line: String(employer.lineNumber) as FederalForm8919WorksheetLine['line'],
              amountCents: employer.wagesWithoutFicaWithholdingCents,
              page: employer.formPage,
              firmName: employer.firmName,
              reasonCode: employer.reasonCode,
            })),
          { line: '6', amountCents: wagesCents, note: 'Sum of all firm rows across Form 8919 pages; carries to Form 1040 line 1g and, when required, Form 8959 line 3.' },
          { line: '7', amountCents: annualRules.wageBaseCents },
          { line: '8', amountCents: line8Cents, note: `Includes W-2 boxes 3 and 7, RRTA compensation limited to the ${input.taxYear} wage base, and Form 4137 line 10.` },
          { line: '9', amountCents: line9Cents },
          { line: '10', amountCents: line10Cents },
          { line: '11', amountCents: line11Cents },
          { line: '12', amountCents: line12Cents },
          { line: '13', amountCents: taxCents, note: `Carries to ${input.taxYear} Schedule 2 line 6.` },
        ],
        limitations: [
          'Reason codes and wage amounts are taxpayer-entered claims. This calculation does not decide employee versus independent-contractor status or verify an IRS determination, correspondence, Form SS-8, or source document.',
          'The calculation supports up to 50 Form 8919 pages per recipient. Larger attachments are outside this input contract and require review.',
          ...(input.taxYear === 2026 ? ['The 2026 IRS Form 8919, Form 8959, Schedule SE, and Form 1040 sources are early-release drafts; this result is provisional and must not be filed or treated as a released tax calculation.'] : []),
        ],
      },
    });
  }

  const form8919WagesCents = sumCents(recipientResults.map(({ wagesCents }) => wagesCents));
  const form8919SocialSecurityTaxCents = sumCents(recipientResults.map(({ socialSecurityTaxCents }) => socialSecurityTaxCents));
  const form8919MedicareTaxCents = sumCents(recipientResults.map(({ medicareTaxCents }) => medicareTaxCents));
  const form8919TaxCents = sumCents(recipientResults.map(({ taxCents }) => taxCents));
  if ([form8919WagesCents, form8919SocialSecurityTaxCents, form8919MedicareTaxCents, form8919TaxCents].some((value) => value === undefined)) {
    return emptyCalculation(input.taxYear, ['Combined Form 8919 totals exceed safe-integer cent amounts.']);
  }
  return {
    status: input.taxYear === 2026 ? 'needs_review' : 'calculated',
    taxYear: input.taxYear,
    form8919WagesCents: form8919WagesCents!,
    form8919SocialSecurityTaxCents: form8919SocialSecurityTaxCents!,
    form8919MedicareTaxCents: form8919MedicareTaxCents!,
    form8919TaxCents: form8919TaxCents!,
    line10WagesSubjectToSocialSecurityByRecipient: line10ByRecipient,
    recipients: recipientResults,
    blockers: [],
    warnings: input.taxYear === 2026
      ? ['2026 Form 8919 is calculated from retained early-release IRS draft forms and is provisional pending final forms, instructions, and independent release approval.']
      : [],
  };
}

export function calculateFederalForm8919_2024(
  input: Omit<FederalForm8919Input, 'taxYear'>,
): FederalForm8919Calculation {
  return calculateFederalForm8919({ ...input, taxYear: 2024 });
}

export function calculateFederalForm8919_2025(
  input: Omit<FederalForm8919Input, 'taxYear'>,
): FederalForm8919Calculation {
  return calculateFederalForm8919({ ...input, taxYear: 2025 });
}

export function calculateFederalForm8919_2026(
  input: Omit<FederalForm8919Input, 'taxYear'>,
): FederalForm8919Calculation {
  return calculateFederalForm8919({ ...input, taxYear: 2026 });
}
